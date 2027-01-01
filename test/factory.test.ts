// Завод (итерация 3 версии 2.2.0, п. 4): режим «зданий» — N линий и ряд из 1–5 моделей с долями мощности.
// Ядро (core/vehicleTarget.ts: factoryTargets, setShare, displayShares) и операции панели (ui/factory.ts), хранение и совместимость.
import { describe, expect, it } from "vitest";
import { calculateChain } from "../src/core";
import { vehicleCost } from "../src/core/vehicleCost";
import {
  displayShares,
  factoryLineKind,
  factoryTargets,
  MAX_FACTORY_MODELS,
  modelLinePace,
  normalizeShares,
  resolveVehicleTargets,
  setShare,
  unitsPerDay,
} from "../src/core/vehicleTarget";
import { dropForeignKinds, factoryMode, factoryMove, factoryAdd, factoryFull, factoryRemove, factoryReplace, factoryShare, factoryShares, switchVehicleMode } from "../src/ui/factory";
import { checkVehicles, normalizeState } from "../src/ui/savedChains";
import { factoryModelsOf, mergeVehicleTargets, parseChain, parseVehicleTarget, pruneUnknownVehicles, serializeChain, serializeVehicle, type VehicleTargetInput } from "../src/ui/targets";
import { buildChainInput } from "../src/ui/chainInput";
import { emptySettings } from "../src/ui/settings";
import { chainCatalog, chainData, costModel } from "./vehicleFixtures";

const catalog = chainCatalog();
const data = chainData();
const F125 = "vanilla:personal_f125";
const T813 = "vanilla:open_t813_6x6tp";
const AN12 = "vanilla:an12";
const workDaysOf = (id: string): number => {
  const v = catalog.vehicles.find((x) => x.id === id)!;
  const c = vehicleCost(v.units, v.group, costModel, v.traction);
  if (!c.computed) throw new Error(id);
  return c.workDays;
};
const WORKERS = 400;

describe("MAX_FACTORY_MODELS и доли", () => {
  it("лимит ряда — 5 моделей", () => {
    expect(MAX_FACTORY_MODELS).toBe(5);
  });
  it("normalizeShares: веса → доли, сумма 1; нули и мусор — нулевая доля; все нули — поровну", () => {
    expect(normalizeShares([1, 1])).toEqual([0.5, 0.5]);
    expect(normalizeShares([70, 30])).toEqual([0.7, 0.3]);
    expect(normalizeShares([0, 0, 0])).toEqual([1 / 3, 1 / 3, 1 / 3]);
    expect(normalizeShares([2, -1, Number.NaN])).toEqual([1, 0, 0]);
  });
  it("setShare: остальные пересчитываются пропорционально, сумма 100", () => {
    const next = setShare([1, 1, 2], 0, 40)!;
    expect(next[0]).toBe(40);
    expect(next.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 12);
    expect(next[1]! / next[2]!).toBeCloseTo(0.5, 12); // соотношение остальных сохранилось
    expect(setShare([50, 50], 1, 30)).toEqual([70, 30]);
  });
  it("setShare: 0, пусто, не число, ≥ 100 при нескольких моделях — недопустимо; единственная модель — только 100", () => {
    for (const bad of [0, -5, Number.NaN, 100, 150, Number.POSITIVE_INFINITY]) expect(setShare([1, 1], 0, bad), String(bad)).toBeNull();
    expect(setShare([1], 0, 100)).toEqual([100]);
    expect(setShare([1], 0, 50)).toBeNull();
    expect(setShare([1, 1], 5, 50)).toBeNull();
  });
  it("displayShares: проценты с одним знаком, сумма ровно 100,0 (наибольший остаток)", () => {
    expect(displayShares([1, 1])).toEqual([50, 50]);
    const three = displayShares([1, 1, 1]);
    expect(three).toEqual([33.4, 33.3, 33.3]);
    expect(three.reduce((a, b) => Math.round((a + b) * 10) / 10, 0)).toBe(100);
    for (const w of [[1, 2, 3, 4, 5], [7, 11, 13], [1, 1, 1, 1, 1], [0.3, 0.3, 0.4]]) expect(Math.round(displayShares(w).reduce((a, b) => a + b, 0) * 10)).toBe(1000);
  });
});

describe("factoryTargets: мощность завода делится по долям", () => {
  const f = (lines: number, models: { model: string; weight: number }[]) => ({ lines, workers: WORKERS, models });

  it("одна модель, доля 100 % — то же, что N × темп одной линии (режим «зданий» итерации 1)", () => {
    const pace = modelLinePace(catalog, F125, () => WORKERS)!;
    const [t] = factoryTargets(catalog, f(3, [{ model: F125, weight: 1 }]));
    expect(t!.unitsPerDay).toBeCloseTo(3 * pace, 12);
    expect(t!.unitsPerDay).toBeCloseTo((3 * WORKERS) / workDaysOf(F125), 12);
  });

  it("50 / 50 на одной линии: каждая модель получает половину трудоднёв линии", () => {
    const t = factoryTargets(catalog, f(1, [{ model: F125, weight: 1 }, { model: T813, weight: 1 }]));
    expect(t[0]!.unitsPerDay * workDaysOf(F125)).toBeCloseTo(WORKERS / 2, 9);
    expect(t[1]!.unitsPerDay * workDaysOf(T813)).toBeCloseTo(WORKERS / 2, 9);
  });

  it("70 / 30: доли — от трудодней, а не от штук", () => {
    const t = factoryTargets(catalog, f(1, [{ model: F125, weight: 70 }, { model: T813, weight: 30 }]));
    expect(t[0]!.unitsPerDay).toBeCloseTo((0.7 * WORKERS) / workDaysOf(F125), 12);
    expect(t[1]!.unitsPerDay).toBeCloseTo((0.3 * WORKERS) / workDaysOf(T813), 12);
  });

  it("расчёт цепочки: завод даёт линии загрузку 100 % и ровно N линий; несколько моделей не меняют число линий", () => {
    for (const models of [[{ model: F125, weight: 1 }], [{ model: F125, weight: 70 }, { model: T813, weight: 30 }]]) {
      const { demands, errors } = resolveVehicleTargets(catalog, factoryTargets(catalog, f(2, models)));
      expect(errors).toEqual([]);
      const input = buildChainInput({ targets: [], year: 1960, quality: 0.6, settings: emptySettings(), recipe: {}, excludeRaw: false, exactLoad: false, vehicles: demands });
      const r = calculateChain(data, input);
      const line = r.nodes["line:vehicle"]!;
      expect(line.built).toBe(2);
      expect(line.load).toBeCloseTo(1, 9);
    }
  });

  it("вид линии — по первой модели; модели другого вида в ряд не выпускаются (0 шт/сут)", () => {
    expect(factoryLineKind(catalog, [{ model: F125, weight: 1 }, { model: AN12, weight: 1 }])).toBe("vehicle");
    const t = factoryTargets(catalog, f(1, [{ model: F125, weight: 1 }, { model: AN12, weight: 1 }]));
    expect(t[0]!.unitsPerDay).toBeGreaterThan(0);
    expect(t[1]!.unitsPerDay).toBe(0);
  });

  it("нет штата линии или нет линий — 0; неизвестная модель — 0", () => {
    expect(factoryTargets(catalog, { lines: 1, workers: 0, models: [{ model: F125, weight: 1 }] })[0]!.unitsPerDay).toBe(0);
    expect(factoryTargets(catalog, f(1, [{ model: "no:such", weight: 1 }]))[0]!.unitsPerDay).toBe(0);
  });

  it("штат одной линии разный у vanilla и Early Start: темп завода следует выбранному зданию", () => {
    const es = factoryTargets(catalog, { lines: 1, workers: 200, models: [{ model: F125, weight: 1 }] })[0]!.unitsPerDay;
    const van = factoryTargets(catalog, { lines: 1, workers: 400, models: [{ model: F125, weight: 1 }] })[0]!.unitsPerDay;
    expect(van / es).toBeCloseTo(2, 12);
  });
});

const row = (over: Partial<VehicleTargetInput> = {}): VehicleTargetInput => ({ model: F125, amount: "2", period: "buildings", ...over });

describe("A10.5 — редактирование очереди", () => {
  const single: VehicleTargetInput = { model: F125, period: "buildings", amount: "1", queue: [{ model: F125, count: 1 }] };

  it("добавление последней модели увеличивает партию, повтор через другую создаёт позицию", () => {
    const second = factoryAdd(single, T813)!;
    const pair = factoryAdd(second, T813)!;
    const three = factoryAdd(pair, F125)!;
    expect(three.queue!.map(b => b.count)).toEqual([1, 2, 1]);
    const moved = factoryMove(three, 1, -1);
    expect(moved.model).toBe(T813);
    expect(factoryShare(moved, 0, "0.5")).toBeNull();
    const edited = factoryShare(moved, 0, "6")!;
    expect(factoryReplace(edited, 0, F125)!.queue![0]).toEqual({ model: F125, count: 6 });
    expect(factoryRemove(edited, 0)!.model).toBe(F125);
    expect(parseChain(serializeChain([], {}, {}, {}, [edited])).vehicles).toEqual([edited]);
  });

  it("смена плана доступна только при одной машине, старые веса не становятся количеством", () => {
    const shares = factoryMode(single, false);
    expect(shares.queue).toBeUndefined();
    expect(factoryMode(shares, true)).toEqual(single);
    const two = factoryAdd(single, F125)!;
    expect(factoryMode(two, false)).toBe(two);
    expect(switchVehicleMode(two, "year", 2).blocked).toBe(true);
    expect(mergeVehicleTargets([single, shares])).toEqual([single, shares]);
  });

  it("проверка каталога не удаляет отсутствующую модель, повреждённый цикл не обрезается", () => {
    const missing = factoryAdd(single, "unknown")!;
    expect(pruneUnknownVehicles([missing], id => id === F125)).toEqual({ list: [missing], unknown: [] });
    expect(parseVehicleTarget({ ...single, queue: Array(25).fill(single.queue![0]) })).toBeNull();
    expect(parseVehicleTarget({ ...single, queue: [{ model: F125, count: 0 }] })).toBeNull();
  });
});

describe("операции над рядом (ui/factory.ts)", () => {
  it("добавление: доли выравниваются, лимит 5, повтор нельзя", () => {
    let v = row({ models: [{ model: F125, weight: 70 }, { model: T813, weight: 30 }] });
    v = factoryAdd(v, "m3")!;
    expect(factoryModelsOf(v).map((m) => m.weight)).toEqual([1, 1, 1]);
    expect(factoryShares(v)).toEqual([33.4, 33.3, 33.3]);
    expect(factoryAdd(v, T813)).toBeNull();
    v = factoryAdd(factoryAdd(v, "m4")!, "m5")!;
    expect(factoryFull(v)).toBe(true);
    expect(factoryModelsOf(v)).toHaveLength(MAX_FACTORY_MODELS);
    expect(factoryAdd(v, "m6")).toBeNull();
  });

  it("первая модель — model строки; одна модель без models — ряд из одной с весом 1", () => {
    expect(factoryModelsOf(row())).toEqual([{ model: F125, weight: 1 }]);
    const v = factoryAdd(row(), T813)!;
    expect(v.model).toBe(F125);
    expect(v.models!.map((m) => m.model)).toEqual([F125, T813]);
  });

  it("ввод % у модели: остальные пересчитываются пропорционально", () => {
    const v = factoryAdd(factoryAdd(row(), T813)!, "m3")!;
    const w = factoryShare(v, 0, "50")!;
    expect(factoryShares(w)).toEqual([50, 25, 25]);
    expect(factoryShares(factoryShare(row({ models: [{ model: F125, weight: 1 }, { model: T813, weight: 1 }] }), 1, "30,5")!)).toEqual([69.5, 30.5]);
  });

  it("ввод %: нуль, пусто, не число, 100 и больше — недопустимо (null, строка не меняется)", () => {
    const v = factoryAdd(row(), T813)!;
    for (const bad of ["", "0", "-3", "abc", "100", "250", "  "]) expect(factoryShare(v, 0, bad), JSON.stringify(bad)).toBeNull();
  });

  it("замена: слот сохраняет долю; модель из другого слота — нельзя", () => {
    const v = row({ models: [{ model: F125, weight: 70 }, { model: T813, weight: 30 }] });
    const r = factoryReplace(v, 1, "m9")!;
    expect(r.models).toEqual([{ model: F125, weight: 70 }, { model: "m9", weight: 30 }]);
    expect(factoryReplace(v, 1, F125)).toBeNull();
    expect(factoryReplace(v, 1, T813)).toBe(v);
    expect(factoryReplace(v, 0, "m9")!.model).toBe("m9");
  });

  it("убрать: остальные сохраняют соотношение; последнюю нельзя", () => {
    const v = row({ models: [{ model: F125, weight: 2 }, { model: T813, weight: 1 }, { model: "m3", weight: 1 }] });
    const r = factoryRemove(v, 0)!;
    expect(r.model).toBe(T813);
    expect(factoryShares(r)).toEqual([50, 50]);
    expect(factoryRemove(row(), 0)).toBeNull();
  });
});

describe("загрузка сохранения: модель другого вида линии (S-91)", () => {
  const row = (...ids: string[]): VehicleTargetInput => ({ model: ids[0]!, amount: "2", period: "buildings", models: ids.map((model) => ({ model, weight: 1 })) });

  it("модель другого вида убирается из ряда, остальные сохраняют веса; id — в dropped", () => {
    const r = dropForeignKinds(row("vanilla:personal_f125", "vanilla:an12", "vanilla:open_t813_6x6tp"), catalog);
    expect(r.dropped).toEqual(["vanilla:an12"]);
    expect(factoryModelsOf(r.v).map((m) => m.model)).toEqual(["vanilla:personal_f125", "vanilla:open_t813_6x6tp"]);
  });

  it("вид ряда — по первой модели: от ряда остаётся одна модель первого вида, первая модель строки — она же", () => {
    const r = dropForeignKinds(row("vanilla:personal_f125", "vanilla:an12"), catalog);
    expect(r.v.model).toBe("vanilla:personal_f125");
    expect(r.v.models).toHaveLength(1);
  });

  it("одна модель, ряд одного вида, период и ряд без вида линии — без изменений (тот же объект)", () => {
    const one = row("vanilla:an12");
    expect(dropForeignKinds(one, catalog)).toEqual({ v: one, dropped: [] });
    const same = row("vanilla:personal_f125", "vanilla:open_t813_6x6tp");
    expect(dropForeignKinds(same, catalog).v).toBe(same);
    const month: VehicleTargetInput = { model: "vanilla:an12", amount: "1", period: "month" };
    expect(dropForeignKinds(month, catalog).v).toBe(month);
    const noKind = row("dlc3:h_ambulance", "nope");
    expect(dropForeignKinds(noKind, catalog).v).toBe(noKind);
  });
});

describe("переключение режима", () => {
  const pace = modelLinePace(catalog, F125, () => WORKERS)!;

  it("из «зданий» в период при нескольких моделях — заблокировано", () => {
    const v = factoryAdd(row(), T813)!;
    expect(switchVehicleMode(v, "month", pace)).toEqual({ v, blocked: true });
  });

  it("из «зданий» в период при одной модели: число пересчитывается в эквивалент, ряд исчезает", () => {
    const { v, blocked } = switchVehicleMode(row({ amount: "3", models: [{ model: F125, weight: 1 }] }), "month", pace);
    expect(blocked).toBe(false);
    expect((v as VehicleTargetInput).models).toBeUndefined();
    expect(Number(v.amount)).toBeCloseTo((3 * pace) / unitsPerDay(1, "month"), 5);
    const year = switchVehicleMode(row({ amount: "3" }), "year", pace).v;
    expect(Number(year.amount)).toBeCloseTo((3 * pace) / unitsPerDay(1, "year"), 3);
  });

  it("из периода в «зданий»: один слот, N = ⌈нужное число линий⌉ (не меньше 1)", () => {
    const need = 2.2 * pace; // шт/сут при 2,2 линии
    const amount = String(need / unitsPerDay(1, "month"));
    const { v } = switchVehicleMode({ model: F125, amount, period: "month" }, "buildings", pace);
    expect(v.period).toBe("buildings");
    expect(v.amount).toBe("3");
    expect((v as VehicleTargetInput).queue).toEqual([{ model: F125, count: 1 }]);
    expect(switchVehicleMode({ model: F125, amount: "0.0001", period: "year" }, "buildings", pace).v.amount).toBe("1");
    expect(switchVehicleMode({ model: F125, amount: "5", period: "year" }, "buildings", null).v.amount).toBe("1");
  });

  it("период → период: число не меняется; тот же режим — тот же объект", () => {
    const m = { model: F125, amount: "12", period: "month" as const };
    expect(switchVehicleMode(m, "year", pace).v).toEqual({ model: F125, amount: "12", period: "year" });
    expect(switchVehicleMode(m, "month", pace).v).toBe(m);
  });
});

describe("хранение и совместимость", () => {
  it("serializeVehicle: models пишется только в режиме «зданий»", () => {
    const models = [{ model: F125, weight: 70 }, { model: T813, weight: 30 }];
    expect(serializeVehicle(row({ models }))).toEqual({ model: F125, amount: "2", period: "buildings", models });
    expect(serializeVehicle({ model: F125, amount: "5", period: "month", models })).toEqual({ model: F125, amount: "5", period: "month" });
    expect(serializeVehicle(row())).toEqual({ model: F125, amount: "2", period: "buildings" });
  });

  it("старое сохранение (одна модель в режиме «зданий», без models) грузится как завод с одной моделью, доля 100 %", () => {
    const v = parseVehicleTarget({ model: F125, amount: "3", period: "buildings" })!;
    expect(v).toEqual({ model: F125, amount: "3", period: "buildings" });
    expect(factoryModelsOf(v)).toEqual([{ model: F125, weight: 1 }]);
    expect(factoryShares(v)).toEqual([100]);
    const same = factoryTargets(catalog, { lines: 3, workers: WORKERS, models: factoryModelsOf(v) })[0]!.unitsPerDay;
    expect(same).toBeCloseTo(3 * modelLinePace(catalog, F125, () => WORKERS)!, 12);
    const chain = parseChain(JSON.stringify({ targets: [], vehicles: [{ model: F125, amount: "3", period: "buildings" }] }));
    expect(chain.vehicles).toEqual([{ model: F125, amount: "3", period: "buildings" }]);
  });

  it("туда и обратно: ряд из трёх моделей через targets.v2", () => {
    const models = [{ model: F125, weight: 50 }, { model: T813, weight: 30 }, { model: "vanilla:x", weight: 20 }];
    const raw = serializeChain([], {}, {}, {}, [{ model: F125, amount: "2", period: "buildings", models }]);
    expect(parseChain(raw).vehicles).toEqual([{ model: F125, amount: "2", period: "buildings", models }]);
  });

  it("неверные записи ряда отбрасываются: нет id, вес ≤ 0 или не число, повтор, больше 5", () => {
    const v = parseVehicleTarget({
      model: "x", amount: "1", period: "buildings",
      models: [{ model: "", weight: 1 }, { model: "a", weight: 0 }, { model: "b", weight: "2" }, { model: "c", weight: 3 }, { model: "c", weight: 4 }, ...["d", "e", "f", "g", "h"].map((m) => ({ model: m, weight: 1 }))],
    })!;
    expect(v.models!.map((m) => m.model)).toEqual(["c", "d", "e", "f", "g"]);
    expect(v.model).toBe("c");
    // models в режиме периода игнорируется.
    expect(parseVehicleTarget({ model: "x", amount: "1", period: "month", models: [{ model: "a", weight: 1 }] })).toEqual({ model: "x", amount: "1", period: "month" });
  });

  it("слияние строк: завод с несколькими моделями ни во что не сливается", () => {
    const factory = row({ models: [{ model: F125, weight: 1 }, { model: T813, weight: 1 }] });
    const single = { model: F125, amount: "5", period: "month" as const };
    expect(mergeVehicleTargets([factory, single])).toHaveLength(2);
  });

  it("сверка с каталогом: неизвестные модели выпадают из ряда, строка остаётся, пока есть известные", () => {
    const v = row({ model: "gone", models: [{ model: "gone", weight: 1 }, { model: F125, weight: 3 }] });
    const r = pruneUnknownVehicles([v], (id) => id !== "gone");
    expect(r.unknown).toEqual(["gone"]);
    expect(r.list).toEqual([{ model: F125, amount: "2", period: "buildings", models: [{ model: F125, weight: 3 }] }]);
    const none = pruneUnknownVehicles([row({ model: "gone" })], (id) => id !== "gone");
    expect(none.list).toEqual([]);
    const same = [row()];
    expect(pruneUnknownVehicles(same, () => true).list).toBe(same);
  });

  it("сохранённая цепочка: завод сохраняется и сверяется (checkVehicles)", () => {
    const models = [{ model: F125, weight: 70 }, { model: "gone", weight: 30 }];
    const { state: st } = normalizeState({ targets: [], recipe: {}, exactLoadByResource: {}, modeByResource: {}, vehicleTargets: [{ model: F125, amount: "2", period: "buildings", models }] });
    expect(st.vehicleTargets[0]!.models).toEqual(models);
    const { state, warnings } = checkVehicles(catalog, st);
    expect(warnings).toContainEqual({ kind: "unknownVehicle", model: "gone" });
    expect(state.vehicleTargets[0]!.models).toEqual([{ model: F125, weight: 70 }]);
  });
});
