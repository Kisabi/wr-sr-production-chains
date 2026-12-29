// «Исключить потребление ресурсов очистки» (S-35) и очищенная вода (SPEC, «Вода — два ресурса»).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildingFlows,
  calculateChain,
  CHEMICALS,
  DRINKING_WATER,
  isWaterTreatment,
  type Building,
  type ChainInput,
  type GameData,
} from "../src/core";
import { DEFAULT_EXCLUDE_TREATMENT_CHEMICALS, parseSaved } from "../src/ui/storage";
import { sankeyModel } from "../src/ui/sankey";
import { toViewModel } from "../src/ui/viewModel";

const real = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;

type Spec = { kind?: Building["kind"]; workers: number; out: Record<string, number>; in?: Record<string, number>; water?: Building["water"] };
function game(specs: Record<string, Spec>): GameData {
  const buildings: Record<string, Building> = {};
  for (const [id, s] of Object.entries(specs)) {
    buildings[id] = {
      id,
      source: { kind: "vanilla", path: id },
      kind: s.kind ?? "factory",
      typeToken: s.kind === "mine" ? "TYPE_MINE_WATER" : s.kind === "waterTreatment" ? "TYPE_WATER_TREATMENT" : "TYPE_FACTORY",
      obsolete: false,
      names: {},
      workers: s.workers,
      production: Object.entries(s.out).map(([resource, perWorkerDay]) => ({ resource, perWorkerDay })),
      consumption: Object.entries(s.in ?? {}).map(([resource, perWorkerDay]) => ({ resource, perWorkerDay })),
      electricity: { processMW: 0, workerFactors: { living: 1 }, totalAccuracy: "exact" },
      ...(s.water ? { water: s.water } : {}),
    };
  }
  return { schemaVersion: 1, generatedAt: "2026-01-01", resources: {}, buildings };
}

// A: 100 раб. × 0,1 воды (требование 0,95); скважина; станция 10 раб. × 1 м³ очистки + 0,01 химикатов.
const SYN = game({
  "vanilla:a": { workers: 100, out: { A: 0.01 }, in: { water: 0.1 }, water: { requiredQuality: 0.95 } },
  "vanilla:well": { kind: "mine", workers: 10, out: { water: 100 } },
  "vanilla:wt": { kind: "waterTreatment", workers: 10, out: { water: 1 }, in: { usagewater: 0.1, chemicals: 0.01 }, water: { outMaxQuality: 0.99 } },
});
// То же + химзавод (5 раб., пьют воду): учтённые химикаты тянут его в цепочку.
const SYN_CHEM = game({
  "vanilla:a": { workers: 100, out: { A: 0.01 }, in: { water: 0.1 }, water: { requiredQuality: 0.95 } },
  "vanilla:well": { kind: "mine", workers: 10, out: { water: 100 } },
  "vanilla:wt": { kind: "waterTreatment", workers: 10, out: { water: 1 }, in: { usagewater: 0.1, chemicals: 0.01 }, water: { outMaxQuality: 0.99 } },
  "vanilla:chem": { workers: 5, out: { chemicals: 1 } },
});

const WATER = { treat: true, quality: 0.9 };
const SKIP = { ...WATER, skipTreatmentConsumables: true };

const run = (data: GameData, resource: string, perDay: number, extra: Partial<ChainInput> = {}) =>
  calculateChain(data, { targets: [{ resource, perDay }], year: 1960, quality: 1, recipe: {}, imports: [], ...extra });
const stations = (data: GameData, r: ReturnType<typeof run>) => Object.keys(r.buildings).filter((id) => isWaterTreatment(data.buildings[id]!));

describe("химикаты очистки не учитываются (skipTreatmentConsumables)", () => {
  const counted = run(SYN, "A", 1, { water: WATER });
  const skipped = run(SYN, "A", 1, { water: SKIP });

  it("станции, рабочие, мощность и вода — как при учтённых химикатах (химикатов без производителя)", () => {
    expect(stations(SYN, skipped)).toEqual(["vanilla:wt"]);
    expect(skipped.buildings).toEqual(
      Object.fromEntries(Object.entries(counted.buildings).map(([id, row]) => [id, isWaterTreatment(SYN.buildings[id]!) ? { ...row, skipped: skipped.buildings[id]!.skipped } : row])),
    );
    expect(skipped.totals).toEqual(counted.totals);
    expect(skipped.drinkingWater).toEqual(counted.drinkingWater);
    expect(skipped.nodes[DRINKING_WATER]!.demand).toBeCloseTo(counted.nodes[DRINKING_WATER]!.demand, 9);
  });

  it("химикатов нет в спросе: ни узла, ни импорта, ни входа станции; учтённые — в импорте", () => {
    expect(skipped.nodes[CHEMICALS]).toBeUndefined();
    expect(skipped.imports.find((i) => i.resource === CHEMICALS)).toBeUndefined();
    expect(skipped.nodes[DRINKING_WATER]!.inputs.map((e) => e.resource)).toEqual(["water"]);
    expect(counted.imports.find((i) => i.resource === CHEMICALS)!.perDay).toBeGreaterThan(0);
    expect(counted.skippedConsumption).toEqual([]);
    expect(counted.buildings["vanilla:wt"]!.skipped).toBeUndefined();
  });

  it("не учтённые химикаты = те, что пошли бы в спрос; по станции и в итоге одинаковы", () => {
    const chem = counted.imports.find((i) => i.resource === CHEMICALS)!.perDay;
    expect(skipped.skippedConsumption).toHaveLength(1);
    expect(skipped.skippedConsumption[0]!.resource).toBe(CHEMICALS);
    expect(skipped.skippedConsumption[0]!.perDay).toBeCloseTo(chem, 12);
    expect(skipped.buildings["vanilla:wt"]!.skipped).toEqual(skipped.skippedConsumption);
  });

  it("с производителем химикатов: учтённые тянут химзавод (и воду его рабочим), не учтённые — нет", () => {
    const on = run(SYN_CHEM, "A", 1, { water: WATER });
    const off = run(SYN_CHEM, "A", 1, { water: SKIP });
    expect(on.buildings["vanilla:chem"]!.count).toBe(1);
    expect(off.buildings["vanilla:chem"]).toBeUndefined();
    expect(off.drinkingWater!.workersPerDay).toBeCloseTo(on.drinkingWater!.workersPerDay - 5 * 0.02, 9);
    expect(off.skippedConsumption[0]!.perDay).toBeGreaterThan(0);
  });

  it("цель «Очищенная вода»: станции строятся, их химикаты тоже не учитываются", () => {
    const t = run(SYN, DRINKING_WATER, 5, { water: SKIP });
    expect(t.buildings["vanilla:wt"]!.count).toBe(1);
    expect(t.nodes[CHEMICALS]).toBeUndefined();
    expect(t.skippedConsumption[0]!.perDay).toBeGreaterThan(0);
  });

  it("очистка не нужна (скважины 99 %): станций нет, пропускать нечего", () => {
    const r = run(SYN, "A", 1, { water: { ...SKIP, quality: 0.99 } });
    expect(stations(SYN, r)).toEqual([]);
    expect(r.skippedConsumption).toEqual([]);
    expect(r.warnings.map((w) => w.code)).toEqual(["treatmentNotNeeded"]);
  });

  it("химический завод на 700 рабочих при цели «1 здание»: 1 здание, а при учтённых химикатах — 2", () => {
    const id = "cwc:chemical_plant_big";
    if (!real.buildings[id]) return;
    const one = buildingFlows(real.buildings[id]!, { year: 1960, quality: 1 }).outputs.get("chemicals")!;
    const input = { year: 1960, quality: 1, recipe: { chemicals: id }, imports: [] as string[], excludeRaw: true, targets: [{ resource: "chemicals", perDay: one }] };
    const off = calculateChain(real, { ...input, water: SKIP });
    expect(off.buildings[id]!.count).toBe(1);
    expect(stations(real, off).length).toBeGreaterThan(0);
    expect(off.skippedConsumption.find((s) => s.resource === CHEMICALS)!.perDay).toBeGreaterThan(0);
    const on = calculateChain(real, { ...input, water: WATER });
    expect(on.buildings[id]!.count).toBe(2);
  });

  it("схема: лент химикатов к станциям нет", () => {
    const base = { targets: [{ resource: "food", perDay: 50 }], year: 1960, quality: 1, recipe: {}, imports: [] };
    const r = calculateChain(real, { ...base, water: SKIP });
    const g = sankeyModel(r, real, { showWater: true });
    expect(g.links.some((l) => l.resource === DRINKING_WATER)).toBe(true);
    expect(g.links.some((l) => l.resource === CHEMICALS)).toBe(false);
  });
});

describe("очищенная вода: рабочим + производству", () => {
  it("равна спросу на drinking_water", () => {
    for (const water of [WATER, SKIP]) {
      const r = run(SYN, "A", 1, { water });
      expect(r.purifiedWater.productionPerDay).toBeCloseTo(10, 9);
      expect(r.purifiedWater.totalPerDay).toBeCloseTo(r.purifiedWater.workersPerDay + r.purifiedWater.productionPerDay, 9);
      expect(r.purifiedWater.totalPerDay).toBeCloseTo(r.nodes[DRINKING_WATER]!.demand, 9);
    }
  });

  it("реальные данные: 50 т еды = 25,5 м³ производству; рабочие станций не входят", () => {
    const r = calculateChain(real, { targets: [{ resource: "food", perDay: 50 }], year: 1960, quality: 1, recipe: {}, imports: [], water: SKIP });
    expect(r.purifiedWater.productionPerDay).toBeCloseTo(25.5, 9);
    expect(r.purifiedWater.totalPerDay).toBeCloseTo(r.nodes[DRINKING_WATER]!.demand, 9);
    const stationWater = stations(real, r).reduce((s, id) => s + r.buildings[id]!.waterPerDay, 0);
    expect(stationWater).toBeGreaterThan(0);
    const staff = r.wastePath!.processing.workers + r.utilities!.sewage!.needs.workers;
    expect(r.purifiedWater.workersPerDay).toBeCloseTo(r.totals.waterPerDay - stationWater + staff * 0.02, 9);
  });

  it("без input.water: производственной части нет", () => {
    expect(run(SYN, "A", 1).purifiedWater.productionPerDay).toBe(0);
  });
});

describe("интерфейс", () => {
  it("хранение: excludeTreatmentChemicals, нет поля → undefined (умолчание — вкл.); прежнее excludeWaterTreatment не читается", () => {
    expect(DEFAULT_EXCLUDE_TREATMENT_CHEMICALS).toBe(true);
    expect(parseSaved(null).excludeTreatmentChemicals).toBeUndefined();
    expect(parseSaved(JSON.stringify({ excludeTreatmentChemicals: false })).excludeTreatmentChemicals).toBe(false);
    expect(parseSaved(JSON.stringify({ excludeTreatmentChemicals: "x" })).excludeTreatmentChemicals).toBeUndefined();
    const old = parseSaved(JSON.stringify({ excludeWaterTreatment: false }));
    expect(old.excludeTreatmentChemicals).toBeUndefined();
    expect("excludeWaterTreatment" in old).toBe(false);
  });

  const food: ChainInput = { targets: [{ resource: "food", perDay: 50 }], year: 1960, quality: 1, recipe: {}, imports: [], water: SKIP };

  it("«!»: текст у переключателя и у строки станции, в карточке станции; учтённые — без «!»", () => {
    const result = calculateChain(real, food);
    const flow = { year: 1960, quality: 1, wellQuality: 0.9 };
    const vm = toViewModel(result, real, "ru", { flow });
    const chemWater = result.skippedConsumption.find((s) => s.resource === CHEMICALS)!.perDay;
    expect(chemWater).toBeGreaterThan(0);
    // «!» у кнопки — химикаты водоочистных и завода утилизации опасных отходов (пока не в спросе), одной строкой.
    const chemWaste = result.wastePath?.processing.consumables.find((c) => c.resource === CHEMICALS)?.perDay ?? 0;

    // Карточка «!» у кнопки: строка 1 — предупреждение, затем каждое потребление отдельной строкой с источником (не суммой).
    const f = (n: number) => `${n.toFixed(3).replace(".", ",")} т/день`;
    expect(vm.skippedChemicals!.text).toBe("Химикаты коммуникаций не учтены в цепочке");
    const flows = vm.skippedChemicals!.flows;
    expect(flows[0]).toMatchObject({ resource: CHEMICALS, icon: real.resources[CHEMICALS]!.icon, name: "Водоподготовка", text: f(chemWater) });
    if (chemWaste > 0) {
      expect(flows).toHaveLength(2);
      expect(flows[1]).toMatchObject({ resource: CHEMICALS, name: "Утилизация отходов", text: f(chemWaste) });
    }
    expect(vm.skippedChemicals!.label).toBe(`Химикаты коммуникаций не учтены в цепочке: ${flows.map((x) => `${x.name} ${x.text}`).join(", ")}`);
    const st = vm.buildings.filter((r) => r.treatment);
    expect(st.length).toBeGreaterThan(0);
    for (const r of st) {
      expect(r.skipped!.text).toBe("Химикаты очистки не учтены в цепочке");
      expect(r.skipped!.flows[0]!.resource).toBe(CHEMICALS);
      expect(r.card!.skipped).toBe(r.skipped);
    }
    expect(vm.buildings.filter((r) => !r.treatment).every((r) => r.skipped === undefined)).toBe(true);
    const en = toViewModel(result, real, "en").skippedChemicals!;
    expect(en.text).toBe("Utilities chemicals are not counted in the chain");
    expect(en.flows[0]!.name).toBe("Water treatment");
    expect(en.flows[0]!.text).toMatch(/^[\d.]+ t\/day$/);

    const counted = toViewModel(calculateChain(real, { ...food, water: WATER }), real, "ru", { flow });
    expect(counted.skippedChemicals).toBeUndefined();
    expect(counted.buildings.every((r) => r.skipped === undefined && r.card?.skipped === undefined)).toBe(true);
  });

  it("карточка «Очищенная вода»: сумма и «из них производству»", () => {
    const vm = toViewModel(calculateChain(real, food), real, "ru");
    expect(vm.purified.production).toBe("из них производству: 25,50");
    expect(vm.purified.hint).toContain("производству 25,50");
  });

  it("«из них производству» не показывается при 0; станции не нужны — в подсказке", () => {
    const vm = toViewModel(calculateChain(real, { targets: [{ resource: "steel", perDay: 10 }], year: 1960, quality: 1, recipe: {}, imports: [], water: { ...SKIP, quality: 0.99 } }), real, "ru");
    expect(vm.purified.production).toBeUndefined();
    expect(vm.purified.hint).toContain("Станции не нужны");
  });
});
