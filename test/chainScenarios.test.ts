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
  { resource: "ecomponents", perDay: 3.75, workers: 1870, furnaces: 2, stations: 1, rows: 14, nodes: 25, links: 26, energy: 354.32119349 },
  { resource: "alumina", perDay: 199.8, workers: 4215, furnaces: 2, stations: 1, rows: 8, nodes: 21, links: 20, energy: 587.02781798 },
  // Вода служб требует ещё двух станций водоподготовки, их персонал также даёт отходы.
  { resource: "steel", perDay: 17200, workers: 406260, furnaces: 312, stations: 38, rows: 7, nodes: 9, links: 8, energy: 83342.10107692 },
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
      expect(hidden.links.filter(l => l.target === goal.id)).toEqual(flows);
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
    // 60 человек на трёх мусорных ЭС и 22 на заводе опасных отходов.
    expect(result.wastePath!.processing.workers).toBe(82);
    expect(result.nodes.water!.demand).toBeCloseTo(486.44, 9);
    expect(result.nodes.drinking_water!.demand).toBeCloseTo(104.84, 9);
    expect(result.utilities!.sewage!.flowPerDay).toBeCloseTo(486.54, 9);
    expect(result.utilities!.sewage!.pollution).toBeCloseTo((result.totals.sewagePollution! * 484.1 + 2.44 * 0.52) / 486.54, 9);
    const vm = toViewModel(result, data, "ru");
    const water = vm.connect.cards.find((c) => c.id === "water")!.rows;
    expect(vm.total.water).toBe("102,40");
    expect(vm.total.techWater).toBe("381,60");
    expect(vm.total.waterTotal).toBe("484,00");
    expect(vm.total.sewage).toBe("484,00");
    expect(water.find((x) => x.id === "need")!.value).toBe(vm.total.waterTotal);
    expect(water.find((x) => x.id === "sewage")!.value).toBe(vm.total.sewage);
    const estimates = vm.waterEstimates!;
    expect(estimates.consumption.rows.map((r) => r.value)).toEqual(["484,00", "0,10", "0,80", "1,64", "2,54", "486,54"]);
    expect(estimates.sewage.rows.at(-1)!.value).toBe("486,54");
    expect(estimates.drinking.rows.at(-1)!.value).toBe("104,94");
    expect(estimates.purified.rows.at(-1)!.value).toBe("104,84");
    expect(toViewModel(result, data, "en").waterEstimates!.consumption.rows.at(-1)!.value).toBe("486.54");
    const direct = calculateChain(data, { ...input, imports: ["wood"], water: { ...input.water!, quality: 1 } });
    expect(direct.drinkingWater).toBeNull();
    expect(direct.nodes.water!.demand).toBeCloseTo(486.44);
    expect(direct.utilities!.sewage!.flowPerDay).toBeCloseTo(486.44);
    const workers = sankeyModel(direct, data, { showWater: true }).links.filter((l) => l.target === "workers");
    expect(workers).toHaveLength(1);
    expect(workers[0]!.perDay).toBeCloseTo(104.84);
    const chemicals = calculateChain(data, { ...input, imports: ["wood"], water: { ...input.water!, skipTreatmentConsumables: false } });
    expect(chemicals.utilities!.sewage!.chemicalsInDemand).toBe(true);
    expect(chemicals.utilities!.sewage!.flowPerDay).toBeCloseTo(509.36);
    expect(chemicals.nodes.water!.demand).toBeCloseTo(509.26);
    expect(chemicals.warnings.some((w) => w.code.endsWith("NotConverged"))).toBe(false);
  });

  it("A6.4 — штат, вода, электричество и химикаты служб сходятся вместе", () => {
    for (const skip of [true, false]) {
      const input = buildChainInput({
        targets: [{ resource: "fabric", perDay: 7.5 }], year: 1960, quality: 0.6, settings: emptySettings(),
        excludeRaw: true, exactLoad: true, excludeTreatmentChemicals: skip,
      });
      const r = calculateChain(data, input);
      expect(r.warnings.some(w => w.code.endsWith("NotConverged"))).toBe(false);
      const proc = r.wastePath!.processing, sewage = r.utilities!.sewage!;
      expect(r.totals.workers).toBe(skip ? 212 : 221);
      expect(proc.workers).toBe(skip ? 7 : 8);
      expect(proc.workers).toBe(r.staffing.processing.required.total);
      expect(r.waterServices!.waste).toBeCloseTo(0.02 * proc.workers, 10);
      expect(sewage.flowPerDay).toBeCloseTo(r.totals.sewagePerDay + 0.02 * (proc.workers + r.staffing.sewage.required.total), 9);
      expect(r.utilities!.power!.demandMWhPerDay).toBeCloseTo(r.totals.maxMWhPerDay + proc.maxMWhPerDay, 9);
      const treatment = r.nodes.drinking_water.inputs.find(x => x.resource === "chemicals")?.perDay ?? 0;
      expect(treatment).toBeCloseTo(skip ? 0 : 0.008446153846, 9);
      const extra = treatment + sewage.chemicalsPerDay + (proc.consumables.find(x => x.resource === "chemicals")?.perDay ?? 0);
      expect(r.nodes.chemicals.demand).toBeCloseTo(0.75 + (skip ? 0 : extra), 7);
    }
  });

  it("A6.4 — предупреждение при неустойчивом спросе на химикаты", () => {
    const input = buildChainInput({
      targets: [{ resource: "fabric", perDay: 7.5 }], year: 1960, quality: 0.6, settings: emptySettings(),
      excludeRaw: true, exactLoad: true, excludeTreatmentChemicals: false,
    });
    // Условный завод расходует на переработку больше химикатов, чем можно вернуть за один шаг.
    const wasteInfra = data.wasteInfra!.map(b => ({ ...b, consumables: b.consumables?.map(c =>
      c.resource === "chemicals" ? { ...c, perDay: c.perDay * 100 } : c) }));
    const r = calculateChain({ ...data, wasteInfra }, input);
    expect(r.warnings.map(w => w.code)).toContain("chemicalsNotConverged");
    expect(r.nodes.chemicals.warnings).toContain("chemicalsNotConverged");
  });

  it.each([
    // Добыча исключена, по спросу, химикаты исключены, штат цепочки, штат комплекса, места, забор, стоки.
    [false, false, true, 5125, 5267, 5295, 486.44, 486.54],
    [true, false, true, 4215, 4337, 4365, 467.84, 467.94],
    [false, true, true, 4698, 4819, 5055, 469.168889, 469.268889],
    [false, false, false, 5245, 5388, 5415, 509.26, 509.36],
  ] as const)("A6.6 — глинозём и сталь, исключить добычу %s, по спросу %s, исключить химикаты %s",
    (excludeRaw, exactLoad, excludeTreatmentChemicals, chain, people, places, intake, flow) => {
      const r = calculateChain(data, buildChainInput({
        targets: [{ resource: "alumina", perDay: 199.8 }, { resource: "steel", perDay: 43 }],
        year: 1960, quality: 0.6, settings: emptySettings(), modes: { wood: { mode: "import" } },
        excludeRaw, exactLoad, excludeTreatmentChemicals,
        wastePath: { incinerator: "vanilla:incinerator_powerplant", dump: "vanilla:waste_storage_basic_big",
          primarySorting: true, primarySortingBio: false },
      }));
      expect(r.warnings).toEqual([]);
      expect(r.totals.workers).toBe(chain);
      expect(r.staffing.chain.required.total).toBe(chain);
      expect(r.staffing.required.total).toBe(people);
      expect(r.staffing.places.total).toBe(places);
      expect(r.nodes.water.demand).toBeCloseTo(intake, 5);
      expect(r.utilities!.sewage!.flowPerDay).toBeCloseTo(flow, 5);
      expect(r.staffing.processing.required.total).toBe(r.wastePath!.processing.workers);
      expect(r.staffing.processing.groups.filter(g => g.buildingId === "vanilla:incinerator_powerplant")).toHaveLength(1);
    });

  // A6.6. Цели по стали по обе стороны первого порога, шаг 0,001 т/сут.
  // Штат очистной влияет на собственные стоки, химикаты служб возвращаются в цепочку.
  it.each([
    [true, "power", 476.341, 1400], [false, "power", 471.941, 1400],
    [true, "sewage", 915.040, 440], [false, "sewage", 883.013, 440],
    [true, "incinerator", 61.634, 58.75], [false, "incinerator", 59.475, 58.75],
  ] as const)("A6.6 — исключить химикаты %s, порог %s после %s т стали", (skip, key, lower, limit) => {
    for (const count of [1, 2]) {
      const r = calculateChain(data, buildChainInput({
        targets: [{ resource: "steel", perDay: lower + (count - 1) / 1000 }],
        year: 1960, quality: 0.6, settings: emptySettings(), excludeRaw: false,
        exactLoad: true, excludeTreatmentChemicals: skip,
        wastePath: { incinerator: "vanilla:incinerator_big", dump: "vanilla:waste_storage_basic_big",
          primarySorting: true, primarySortingBio: false },
      }));
      expect(r.warnings).toEqual([]);
      expect((r.nodes.chemicals?.demand ?? 0) > 0).toBe(!skip);
      const path = r.wastePath!, power = r.utilities!.power!, sewage = r.utilities!.sewage!;
      const staff = r.staffing;
      const stage = key === "incinerator" ? path.incinerator! : r.utilities![key]!;
      const flow = key === "power" ? power.demandMWhPerDay : key === "sewage" ? sewage.flowPerDay : path.incinerator!.inputPerDay;
      expect(flow > limit + 1e-8).toBe(count === 2);
      expect(stage.count).toBe(count);
      const section = key === "incinerator" ? staff.processing : staff[key];
      expect(section.groups.find(g => g.buildingId === stage.id)?.count).toBe(count);
      expect(staff.power.required.total).toBe(20 * power.count);
      expect(staff.sewage.required.total).toBe(20 * sewage.count);
      expect(staff.required.total).toBe(r.totals.workers + path.processing.workers + 20 * (sewage.count + power.count));
      expect(power.demandMWhPerDay).toBeCloseTo(r.totals.maxMWhPerDay + path.processing.maxMWhPerDay, 8);
      expect(sewage.flowPerDay).toBeCloseTo(r.totals.sewagePerDay + 0.02 * (path.processing.workers + 20 * sewage.count), 8);
    }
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
