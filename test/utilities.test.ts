// Коммуникации: N электростанций и очистных стоков, мусорная ЭС справочно (2.4.0, шаги 6, 6б): данные (C4, C5), расчёт, кнопка химикатов.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildBuilding, type BuildingSource } from "../src/core/buildBuilding";
import { parseIni } from "../src/core/parseIni";
import { buildUtilityInfra } from "../src/core/utilityInfra";
import { calculateChain, powerStage, sewageStage, utilities, wastePowerStage, type ChainInput, type GameData, type UtilityBuilding, type UtilityRole } from "../src/core";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const m = JSON.parse(readFileSync("test/fixtures/measurements-2026-12-13.json", "utf8")) as {
  power: { cardMWhPerDay: Record<string, number> };
  sewageTreatment: Record<string, { workers?: number; cardFmax?: number; cardPmax?: number; cardChemicalsPerDay?: number }> & {
    dailyMeasurementBig: { inflowM3: number; deltaQ: number; chemicalsUsed: number; formulaChemicals: number };
  };
  waterWells: Record<string, { m3PerDay?: number }>;
};

const dir = new URL("./fixtures/utilityInfra/", import.meta.url);
const vanilla = (f: string): BuildingSource => ({ kind: "vanilla", path: `media_soviet/buildings_types/${f}.ini` });
const dlc3 = (f: string): BuildingSource => ({ kind: "dlc", dlc: "dlc3", path: `media_soviet/dlc3/buildings/${f}/building.ini` });
const fromIni = (file: string, role: UtilityRole, source: BuildingSource) =>
  buildUtilityInfra(buildBuilding(parseIni(readFileSync(new URL(`${file}.ini`, dir), "utf8")), source), role);
const infra = (id: string): UtilityBuilding => data.utilityInfra!.find((b) => b.id === id)!;
const near = (a: number, b: number, eps = 1e-9) => expect(Math.abs(a - b)).toBeLessThanOrEqual(eps);

describe("данные: электростанции (C4, M-49) — 8 карточек = ini", () => {
  const cases: [string, string, BuildingSource][] = [
    ["vanilla:powerplant_coal_v2", "powerplant_coal_v2", vanilla("powerplant_coal_v2")],
    ["dlc3:power_plant_coal", "dlc3_power_plant_coal", dlc3("power_plant_coal")],
    ["vanilla:powerplant_gas", "powerplant_gas", vanilla("powerplant_gas")],
    ["vanilla:powerplant_solar", "powerplant_solar", vanilla("powerplant_solar")],
    ["vanilla:powerplant_nuclear_single", "powerplant_nuclear_single", vanilla("powerplant_nuclear_single")],
    ["vanilla:powerplant_nuclear_double", "powerplant_nuclear_double", vanilla("powerplant_nuclear_double")],
    ["dlc3:power_plant_nuclear_single_reactor", "dlc3_power_plant_nuclear_single_reactor", dlc3("power_plant_nuclear_single_reactor")],
    ["vanilla:incinerator_powerplant", "incinerator_powerplant", vanilla("incinerator_powerplant")],
  ];
  it.each(cases)("%s: выработка = eletric × штат = карточка", (id, file, source) => {
    const { building: b, warnings } = fromIni(file, "power", source);
    expect(warnings).toEqual([]);
    expect(b.id).toBe(id);
    expect(b.outputPerDay).toBe(m.power.cardMWhPerDay[id]);
  });
  it("8 карточек замера — все сверены", () => expect(Object.keys(m.power.cardMWhPerDay)).toHaveLength(cases.length));

  it("инженеры в выработку не входят, но в штате; топливо — входы × штат; DLC", () => {
    const { building: n } = fromIni("powerplant_nuclear_single", "power", vanilla("powerplant_nuclear_single"));
    expect(n).toMatchObject({ workers: 40, professors: 20, outputPerDay: 4680 });
    expect(n.consumables).toEqual([{ resource: "nuclearfuel", perDay: 0.04 }, { resource: "water", perDay: 6.8 }]);
    const { building: c } = fromIni("dlc3_power_plant_coal", "power", dlc3("power_plant_coal"));
    expect(c).toMatchObject({ dlc: "dlc3", consumables: [{ resource: "coal", perDay: 12 }] });
    expect(fromIni("powerplant_solar", "power", vanilla("powerplant_solar")).building.consumables).toBeUndefined();
  });

  it("data.json: в выборе 7 станций; ветряки, устаревшая угольная и мусорная ЭС не входят", () => {
    const ids = data.utilityInfra!.filter((b) => b.role === "power").map((b) => b.id);
    expect(ids).toEqual([
      "vanilla:powerplant_coal_v2",
      "dlc3:power_plant_coal",
      "vanilla:powerplant_gas",
      "vanilla:powerplant_solar",
      "vanilla:powerplant_nuclear_single",
      "vanilla:powerplant_nuclear_double",
      "dlc3:power_plant_nuclear_single_reactor",
    ]);
    for (const id of ids) expect(infra(id).outputPerDay).toBe(m.power.cardMWhPerDay[id]);
    for (const b of data.utilityInfra!) expect(b.icon).toMatch(/^icons\/buildings\/.+\.webp$/);
  });
});

describe("данные: очистные стоков и скважины (C5, M-50)", () => {
  it("большая: Fmax 440, Pmax 220, химикаты 0.6, качество 85 %; малая: 165 / 80 / 0.32", () => {
    const { building: big, warnings } = fromIni("sewage_treatment_big", "sewage", vanilla("sewage_treatment_big"));
    expect(warnings).toEqual([]);
    const card = m.sewageTreatment["vanilla:sewage_treatment_big"]!;
    expect(big).toMatchObject({ workers: card.workers, outputPerDay: card.cardFmax, maxPollutionPerDay: card.cardPmax, outQuality: 0.85, processMW: 0.154 });
    expect(big.consumables).toEqual([{ resource: "chemicals", perDay: card.cardChemicalsPerDay }]);
    expect(infra("vanilla:sewage_treatment_small")).toMatchObject({ workers: 10, outputPerDay: m.sewageTreatment["vanilla:sewage_treatment_small"]!.cardFmax, maxPollutionPerDay: 80, consumables: [{ resource: "chemicals", perDay: 0.32 }] });
  });
  it("скважин в данных коммуникаций нет (шаг 6б): они в цепочке как здания", () => {
    expect(data.utilityInfra!.some((b) => b.id.includes("water_well"))).toBe(false);
    expect(data.utilityInfra!.map((b) => b.role).filter((r, k, a) => a.indexOf(r) === k).sort()).toEqual(["power", "sewage", "wastePower"]);
    expect(Object.keys(data.buildings).filter((id) => id.includes("water_well"))).toHaveLength(4);
  });
});

describe("расчёт: N станций, очистных, мусорной ЭС", () => {
  const coal = infra("vanilla:powerplant_coal_v2");
  const big = infra("vanilla:sewage_treatment_big");

  it("станций = ⌈МВт·ч/сут / выработка⌉; МВт = выработка / 60; нужды — полный штат и полное топливо", () => {
    expect(powerStage(coal, 0).count).toBe(0);
    expect(powerStage(coal, 1400).count).toBe(1);
    const p = powerStage(coal, 1400.5);
    expect(p.count).toBe(2);
    near(p.outputMW, 1400 / 60);
    expect(p.needs).toMatchObject({ workers: 40, consumables: [{ resource: "coal", perDay: 48 }] });
    expect(powerStage(infra("vanilla:powerplant_nuclear_double"), 9000).needs).toMatchObject({ workers: 80, professors: 40 });
  });

  it("цепочка + переработка мусора: спрос станций = итог цепочки + переработка (МВт·ч/сут)", () => {
    const uranium: ChainInput = { targets: [{ resource: "yellowcake", perDay: 1.71 }], year: 1990, quality: 1, recipe: { yellowcake: "vanilla:uranium_processing" }, imports: [] };
    const r = calculateChain(data, uranium);
    const proc = r.wastePath!.processing.maxMWhPerDay;
    expect(proc).toBeGreaterThan(0);
    const p = r.utilities!.power!;
    near(p.demandMWhPerDay, r.totals.maxMWhPerDay + proc, 1e-9);
    expect(p.count).toBe(Math.ceil(p.demandMWhPerDay / 1400));
    // Станции и очистные в итоги цепочки не входят.
    expect(r.buildings["vanilla:powerplant_coal_v2"]).toBeUndefined();
  });

  it("очистные: по объёму (ΔQ ≤ 0.5 у большой) и по загрязнению (ΔQ > 0.5)", () => {
    const flow = sewageStage(big, 300, 0.52);
    near(flow.deltaQ, 0.37, 1e-12);
    expect(flow).toMatchObject({ count: 1, limitedBy: "flow" });
    // 0.8 − 0.15 = 0.65 > 0.5: 440 м³ — одна по объёму, но 0.65 × 440 / 220 = 1.3 по загрязнению.
    const poll = sewageStage(big, 440, 0.8);
    near(poll.deltaQ, 0.65, 1e-12);
    expect(poll).toMatchObject({ count: 2, limitedBy: "pollution" });
    expect(sewageStage(big, 441, 0.6).count).toBe(2); // по объёму
    // Загрязнённость ниже 15 %: очищать нечего, химикатов нет, число — по объёму.
    expect(sewageStage(big, 100, 0.1)).toMatchObject({ deltaQ: 0, chemicalsPerDay: 0, count: 1 });
    // Неизвестна — только объём.
    expect(sewageStage(big, 500, null)).toMatchObject({ deltaQ: 0, count: 2, limitedBy: "flow", pollution: null });
    expect(sewageStage(big, 0, 0.52).count).toBe(0);
  });

  it("сверка C5: химикаты 0.6 × 0.38 × 300 / 220 = 0.311 (замер 0.32)", () => {
    const d = m.sewageTreatment.dailyMeasurementBig;
    // ΔQ = загрязнённость − 0.15 → загрязнённость 0.53 даёт ΔQ 0.38 замера.
    const s = sewageStage(big, d.inflowM3, d.deltaQ + 0.15);
    near(s.deltaQ, d.deltaQ, 1e-12);
    near(s.chemicalsPerDay, 0.6 * 0.38 * 300 / 220, 1e-12);
    near(s.chemicalsPerDay, d.formulaChemicals, 0.001);
    near(s.chemicalsPerDay, d.chemicalsUsed, 0.01);
    expect(s.needs.consumables).toEqual([{ resource: "chemicals", perDay: s.chemicalsPerDay }]);
    expect(s.needs.workers).toBe(20);
    near(s.needs.maxMWhPerDay, (0.154 + 20 * 0.0005) * 60, 1e-12);
  });

  it("S-122: мусорная ЭС — выработка по составу, число печей по всей массе", () => {
    const wp = infra("vanilla:incinerator_powerplant");
    expect(wp.role).toBe("wastePower");
    expect(wp.outputPerDay).toBe(660);
    expect(wp.consumables).toEqual([{ resource: "waste", perDay: 60 }]);
    const furnace = data.wasteInfra!.find(b => b.id === wp.id)!;
    const st = wastePowerStage(wp, furnace, { burnable: 100 }, 1000, false)!;
    expect(st).toMatchObject({ count: 2, mwhPerTon: 11, selected: false });
    near(st.averageMWhPerDay, 1100, 1e-9);
    near(st.share, 1.1, 1e-9);
    const mix = wastePowerStage(wp, furnace, { burnable: 13, other: 13 }, 1000, true)!;
    expect(mix).toMatchObject({ count: 1, selected: true });
    near(mix.averageMWhPerDay, 188.76, 1e-9);
    near(mix.mwhPerTon, 7.26, 1e-9);
    near(mix.share, 0.18876, 1e-9);
    expect(wastePowerStage(wp, furnace, {}, 0, true)).toMatchObject({ count: 0, mwhPerTon: 0, share: 0 });
    expect(wastePowerStage(wp, furnace, { ash: 60, construction: 1 }, 1000, true))
      .toMatchObject({ count: 2, averageMWhPerDay: 0, share: 0 });
    expect(wastePowerStage(wp, { ...furnace, calorificValue: undefined }, { burnable: 1 }, 1000, true)).toBeNull();
  });

  it.each([
    ["burnable", 220], ["other", 70.4], ["plastic", 140.8],
    ["bio", 154], ["hazardous", 110], ["fertiliser", 26.4],
  ] as const)("20 т чистой фракции %s", (kind, expected) => {
    const wp = infra("vanilla:incinerator_powerplant");
    const furnace = data.wasteInfra!.find(b => b.id === wp.id)!;
    const result = wastePowerStage(wp, furnace, { [kind]: 20 }, 0, true)!;
    near(result.averageMWhPerDay, expected, 1e-9);
    expect(result.share).toBe(0);
  });

  it("A9 C1–C2 — энергия по входу в печь после сортировки и обезвреживания", () => {
    const run = (primarySortingBio: boolean) => calculateChain(data, {
      targets: [{ resource: "chemicals", perDay: 1 }], year: 1960, quality: 1, imports: [], recipe: {},
      exactLoad: true, excludeRaw: true, utilities: {},
      wastePath: { incinerator: "vanilla:incinerator_powerplant", primarySorting: true, primarySortingBio },
    });
    const mixed = run(false);
    const sorted = run(true);
    const removed = sorted.wastePath!.primarySorted.bio!;
    expect(removed).toBeGreaterThan(0);
    expect(sorted.waste!.hazardous).toBeGreaterThan(0);
    const input = sorted.wastePath!.incinerator!.input;
    expect(input.bio).toBeGreaterThan(0);
    expect(mixed.wastePath!.incinerator!.input.bio! - input.bio!).toBeCloseTo(removed, 8);
    const energy = sorted.utilities!.wastePower!.averageMWhPerDay;
    expect(energy).toBeCloseTo(input.burnable! * 11 + input.other! * 3.52 + input.bio! * 7.7, 8);
    expect(mixed.utilities!.wastePower!.averageMWhPerDay - energy).toBeCloseTo(removed * 7.7, 8);
    expect(sorted.utilities!.power!.demandMWhPerDay).toBeCloseTo(sorted.totals.maxMWhPerDay + sorted.wastePath!.processing.maxMWhPerDay, 8);
  });

  it("выбор: по умолчанию угольная vanilla, большая очистная, большая скважина; неизвестный id — по умолчанию", () => {
    const d = { powerMWhPerDay: 3000, sewagePerDay: 200, sewagePollution: 0.52, incinerator: null };
    const def = utilities(data, d)!;
    expect([def.power!.id, def.sewage!.id]).toEqual(["vanilla:powerplant_coal_v2", "vanilla:sewage_treatment_big"]);
    expect(def.power!.count).toBe(3);
    const es = utilities(data, d, { power: "dlc3:power_plant_nuclear_single_reactor", sewage: "vanilla:sewage_treatment_small" })!;
    expect([es.power!.count, es.sewage!.count]).toEqual([2, 2]);
    expect(utilities(data, d, { power: "vanilla:incinerator_powerplant" })!.power!.id).toBe("vanilla:powerplant_coal_v2");
    expect(utilities({}, d)).toBeNull();
  });
});

describe("кнопка «Не учитывать химикаты…»: химикаты очистных", () => {
  const steel: ChainInput = { targets: [{ resource: "steel", perDay: 50 }], year: 1960, quality: 0.6, recipe: {}, imports: [], excludeRaw: true };
  const water = (skip: boolean | undefined) => ({ treat: true, quality: 0.9, ...(skip !== undefined ? { skipTreatmentConsumables: skip } : {}) });

  it("включена — не в спросе, строкой (chemicalsSkipped); выключена — в спросе цепочки (итерация сходится)", () => {
    const on = calculateChain(data, { ...steel, water: water(true) });
    const sOn = on.utilities!.sewage!;
    expect(sOn.chemicalsPerDay).toBeGreaterThan(0);
    expect(sOn.chemicalsSkipped).toBe(true);
    expect(sOn.chemicalsInDemand).toBeUndefined();
    const before = on.nodes.chemicals?.demand ?? 0;

    const off = calculateChain(data, { ...steel, water: water(false) });
    const sOff = off.utilities!.sewage!;
    expect(sOff.chemicalsInDemand).toBe(true);
    expect(sOff.chemicalsSkipped).toBeUndefined();
    const hazardous = off.wastePath?.processing.consumables.find((c) => c.resource === "chemicals")?.perDay ?? 0;
    const treatment = off.nodes.chemicals!.demand - hazardous - sOff.chemicalsPerDay;
    expect(off.nodes.chemicals!.demand).toBeGreaterThan(before);
    // Остаток спроса — химикаты станций водоподготовки (в цепочке при выключенной кнопке).
    expect(treatment).toBeGreaterThanOrEqual(0);
    expect(off.warnings.some((w) => w.code === "chemicalsNotConverged")).toBe(false);
  });
  it("нет поля — как раньше: не в спросе, без «!»", () => {
    const r = calculateChain(data, { ...steel, water: water(undefined) });
    expect(r.utilities!.sewage!.chemicalsInDemand).toBeUndefined();
    expect(r.utilities!.sewage!.chemicalsSkipped).toBeUndefined();
  });
});
