import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculateChain, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { nodeLines } from "../src/ui/components/Scheme";
import { buildingLabels } from "../src/ui/names";
import { buildChainInput } from "../src/ui/chainInput";
import { sankeyModel, withoutSurplus } from "../src/ui/sankey";
import { emptySettings } from "../src/ui/settings";
import { toViewModel } from "../src/ui/viewModel";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const cases = [
  { resource: "ecomponents", perDay: 3.75, workers: 1870, furnaces: 2, stations: 1, rows: 14, nodes: 25, links: 26, energy: 354.55068 },
  { resource: "alumina", perDay: 199.8, workers: 4215, furnaces: 2, stations: 1, rows: 8, nodes: 21, links: 20, energy: 587.31366 },
  // Вода служб требует ещё двух станций водоподготовки, их персонал также даёт отходы.
  { resource: "steel", perDay: 17200, workers: 406260, furnaces: 312, stations: 38, rows: 7, nodes: 9, links: 8, energy: 83342.14536 },
];

it("глинозём и малый химзавод — единственный узел цели с реальным остатком", () => {
  for (const exactLoad of [false, true]) {
    const result = calculateChain(data, {
      targets: [{ resource: "chemicals", perDay: 0.81, coversChain: true }, { resource: "alumina", perDay: 33.3 }],
      year: 1960, quality: 0.6, recipe: { chemicals: "vanilla:chemical_plant" },
      imports: [], excludeRaw: true, exactLoad, water: { treat: true, quality: 0.9, skipTreatmentConsumables: true },
    });
    expect(result.nodes.chemicals!.built).toBe(4);
    for (const showWater of [true, false]) {
      const m = sankeyModel(result, data, { showWater });
      const goals = m.nodes.filter(n => n.resource === "chemicals");
      expect(goals.map(n => n.id)).toEqual(["tgt:chemicals"]);
      const goal = goals[0]!;
      expect(goal.balance!.produced).toBeCloseTo(exactLoad ? 2.59 : 3.24);
      expect(goal.balance!.internal).toBeCloseTo(2.59);
      expect(goal.balance!.surplus).toBeCloseTo(exactLoad ? 0 : 0.65);
      expect(!!goal.surplusOnly).toBe(!exactLoad);
      const flows = m.links.filter(l => l.target === goal.id);
      expect(flows).toHaveLength(exactLoad ? 0 : 1);
      if (!exactLoad) expect(flows[0]!.perDay).toBeCloseTo(0.65);
      const hidden = withoutSurplus(m);
      expect(hidden.nodes).toContain(goal);
      for (const inPerDay of [flows[0]?.perDay ?? 0, 0]) {
        const lines = nodeLines({ t: dicts.ru, lang: "ru", data, labels: buildingLabels(data, "ru"), nameMode: "iconName", expanded: false },
          { ...goal, inPerDay, outPerDay: 0 });
        expect(lines.head).toBe(exactLoad ? "0,00 т/день" : "0,65 т/день");
        expect(lines.sub).toBe(exactLoad ? "Целиком в цепочку" : "Излишек");
      }
      expect(hidden.links.some(l => l.target === goal.id)).toBe(false);
    }
  }
});

describe("Контрольные цепочки с мусорной электростанцией", () => {
  it("смета воды разделяет цепочку и службы, без двойного учёта мусорной ЭС и воды самой станции", () => {
    const input = buildChainInput({
      targets: [{ resource: "alumina", perDay: 199.8 }, { resource: "steel", perDay: 43 }],
      year: 1960, quality: 0.6, settings: emptySettings(),
      excludeRaw: false, exactLoad: false, excludeTreatmentChemicals: true,
      wastePath: { incinerator: "vanilla:incinerator_powerplant", dump: "vanilla:waste_storage_basic_big", primarySorting: true, primarySortingBio: false },
    });
    const result = calculateChain(data, { ...input, imports: ["wood"] });
    expect(result.nodes.water!.demand).toBeCloseTo(487, 9);
    expect(result.nodes.drinking_water!.demand).toBeCloseTo(105.4, 9);
    expect(result.utilities!.sewage!.flowPerDay).toBeCloseTo(487.1, 9);
    expect(result.utilities!.sewage!.pollution).toBeCloseTo((result.totals.sewagePollution! * 484.1 + 3 * 0.52) / 487.1, 9);
    const vm = toViewModel(result, data, "ru");
    const water = vm.connect.cards.find((c) => c.id === "water")!.rows;
    expect(vm.total.water).toBe("102,40");
    expect(vm.total.techWater).toBe("381,60");
    expect(vm.total.waterTotal).toBe("484,00");
    expect(vm.total.sewage).toBe("484,00");
    expect(water.find((x) => x.id === "need")!.value).toBe(vm.total.waterTotal);
    expect(water.find((x) => x.id === "sewage")!.value).toBe(vm.total.sewage);
    const estimates = vm.waterEstimates!;
    expect(estimates.consumption.rows.map((r) => r.value)).toEqual(["484,00", "0,10", "0,80", "2,20", "3,10", "487,10"]);
    expect(estimates.sewage.rows.at(-1)!.value).toBe("487,10");
    expect(estimates.drinking.rows.at(-1)!.value).toBe("105,50");
    expect(estimates.purified.rows.at(-1)!.value).toBe("105,40");
    expect(toViewModel(result, data, "en").waterEstimates!.consumption.rows.at(-1)!.value).toBe("487.10");
    const direct = calculateChain(data, { ...input, imports: ["wood"], water: { ...input.water!, quality: 1 } });
    expect(direct.drinkingWater).toBeNull();
    expect(direct.nodes.water!.demand).toBeCloseTo(487);
    expect(direct.utilities!.sewage!.flowPerDay).toBeCloseTo(487);
    const workers = sankeyModel(direct, data, { showWater: true }).links.filter((l) => l.target === "workers");
    expect(workers).toHaveLength(1);
    expect(workers[0]!.perDay).toBeCloseTo(105.4);
    const chemicals = calculateChain(data, { ...input, imports: ["wood"], water: { ...input.water!, skipTreatmentConsumables: false } });
    expect(chemicals.utilities!.sewage!.chemicalsInDemand).toBe(true);
    expect(chemicals.utilities!.sewage!.flowPerDay).toBeCloseTo(509.9);
    expect(chemicals.nodes.water!.demand).toBeCloseTo(509.8);
    expect(chemicals.warnings.some((w) => w.code.endsWith("NotConverged"))).toBe(false);
  });

  it("собственные стоки очистной могут потребовать ещё одну станцию", () => {
    const input = buildChainInput({
      targets: [{ resource: "steel", perDay: 43 }], year: 1960, quality: 0.6,
      settings: emptySettings(), excludeTreatmentChemicals: true,
    });
    const base = calculateChain(data, input);
    const limit = base.totals.sewagePerDay + base.waterServices!.waste + 0.2;
    const withLimit = (outputPerDay: number) => ({
      ...data, utilityInfra: data.utilityInfra!.map((u) => u.role === "sewage" ? { ...u, outputPerDay, maxPollutionPerDay: 1e6 } : u),
    });
    const result = calculateChain(withLimit(limit), input);
    expect(result.utilities!.sewage!.count).toBe(2);
    expect(result.waterServices!.sewage).toBeCloseTo(0.8);
    expect(result.utilities!.sewage!.flowPerDay).toBeCloseTo(limit + 0.6);
    expect(result.warnings.some((w) => w.code === "waterNotConverged")).toBe(false);
    expect(calculateChain(withLimit(limit + 0.2), input).utilities!.sewage!.count).toBe(1);
    // Условная станция с производительностью ниже собственных стоков.
    expect(calculateChain(withLimit(0.39), input).warnings.some((w) => w.code === "waterNotConverged")).toBe(true);
  });

  it.each(cases)("$resource, $perDay т/день", (c) => {
    const complex = c.resource === "alumina";
    const targets = [{ resource: c.resource, perDay: c.perDay }];
    if (complex) targets.push({ resource: "steel", perDay: 43 });
    const result = calculateChain(data, buildChainInput({
      targets, year: 1960, quality: 0.6, settings: emptySettings(),
      excludeRaw: complex, exactLoad: false, excludeTreatmentChemicals: true,
      wastePath: { incinerator: "vanilla:incinerator_powerplant", dump: "vanilla:waste_storage_basic_big", primarySorting: false, primarySortingBio: false },
    }));
    if (c.resource === "ecomponents") expect(result.nodes.steel!.demand).toBeCloseTo(1.5);
    expect(result.totals.workers).toBe(c.workers);
    expect(result.wastePath!.incinerator!.count).toBe(c.furnaces);
    expect(result.utilities!.power!.count).toBe(c.stations);
    expect(result.utilities!.wastePower!.averageMWhPerDay).toBeCloseTo(c.energy, 4);
    const graph = sankeyModel(result, data, { showWater: false });
    expect(graph.nodes).toHaveLength(c.nodes);
    expect(graph.links).toHaveLength(c.links);
    for (const lang of ["ru", "en"] as const) {
      const vm = toViewModel(result, data, lang);
      expect(vm.buildings).toHaveLength(c.rows);
      expect(vm.utilities!.power.wastePower!.text).toContain(lang === "ru" ? "МВт·ч/т" : "MWh/t");
    }
  });
});
