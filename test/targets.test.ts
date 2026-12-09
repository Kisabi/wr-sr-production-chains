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

  it("испорченный ключ → цель по умолчанию (старое сохранение не используется)", () => {
    for (const raw of ["{oops", "42", "null", '{"targets":5}', '{"targets":[]}', '{"targets":[{"resource":1}]}']) {
      expect(parseTargets(raw, { resource: "steel" }), raw).toEqual([defaultTarget()]);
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

  it("испорченный v2 → цель по умолчанию, переопределений нет", () => {
    for (const raw of ["{oops", "42", "null", '{"recipe":{"a":"b"}}', '{"targets":[T],"recipe":[]}']) {
      expect(parseChain(raw, v1).targets, raw).toEqual([defaultTarget()]);
    }
    expect(parseChain('{"targets":[{"resource":"steel"}],"recipe":["x"]}').recipe).toEqual({});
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
