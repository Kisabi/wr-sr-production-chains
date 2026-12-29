// Опции расчёта: карьеры без рабочих, исключение сырья, работа без излишков (SPEC, «Опции расчёта»).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculateChain, outputPerBuilding, type Building, type ChainInput, type GameData } from "../src/core";

const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;

const BIG = "vanilla:gravel_mine_big";
const BAUXITE = "vanilla:bauxite_mine";
const E10011 = "vanilla:service_exvacator_e10011"; // навык 33

const within1pct = (actual: number, expected: number) => expect(Math.abs(actual - expected) / expected).toBeLessThanOrEqual(0.01);

function run(resource: string, perDay: number, extra: Partial<ChainInput> = {}, g: GameData = data) {
  return calculateChain(g, { targets: [{ resource, perDay }], year: 1960, quality: 1, recipe: {}, imports: [], ...extra });
}

describe("карьеры без рабочих (machines[id].noWorkers)", () => {
  it("большой карьер, q 0.98, 3 × Э-10011Д без рабочих → 339.57 (в игре 341.06)", () => {
    const machines = { [BIG]: { vehicleId: E10011, count: 3, noWorkers: true } };
    const out = outputPerBuilding(data, BIG, "rawgravel", { year: 2053, quality: 0.98, machines });
    expect(out).toBeCloseTo(3 * 33 * 3.5 * 0.98, 6);
    expect(out).toBeCloseTo(339.57, 2);
    within1pct(out, 341.06);
  });

  it("по умолчанию — без рабочих", () => {
    expect(outputPerBuilding(data, BIG, "rawgravel", { year: 2053, quality: 0.98 })).toBeCloseTo(339.57, 2);
    const r = run("rawgravel", 100, { recipe: { rawgravel: BIG } });
    expect(r.machines[BIG]).toMatchObject({ vehicleId: E10011, count: 3, noWorkers: true });
  });

  it("рабочие, базовая мощность, вода рабочим и стоки = 0", () => {
    // У бокситов нет $WATERSEWAGE_DISABLE: с рабочими есть и вода, и стоки.
    const withWorkers = run("rawbauxite", 10, { recipe: { rawbauxite: BAUXITE }, machines: { [BAUXITE]: { vehicleId: E10011, count: 3, noWorkers: false } } });
    const b1 = withWorkers.buildings[BAUXITE]!;
    expect(b1.workers).toBe(45);
    expect(b1.waterPerDay).toBeCloseTo(0.9, 9);
    expect(b1.sewagePerDay).toBeGreaterThan(0);
    expect(b1.maxMW).toBeGreaterThan(b1.processMW);

    const r = run("rawbauxite", 10, { recipe: { rawbauxite: BAUXITE }, machines: { [BAUXITE]: { vehicleId: E10011, count: 3, noWorkers: true } } });
    const b = r.buildings[BAUXITE]!;
    expect(r.nodes.rawbauxite!.outPerBuilding).toBeCloseTo(99 * 0.5, 9);
    expect(b).toMatchObject({ workers: 0, waterPerDay: 0, sewagePerDay: 0, sewagePollution: null });
    expect(b.maxMW).toBe(b.processMW);
    expect(r.totals.workers).toBe(0);
  });

  it("без рабочих и без машин → выпуск 0, предупреждение zeroOutput", () => {
    const r = run("rawgravel", 100, { recipe: { rawgravel: BIG }, machines: { [BIG]: { vehicleId: E10011, count: 0, noWorkers: true } } });
    expect(r.nodes.rawgravel).toMatchObject({ producerId: null, isImport: true });
    expect(r.warnings.map((w) => w.code)).toContain("zeroOutput");
  });

  it("на здания без vehicles.miningSkill не влияет", () => {
    const coal = run("rawcoal", 100, { machines: { "vanilla:coal_mine": { vehicleId: E10011, count: 3, noWorkers: true } } });
    expect(coal.buildings["vanilla:coal_mine"]!.workers).toBeGreaterThan(0);
    expect(coal.machines).toEqual({});
  });
});

describe("исключить сырьё (excludeRaw)", () => {
  it("сталь: шахт нет, руда и уголь — в rawInputs, не в imports", () => {
    const plain = run("steel", 10);
    const r = run("steel", 10, { excludeRaw: true });
    for (const id of Object.keys(r.buildings)) expect(data.buildings[id]!.kind).not.toBe("mine");
    expect(Object.keys(plain.buildings).some((id) => data.buildings[id]!.kind === "mine")).toBe(true);
    expect(r.rawInputs.map((x) => x.resource).sort()).toEqual(["rawcoal", "rawiron"]);
    expect(r.rawInputs.find((x) => x.resource === "rawiron")!.perDay).toBeCloseTo(plain.nodes.rawiron!.demand, 9);
    expect(r.imports).toEqual([]);
    expect(r.nodes.rawiron).toMatchObject({ isRaw: true, isImport: false, producerId: null, built: 0, importPerDay: 0 });
    expect(r.surplus.map((s) => s.resource)).not.toContain("rawiron");
    expect(r.trees[0]!.inputs.flatMap((t) => t.inputs).every((t) => t.isRaw)).toBe(true);
    // Без опции — как раньше.
    expect(plain.rawInputs).toEqual([]);
  });

  it("цель «уголь» (сырьё) — шахты строятся", () => {
    const r = run("rawcoal", 100, { excludeRaw: true });
    expect(r.nodes.rawcoal).toMatchObject({ isRaw: false, producerId: "vanilla:coal_mine" });
    expect(r.buildings["vanilla:coal_mine"]!.count).toBeGreaterThan(0);
    expect(r.rawInputs).toEqual([]);
  });

  it("очистные строятся, их вход water — в rawInputs", () => {
    const r = run("steel", 10, { excludeRaw: true, water: { treat: true, quality: 0.9 } });
    const plant = r.nodes.drinking_water!;
    expect(plant.isRaw).toBe(false);
    expect(plant.producerId).not.toBeNull();
    expect(r.nodes.water!.isRaw).toBe(true);
    // water в rawInputs = вход очистных (n × F = спрос на drinking_water) + техническая вода заводов.
    const raw = r.rawInputs.find((x) => x.resource === "water")!.perDay;
    expect(plant.inputs.find((e) => e.resource === "water")!.perDay).toBeCloseTo(plant.demand, 6);
    expect(raw).toBeCloseTo(r.nodes.water!.demand, 9);
    expect(raw).toBeGreaterThan(plant.demand);
  });
});

// Синтетика: 10 рабочих, без годовых токенов. A: 1 т/здание + побочный S 0.5, ест 2 B; B — шахта 4 т.
function building(id: string, kind: Building["kind"], out: Record<string, number>, inp: Record<string, number> = {}): Building {
  return {
    id, source: { kind: "vanilla", path: id }, kind, typeToken: kind === "mine" ? "TYPE_MINE_TEST" : "TYPE_FACTORY", obsolete: false, names: {}, workers: 10,
    production: Object.entries(out).map(([resource, v]) => ({ resource, perWorkerDay: v / 10 })),
    consumption: Object.entries(inp).map(([resource, v]) => ({ resource, perWorkerDay: v / 10 })),
    electricity: { processMW: 1, workerFactors: { living: 1 }, totalAccuracy: "exact" },
  };
}
const SYN: GameData = {
  schemaVersion: 1, generatedAt: "2026-01-01", resources: {},
  buildings: { "vanilla:a": building("vanilla:a", "factory", { A: 1, S: 0.5 }, { B: 2 }), "vanilla:b": building("vanilla:b", "mine", { B: 4 }) },
};

describe("без излишков (exactLoad)", () => {
  it("синтетика: A 1.5 → 2 здания, load 0.75; входы, процесс и побочный выход × load; рабочие по плану", () => {
    const plain = run("A", 1.5, {}, SYN);
    expect(plain.nodes.A).toMatchObject({ built: 2, load: 0.75 });
    expect(plain.nodes.A!.inputs[0]!.perDay).toBe(4);
    expect(plain.surplus).toEqual([{ resource: "A", perDay: 0.5 }, { resource: "S", perDay: 1 }]);
    expect(plain.buildings["vanilla:a"]).toMatchObject({ processMW: 2, load: 0.75, produced: [{ resource: "A", perDay: 2 }, { resource: "S", perDay: 1 }] });

    const r = run("A", 1.5, { exactLoad: true }, SYN);
    expect(r.nodes.A).toMatchObject({ built: 2, load: 0.75 });
    expect(r.nodes.A!.inputs[0]!.perDay).toBeCloseTo(3, 12);
    expect(r.surplus).toEqual([{ resource: "S", perDay: 0.75 }]);
    const a = r.buildings["vanilla:a"]!;
    expect(a).toMatchObject({ count: 2, workers: 15, processMW: 1.5, load: 0.75, demand: [{ resource: "A", perDay: 1.5 }] });
    expect(a.produced).toEqual([{ resource: "A", perDay: 1.5 }, { resource: "S", perDay: 0.75 }]);
    expect(a.maxMW).toBeCloseTo(1.5 + 15 * 0.0005, 12);
    expect(a.waterPerDay).toBeCloseTo(15 * 0.02, 12);
    // Шахта B: спрос 3 из 4 — одно здание, load 0.75.
    expect(r.buildings["vanilla:b"]).toMatchObject({ count: 1, load: 0.75, produced: [{ resource: "B", perDay: 3 }] });
  });

  it("сталь ниже мощности двух заводов: load < 1, руды — доля, излишка стали нет", () => {
    const outSteel = run("steel", 1).nodes.steel!.outPerBuilding;
    const target = outSteel * 1.5; // два завода, загрузка 0.75
    const plain = run("steel", target);
    const r = run("steel", target, { exactLoad: true });
    const steel = r.nodes.steel!;
    expect(steel.built).toBe(2);
    expect(steel.load).toBeCloseTo(0.75, 9);
    expect(r.buildings[steel.producerId!]!.load).toBeCloseTo(0.75, 9);
    expect(r.surplus.map((s) => s.resource)).not.toContain("steel");
    expect(plain.surplus.find((s) => s.resource === "steel")!.perDay).toBeCloseTo(outSteel * 0.5, 9);
    // Вход железа у завода — доля 0.75 от полной мощности.
    const iron = (x: typeof r) => x.nodes.steel!.inputs.find((e) => e.resource === "iron")!.perDay;
    expect(iron(r)).toBeCloseTo(iron(plain) * 0.75, 9);
    // Руды нужно меньше; рабочие сталелитейных — от загрузки.
    expect(r.nodes.rawiron!.demand).toBeLessThan(plain.nodes.rawiron!.demand);
    expect(r.buildings[steel.producerId!]!.workers).toBe(plain.buildings[steel.producerId!]!.workers * 0.75);
    expect(r.buildings[steel.producerId!]!.produced.find((p) => p.resource === "steel")!.perDay).toBeCloseTo(target, 9);
  });

  it("без exactLoad всё как раньше: load считается, на потоки не влияет", () => {
    const r = run("steel", 10);
    expect(r.nodes.steel!.load).toBeCloseTo(10 / r.nodes.steel!.outPerBuilding, 9);
    expect(r.nodes.steel!.inputs.find((e) => e.resource === "iron")!.perDay).toBeCloseTo(r.nodes.iron!.demand, 9);
  });
});

describe("загрузка здания, покрывающего несколько узлов (S-16)", () => {
  // Завод P: A 1 т/здание (первая строка), B 2 т/здание; оба ресурса закреплены за ним.
  const G: GameData = { schemaVersion: 1, generatedAt: "2026-01-01", resources: {}, buildings: { "vanilla:p": building("vanilla:p", "factory", { A: 1, B: 2 }) } };

  it("load = max по узлам D_r / (⌈n⌉ × out_r), ⌈n⌉ — все здания этого id", () => {
    // A 1.5 → 2 здания, B 0.5 → 1 здание; всего 3. A: 1.5 / 3 = 0.5, B: 0.5 / 6 ≈ 0.083 → 0.5 (по спросу было бы 0.625).
    const r = calculateChain(G, { targets: [{ resource: "A", perDay: 1.5 }, { resource: "B", perDay: 0.5 }], year: 1960, quality: 1, recipe: { A: "vanilla:p", B: "vanilla:p" }, imports: [] });
    const p = r.buildings["vanilla:p"]!;
    expect(p.count).toBe(3);
    expect(p.load).toBeCloseTo(0.5, 12);
    expect([...p.demand].sort((a, b) => a.resource.localeCompare(b.resource))).toEqual([{ resource: "A", perDay: 1.5 }, { resource: "B", perDay: 0.5 }]);
  });

  it("один узел — как nodes[r].load", () => {
    const r = calculateChain(G, { targets: [{ resource: "A", perDay: 1.5 }], year: 1960, quality: 1, recipe: {}, imports: [] });
    expect(r.buildings["vanilla:p"]!.load).toBeCloseTo(r.nodes.A!.load, 12);
  });
});

describe("без излишков для отдельного ресурса (exactLoadOverrides)", () => {
  // Сталь 1 т/здание, ест 2 руды; руда — шахта 4 т. Цель 1.5 стали: 2 завода (load 0.75), руды 3 из 4.
  const G: GameData = {
    schemaVersion: 1, generatedAt: "2026-01-01", resources: {},
    buildings: { "vanilla:steel": building("vanilla:steel", "factory", { steel: 1 }, { ore: 2 }), "vanilla:ore": building("vanilla:ore", "mine", { ore: 4 }) },
  };

  it("сталь по потребности, руда полностью → излишек только у руды", () => {
    const cases: Partial<ChainInput>[] = [{ exactLoadOverrides: { steel: true } }, { exactLoad: true, exactLoadOverrides: { ore: false } }];
    for (const extra of cases) {
      const r = run("steel", 1.5, extra, G);
      expect(r.nodes.steel).toMatchObject({ exactLoad: true, built: 2 });
      expect(r.nodes.ore).toMatchObject({ exactLoad: false, built: 1 });
      expect(r.nodes.steel!.inputs[0]!.perDay).toBeCloseTo(3, 12);
      expect(r.surplus).toEqual([{ resource: "ore", perDay: 1 }]);
      expect(r.buildings["vanilla:ore"]!.produced).toEqual([{ resource: "ore", perDay: 4 }]);
    }
  });

  it("переопределение сильнее общего переключателя в обе стороны; без записи — общее", () => {
    expect(run("steel", 1.5, { exactLoad: true }, G).surplus).toEqual([]);
    const r = run("steel", 1.5, { exactLoad: true, exactLoadOverrides: { steel: false, ore: false } }, G);
    // Сталь полностью: 2 завода дают 2, едят 4 руды — ровно одна шахта, излишек только у стали.
    expect(r.surplus).toEqual([{ resource: "steel", perDay: 0.5 }]);
    expect(r.nodes.steel!.inputs[0]!.perDay).toBe(4);
  });
});

