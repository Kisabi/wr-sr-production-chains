// S-49, вариант (б): заданные шахты нескольких типов одного ресурса считаются вместе (журнал решений 2.5, план 2.5.0 §3.3).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculateChain, depositTypes, normalizeDeposits, outputPerBuilding, producersOf, selectedProducer, withoutDepositGroups, type ChainInput, type Deposits, type GameData } from "../src/core";
import { depositBreakdown, depositLines, withoutDepositResources } from "../src/ui/deposits";
import { toViewModel } from "../src/ui/viewModel";
import { buildingLevels } from "../src/ui/levels";
import { baselineInput } from "../src/ui/chainInput";
import { emptySettings } from "../src/ui/settings";

const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;

const COAL = "vanilla:coal_mine";
const ES = "dlc3:mine_coal";
const BIG = "vanilla:gravel_mine_big";
const SMALL = "vanilla:gravelmine";
const CAT = "vanilla:service_caterpilar_big";
const E10011 = "vanilla:service_exvacator_e10011";
const year = 1970;
const quality = 0.6;
const gravelMachines = { [BIG]: { vehicleId: E10011, count: 3, noWorkers: true }, [SMALL]: { vehicleId: E10011, count: 1, noWorkers: true } };

const both: Deposits = { [COAL]: { groups: [{ count: 2, quality: 1 }], rest: 0.5 }, [ES]: { groups: [{ count: 1, quality: 0.8 }] } };
const run = (resource: string, perDay: number, extra: Partial<ChainInput> = {}) =>
  calculateChain(data, { targets: [{ resource, perDay }], year, quality, recipe: {}, imports: [], producerMode: "fixed", ...extra });
const out = (id: string, q: number) => outputPerBuilding(data, id, "rawcoal", { year, quality: q });
const supply = 2 * out(COAL, 1) + out(ES, 0.8);

describe("уголь: vanilla + Early Start", () => {
  it("типы с залежами: оба, по id", () => {
    expect(depositTypes(producersOf(data, "rawcoal", { includeObsolete: true }), "rawcoal", normalizeDeposits(data, both)).map((b) => b.id).sort()).toEqual([COAL, ES].sort());
  });

  it("спрос меньше заданных: построены все заданные шахты обоих типов, дополнительных нет, излишек", () => {
    const r = run("rawcoal", supply / 2, { deposits: both });
    const n = r.nodes.rawcoal!;
    expect(n.built).toBe(3);
    expect(n.deposits!.groups.map((g) => g.buildingId).sort()).toEqual([COAL, ES].sort());
    expect(n.deposits!.extra.count).toBe(0);
    expect(r.buildings[COAL]!.count).toBe(2);
    expect(r.buildings[ES]!.count).toBe(1);
    expect(r.surplus.find((s) => s.resource === "rawcoal")!.perDay).toBeCloseTo(supply / 2, 6);
    // Выпуск делится по типам пропорционально выпуску на полной мощности.
    const made = (id: string) => r.buildings[id]!.produced.find((p) => p.resource === "rawcoal")!.perDay;
    expect(made(COAL) + made(ES)).toBeCloseTo(supply, 6);
    expect(made(COAL)).toBeCloseTo(2 * out(COAL, 1), 6);
  });

  it("спрос больше: дополнительные одного типа — по умолчанию (vanilla) с его «остальными»", () => {
    const r = run("rawcoal", supply + 2.5 * out(COAL, 0.5), { deposits: both });
    const n = r.nodes.rawcoal!;
    expect(n.producerId).toBe(COAL);
    expect(n.deposits!.extra).toMatchObject({ buildingId: COAL, count: 3, quality: 0.5 });
    expect(n.built).toBe(3 + 3);
    expect(r.buildings[COAL]!.count).toBe(2 + 3);
    expect(r.buildings[ES]!.count).toBe(1);
    expect(n.outPerBuilding).toBeCloseTo(out(COAL, 0.5), 9);
  });

  it("типы без «остальных»: дополнительные — vanilla с общим богатством", () => {
    const only: Deposits = { [ES]: both[ES]!, [COAL]: { groups: [{ count: 1, quality: 1 }] } };
    const r = run("rawcoal", 5000, { deposits: only });
    expect(r.nodes.rawcoal!.deposits!.extra.buildingId).toBe(COAL);
    expect(r.nodes.rawcoal!.deposits!.extra.quality).toBe(quality);
  });

  it("явный выбор типа в таблице — только этот тип, залежи другого не используются", () => {
    const es = run("rawcoal", 100, { deposits: both, recipe: { rawcoal: ES } });
    expect(es.nodes.rawcoal!.producerId).toBe(ES);
    expect(es.nodes.rawcoal!.deposits!.groups.map((g) => g.buildingId)).toEqual([ES]);
    expect(es.buildings[COAL]).toBeUndefined();
    const van = run("rawcoal", 100, { deposits: both, recipe: { rawcoal: COAL } });
    expect(van.nodes.rawcoal!.deposits!.groups.map((g) => g.buildingId)).toEqual([COAL]);
    expect(van.buildings[ES]).toBeUndefined();
    expect(selectedProducer(data, "rawcoal", { rawcoal: ES }, { year, quality, deposits: both })?.id).toBe(ES);
  });

  it("один тип с группами — он же дополнительный (как до S-49)", () => {
    const r = run("rawcoal", 5000, { deposits: { [ES]: both[ES]! } });
    expect(r.nodes.rawcoal!.producerId).toBe(ES);
    expect(r.nodes.rawcoal!.deposits!.extra.buildingId).toBe(ES);
    expect(selectedProducer(data, "rawcoal", {}, { year, quality, deposits: { [ES]: both[ES]! } })?.id).toBe(ES);
  });

  it("selectedProducer совпадает с расчётом при двух типах", () => {
    const sel = selectedProducer(data, "rawcoal", {}, { year, quality, deposits: normalizeDeposits(data, both) });
    expect(sel?.id).toBe(run("rawcoal", 100, { deposits: both }).nodes.rawcoal!.producerId);
  });

  it("«Без излишков»: заданные шахты не убираются, загрузка одна у обоих типов", () => {
    const r = run("rawcoal", supply / 2, { deposits: both, exactLoad: true });
    expect(r.nodes.rawcoal!.built).toBe(3);
    expect(r.nodes.rawcoal!.load).toBeCloseTo(0.5, 6);
    expect(r.buildings[COAL]!.load).toBeCloseTo(0.5, 6);
    expect(r.buildings[ES]!.load).toBeCloseTo(0.5, 6);
    const made = (id: string) => r.buildings[id]!.produced.find((p) => p.resource === "rawcoal")!.perDay;
    expect(made(COAL) + made(ES)).toBeCloseTo(supply / 2, 6);
  });

  it("«меньше всего работников» не пересматривает ресурс, где группы у любого типа", () => {
    const r = run("rawcoal", supply * 3, { deposits: both, producerMode: "minWorkers" });
    expect(r.autoProducers.rawcoal).toBeUndefined();
    expect(r.nodes.rawcoal!.deposits!.groups).toHaveLength(2);
  });

  it("цель «N зданий» (шаг 4): залежи всех типов ресурса не используются", () => {
    const used = withoutDepositGroups(data, normalizeDeposits(data, both), new Set(["rawcoal"]));
    expect(used).toEqual({ [COAL]: { groups: [], rest: 0.5 } });
    const r = run("rawcoal", 3 * out(COAL, 0.5), { deposits: used });
    expect(r.nodes.rawcoal!.built).toBe(3);
    expect(r.buildings[ES]).toBeUndefined();
  });

  it("выключенный DLC у типа с залежами: предупреждение для него", () => {
    const r = run("rawcoal", 100, { deposits: both, dlcs: [] });
    expect(r.warnings.filter((w) => w.code === "dlcRequired").map((w) => w.buildingId)).toContain(ES);
  });

  it("настройки (recipe по умолчанию) не мешают залежам: ресурс убирается из рецепта", () => {
    expect(withoutDepositResources(data, { rawcoal: ES, steel: "x" }, normalizeDeposits(data, both))).toEqual({ steel: "x" });
  });
});

describe("уголь: таблица", () => {
  const r = run("rawcoal", supply + 2.5 * out(COAL, 0.5), { deposits: both });
  const vm = toViewModel(r, data, "ru");

  it("у каждого типа своя строка с ресурсом и разбивкой только его шахт", () => {
    const row = (id: string) => vm.buildings.find((b) => b.id === id)!;
    expect(row(COAL).resource).toBe("rawcoal");
    expect(row(ES).resource).toBe("rawcoal");
    expect(row(COAL).deposits).toBe("2 × 100 % · +3 × 50 %");
    expect(row(ES).deposits).toBe("1 × 80 %");
    expect(row(COAL).output!.main[0]!.text).toContain("т");
  });

  it("разбивка и карточка по типу", () => {
    const nd = r.nodes.rawcoal!.deposits!;
    expect(depositBreakdown(nd, "ru")).toBe("2 × 100 % · 1 × 80 % · +3 × 50 %");
    expect(depositLines(nd, data, "rawcoal", "ru", ES)).toHaveLength(1);
    expect(depositLines(nd, data, "rawcoal", "ru", COAL)).toHaveLength(2);
  });

  it("типы узла на одном уровне иерархии", () => {
    const lv = buildingLevels(r, data);
    expect(lv[ES]!.level).toBe(lv[COAL]!.level);
  });
});

describe("«Не учтено» и закрепление производителей", () => {
  it("baselineInput не закрепляет узел с залежами: залежи другого типа остаются", () => {
    const state = { targets: [{ resource: "rawcoal", perDay: 100 }], year, quality, settings: emptySettings(), recipe: {}, deposits: normalizeDeposits(data, both) };
    const res = run("rawcoal", 100, { deposits: both });
    const base = baselineInput(state, res);
    expect(base.recipe.rawcoal).toBeUndefined();
  });
});

describe("гравий: два карьера с разной техникой", () => {
  const dep: Deposits = {
    [BIG]: { groups: [{ count: 1, quality: 0.8, machine: CAT }], rest: 0.5 },
    [SMALL]: { groups: [{ count: 2, quality: 0.6 }] },
  };
  const run2 = (perDay: number) => calculateChain(data, { targets: [{ resource: "rawgravel", perDay }], year, quality, recipe: {}, imports: [], machines: gravelMachines, deposits: dep, producerMode: "fixed" });
  const per = (id: string, q: number, m?: string) =>
    outputPerBuilding(data, id, "rawgravel", { year, quality: q, machines: m ? { ...gravelMachines, [id]: { vehicleId: m, count: gravelMachines[id as typeof BIG].count, noWorkers: true } } : gravelMachines });

  it("каждая залежь считается с техникой своего типа и своей машиной", () => {
    const r = run2(10);
    const n = r.nodes.rawgravel!;
    const g = n.deposits!.groups;
    expect(g.map((x) => x.buildingId)).toEqual(expect.arrayContaining([BIG, SMALL]));
    expect(g.find((x) => x.buildingId === BIG)!.outPerBuilding).toBeCloseTo(per(BIG, 0.8, CAT), 9);
    expect(g.find((x) => x.buildingId === BIG)!.machine).toBe(CAT);
    expect(g.find((x) => x.buildingId === SMALL)!.outPerBuilding).toBeCloseTo(per(SMALL, 0.6), 9);
    expect(r.buildings[BIG]!.count).toBe(1);
    expect(r.buildings[SMALL]!.count).toBe(2);
    // Машины: слоты каждого типа × его шахты.
    expect(n.deposits!.machines).toBe(1 * 3 + 2 * 1);
  });

  it("дополнительные — одного типа, с его «остальными» и техникой", () => {
    const big = 1000;
    const n = run2(big).nodes.rawgravel!;
    const type = n.producerId!;
    expect(n.deposits!.extra.buildingId).toBe(type);
    expect(n.deposits!.extra.count).toBeGreaterThan(0);
    if (type === BIG) expect(n.deposits!.extra.quality).toBe(0.5);
  });
});
