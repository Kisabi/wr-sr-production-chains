// Мусор производства (SPEC, «Мусор»): модель по карточкам автора и таблице сообщества. Допуск 0.01 т — карточка округляет или отбрасывает знаки.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildBuilding,
  buildingWaste,
  calculateChain,
  decodeIni,
  emptyChainResult,
  isKnownToken,
  parseIni,
  splitWaste,
  staff,
  wasteForm,
  wasteVehicles,
  livestockCapacity,
  livestockMaxStock,
  livestockWaste,
  workerKgOf,
  inputShares,
  WASTE_UNKNOWN,
  type Building,
  type ChainInput,
  type GameData,
} from "../src/core";
import { buildWasteModel, type WasteModelConfig } from "../scripts/lib/wasteModel";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const model = data.wasteModel!;
const config = JSON.parse(readFileSync("scripts/config/waste-model.json", "utf8")) as WasteModelConfig;
const measurements = JSON.parse(readFileSync("test/fixtures/measurements-2026-12-13.json", "utf8")) as {
  wasteW78: { measured: { card: { wasteMaxTPerDay: number }; final: { mixed: Record<string, number>; hazardous: Record<string, number> }; early: { mixed: Record<string, number>; hazardous: Record<string, number> } } };
  wasteW79: { measured: { card: { wasteMaxTPerDay: number }; mixed: Record<string, number>; hazardous: Record<string, number> } };
  wasteW80: { measured: { card: { wasteMaxTPerDay: number }; mixed: { burnable: number; other: number } } };
  electronicsTankDlc3: { readings: { mixed: Record<string, number> }[]; withWorkers: { mixed: Record<string, number> } };
};
const { wasteW78, wasteW79, wasteW80, electronicsTankDlc3 } = measurements;
const fixture = (name: string, source: Building["source"]) =>
  buildBuilding(parseIni(decodeIni(new Uint8Array(readFileSync(`test/fixtures/waste/${name}.ini`)))), source);

/** Карточка — до 0.01 т (округление или отбрасывание знаков). */
const near = (got: number, card: number) => expect(Math.abs(got - card)).toBeLessThanOrEqual(0.01 + 1e-9);
const production = (id: string) => buildingWaste(data.buildings[id]!, model).production;

describe("мусор производства по карточкам (допуск 0.01 т)", () => {
  const cards: [string, number][] = [
    // vanilla
    ["vanilla:uranium_processing", 3.51], ["vanilla:chemical_plant", 1.37], ["vanilla:oil_rafinery_v2", 3.13], ["vanilla:plastics_factory", 1.95],
    ["vanilla:fabric_factory", 1.87], ["vanilla:clothing_factory", 0.03], ["vanilla:distillery", 2.39], ["vanilla:food_factory", 1.53],
    ["vanilla:steel_mill_v2", 11.67], ["vanilla:uranium_conversion", 0.63], ["vanilla:iron_processing", 6.84], ["vanilla:alumina_plant", 4.02],
    ["vanilla:aluminium_plant", 8.28], ["vanilla:panels_factory_v3", 0.46], ["vanilla:nuclear_fuel_plant", 2.15], ["vanilla:animal_farm", 1.13],
    ["vanilla:bauxite_processing", 2.5], ["vanilla:brick_factory_v2", 0.04], ["vanilla:cement_plant_v3", 7.19], ["vanilla:coal_processing", 9.75],
    ["vanilla:eletronic_components_factory", 0.05], ["vanilla:eletronic_factory", 0.07], ["vanilla:fertilizer_liquid_v2", 0.19],
    ["vanilla:explosive_factory", 0.06], ["vanilla:gravel_processing", 3.08], ["vanilla:mechanical_components_factory", 0.38],
    ["vanilla:slaughterhouse", 4.5], ["vanilla:sawmill", 2.08],
    // cwc
    ["cwc:chemical_plant_big", 15.94], ["cwc:CementPlant", 7.48], ["cwc:fabric_factory", 1.87],
    // dlc3
    ["dlc3:chemical_plant", 4.41], ["dlc3:clothing_factory", 0.03], ["dlc3:cement_plant", 3.69], ["dlc3:coal_processing", 6.5],
    ["dlc3:distillery_old", 2.39], ["dlc3:distillery_small", 0.9], ["dlc3:explosives_factory", 0.06], ["dlc3:food_factory_old", 1.5],
    ["dlc3:food_factory_small", 0.32], ["dlc3:fabric_factory", 1.87], ["dlc3:livestock_farm", 0.79], ["dlc3:mechanical_components_factory", 0.07],
    ["dlc3:prefab_factory", 0.35], ["dlc3:slaughterhouse", 3.15], ["dlc3:uranium_processing", 3.51], ["dlc3:uranium_conversion", 0.63],
    ["dlc3:nuclear_fuel_plant", 2.15], ["dlc3:iron_processing", 3.68], ["dlc3:electronic_components_factory", 0.05], ["dlc3:electronics_factory", 0.09],
    // dlc5
    ["dlc5:refinery", 3.49], ["dlc5:lox_plant", 0.03], ["dlc5:n2o4_plant", 4.65], ["dlc5:udmh_plant", 0.07],
  ];
  for (const [id, card] of cards) it(`${id}: ${card} т/сут`, () => near(production(id), card));

  it("мод «Big plastics factory» (200 работников: 10 chemicals + 90 oil + 48 МВт·ч → 22) — форма A, 6.30", () => {
    const b = fixture("plastik_big", { kind: "workshop", path: "2408350948/plastik/building.ini", workshopId: "2408350948", folder: "plastik" });
    expect(wasteForm(b, model)).toBe("A");
    near(buildingWaste(b, model).production, 6.3);
  });

  // Шахты: 1.75 % × фактический выпуск (полный штат, богатство 100 %).
  const mines: [string, number, number][] = [
    ["vanilla:coal_mine", 924, 16.17], ["vanilla:bauxite_mine", 22.5, 0.39], ["vanilla:gravel_mine_big", 350, 6.13], ["vanilla:iron_mine", 1000, 17.5],
    ["vanilla:uranium_mine", 75, 1.31], ["dlc3:mine_coal", 420, 7.35], ["dlc3:mine_iron", 500, 8.75], ["dlc3:mine_uranium", 56.25, 0.98],
  ];
  for (const [id, output, card] of mines) it(`${id}: выпуск ${output} → ${card} т/сут`, () => {
    expect(wasteForm(data.buildings[id]!, model)).toBe("mine");
    near(buildingWaste(data.buildings[id]!, model).production * output, card);
  });

  it("coal_mine в цепочке при выпуске 924: 16.17, состав CONST 50 / OTHER 50, опасных нет", () => {
    const r = calculateChain(data, { targets: [{ resource: "rawcoal", perDay: 924 }], year: 1990, quality: 1, recipe: { rawcoal: "vanilla:coal_mine" }, imports: [] });
    const w = r.buildings["vanilla:coal_mine"]!.waste!;
    near(w.production, 16.17);
    // + мусор работников по профилю шахты: CONST .11 / BIO .10 / BURN .12 / OTHER .10 из 0.43 кг.
    expect(w.mixedComposition.construction).toBeCloseTo(w.production / 2 + (w.workers * 0.11) / 0.43, 9);
    expect(w.mixedComposition.other).toBeCloseTo(w.production / 2 + (w.workers * 0.1) / 0.43, 9);
    expect(w.mixedComposition.bio).toBeCloseTo((w.workers * 0.1) / 0.43, 9);
    expect(w.mixedComposition.burnable).toBeCloseTo((w.workers * 0.12) / 0.43, 9);
    expect(w.hazardousComposition).toEqual({});
  });

  it("карьер без работников тоже даёт мусор (выпуск техники), урановая шахта — OTHER 100", () => {
    const id = "vanilla:gravelmine";
    const machines = { [id]: { vehicleId: data.defaultVehicle!, count: 3, noWorkers: true } };
    const r = calculateChain(data, { targets: [{ resource: "rawgravel", perDay: 100 }], year: 1990, quality: 1, recipe: { rawgravel: id }, imports: [], machines, producerMode: "fixed" });
    const w = r.buildings[id]!;
    expect(w.workers).toBe(0);
    expect(w.waste!.workers).toBe(0);
    expect(w.waste!.production).toBeCloseTo(0.0175 * w.produced.reduce((x, p) => x + p.perDay, 0), 9);
    expect(w.waste!.production).toBeGreaterThan(0);
    expect(buildingWaste(data.buildings["vanilla:uranium_mine"]!, model).shares).toEqual({ other: 1 });
  });
});

describe("форма — по порогу A0 ≥ 0.25 (не списком)", () => {
  // Форма B у зданий игры получается из правила; список — только для проверки (прежний formB конфига).
  const B = [
    "vanilla:clothing_factory", "vanilla:uranium_conversion", "vanilla:brick_factory", "vanilla:brick_factory_v2", "vanilla:eletronic_components_factory",
    "vanilla:eletronic_factory", "vanilla:explosive_factory", "vanilla:fertilizer_liquid", "vanilla:fertilizer_liquid_v2",
    "dlc3:clothing_factory", "dlc3:uranium_conversion", "dlc3:brick_factory_small", "dlc3:electronic_components_factory", "dlc3:electronics_factory",
    "dlc3:explosives_factory", "dlc3:mechanical_components_factory",
    "dlc5:udmh_plant",
  ];
  it("в модели нет списков форм; порог 0.25", () => {
    expect(model.thresholdA).toBe(0.25);
    expect((model as unknown as Record<string, unknown>).formB).toBeUndefined();
    expect((model as unknown as Record<string, unknown>).mineRule).toBeUndefined();
  });

  it("B у зданий игры — те же 17, что были списком; остальные производства с входами — A; lox — правило шахты", () => {
    const factories = Object.values(data.buildings).filter((b) => b.kind === "factory" && !b.wasteProductionDisabled);
    for (const b of factories) expect(wasteForm(b, model), b.id).toBe(b.id === "dlc5:lox_plant" ? "mineRule" : B.includes(b.id) ? "B" : "A");
  });

  it("vanilla и dlc3 mechanical_components различает только A0: 0.375 → A, 0.10 → B (0.075)", () => {
    expect(wasteForm(data.buildings["vanilla:mechanical_components_factory"]!, model)).toBe("A");
    expect(wasteForm(data.buildings["dlc3:mechanical_components_factory"]!, model)).toBe("B");
    near(production("vanilla:mechanical_components_factory"), 0.38);
    near(production("dlc3:mechanical_components_factory"), 0.07);
  });

  it("lox_plant — нет материальных входов → правило шахты: 1.75 % × 1.5 т = 0.026 (карточка 0.03), состав OTHER 100 %", () => {
    expect(data.buildings["dlc5:lox_plant"]!.consumption).toEqual([]);
    expect(wasteForm(data.buildings["dlc5:lox_plant"]!, model)).toBe("mineRule");
    const w = buildingWaste(data.buildings["dlc5:lox_plant"]!, model);
    expect(w.production).toBeCloseTo(0.0175 * 1.5, 12);
    expect(w.shares).toEqual({ other: 1 });
  });
});

describe("vehicles (контейнеры): X = норма × $WORKERS_NEEDED", () => {
  it("норма читается из ini: конверсия — только выход, топливный завод — вход и выход; больше ни у кого", () => {
    for (const p of ["vanilla", "dlc3"]) {
      expect(data.buildings[`${p}:uranium_conversion`]!.vehicleFlows).toEqual({ production: 1 });
      expect(data.buildings[`${p}:nuclear_fuel_plant`]!.vehicleFlows).toEqual({ consumption: 1, production: 1 });
    }
    expect(Object.values(data.buildings).filter((b) => b.vehicleFlows).length).toBe(4);
    expect(data.buildings["vanilla:uranium_conversion"]!.consumption.map((f) => f.resource)).not.toContain("vehicles");
  });

  it("конверсия: D = 2.208 + 48 − 0.96 − 80 < 0 → B 0.628 (карточка 0.63); инженеры не входят", () => {
    const b = data.buildings["vanilla:uranium_conversion"]!;
    expect(wasteVehicles(b)).toEqual({ in: 0, out: 80 });
    expect(wasteForm(b, model)).toBe("B");
    expect(production(b.id)).toBeCloseTo(0.0125 * (2.208 + 48), 9);
  });

  it("топливный завод: X_in = X_out = 50 сокращаются в A (2.153); в B остаётся X_in (W32 0.639)", () => {
    const b = data.buildings["vanilla:nuclear_fuel_plant"]!;
    expect(wasteVehicles(b)).toEqual({ in: 50, out: 50 });
    expect(production(b.id)).toBeCloseTo(0.05 * (0.4 + 0.75 + 42 - 0.095), 9);
    const noPower = { ...b, electricity: { ...b.electricity, processMW: 0 } };
    expect(buildingWaste(noPower, model).production).toBeCloseTo(0.0125 * (0.4 + 0.75 + 50), 9);
  });

  it("вес: только coal 0.1 (uf6 126 был входом vehicles: 1 + 50 / 0.40)", () => {
    expect(model.weights).toEqual({ coal: 0.1 });
    expect(1 + 50 / 0.4).toBe(126);
  });

  it("vehicles в составе — OTHER: топливный завод BURN 0.29 % (как в баке), OTHER ≈ 99 %", () => {
    const s = buildingWaste(data.buildings["vanilla:nuclear_fuel_plant"]!, model).shares;
    expect(s.burnable).toBeCloseTo((0.2 * 0.75) / 51.15, 9);
    expect(s.burnable!).toBeCloseTo(0.0029, 4);
    expect(s.other!).toBeGreaterThan(0.98);
  });
});

/** Здание игры с изменениями тест-мода (только числа из notes/reports/archive/2.1.0/waste-form-experiments.md; ini не нужен). */
const variant = (id: string, patch: { workers?: number; mwh?: number; consumption?: [string, number][]; production?: [string, number][] }): Building => {
  const b = data.buildings[id]!;
  const flows = (pairs: [string, number][]) => pairs.map(([resource, perWorkerDay]) => ({ resource, perWorkerDay }));
  return {
    ...b,
    ...(patch.workers !== undefined && { workers: patch.workers }),
    ...(patch.consumption && { consumption: flows(patch.consumption) }),
    ...(patch.production && { production: flows(patch.production) }),
    electricity: { ...b.electricity, processMW: patch.mwh !== undefined ? patch.mwh / 60 : b.electricity.processMW },
  };
};

describe("тест-моды W2–W41, W72–W77 (карточки автора 2026-12-08…09; допуск 0.01 т)", () => {
  const mech = "vanilla:mechanical_components_factory"; // steel 0.15 → mcomponents 0.1, штат 150, без электричества
  const cloth = "vanilla:clothing_factory"; // fabric 0.03 → clothes 0.015, штат 80
  const conv = "vanilla:uranium_conversion"; // yellowcake 0.025 + chemicals 0.0026 → uf6 0.012 + vehicles 1, штат 80 (+40), 48 МВт·ч
  const fuel = "vanilla:nuclear_fuel_plant"; // uf6 0.008 + chemicals 0.015 + vehicles 1 → nuclearfuel 0.0019 + vehicles 1, штат 50 (+70), 42 МВт·ч
  const convIn: [string, number][] = [["yellowcake", 0.025], ["chemicals", 0.0026]];
  const cases: [string, Building, "A" | "B" | "mineRule", number][] = [
    // серия 1: штат и порог
    ["W2 мех. детали", variant(mech, {}), "A", 0.38],
    ["W3 мех. детали, штат 40", variant(mech, { workers: 40 }), "B", 0.07],
    ["W4 dlc3 мех. детали, штат 150", variant("dlc3:mechanical_components_factory", { workers: 150 }), "A", 0.38],
    ["W5 штат 80", variant(mech, { workers: 80 }), "B", 0.15],
    ["W6 штат 100 (A0 = 0.25)", variant(mech, { workers: 100 }), "A", 0.25],
    ["W7 штат 120", variant(mech, { workers: 120 }), "A", 0.3],
    ["W8 штат 130", variant(mech, { workers: 130 }), "A", 0.32],
    ["W9 штат 140", variant(mech, { workers: 140 }), "A", 0.35],
    ["W10 швейная, штат 400", variant(cloth, { workers: 400 }), "A", 0.3],
    ["W11 швейная, штат 800", variant(cloth, { workers: 800 }), "A", 0.6],
    ["W12 конверсия без электричества", variant(conv, { mwh: 0 }), "B", 0.03],
    ["W13 конверсия, штат 400", variant(conv, { workers: 400 }), "B", 0.74],
    // серия 2: окрестность порога, электричество
    ["W14 штат 84 (A0 0.21)", variant(mech, { workers: 84 }), "B", 0.16],
    ["W15 штат 88 (A0 0.22)", variant(mech, { workers: 88 }), "B", 0.17],
    ["W16 штат 92 (A0 0.23)", variant(mech, { workers: 92 }), "B", 0.17],
    ["W17 штат 96 (A0 0.24)", variant(mech, { workers: 96 }), "B", 0.18],
    ["W18 штат 80 + 1 МВт·ч (A0 0.25)", variant(mech, { workers: 80, mwh: 1 }), "A", 0.25],
    ["W19 штат 80 + 4 МВт·ч", variant(mech, { workers: 80, mwh: 4 }), "A", 0.4],
    ["W20 швейная + 20 МВт·ч", variant(cloth, { mwh: 20 }), "A", 1.06],
    ["W21 конверсия, 10 МВт·ч", variant(conv, { mwh: 10 }), "B", 0.15],
    ["W22 конверсия, 100 МВт·ч", variant(conv, { mwh: 100 }), "A", 1.06],
    ["W23 конверсия, 200 МВт·ч", variant(conv, { mwh: 200 }), "A", 6.06],
    ["W24 переработка урана без электричества", variant("vanilla:uranium_processing", { mwh: 0 }), "A", 1.71],
    // серия 3: вычет X_out у конверсии (все — 200 МВт·ч)
    ["W25 конверсия, штат 160", variant(conv, { workers: 160, mwh: 200 }), "A", 2.12],
    ["W26 конверсия, штат 40", variant(conv, { workers: 40, mwh: 200 }), "A", 8.03],
    ["W27 uf6 0.006", variant(conv, { mwh: 200, production: [["uf6", 0.006]] }), "A", 6.09],
    ["W28 uf6 0.024", variant(conv, { mwh: 200, production: [["uf6", 0.024]] }), "A", 6.01],
    ["W29 выход — жёлтый кек", variant(conv, { mwh: 200, production: [["yellowcake", 0.012]] }), "A", 6.06],
    ["W30 выход — ядерное топливо", variant(conv, { mwh: 200, production: [["nuclearfuel", 0.012]] }), "A", 6.06],
    ["W31 вход — урановая руда", variant(conv, { mwh: 200, consumption: [["uranium", 0.025], ["chemicals", 0.0026]] }), "A", 6.06],
    ["W32 топливный завод без электричества", variant(fuel, { mwh: 0 }), "B", 0.64],
    ["W33 то же, uf6 0.016", variant(fuel, { mwh: 0, consumption: [["uf6", 0.016], ["chemicals", 0.015]] }), "B", 0.64],
    // серия 4: вес угля
    ["W34 мех. детали + coal 0.15 (k 0.55)", variant(mech, { consumption: [["steel", 0.15], ["coal", 0.15]] }), "A", 0.82],
    ["W35 мех. детали + coal 0.05 (k 0.775)", variant(mech, { consumption: [["steel", 0.15], ["coal", 0.05]] }), "A", 0.58],
    ["W36 мех. детали: steel → coal (A0 0.375 без веса → A, × 0.1)", variant(mech, { consumption: [["coal", 0.15]] }), "A", 0.04],
    ["W37 обогащение угля: выход gravel вместо coal", variant("vanilla:coal_processing", { production: [["gravel", 8]] }), "A", 9.75],
    ["W38 steel_mill_v2 + $WASTE_RESOURCE_RATIO (токен не действует)", variant("vanilla:steel_mill_v2", {}), "A", 11.67],
    ["W41 brick_factory_v2 + $WASTE_RESOURCE_RATIO (токен не действует)", variant("vanilla:brick_factory_v2", {}), "B", 0.04],
    // серия 7: материальные входы
    ["W72 мех. детали без входов", variant(mech, { consumption: [] }), "mineRule", 0.26],
    ["W73 без входов + 60 МВт·ч", variant(mech, { consumption: [], mwh: 60 }), "mineRule", 0.26],
    ["W74 вход — только вода 0.17", variant(mech, { consumption: [["water", 0.17]] }), "mineRule", 0.26],
    ["W75 lox + gravel 0.01", variant("dlc5:lox_plant", { consumption: [["gravel", 0.01]] }), "A", 1.59],
    ["W76 gravel 0.001 + 60 МВт·ч", variant(mech, { consumption: [["gravel", 0.001]], mwh: 60 }), "A", 2.26],
    ["W77 gravel 0.1 + 60 МВт·ч (вход = выходу)", variant(mech, { consumption: [["gravel", 0.1]], mwh: 60 }), "A", 3.0],
  ];
  for (const [name, b, form, card] of cases)
    it(`${name}: ${form} ${card}`, () => {
      expect(wasteForm(b, model)).toBe(form);
      near(buildingWaste(b, model).production, card);
    });

  it("W36: порог — по A0 без веса (0.375 → A → 0.0375), B дала бы 0.028", () => {
    const b = variant(mech, { consumption: [["coal", 0.15]] });
    expect(buildingWaste(b, model).production).toBeCloseTo(0.05 * 7.5 * 0.1, 9);
  });

  it("W37: уголь на выходе вычитается с весом 1 — vanilla coal_processing 9.75, как с гравием", () => {
    near(production("vanilla:coal_processing"), 9.75);
    expect(production("vanilla:coal_processing")).toBeCloseTo(buildingWaste(variant("vanilla:coal_processing", { production: [["gravel", 8]] }), model).production, 9);
  });

  it("правило шахты без входов: состав OTHER 100 %, вода и электричество в массу не входят", () => {
    const w = buildingWaste(variant(mech, { consumption: [["water", 0.17]], mwh: 60 }), model);
    expect(w.production).toBeCloseTo(0.0175 * 15, 9);
    expect(w.shares).toEqual({ other: 1 });
  });
});

describe("состав баков (замеры 2026-12-07…08; производство без работников)", () => {
  const split = (id: string, total: number) => {
    const w = buildingWaste(data.buildings[id]!, model);
    return splitWaste(total, w.shares, 0, model);
  };
  const nearAll = (got: Partial<Record<string, number>>, want: Record<string, number>) => {
    for (const [k, v] of Object.entries(want)) near(got[k] ?? 0, v);
    for (const k of Object.keys(got)) if (!(k in want)) near(got[k] ?? 0, 0);
  };

  it("cwc:chemical_plant_big: масса 15.9425 (карточка 15.94); баки 15.47 т за 0.97 сут и 16.72 т за 1.049 сут", () => {
    const p = production("cwc:chemical_plant_big");
    expect(p).toBeCloseTo(15.9425, 9);
    near(p * 0.97, 15.47);
    near(p * 1.049, 16.72);
  });

  it("cwc:chemical_plant_big (15.47 т): смешанный CONST 1.76 / BIO 0.97 / BURN 6.18 / OTHER 1.54, опасный CONST 0.75 / BIO 0.42 / BURN 2.65 / HAZ 0.52 / OTHER 0.66", () => {
    const s = split("cwc:chemical_plant_big", 15.47);
    nearAll(s.mixedComposition, { construction: 1.76, bio: 0.97, burnable: 6.18, other: 1.54 });
    nearAll(s.hazardousComposition, { construction: 0.75, bio: 0.42, burnable: 2.65, hazardous: 0.52, other: 0.66 });
  });

  it("vanilla:chemical_plant (чистый замер, 2.23 т): смешанный CONST 0.25 / BIO 0.14 / BURN 0.89 / OTHER 0.22, опасный 0.11 / 0.06 / 0.38 / 0.08 / 0.10; опасный 32 %", () => {
    const s = split("vanilla:chemical_plant", 2.23);
    nearAll(s.mixedComposition, { construction: 0.25, bio: 0.14, burnable: 0.89, other: 0.22 });
    nearAll(s.hazardousComposition, { construction: 0.11, bio: 0.06, burnable: 0.38, hazardous: 0.08, other: 0.1 });
    expect(s.hazardous / 2.23).toBeCloseTo(0.32, 2);
  });

  it("n2o4: опасный 65 %, внутри HAZ 77 / BURN 9 / OTHER 14", () => {
    const s = split("dlc5:n2o4_plant", 4.65);
    expect(s.hazardous / 4.65).toBeCloseTo(0.65, 2);
    const h = s.hazardousComposition;
    expect(h.hazardous! / s.hazardous).toBeCloseTo(0.77, 2);
    expect(h.burnable! / s.hazardous).toBeCloseTo(0.09, 2);
    expect(h.other! / s.hazardous).toBeCloseTo(0.14, 2);
  });

  it("НПЗ: опасный 37 %, смешанный BURN 89 / OTHER 11", () => {
    const s = split("vanilla:oil_rafinery_v2", 3.13);
    expect(s.hazardous / 3.13).toBeCloseTo(0.37, 2);
    expect(s.mixedComposition.burnable! / (s.mixed)).toBeCloseTo(0.89, 2);
    expect(s.mixedComposition.other! / s.mixed).toBeCloseTo(0.11, 2);
  });

  it("steel_mill_v2 (11.04 т): METAL 1.86 / BURN 1.22 / OTHER 7.43 / ASH 0.52", () => {
    nearAll(split("vanilla:steel_mill_v2", 11.04).mixedComposition, { metal: 1.86, burnable: 1.22, other: 7.43, ash: 0.52 });
  });

  it("cement_v3 (6.22 т): CONST 4.92 / BURN 0.05 / OTHER 1.23 / ASH 0.02", () => {
    nearAll(split("vanilla:cement_plant_v3", 6.22).mixedComposition, { construction: 4.92, burnable: 0.05, other: 1.23, ash: 0.02 });
  });

  it("iron_processing: 20 / 10 / 70 % (CONST / METAL / OTHER)", () => {
    const w = buildingWaste(data.buildings["vanilla:iron_processing"]!, model);
    expect(w.shares.construction).toBeCloseTo(0.2, 9);
    expect(w.shares.metal).toBeCloseTo(0.1, 9);
    expect(w.shares.other).toBeCloseTo(0.7, 9);
  });

  it("uranium_conversion: опасный 46 %, внутри HAZ 50 %", () => {
    const s = split("vanilla:uranium_conversion", 0.63);
    expect(s.hazardous / 0.63).toBeCloseTo(0.46, 2);
    expect(s.hazardousComposition.hazardous! / s.hazardous).toBeCloseTo(0.5, 2);
  });

  it("nuclear_fuel: профиль uf6 HAZ 0.8 / OTHER 0.2 (замер W78 2026-12-13, M-35 закрыт)", () => {
    expect((model as unknown as Record<string, unknown>).compositionOverrides).toBeUndefined();
    expect(model.profiles.uf6).toEqual({ hazardous: 0.8, other: 0.2 });
  });

  it("nuclear_fuel: бак автора 2026-12-09 (смешанный 3.24 = BURN .01 / OTHER 3.23; опасный 1.45 = HAZ .06 / OTHER 1.38; всего 4.69) — в пределах округления 0.005 т", () => {
    const total = 4.69;
    const s = split("vanilla:nuclear_fuel_plant", total);
    // HAZ в общей массе: 0.06 ± 0.005 → 1.17–1.39 %; модель 1.36 % (замер 1.28 %, в пределах округления)
    const haz = s.hazardousComposition.hazardous! / total;
    expect(haz).toBeCloseTo(0.01359, 4);
    expect(haz).toBeGreaterThanOrEqual(0.055 / total);
    expect(haz).toBeLessThanOrEqual(0.065 / total);
    // доля опасного контейнера: бак 30.9 %; модель 30.95 %
    expect(s.hazardous / total).toBeCloseTo(0.3095, 3);
    expect(Math.abs(s.hazardous - 1.45)).toBeLessThan(0.005 + 1e-9);
    // HAZ в опасном: бак 4.1 % (3.8–4.5 % с округлением); модель 4.4 %
    const inHaz = s.hazardousComposition.hazardous! / s.hazardous;
    expect(inHaz).toBeCloseTo(0.0439, 3);
    expect(inHaz).toBeGreaterThanOrEqual(0.055 / 1.455);
    expect(inHaz).toBeLessThanOrEqual(0.065 / 1.445);
    // смешанный: BURN ≈ 0.3 % (0.01 т), OTHER почти весь
    expect(s.mixedComposition.burnable!).toBeLessThan(0.015);
    expect(s.mixedComposition.other! / s.mixed).toBeGreaterThan(0.99);
  });

  it("uranium_conversion (uf6 только на выходе) от профиля uf6 не зависит: доли как до правки M-35", () => {
    const w = buildingWaste(data.buildings["vanilla:uranium_conversion"]!, model);
    expect(w.shares.other).toBeCloseTo(0.7529, 3);
    expect(w.production).toBeCloseTo(0.628, 3);
    expect(w.shares.hazardous ?? 0).toBeCloseTo(0.2471 - (w.shares.burnable ?? 0), 3);
  });

  it("udmh (fuel 0.7 / 0.2 / 0.1, замер 4 точек 2026-12-13, M-29 закрыт): смешанный BURN 69 / OTHER 31 % производства; опасный 54.5 % (в игре 54–55 %)", () => {
    const s = split("dlc5:udmh_plant", 1);
    expect(s.mixedComposition.burnable! / s.mixed).toBeCloseTo(0.692, 2);
    expect(s.mixedComposition.other! / s.mixed).toBeCloseTo(0.308, 2);
    expect(Math.abs(s.hazardous - 0.545)).toBeLessThan(0.01);
    // состав мусора производства: горючие .45 / опасные .35 / прочие .20 (из опасного контейнера и смешанного)
    const p = s.hazardous + s.mixed;
    expect((s.mixedComposition.burnable! + s.hazardousComposition.burnable!) / p).toBeCloseTo(0.45, 2);
    expect(s.hazardousComposition.hazardous! / p).toBeCloseTo(0.35, 2);
    expect((s.mixedComposition.other! + s.hazardousComposition.other!) / p).toBeCloseTo(0.2, 2);
  });

  it("W78 (uf6 40 т/сут на nuclear_fuel_plant, замер 2026-12-13, M-35): форма A, карточка 2.00; профиль uf6 0.8 / 0.2; итог и ранний снимок баков сходятся в 0.01 т", () => {
    const m = wasteW78;
    expect(model.profiles.uf6).toEqual({ hazardous: 0.8, other: 0.2 });
    // мод: nuclear_fuel_plant, uf6 0.8 на работника (50 × 0.8 = 40 т/сут), chemicals и электричество процесса убраны; vehicles 50 (контейнеры) остаются
    const base = data.buildings["vanilla:nuclear_fuel_plant"]!;
    const mod: Building = { ...base, consumption: [{ resource: "uf6", perWorkerDay: 0.8 }], electricity: { ...base.electricity, processMW: 0 } };
    const w = buildingWaste(mod, model);
    expect(w.form).toBe("A");
    near(w.production, m.measured.card.wasteMaxTPerDay);
    for (const snap of [m.measured.final, m.measured.early]) {
      const total = Object.values(snap.mixed).reduce((s, v) => s + v, 0) + Object.values(snap.hazardous).reduce((s, v) => s + v, 0);
      const s = splitWaste(total, w.shares, 0, model);
      nearAll(s.mixedComposition, snap.mixed);
      nearAll(s.hazardousComposition, snap.hazardous);
    }
    // прежняя оценка 0.7 / 0.3 по итоговому снимку уже не сходится
    const finalTotal = 2.0 + 1.57 + 0.86;
    const oldModel = { ...model, profiles: { ...model.profiles, uf6: { hazardous: 0.7, other: 0.3 } } };
    const old = splitWaste(finalTotal, buildingWaste(mod, oldModel).shares, 0, oldModel);
    expect(Math.abs((old.hazardousComposition.hazardous ?? 0) - m.measured.final.hazardous.hazardous!)).toBeGreaterThan(0.1);
  });

  it("W79 (fuel один на входе, замер 2026-12-13, M-54): форма A, карточка 2.31; профиль fuel 0.7 / 0.2 / 0.1; баки сходятся в 0.01 т", () => {
    const m = wasteW79;
    expect(model.profiles.fuel).toEqual({ burnable: 0.7, hazardous: 0.2, other: 0.1 });
    // мод: udmh_plant с одним входом fuel 0.2 на работника (chemicals убраны)
    const base = data.buildings["dlc5:udmh_plant"]!;
    const mod: Building = { ...base, consumption: [{ resource: "fuel", perWorkerDay: 0.2 }] };
    const w = buildingWaste(mod, model);
    expect(w.form).toBe("A");
    near(w.production, m.measured.card.wasteMaxTPerDay);
    const total = Object.values(m.measured.mixed).reduce((s, v) => s + v, 0) + Object.values(m.measured.hazardous).reduce((s, v) => s + v, 0);
    const s = splitWaste(total, w.shares, 0, model);
    nearAll(s.mixedComposition, m.measured.mixed);
    nearAll(s.hazardousComposition, m.measured.hazardous);
  });

  it("W80 (boards один на входе, замер 2026-12-13, M-54): форма A, карточка 2.78; профиль boards 0.95 / 0.05; опасного бака нет; старый 0.9 / 0.1 не сходится", () => {
    const m = wasteW80;
    expect(model.profiles.boards).toEqual({ burnable: 0.95, other: 0.05 });
    // мод: electronics_factory с одним входом boards 0.4 на работника, без годовых токенов
    const { yearFactors: _y, ...base } = data.buildings["dlc3:electronics_factory"]!;
    const mod: Building = { ...base, consumption: [{ resource: "boards", perWorkerDay: 0.4 }] };
    const w = buildingWaste(mod, model);
    expect(w.form).toBe("A");
    near(w.production, m.measured.card.wasteMaxTPerDay);
    const total = m.measured.mixed.burnable + m.measured.mixed.other;
    const s = splitWaste(total, w.shares, 0, model);
    expect(s.hazardous).toBe(0);
    nearAll(s.mixedComposition, m.measured.mixed);
    const old = splitWaste(total, { burnable: 0.9, other: 0.1 }, 0, model);
    expect(Math.abs(old.mixedComposition.burnable! - m.measured.mixed.burnable)).toBeGreaterThan(0.1);
  });

  it("бак dlc3:electronics_factory (5 показаний 2026-12-13, C10c): boards 0.95 / 0.05 сходится в 0.01 т, старый 0.9 / 0.1 — нет", () => {
    const b = data.buildings["dlc3:electronics_factory"]!;
    const w = buildingWaste(b, model);
    const old = buildingWaste(b, { ...model, profiles: { ...model.profiles, boards: { burnable: 0.9, other: 0.1 } } });
    let oldFails = 0;
    for (const r of electronicsTankDlc3.readings) {
      const { total, ...kinds } = r.mixed;
      nearAll(splitWaste(total!, w.shares, 0, model).mixedComposition, kinds as Record<string, number>);
      const o = splitWaste(total!, old.shares, 0, model).mixedComposition;
      if (["burnable", "other"].some((k) => Math.abs((o[k as "other"] ?? 0) - (kinds[k] ?? 0)) > 0.005 + 1e-9)) oldFails++;
    }
    expect(oldFails).toBe(2);
    // с работниками: био 0.02 — только от них (W = 6 × био; горючие −2 × био, прочие −3 × био)
    const m = electronicsTankDlc3.withWorkers.mixed;
    const bio = m.bio!;
    const prod = { metal: m.metal!, plastic: m.plastic!, burnable: m.burnable! - 2 * bio, other: m.other! - 3 * bio };
    const p = Object.values(prod).reduce((a, v) => a + v, 0);
    for (const [k, v] of Object.entries(prod)) expect(v / p).toBeCloseTo(w.shares[k as "other"]!, 1);
  });

  it("контейнеры: есть HAZ — опасный = HAZ + 0.3 × остальное, смешанный = 0.7 × остальное; нет — всё в смешанный", () => {
    expect(model.hazardShare).toBe(0.3);
    const s = splitWaste(10, { hazardous: 0.2, other: 0.8 }, 0, model);
    expect(s.hazardous).toBeCloseTo(2 + 0.3 * 8, 9);
    expect(s.mixed).toBeCloseTo(0.7 * 8, 9);
    const t = splitWaste(10, { burnable: 0.4, other: 0.6 }, 0, model);
    expect(t.hazardous).toBe(0);
    expect(t.mixed).toBe(10);
  });

  it("в составе только опасные — весь мусор в опасный контейнер (бак W59: 100 % опасные, смешанный 0)", () => {
    const s = splitWaste(26.52, { hazardous: 1 }, 0, model);
    expect(s.hazardous).toBeCloseTo(26.52, 9);
    expect(s.mixed).toBe(0);
    expect(s.mixedComposition).toEqual({});
  });

  it("входы без профиля (моды) — «не определён», в смешанный; опасный — только от известной части", () => {
    const sh = inputShares(new Map([["chemicals", 1], ["modium", 1]]), model);
    expect(sh[WASTE_UNKNOWN]).toBeCloseTo(0.5, 9);
    const s = splitWaste(1, sh, 0, model);
    expect(s.mixedComposition[WASTE_UNKNOWN]).toBeCloseTo(0.5, 9);
    expect(s.hazardousComposition[WASTE_UNKNOWN]).toBeUndefined();
  });
});

describe("год: мусор от базовых значений ini (гайд Steam 3360799886, п. 4.1)", () => {
  const ids = ["vanilla:eletronic_components_factory", "vanilla:eletronic_factory", "dlc3:electronic_components_factory", "dlc3:electronics_factory"];

  it("зданий с yearFactors ровно четыре, все B; карточки (1960) 0.05 / 0.07 / 0.05 / 0.09 сходятся в 0.01", () => {
    expect(Object.values(data.buildings).filter((b) => b.yearFactors).map((b) => b.id).sort()).toEqual([...ids].sort());
    const cards = [0.05, 0.07, 0.05, 0.09];
    ids.forEach((id, i) => {
      expect(wasteForm(data.buildings[id]!, model)).toBe("B");
      near(production(id), cards[i]!);
    });
    expect(production("vanilla:eletronic_components_factory")).toBeCloseTo(0.0525, 4);
    expect(production("vanilla:eletronic_factory")).toBeCloseTo(0.0656, 4);
    expect(production("dlc3:electronic_components_factory")).toBeCloseTo(0.045, 4);
    expect(production("dlc3:electronics_factory")).toBeCloseTo(0.0938, 4);
  });

  it("от года не зависит: 1960 и 2053 дают одно и то же", () => {
    const b = data.buildings["dlc3:electronic_components_factory"]!;
    const at = (year: number) => calculateChain(data, { targets: [{ resource: "ecomponents", perDay: 0.001 }], year, quality: 1, recipe: { ecomponents: b.id }, imports: ["gravel", "steel", "chemicals"] }).buildings[b.id]!.waste!.production;
    expect(at(1960)).toBeCloseTo(at(2053), 12);
    const e = data.buildings["dlc3:electronics_factory"]!;
    for (const year of [1960, 2053]) {
      const out = calculateChain(data, { targets: [{ resource: "eletronics", perDay: 0.001 }], year, quality: 1, recipe: { eletronics: e.id }, imports: ["ecomponents", "boards", "mcomponents"] });
      near(out.buildings[e.id]!.waste!.production, 0.09);
    }
  });
});

describe("без производственного мусора", () => {
  it("флаг $WASTE_PRODUCTION_DISABLE у станций водоподготовки, переработки отходов и нефтяной вышки", () => {
    for (const id of ["vanilla:water_treatment_big", "vanilla:water_treatment_small", "dlc3:water_treatment", "dlc3:water_treatment_small", "vanilla:oil_mine"]) {
      expect(data.buildings[id]!.wasteProductionDisabled, id).toBe(true);
      expect(wasteForm(data.buildings[id]!, model)).toBe("none");
    }
  });

  it("водяные скважины, водозабор и лесопункты флага не имеют — перечислены в конфиге", () => {
    const ids = ["vanilla:water_well_big", "vanilla:water_well_small", "vanilla:water_to_water", "dlc3:water_well", "dlc3:water_well_small", "vanilla:woodcutting_post", "dlc3:h_woodcutting_post", "cwc:woodcutting_post_big"];
    expect([...model.noProduction].sort()).toEqual([...ids].sort());
    for (const id of ids) {
      expect(data.buildings[id]!.wasteProductionDisabled, id).toBeUndefined();
      expect(wasteForm(data.buildings[id]!, model)).toBe("none");
      expect(buildingWaste(data.buildings[id]!, model).production).toBe(0);
    }
  });

  it("каждая шахта: либо залежь модели, либо без мусора (флаг или список)", () => {
    for (const b of Object.values(data.buildings).filter((x) => x.kind === "mine")) {
      const f = wasteForm(b, model);
      expect(f === "mine" || f === "none", b.id).toBe(true);
      if (f === "mine") expect(model.mines[b.typeToken]).toBeDefined();
    }
  });
});

describe("мусор работников (кг/чел/сут по карточке «na pracownika»)", () => {
  it("заводы и водоподготовка 0.60, шахты/карьеры/лесопункты 0.43, водяные скважины 0.20", () => {
    expect([model.workerKg, model.workerKgMining, model.workerKgWell]).toEqual([0.6, 0.43, 0.2]);
    expect(workerKgOf(data.buildings["vanilla:uranium_processing"]!, model)).toBe(0.6);
    expect(workerKgOf(data.buildings["vanilla:water_treatment_big"]!, model)).toBe(0.6);
    expect(workerKgOf(data.buildings["vanilla:coal_mine"]!, model)).toBe(0.43);
    expect(workerKgOf(data.buildings["vanilla:gravelmine"]!, model)).toBe(0.43);
    expect(workerKgOf(data.buildings["vanilla:woodcutting_post"]!, model)).toBe(0.43);
    for (const id of ["vanilla:water_well_big", "vanilla:water_well_small", "vanilla:water_to_water", "dlc3:water_well", "dlc3:water_well_small"]) expect(workerKgOf(data.buildings[id]!, model), id).toBe(0.2);
  });

  it("люди = работники + с высшим образованием; не зависит от выпуска", () => {
    const u = data.buildings["vanilla:uranium_processing"]!;
    expect(buildingWaste(u, model).workers).toBeCloseTo((0.6 * staff(u)) / 1000, 12);
    expect(buildingWaste(data.buildings["vanilla:coal_mine"]!, model).workers).toBeCloseTo((0.43 * 220) / 1000, 12);
    expect(buildingWaste(data.buildings["vanilla:water_well_big"]!, model).workers).toBeCloseTo((0.2 * staff(data.buildings["vanilla:water_well_big"]!)) / 1000, 12);
  });

  it("работники — в смешанный, от построенных зданий; производство — по загрузке (Без излишков)", () => {
    const b = data.buildings["vanilla:plastics_factory"]!;
    const half = 6.6 / 2;
    const base: ChainInput = { targets: [{ resource: "plastics", perDay: half }], year: 1990, quality: 1, recipe: {}, imports: ["chemicals", "oil"] };
    const full = calculateChain(data, base).buildings[b.id]!.waste!;
    const exact = calculateChain(data, { ...base, exactLoad: true }).buildings[b.id]!.waste!;
    const per = buildingWaste(b, model);
    expect(full.production).toBeCloseTo(per.production, 9);
    expect(exact.production).toBeCloseTo(per.production / 2, 9);
    expect(exact.workers).toBeCloseTo(per.workers, 12);
    expect(exact.mixed).toBeCloseTo(exact.production - exact.hazardous + per.workers, 9);
  });

  it("станция водоподготовки: производства нет, работники остаются", () => {
    const b = data.buildings["vanilla:water_treatment_big"]!;
    const w = buildingWaste(b, model);
    expect(w.production).toBe(0);
    expect(w.workers).toBeCloseTo((0.6 * staff(b)) / 1000, 12);
  });
});

describe("хранение скота — отдельно от контейнеров", () => {
  it("склад из ini: ферма 35 т, бойня 15 т, dlc3 ферма 25 т; 0.3 % → био, 1.5 % → удобрения (1 : 5)", () => {
    expect(livestockCapacity(data.buildings["vanilla:animal_farm"]!)).toBe(35);
    expect(livestockCapacity(data.buildings["vanilla:slaughterhouse"]!)).toBe(15);
    expect(livestockCapacity(data.buildings["dlc3:livestock_farm"]!)).toBe(25);
    expect(livestockCapacity(data.buildings["vanilla:steel_mill_v2"]!)).toBe(0);
    const r = calculateChain(data, { targets: [{ resource: "meat", perDay: 0.1 }], year: 1990, quality: 1, recipe: {}, imports: ["plants"] });
    const farm = r.buildings["vanilla:animal_farm"]!;
    const slaughter = r.buildings["vanilla:slaughterhouse"]!;
    expect(farm.waste!.livestock.bio).toBeCloseTo(farm.count * 35 * 0.75 * 0.003, 12);
    expect(farm.waste!.livestock.fertiliser).toBeCloseTo(farm.count * 35 * 0.75 * 0.015, 12);
    expect(slaughter.waste!.livestock.fertiliser / slaughter.waste!.livestock.bio).toBeCloseTo(5, 9);
    expect(r.waste!.livestock.bio).toBeCloseTo(farm.waste!.livestock.bio + slaughter.waste!.livestock.bio, 12);
  });

  it("M-52: максимум склада = 0.75 × ёмкость ini — замер карточек: 26.25 / 18.75 / 11.25 т", () => {
    const stock = (id: string) => livestockMaxStock(livestockCapacity(data.buildings[id]!), data.wasteModel!);
    expect(stock("vanilla:animal_farm")).toBeCloseTo(26.25, 9);
    expect(stock("dlc3:livestock_farm")).toBeCloseTo(18.75, 9);
    expect(stock("vanilla:slaughterhouse")).toBeCloseTo(11.25, 9);
    const f = livestockWaste(livestockCapacity(data.buildings["vanilla:animal_farm"]!), data.wasteModel!);
    expect(f.bio).toBeCloseTo(0.07875, 9);
    expect(f.fertiliser).toBeCloseTo(0.39375, 9);
  });

  it("в итоги контейнеров не входит", () => {
    const r = calculateChain(data, { targets: [{ resource: "meat", perDay: 0.1 }], year: 1990, quality: 1, recipe: {}, imports: ["plants"] });
    const sum = (c: Partial<Record<string, number>>) => Object.values(c).reduce((x: number, v) => x + (v ?? 0), 0);
    const w = r.waste!;
    expect(w.livestock.bio).toBeGreaterThan(0);
    expect(sum(w.mixedComposition)).toBeCloseTo(w.mixed, 9);
    expect(sum(w.hazardousComposition)).toBeCloseTo(w.hazardous, 9);
  });
});

describe("в цепочке: только построенные здания", () => {
  const steel: ChainInput = { targets: [{ resource: "steel", perDay: 43 }], year: 1990, quality: 1, recipe: { steel: "vanilla:steel_mill_v2" }, imports: [] };

  it("итог цепочки — сумма строк", () => {
    const r = calculateChain(data, steel);
    const rows = Object.values(r.buildings).map((b) => b.waste!);
    expect(r.waste!.production).toBeCloseTo(rows.reduce((s, w) => s + w.production, 0), 9);
    expect(r.waste!.mixed).toBeCloseTo(rows.reduce((s, w) => s + w.mixed, 0), 9);
    expect(r.waste!.hazardous).toBeCloseTo(rows.reduce((s, w) => s + w.hazardous, 0), 9);
    expect(r.waste!.workers).toBeCloseTo(rows.reduce((s, w) => s + w.workers, 0), 9);
  });

  it("сумма составов = итогам контейнеров (строки и цепочка; ядерное топливо: шахта, обогащение, завод)", () => {
    const sum = (c: Partial<Record<string, number>>) => Object.values(c).reduce((x: number, v) => x + (v ?? 0), 0);
    const fuel = calculateChain(data, { targets: [{ resource: "nuclearfuel", perDay: 1 }], year: 1990, quality: 1, recipe: {}, imports: [] });
    const all = [...Object.values(fuel.buildings).map((b) => b.waste!), fuel.waste!, calculateChain(data, steel).waste!];
    expect(fuel.waste!.hazardous).toBeGreaterThan(0);
    for (const w of all) {
      expect(sum(w.mixedComposition)).toBeCloseTo(w.mixed, 9);
      expect(sum(w.hazardousComposition)).toBeCloseTo(w.hazardous, 9);
      expect(sum(w.mixedComposition) + sum(w.hazardousComposition)).toBeCloseTo(w.production + w.workers, 9);
      expect(w.mixedComposition.hazardous).toBeUndefined();
    }
  });

  it("«Уже есть» на все входы: мусор только у сталелитейного", () => {
    const r = calculateChain(data, { ...steel, existing: { coal: "all", iron: "all" } });
    expect(Object.keys(r.buildings)).toEqual(["vanilla:steel_mill_v2"]);
    near(r.waste!.production, 11.67);
  });

  it("импорт и «Исключить сырьё»: шахты не строятся — мусора шахт нет", () => {
    const imported = calculateChain(data, { ...steel, imports: ["coal", "iron"] });
    expect(Object.keys(imported.buildings)).toEqual(["vanilla:steel_mill_v2"]);
    const raw = calculateChain(data, { ...steel, excludeRaw: true });
    for (const id of Object.keys(raw.buildings)) expect(data.buildings[id]!.kind).not.toBe("mine");
    expect(raw.waste!.production).toBeLessThan(calculateChain(data, steel).waste!.production);
  });

  it("мусор — не выход и не излишек цепочки", () => {
    const r = calculateChain(data, steel);
    for (const s of r.surplus) expect(s.resource.startsWith("waste")).toBe(false);
    for (const n of Object.keys(r.nodes)) expect(n.startsWith("waste")).toBe(false);
  });

  it("нет модели в данных — мусора нет", () => {
    const { wasteModel: _m, ...bare } = data;
    const r = calculateChain(bare, steel);
    expect(r.waste).toBeNull();
    expect(Object.values(r.buildings).every((b) => b.waste === undefined)).toBe(true);
    expect(emptyChainResult().waste).toBeNull();
  });
});

describe("сборка модели (scripts/lib/wasteModel.ts)", () => {
  const built = buildWasteModel(config, Object.values(data.buildings));

  it("data.json собран из текущего конфига, предупреждений нет", () => {
    expect(built.model).toEqual(model);
    expect(built.warnings).toEqual([]);
  });

  it("отчёт: здания по вычисленным формам — A 47, B 17, правило шахты только lox", () => {
    expect(built.forms.A.length).toBe(47);
    expect(built.forms.B.length).toBe(17);
    expect(built.forms.mineRule).toEqual(["dlc5:lox_plant"]);
  });

  it("входов без профиля нет; выведенных профилей нет (fuel, boards, uf6 — прямые замеры W78–W80)", () => {
    expect(built.unprofiled).toEqual({});
    expect(config.derivedProfiles).toEqual([]);
  });

  it("токен $WASTE_PRODUCTION_DISABLE известен и разбирается", () => {
    expect(isKnownToken("WASTE_PRODUCTION_DISABLE")).toBe(true);
    const b = fixture("disable", { kind: "vanilla", path: "media_soviet/buildings_types/disable.ini" });
    expect(b.wasteProductionDisabled).toBe(true);
    expect(b.raw).toBeUndefined();
  });

  it("ошибки конфига попадают в предупреждения", () => {
    const bad = { ...config, noProduction: [...config.noProduction, "vanilla:nope"], profiles: { ...config.profiles, x: { other: 0.5 } }, workerKgWell: 0.3 };
    const w = buildWasteModel(bad, Object.values(data.buildings)).warnings.join("\n");
    expect(w).toContain("vanilla:nope");
    expect(w).toContain("профиль x");
    expect(w).toContain("workerKinds.well");
  });
});
