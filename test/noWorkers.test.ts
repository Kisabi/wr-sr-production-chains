// SPEC, «Формулы» → «Здания без рабочих»: $PRODUCTION — на здание в день.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildingFlows, calculateChain, defaultProducer, outputPerBuilding, producersOf, type Building, type GameData } from "../src/core";
import { toViewModel } from "../src/ui/viewModel";

const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;

/** Допуск ±1 %, как у замеров техники в карьерах. */
const within1pct = (actual: number, expected: number) => expect(Math.abs(actual - expected) / expected).toBeLessThanOrEqual(0.01);

describe("здания без рабочих", () => {
  it("нефтяная вышка, q 0.78 → 7 × 0.78 = 5.46 (в игре 5.47)", () => {
    const out = outputPerBuilding(data, "vanilla:oil_mine", "oil", { year: 1960, quality: 0.78 });
    expect(out).toBeCloseTo(5.46, 9);
    within1pct(out, 5.47);
  });

  it("малая скважина 70, q 0.95 → 70: качество и год не влияют", () => {
    for (const quality of [0.95, 0.3, 0]) {
      for (const year of [1930, 1960, 2053]) {
        expect(outputPerBuilding(data, "vanilla:water_well_small", "water", { year, quality })).toBe(70);
      }
    }
    expect(outputPerBuilding(data, "vanilla:water_to_water", "water", { year: 1960, quality: 0.5 })).toBe(150);
  });

  it("водозаборы с рабочими: $PRODUCTION — на здание (большая скважина 215 при 7 рабочих, замер)", () => {
    for (const quality of [1, 0.5]) {
      for (const year of [1930, 1960, 2053]) {
        expect(outputPerBuilding(data, "vanilla:water_well_big", "water", { year, quality })).toBe(215);
        expect(outputPerBuilding(data, "dlc3:water_well", "water", { year, quality })).toBe(240);
      }
    }
  });

  it("рабочие водозабора по-прежнему пьют воду и потребляют электричество", () => {
    const r = calculateChain(data, { targets: [{ resource: "water", perDay: 215 }], year: 1960, quality: 1, recipe: { water: "vanilla:water_well_big" }, imports: [], water: { treat: false, quality: 0.9 } });
    const row = r.buildings["vanilla:water_well_big"]!;
    expect(row.workers).toBe(row.count * 7);
    expect(row.waterPerDay).toBeCloseTo(row.count * 7 * 0.02, 9);
    expect(row.maxMW).toBeGreaterThan(row.processMW);
  });

  it("потребление без рабочих — тоже на здание в день", () => {
    const b: Building = {
      ...data.buildings["vanilla:oil_mine"]!,
      consumption: [{ resource: "eletric", perWorkerDay: 2 }],
    };
    expect(buildingFlows(b, { year: 1960, quality: 1 }).inputs.get("eletric")).toBe(2);
  });

  it("цепочка «фторид урана 10 т/день»: нефть и вода строятся, предупреждений zeroOutput нет", () => {
    const r = calculateChain(data, { targets: [{ resource: "uf6", perDay: 10 }], year: 1960, quality: 1, recipe: {}, imports: [] });
    expect(r.warnings.filter((w) => w.code === "zeroOutput")).toEqual([]);
    for (const res of ["oil", "water"]) {
      expect(r.nodes[res]).toMatchObject({ isImport: false, importPerDay: 0 });
      expect(r.imports.map((i) => i.resource)).not.toContain(res);
    }
    expect(r.buildings["vanilla:oil_mine"]?.count).toBeGreaterThan(0);
    expect(r.nodes.water!.producerId).toMatch(/^vanilla:water_well/);
    expect(r.buildings[r.nodes.water!.producerId!]?.count).toBeGreaterThan(0);
  });
});

describe("производитель по умолчанию пропускает здания с выпуском ≤ 0", () => {
  const all = producersOf(data, "water", { includeObsolete: true });

  it("без outputOf — как раньше; с outputOf — первое здание с выпуском > 0", () => {
    // Поверхностный водозабор (water_to_water) по умолчанию не выбирается, хотя по id он первый.
    expect(defaultProducer(all, "water")?.id).toBe("vanilla:water_well_big");
    const skipBig = (b: Building) => (b.id === "vanilla:water_well_big" ? 0 : 1);
    expect(defaultProducer(all, "water", skipBig)?.id).toBe("vanilla:water_well_small");
    // Выпуск > 0 только у поверхностного — он всё равно не берётся (выбор как при выпуске ≤ 0 у всех).
    const onlySurface = (b: Building) => (b.id === "vanilla:water_to_water" ? 1 : 0);
    expect(defaultProducer(all, "water", onlySurface)?.id).toBe("vanilla:water_well_big");
    const surface = all.find((b) => b.id === "vanilla:water_to_water")!;
    expect(defaultProducer([surface], "water")).toBeUndefined();
  });

  it("выпуск ≤ 0 у всех — выбор как раньше, при богатстве 0 предупреждает zeroExtraction", () => {
    expect(defaultProducer(all, "water", () => 0)?.id).toBe("vanilla:water_well_big");
    const r = calculateChain(data, { targets: [{ resource: "oil", perDay: 1 }], year: 1960, quality: 0, recipe: {}, imports: [] });
    expect(r.nodes.oil).toMatchObject({ producerId: null, isImport: true });
    expect(r.warnings.map((w) => w.code)).toContain("zeroExtraction");
  });

  it("q 0: шахта с нулевым выпуском пропускается, если есть другой производитель", () => {
    const base = data.buildings["vanilla:water_well_big"]!;
    const mine: Building = { ...base, id: "vanilla:a_mine", typeToken: "TYPE_MINE_COAL", production: [{ resource: "X", perWorkerDay: 1 }] };
    const plant: Building = { ...base, id: "vanilla:b_plant", kind: "factory", typeToken: "TYPE_FACTORY", production: [{ resource: "X", perWorkerDay: 1 }] };
    const g: GameData = { ...data, buildings: { [mine.id]: mine, [plant.id]: plant } };
    const run = (quality: number) => calculateChain(g, { targets: [{ resource: "X", perDay: 1 }], year: 1960, quality, recipe: {}, imports: [] });
    expect(run(1).nodes.X!.producerId).toBe(mine.id);
    const r = run(0);
    expect(r.nodes.X!.producerId).toBe(plant.id);
    expect(r.warnings).toEqual([]);
  });
});

describe("единица воды", () => {
  it("water в data.json — m3, в интерфейсе м³/сут.", () => {
    expect(data.resources.water?.unit).toBe("m3");
    const r = calculateChain(data, { targets: [{ resource: "uf6", perDay: 10 }], year: 1960, quality: 1, recipe: {}, imports: [] });
    const vm = toViewModel(r, data, "ru");
    expect(vm.surplus.find((s) => s.resource === "water")?.unit).toBe("м³/сут.");
    expect(vm.surplus.find((s) => s.resource === "oil")?.unit).toBe("т/день");
    expect(toViewModel(r, data, "en").surplus.find((s) => s.resource === "water")?.unit).toBe("m³/day");
  });
});
