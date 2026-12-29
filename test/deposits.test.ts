// Богатство залежей по шахтам (SPEC, «v2 — Второй пятилетний план», этап 1).
import { sankeyModel } from "../src/ui/sankey";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  calculateChain,
  normalizeDeposits,
  outputPerBuilding,
  selectedProducer,
  usesDepositQuality,
  type ChainInput,
  type GameData,
} from "../src/core";

const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;

const BAUXITE = "vanilla:bauxite_mine";
const COAL = "vanilla:coal_mine";
const COAL_DLC = "dlc3:mine_coal";
const CAT330B = "vanilla:service_caterpilar_big"; // Э7.2, навык 37
const E10011 = "vanilla:service_exvacator_e10011";
const machines = { [BAUXITE]: { vehicleId: E10011, count: 3, noWorkers: true } };

function run(resource: string, perDay: number, extra: Partial<ChainInput> = {}) {
  return calculateChain(data, { targets: [{ resource, perDay }], year: 1960, quality: 0.6, recipe: {}, imports: [], machines, producerMode: "fixed", ...extra });
}
const out = (id: string, resource: string, quality: number, year = 1960, m = machines) => outputPerBuilding(data, id, resource, { year, quality, machines: m });

it("A3 — 840 т угля-сырца, возврат залежей после исключения сырья", () => {
  const deposits = { [COAL]: { groups: [{ count: 1, quality: 0.9 }], rest: 0 } };
  const calc = (excludeRaw: boolean) => run("coal", 300, { deposits, excludeRaw, recipe: { rawcoal: COAL } });
  const first = calc(false);
  expect(first.nodes.rawcoal?.demand).toBeCloseTo(840);
  expect(first.imports).toContainEqual({ resource: "rawcoal", reason: "deposits", perDay: expect.closeTo(8.4) });
  expect(calc(true).rawInputs).toContainEqual({ resource: "rawcoal", perDay: 840 });
  expect(calc(false)).toEqual(first);
  deposits[COAL].rest = 0.6;
  const more = calc(false);
  expect(more.nodes.rawcoal?.built).toBe(2);
  expect(more.imports.some(i => i.resource === "rawcoal")).toBe(false);
  expect(more.surplus.find(s => s.resource === "rawcoal")?.perDay).toBeCloseTo(546);
});

describe("какие здания участвуют", () => {
  it("шахты, карьеры, лесопункты и нефтяная вышка — да; водозаборы — нет", () => {
    for (const id of [BAUXITE, COAL, "vanilla:oil_mine", "vanilla:woodcutting_post"]) expect(usesDepositQuality(data.buildings[id]!), id).toBe(true);
    for (const id of ["vanilla:water_well_big", "vanilla:water_well_small", "vanilla:water_to_water", "dlc3:water_well"]) expect(usesDepositQuality(data.buildings[id]!), id).toBe(false);
    expect(usesDepositQuality(data.buildings["vanilla:steel_mill"]!)).toBe(false);
  });

  it("normalizeDeposits: водозабор, неизвестное здание, мусорные группы отбрасываются; богатство ограничивается 0–1", () => {
    const n = normalizeDeposits(data, {
      "vanilla:water_well_big": { groups: [{ count: 1, quality: 0.5 }] },
      "x:unknown": { groups: [{ count: 1, quality: 0.5 }] },
      [BAUXITE]: { groups: [{ count: 2, quality: 1.5 }, { count: 1.5, quality: 0.5 }, { count: 0, quality: 0.5 }, { count: 1, quality: NaN }], rest: -1 },
      [COAL]: { groups: [{ count: 0, quality: 0.5 }] },
    });
    expect(n).toEqual({ [BAUXITE]: { groups: [{ count: 2, quality: 1 }], rest: 0 } });
  });

  it("водозабор с залежами считается как без них", () => {
    const deposits = { "vanilla:water_well_big": { groups: [{ count: 3, quality: 0.1 }], rest: 0.1 } };
    const a = run("water", 500, { recipe: { water: "vanilla:water_well_big" } });
    const b = run("water", 500, { recipe: { water: "vanilla:water_well_big" }, deposits });
    expect(b).toEqual(a);
    expect(b.nodes.water!.deposits).toBeUndefined();
  });
});

describe("заданные шахты построены, недостающее — остальными, лишнее — в излишки", () => {
  const deposits = { [BAUXITE]: { groups: [{ count: 2, quality: 0.8 }, { count: 1, quality: 0.4 }] } };
  const o8 = out(BAUXITE, "rawbauxite", 0.8);
  const o4 = out(BAUXITE, "rawbauxite", 0.4);
  const o6 = out(BAUXITE, "rawbauxite", 0.6);
  const supply = 2 * o8 + o4;

  it("спрос больше выпуска залежей: дополнительные шахты с общим богатством, округление вверх", () => {
    const r = run("rawbauxite", supply + 1.5 * o6, { deposits });
    const node = r.nodes.rawbauxite!;
    expect(node.producerId).toBe(BAUXITE);
    expect(node.built).toBe(5);
    expect(node.n).toBeCloseTo(4.5, 9);
    expect(node.outPerBuilding).toBeCloseTo(o6, 9);
    expect(node.deposits).toMatchObject({
      groups: [{ count: 2, quality: 0.8 }, { count: 1, quality: 0.4 }],
      extra: { count: 2, quality: 0.6 },
    });
    expect(node.deposits!.groups[0]!.outPerBuilding).toBeCloseTo(o8, 9);
    expect(node.deposits!.extra.n).toBeCloseTo(1.5, 9);
    expect(node.deposits!.capacity).toBeCloseTo(supply + 2 * o6, 9);
    expect(r.buildings[BAUXITE]!.count).toBe(5);
    expect(r.buildings[BAUXITE]!.produced[0]!.perDay).toBeCloseTo(supply + 2 * o6, 9);
    expect(r.surplus.find((s) => s.resource === "rawbauxite")!.perDay).toBeCloseTo(0.5 * o6, 9);
  });

  it("с rest дополнительные шахты — с rest", () => {
    const o3 = out(BAUXITE, "rawbauxite", 0.3);
    const r = run("rawbauxite", supply + 2.2 * o3, { deposits: { [BAUXITE]: { ...deposits[BAUXITE], rest: 0.3 } } });
    expect(r.nodes.rawbauxite!.deposits!.extra).toMatchObject({ count: 3, quality: 0.3 });
    expect(r.nodes.rawbauxite!.built).toBe(6);
    expect(r.surplus.find((s) => s.resource === "rawbauxite")!.perDay).toBeCloseTo(0.8 * o3, 9);
  });

  it("спрос меньше выпуска залежей: дополнительных нет, излишек = выпуск − спрос", () => {
    const r = run("rawbauxite", 10, { deposits });
    const node = r.nodes.rawbauxite!;
    expect(node.built).toBe(3);
    expect(node.deposits!.extra.count).toBe(0);
    expect(node.load).toBeCloseTo(10 / supply, 9);
    expect(r.buildings[BAUXITE]!.load).toBeCloseTo(10 / supply, 9);
    expect(r.surplus.find((s) => s.resource === "rawbauxite")!.perDay).toBeCloseTo(supply - 10, 9);
  });

  it("работники, вода и электричество — по всем шахтам", () => {
    const withWorkers = { [BAUXITE]: { vehicleId: E10011, count: 3, noWorkers: false } };
    const r = run("rawbauxite", 10, { deposits, machines: withWorkers });
    const plain = run("rawbauxite", 3 * out(BAUXITE, "rawbauxite", 0.6, 1960, withWorkers) - 1, { machines: withWorkers });
    expect(plain.buildings[BAUXITE]!.count).toBe(3);
    const b = r.buildings[BAUXITE]!;
    const p = plain.buildings[BAUXITE]!;
    expect(b.workers).toBe(3 * 45);
    for (const k of ["workers", "waterPerDay", "sewagePerDay", "maxMW", "processMW"] as const) expect(b[k], k).toBeCloseTo(p[k], 9);
  });

  it("S-128 — «Без излишков» не останавливает машины заданных шахт", () => {
    const r = run("rawbauxite", 10, { deposits, exactLoad: true });
    const node = r.nodes.rawbauxite!;
    expect(node.built).toBe(3);
    expect(node.load).toBeCloseTo(10 / supply, 9);
    expect(r.buildings[BAUXITE]!.produced[0]!.perDay).toBeCloseTo(supply, 9);
    expect(r.surplus.find((s) => s.resource === "rawbauxite")?.perDay).toBeCloseTo(supply - 10, 9);
    expect(r.staffing.chain.required.total).toBe(0);
  });

  it("остальные шахты без выпуска (богатство 0): недостающее ввозится с предупреждением", () => {
    const r = run("rawbauxite", supply + 5, { deposits: { [BAUXITE]: { ...deposits[BAUXITE], rest: 0 } } });
    expect(r.nodes.rawbauxite).toMatchObject({ producerId: BAUXITE, built: 3 });
    const m = sankeyModel(r, data, { showWater: true });
    const toGoal = m.links.filter(l => l.target === "tgt:rawbauxite");
    expect(toGoal.find(l => l.source === "imp:rawbauxite")?.perDay).toBeCloseTo(5, 9);
    expect(toGoal.find(l => l.source === "b:" + BAUXITE)?.perDay).toBeCloseTo(supply, 9);
    expect(r.imports.find((i) => i.resource === "rawbauxite")!.perDay).toBeCloseTo(5, 9);
    expect(r.warnings.map((w) => w.code)).toContain("depositShortfall");
    expect(r.surplus.find((s) => s.resource === "rawbauxite")).toBeUndefined();
  });

  it("исключённое сырьё (excludeRaw) шахты не строит и с залежами", () => {
    const r = run("aluminium", 5, { deposits, excludeRaw: true });
    expect(r.buildings[BAUXITE]).toBeUndefined();
    expect(r.rawInputs.some((x) => x.resource === "rawbauxite")).toBe(true);
  });
});

describe("только rest — прежний расчёт с quality = rest", () => {
  it("бокситы и уголь", () => {
    for (const [resource, id, perDay] of [["rawbauxite", BAUXITE, 100], ["rawcoal", COAL, 3000]] as const) {
      const a = run(resource, perDay, { quality: 0.3, recipe: { [resource]: id } });
      const b = run(resource, perDay, { quality: 0.6, recipe: { [resource]: id }, deposits: { [id]: { groups: [], rest: 0.3 } } });
      expect(b.buildings).toEqual(a.buildings);
      expect(b.totals).toEqual(a.totals);
      expect(b.surplus).toEqual(a.surplus);
      const { deposits: d, ...node } = b.nodes[resource]!;
      expect(node).toEqual(a.nodes[resource]);
      expect(d).toMatchObject({ groups: [], extra: { count: a.nodes[resource]!.built, quality: 0.3 } });
    }
  });
});

describe("карьер с техникой (эталон «Бокситы, 3 × Э7.2, 40 %»)", () => {
  it("группа 1 × 40 % при общем 60 % даёт тот же выпуск, что расчёт с качеством 40 %", () => {
    const m = { [BAUXITE]: { vehicleId: CAT330B, count: 3, noWorkers: false } };
    const ref = calculateChain(data, { targets: [{ resource: "rawbauxite", perDay: 1 }], year: 2053, quality: 0.4, recipe: {}, imports: [], machines: m });
    const r = calculateChain(data, {
      targets: [{ resource: "rawbauxite", perDay: 1 }], year: 2053, quality: 0.6, recipe: {}, imports: [], machines: m,
      deposits: { [BAUXITE]: { groups: [{ count: 1, quality: 0.4 }] } },
    });
    const g = r.nodes.rawbauxite!.deposits!.groups[0]!;
    expect(g.outPerBuilding).toBeCloseTo(ref.nodes.rawbauxite!.outPerBuilding, 9);
    // (45 рабочих + 111 навыка) × 0.5 × 0.4; вклад машин 22.20 (в игре 22.39), как в test/machines.test.ts.
    expect(g.outPerBuilding).toBeCloseTo((45 + 111) * 0.5 * 0.4, 6);
    expect(r.nodes.rawbauxite!.built).toBe(1);
  });
});

describe("выбор производителя", () => {
  const dlcDeposits = { [COAL_DLC]: { groups: [{ count: 2, quality: 0.9 }] } };

  it("заданные группы делают тип производителем своего ресурса (fixed и minWorkers)", () => {
    expect(run("rawcoal", 100).nodes.rawcoal!.producerId).toBe(COAL);
    expect(run("rawcoal", 100, { deposits: dlcDeposits }).nodes.rawcoal!.producerId).toBe(COAL_DLC);
    // minWorkers: rawcoal — шахта, автовыбор берёт умолчание (vanilla), а не «меньше работников» (dlc3 100 против 220).
    expect(run("rawcoal", 100, { producerMode: "minWorkers" }).nodes.rawcoal!.producerId).toBe(COAL);
    const r = run("rawcoal", 100, { producerMode: "minWorkers", deposits: { [COAL]: { groups: [{ count: 1, quality: 0.5 }] } } });
    expect(r.nodes.rawcoal!.producerId).toBe(COAL);
    expect(r.autoProducers.rawcoal).toBeUndefined();
    expect(selectedProducer(data, "rawcoal", {}, { year: 1960, quality: 0.6, deposits: dlcDeposits })?.id).toBe(COAL_DLC);
  });

  it("явный выбор другого производителя отключает залежи", () => {
    const r = run("rawcoal", 100, { deposits: dlcDeposits, recipe: { rawcoal: COAL } });
    expect(r.nodes.rawcoal!.producerId).toBe(COAL);
    expect(r.nodes.rawcoal!.deposits).toBeUndefined();
    expect(r.buildings[COAL_DLC]).toBeUndefined();
    expect(selectedProducer(data, "rawcoal", { rawcoal: COAL }, { year: 1960, quality: 0.6, deposits: dlcDeposits })?.id).toBe(COAL);
  });

  it("только rest тип производителем не делает", () => {
    expect(run("rawcoal", 100, { deposits: { [COAL_DLC]: { groups: [], rest: 0.9 } } }).nodes.rawcoal!.producerId).toBe(COAL);
  });

  it("minWorkers учитывает rest", () => {
    const demand = out(COAL_DLC, "rawcoal", 0.6);
    // Правило шахт: умолчание (vanilla) — и без rest, и с rest; в кандидатах dlc3 считается с rest.
    expect(run("rawcoal", demand, { producerMode: "minWorkers" }).nodes.rawcoal!.producerId).toBe(COAL);
    // rest 10 %: dlc3 нужно 6 шахт × 100 = 600 работников.
    const r = run("rawcoal", demand, { producerMode: "minWorkers", deposits: { [COAL_DLC]: { groups: [], rest: 0.1 } } });
    expect(r.nodes.rawcoal!.producerId).toBe(COAL);
    expect(r.autoProducers.rawcoal!.candidates.find((c) => c.buildingId === COAL_DLC)!.buildings).toBe(6);
  });

  it("fixed: тип с rest 0 пропускается как здание с выпуском ≤ 0", () => {
    const r = run("rawcoal", 100, { deposits: { [COAL]: { groups: [], rest: 0 } } });
    expect(r.nodes.rawcoal!.producerId).toBe(COAL_DLC);
  });
});
