import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { GameData } from "../src/core";
import {
  addTarget,
  defaultTarget,
  mergeDuplicateTargets,
  MAX_TARGETS,
  newTarget,
  parseChain,
  parseTargets,
  pruneOverrides,
  serializeChain,
  serializeTargets,
  setOverride,
  switchMode,
  type TargetInput,
  defaultVehicleTarget,
  MAX_VEHICLE_TARGETS,
  mergeVehicleTargets,
  parseVehicleTarget,
  parseVehicleTargets,
  vehicleAmount,
  pruneUnknownVehicles,
  vehiclePerDay,
  type VehicleTargetInput,
} from "../src/ui/targets";

const T = (resource: string, extra: Partial<TargetInput> = {}): TargetInput => ({ ...defaultTarget(resource), ...extra });

describe("parseTargets: targets.v1 и перенос старой цели", () => {
  it("ключа нет, старого сохранения нет → цель по умолчанию", () => {
    expect(parseTargets(null)).toEqual([defaultTarget()]);
  });

  it("ключа нет → старая одна цель становится списком из одного элемента", () => {
    expect(parseTargets(null, { resource: "steel", targetMode: "perDay", perDay: "43.2", buildings: "2", lang: "ru" })).toEqual([
      { resource: "steel", targetMode: "perDay", perDay: "43.2", buildings: "2" },
    ]);
    // Недостающие поля старого сохранения — по умолчанию.
    expect(parseTargets(null, { resource: "steel" })).toEqual([T("steel")]);
  });

  it("испорченный ключ → пустой черновик (старое сохранение не используется)", () => {
    for (const raw of ["{oops", "42", "null", '{"targets":5}', '{"targets":[]}', '{"targets":[{"resource":1}]}']) {
      expect(parseTargets(raw, { resource: "steel" }), raw).toEqual([]);
    }
  });

  it("неверные элементы отбрасываются, поля — по умолчанию, больше 10 обрезается", () => {
    const raw = JSON.stringify({ targets: [{ resource: "steel", targetMode: "x", perDay: 5 }, null, { resource: "" }, { resource: "coal", targetMode: "perDay", perDay: "3" }] });
    expect(parseTargets(raw)).toEqual([T("steel"), T("coal", { targetMode: "perDay", perDay: "3" })]);
    const many = JSON.stringify({ targets: Array.from({ length: 12 }, (_, i) => T(`r${i}`)) });
    expect(parseTargets(many)).toHaveLength(MAX_TARGETS);
  });

  it("serialize → parse без потерь (лишние поля, вроде key, не сохраняются)", () => {
    const list = [T("steel", { targetMode: "perDay", perDay: "43.2" }), T("ecomponents", { buildings: "2" })];
    const raw = serializeTargets(list.map((t, key) => ({ ...t, key })));
    expect(raw).not.toContain("key");
    expect(parseTargets(raw)).toEqual(list);
  });
});

describe("newTarget", () => {
  it("первый ресурс, которого ещё нет; режим «зданий = 1»", () => {
    expect(newTarget([T("a"), T("c")], ["a", "b", "c"])).toEqual({ resource: "b", targetMode: "buildings", perDay: "10", buildings: "1" });
  });
  it("все ресурсы заняты → первый; максимум 10 → null", () => {
    expect(newTarget([T("a")], ["a"])!.resource).toBe("a");
    expect(newTarget(Array.from({ length: MAX_TARGETS }, (_, i) => T(`r${i}`)), ["x"])).toBeNull();
  });
});

describe("switchMode", () => {
  it("3 здания → 3 × выпуск т/день; 10 т/день → ⌈10 / выпуск⌉ зданий", () => {
    expect(switchMode(T("s", { buildings: "3" }), "perDay", 14.4)).toMatchObject({ targetMode: "perDay", perDay: "43.2" });
    expect(switchMode(T("s", { targetMode: "perDay", perDay: "10" }), "buildings", 3)).toMatchObject({ targetMode: "buildings", buildings: "4" });
  });
  it("неверный ввод — меняется только режим", () => {
    expect(switchMode(T("s", { buildings: "x", perDay: "7" }), "perDay", 3)).toMatchObject({ targetMode: "perDay", perDay: "7" });
  });
});

describe("parseChain: targets.v2 (цели + переопределения производителя) и перенос с targets.v1", () => {
  const v1 = serializeTargets([T("steel", { buildings: "2" })]);

  it("v2 нет → цели из targets.v1, переопределений нет", () => {
    expect(parseChain(null, v1)).toEqual({ targets: [T("steel", { buildings: "2" })], recipe: {}, exactLoad: {}, modes: {} });
  });

  it("v2 и v1 нет → старая одна цель из wrsr-chains:v1 или цель по умолчанию", () => {
    expect(parseChain(null, null, { resource: "coal" })).toEqual({ targets: [T("coal")], recipe: {}, exactLoad: {}, modes: {} });
    expect(parseChain(null, null)).toEqual({ targets: [defaultTarget()], recipe: {}, exactLoad: {}, modes: {} });
  });

  it("v2 есть → v1 не читается; recipe без нестроковых значений", () => {
    const raw = JSON.stringify({ targets: [T("iron")], recipe: { iron: "dlc3:iron_processing", bad: 5, worse: null } });
    expect(parseChain(raw, v1)).toEqual({ targets: [T("iron")], recipe: { iron: "dlc3:iron_processing" }, exactLoad: {}, modes: {} });
  });

  it("испорченный v2 → предупреждение, переопределений нет", () => {
    for (const raw of ["{oops", "42", "null", '{"recipe":{"a":"b"}}', '{"targets":[T],"recipe":[]}']) {
      expect(parseChain(raw, v1), raw).toMatchObject({ damaged: true, targets: [] });
    }
    expect(parseChain('{"targets":[{"resource":"steel"}],"recipe":["x"]}').recipe).toEqual({});
  });

  it("A4 — пустой v2 имеет приоритет над прежними целями, повреждённый v1 отличается от первого запуска", () => {
    expect(parseChain(serializeChain([], {}), v1)).toEqual({ targets: [], recipe: {}, exactLoad: {}, modes: {} });
    expect(parseChain(null, "{")).toMatchObject({ targets: [], damaged: true });
  });

  it("serializeChain → parseChain без потерь", () => {
    const targets = [T("steel", { targetMode: "perDay", perDay: "43.2" })];
    const recipe = { iron: "dlc3:iron_processing" };
    expect(parseChain(serializeChain(targets.map((t, key) => ({ ...t, key })), recipe))).toEqual({ targets, recipe, exactLoad: {}, modes: {} });
    const exactLoad = { steel: true, iron: false };
    expect(parseChain(serializeChain(targets, recipe, exactLoad))).toEqual({ targets, recipe, exactLoad, modes: {} });
  });

  it("exactLoad: старый v2 без поля → {}; не булевы значения отбрасываются", () => {
    expect(parseChain(JSON.stringify({ targets: [T("iron")], recipe: {} })).exactLoad).toEqual({});
    expect(parseChain(JSON.stringify({ targets: [T("iron")], exactLoad: { iron: true, steel: "yes", coal: 1 } })).exactLoad).toEqual({ iron: true });
    expect(parseChain(JSON.stringify({ targets: [T("iron")], exactLoad: [true] })).exactLoad).toEqual({});
  });
});

describe("переопределение производителя для цепочки", () => {
  const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;
  const opts = { year: 1960, quality: 1 };

  it("выбор, совпадающий с умолчанием из настроек, не хранится", () => {
    const o = setOverride(data, {}, "iron", "dlc3:iron_processing", {}, opts);
    expect(o).toEqual({ iron: "dlc3:iron_processing" });
    expect(setOverride(data, o, "iron", "vanilla:iron_processing", {}, opts)).toEqual({});
    // Умолчание задано в настройках → оно и есть «по умолчанию».
    expect(setOverride(data, {}, "iron", "dlc3:iron_processing", { iron: "dlc3:iron_processing" }, opts)).toEqual({});
  });

  it("pruneOverrides: убирает совпавшие с умолчанием и неизвестные здания; без изменений — тот же объект", () => {
    const o = { iron: "dlc3:iron_processing", steel: "vanilla:nope", coal: "dlc3:coal_processing" };
    expect(pruneOverrides(data, o, { iron: "dlc3:iron_processing" }, opts)).toEqual({ coal: "dlc3:coal_processing" });
    const keep = { coal: "dlc3:coal_processing" };
    expect(pruneOverrides(data, keep, {}, opts)).toBe(keep);
  });
});

describe("слияние целей с одним ресурсом (S-15)", () => {
  const tg = (key: number, resource: string, targetMode: "buildings" | "perDay", value: string) =>
    ({ key, resource, targetMode, perDay: targetMode === "perDay" ? value : "10", buildings: targetMode === "buildings" ? value : "1" });
  const out = (r: string) => (r === "steel" ? 4 : 2);

  it("оба в «зданиях» — сумма зданий; оба в «т/день» — сумма т/день", () => {
    expect(addTarget(tg(1, "steel", "buildings", "2"), tg(2, "steel", "buildings", "3"), 4)).toMatchObject({ targetMode: "buildings", buildings: "5" });
    expect(addTarget(tg(1, "steel", "perDay", "0.1"), tg(2, "steel", "perDay", "0.2"), 4)).toMatchObject({ targetMode: "perDay", perDay: "0.3" });
  });

  it("режимы разные — «т/день»: N × выпуск + т/день", () => {
    expect(addTarget(tg(1, "steel", "buildings", "2"), tg(2, "steel", "perDay", "1.5"), 4)).toMatchObject({ targetMode: "perDay", perDay: "9.5" });
    expect(addTarget(tg(1, "steel", "perDay", "1.5"), tg(2, "steel", "buildings", "2"), 4)).toMatchObject({ targetMode: "perDay", perDay: "9.5" });
  });

  it("неверный ввод в одной строке не добавляет ничего", () => {
    expect(addTarget(tg(1, "steel", "buildings", "2"), tg(2, "steel", "perDay", ""), 4)).toMatchObject({ targetMode: "buildings", buildings: "2" });
    expect(addTarget(tg(1, "steel", "buildings", ""), tg(2, "steel", "perDay", "3"), 4)).toMatchObject({ targetMode: "perDay", perDay: "3" });
  });

  it("одна строка на ресурс: остаётся первая (или keepKey), порядок прочих не меняется; без повторов — тот же массив", () => {
    const list = [tg(1, "steel", "buildings", "1"), tg(2, "iron", "buildings", "1"), tg(3, "steel", "buildings", "2")];
    expect(mergeDuplicateTargets(list, out).map((t) => [t.key, t.resource, t.buildings])).toEqual([[1, "steel", "3"], [2, "iron", "1"]]);
    expect(mergeDuplicateTargets(list, out, 3).map((t) => [t.key, t.resource, t.buildings])).toEqual([[2, "iron", "1"], [3, "steel", "3"]]);
    const unique = list.slice(0, 2);
    expect(mergeDuplicateTargets(unique, out)).toBe(unique);
  });

  it("сохраняется уже одна строка", () => {
    const merged = mergeDuplicateTargets([tg(1, "steel", "buildings", "1"), tg(2, "steel", "buildings", "1")], out);
    expect(JSON.parse(serializeChain(merged, {})).targets).toEqual([{ resource: "steel", targetMode: "buildings", perDay: "10", buildings: "2" }]);
  });
});

// Цели-техника в targets.v2 (этап «Техника», шаг 4, этап 3; план 2.2.0, п. 5).
describe("targets.v2: поле vehicles", () => {
  const V = (model: string, amount = "1", period: "month" | "year" = "month"): VehicleTargetInput => ({ model, amount, period });

  it("без поля — как раньше: vehicles нет, запись без поля", () => {
    const st = parseChain(JSON.stringify({ targets: [T("steel")], recipe: {} }));
    expect(st.vehicles).toBeUndefined();
    expect(serializeChain([T("steel")], {})).not.toContain("vehicles");
    expect(serializeChain([T("steel")], {}, {}, {}, [])).not.toContain("vehicles");
  });

  it("с полем: круговая запись; лишние поля (key) не пишутся; число в amount → строка", () => {
    const vs = [V("vanilla:personal_f125", "30"), V("vanilla:an12", "2.5", "year")];
    const raw = serializeChain([T("steel")], {}, {}, {}, vs.map((v, key) => ({ ...v, key })));
    expect(raw).not.toContain("key");
    expect(parseChain(raw).vehicles).toEqual(vs);
    expect(parseVehicleTargets([{ model: "a", amount: 3, period: "year" }])).toEqual([V("a", "3", "year")]);
  });

  it("неверные записи отбрасываются: нет model, period не из двух, amount не строка и не число; не список → []", () => {
    const list = [null, 5, { amount: "1", period: "month" }, { model: "", amount: "1", period: "month" }, { model: "a", amount: "1", period: "week" }, { model: "b", amount: true, period: "month" }, { model: "c", amount: Infinity, period: "year" }, V("ok")];
    expect(parseVehicleTargets(list)).toEqual([V("ok")]);
    expect(parseVehicleTargets("x")).toEqual([]);
    expect(parseVehicleTargets({ model: "a" })).toEqual([]);
    expect(parseVehicleTarget({ model: "a", amount: "", period: "month" })).toEqual(V("a", ""));
  });

  it("больше 10 — обрезка (отдельно от 10 целей-ресурсов)", () => {
    const raw = JSON.stringify({ targets: Array.from({ length: 10 }, (_, i) => T(`r${i}`)), vehicles: Array.from({ length: 12 }, (_, i) => V(`m${i}`)) });
    const st = parseChain(raw);
    expect(st.targets).toHaveLength(MAX_TARGETS);
    expect(st.vehicles).toHaveLength(MAX_VEHICLE_TARGETS);
    expect(st.vehicles![9]!.model).toBe("m9");
  });

  it("цепочка только из техники: целей-ресурсов нет; повреждённая модель — предупреждение", () => {
    expect(parseChain(JSON.stringify({ targets: [], vehicles: [V("a")] }))).toMatchObject({ targets: [], vehicles: [V("a")] });
    expect(parseChain(JSON.stringify({ targets: [], vehicles: [{ model: "a" }] }))).toEqual({ damaged: true, targets: [], recipe: {}, exactLoad: {}, modes: {} });
  });

  it("количество: пусто, ≤ 0, не число → null; запятая допустима; период → шт/сут", () => {
    for (const amount of ["", " ", "0", "-1", "abc", "1e400"]) expect(vehiclePerDay(V("a", amount)), amount).toBeNull();
    expect(vehiclePerDay(V("a", "30"))).toBeCloseTo(30 / (365 / 12), 12);
    expect(vehiclePerDay(V("a", "0,5", "year"))).toBeCloseTo(0.5 / 365, 12);
  });

  it("слияние одинаковых моделей: в первую строку (её место и период), сумма в шт/сут", () => {
    const a = { ...V("f125", "12", "year"), key: 1 };
    const b = { ...V("t813", "1"), key: 2 };
    const c = { ...V("f125", "1", "month"), key: 3 };
    const merged = mergeVehicleTargets([a, b, c]);
    expect(merged.map((x) => x.key)).toEqual([1, 2]);
    // 12 в год + 1 в месяц = 12 + 12 = 24 в год.
    expect(merged[0]).toEqual({ ...a, amount: "24" });
    // Повторов нет — тот же массив.
    const list = [a, b];
    expect(mergeVehicleTargets(list)).toBe(list);
    // Неверный ввод повтора ничего не добавляет; неверна первая — берётся значение повтора (в период первой).
    expect(mergeVehicleTargets([a, { ...c, amount: "x" }])).toEqual([a]);
    expect(mergeVehicleTargets([{ ...a, amount: "" }, c])).toEqual([{ ...a, amount: "12" }]);
  });

  it("сверка с каталогом: нет модели → строка удаляется, id в unknown; есть — тот же массив", () => {
    const list = [V("a"), V("gone"), V("b")];
    const r = pruneUnknownVehicles(list, (id) => id !== "gone");
    expect(r).toEqual({ list: [V("a"), V("b")], unknown: ["gone"] });
    const same = pruneUnknownVehicles(list, () => true);
    expect(same.list).toBe(list);
    expect(same.unknown).toEqual([]);
  });

  it("новая цель-техника — один завод с одной машиной в очереди", () => {
    expect(defaultVehicleTarget("x")).toEqual({ model: "x", amount: "1", period: "buildings", queue: [{ model: "x", count: 1 }] });
  });
});

describe("цель-техника: режим «зданий»", () => {
  const B = (model: string, amount: string): VehicleTargetInput => ({ model, amount, period: "buildings" });
  it("запись с period buildings читается; старые month / year — без изменений", () => {
    expect(parseVehicleTarget({ model: "a", amount: "2", period: "buildings" })).toEqual(B("a", "2"));
    expect(parseVehicleTarget({ model: "a", amount: "2", period: "month" })).toEqual({ model: "a", amount: "2", period: "month" });
    expect(parseVehicleTarget({ model: "a", amount: "2", period: "week" })).toBeNull();
  });
  it("число линий — целое ≥ 1", () => {
    expect(vehicleAmount(B("a", "3"))).toBe(3);
    expect(vehicleAmount(B("a", "1,5"))).toBeNull();
    expect(vehicleAmount(B("a", "0.5"))).toBeNull();
    expect(vehicleAmount(B("a", "0"))).toBeNull();
    expect(vehicleAmount({ amount: "1,5", period: "month" })).toBe(1.5);
  });
  it("шт/сут = N × темп одной линии; темп не известен → 0 (цель не входит в расчёт), неверный ввод → null", () => {
    expect(vehiclePerDay(B("a", "3"), 4.5)).toBeCloseTo(13.5, 12);
    expect(vehiclePerDay(B("a", "3"), null)).toBe(0);
    expect(vehiclePerDay(B("a", "x"), 4.5)).toBeNull();
    expect(vehiclePerDay(B("a", "2.5"), 4.5)).toBeNull();
  });
  it("слияние: линии суммируются; смесь с периодом — через темп, линий вверх до целого", () => {
    const pace = () => 4;
    expect(mergeVehicleTargets([B("a", "2"), B("a", "3")], pace)).toEqual([B("a", "5")]);
    // 2 линии + 1 шт/мес (≈ 0,0329 шт/сут) → 8,0329 / 4 → 3 линии
    expect(mergeVehicleTargets([B("a", "2"), { model: "a", amount: "1", period: "month" }], pace)).toEqual([B("a", "3")]);
    // период + линии: 1 шт/мес + 1 линия (4 шт/сут = 121,7 шт/мес)
    const m = mergeVehicleTargets([{ model: "a", amount: "1", period: "month" }, B("a", "1")], pace);
    expect(m).toHaveLength(1);
    expect(Number(m[0]!.amount)).toBeCloseTo(1 + 4 / (12 / 365), 3);
    // темп не известен: линии в смеси ничего не добавляют
    expect(mergeVehicleTargets([B("a", "2"), { model: "a", amount: "1", period: "month" }])).toEqual([B("a", "2")]);
  });
});
