// Путь переработки мусора (этап 2.4.0, шаг 2; SPEC «Мусор» → «Переработка мусора»). Допуск 0.001, если не сказано иное.
// Числа примеров — notes/reports/archive/2.4.0/plan-2.4.0.md §2.3 (пересчитаны по замерам C1, C9, C11); замеры — фикстуры measurements-2026-12-13 / -15.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildBuilding,
  buildingWaste,
  calculateChain,
  dumpFill,
  incinerate,
  livestockWaste,
  parseIni,
  sortStep,
  splitWaste,
  WASTE_KIND_RESOURCE,
  wastePath,
  workersWaste,
  type ChainInput,
  type GameData,
  type WasteAmounts,
  type WasteComposition,
  type WasteKind,
} from "../src/core";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const model = data.wasteModel!;
const infra = data.wasteInfra!;
const m13 = JSON.parse(readFileSync("test/fixtures/measurements-2026-12-13.json", "utf8")) as {
  treatmentPlantV2: { input: Record<string, number>; share: number; processed: number; output: { waste_gravel: number; waste_aluminium: number; mixed: Record<string, number> }; lostToxic: number; chemicals: number };
  incineratorPowerplant: { input: Record<string, number>; output: { waste_gravel: number; waste_aluminium: number; ash: number } };
  livestock: { stockT: number; bioPerDay: number; fertiliserPerDay: number };
};
const m15 = JSON.parse(readFileSync("test/fixtures/measurements-2026-12-15.json", "utf8")) as {
  primarySorting: { producer: string; sorted: { waste_steel: number }; mixed: { waste_burnable: number; waste_other: number; waste_ash: number; waste_bio: number } };
  treatmentPlantLowLoad: { inputT: number; chemicalsUsed: number };
  ashLossLong: Record<"waste_storage_basic_small" | "waste_storage_crane_small" | "waste_storage_basic_big" | "waste_storage_crane_big_rail", { readings: [string, number][]; days: number; perDay: number }> & {
    c2Days: number;
    model: Record<string, number>;
  };
};

const near = (got: number | undefined, want: number, tol = 0.001) => expect(Math.abs((got ?? 0) - want)).toBeLessThanOrEqual(tol + 1e-9);
const sum = (c: WasteComposition) => Object.values(c).reduce((s, v) => s + (v ?? 0), 0);
const infraOf = (id: string) => infra.find((b) => b.id === id)!;

/** Мусор одного здания при полном выпуске; workers = false — без мусора работников (как в баке до конца смены). */
function one(id: string, workers = true): WasteAmounts {
  const w = buildingWaste(data.buildings[id]!, model);
  return splitWaste(w.production, w.shares, workers ? w.workers : 0, model, w.livestockCapacity, w.workerShares);
}

/** Состав из ключей-ресурсов фикстуры (waste_gravel, fertiliser, …) в виды. */
const KIND: Record<string, WasteKind> = Object.fromEntries(Object.entries(WASTE_KIND_RESOURCE).map(([k, r]) => [r, k as WasteKind]));
const kinds = (r: Record<string, number>, factor = 1): WasteComposition => {
  const out: WasteComposition = {};
  for (const [res, v] of Object.entries(r)) if (KIND[res]) out[KIND[res]] = v * factor;
  return out;
};
const withHazardous = (c: WasteComposition): WasteAmounts => ({ production: 0, mixed: 0, hazardous: sum(c), workers: 0, mixedComposition: {}, hazardousComposition: c, livestock: { bio: 0, fertiliser: 0 } });
const withMixed = (c: WasteComposition): WasteAmounts => ({ production: 0, mixed: sum(c), hazardous: 0, workers: 0, mixedComposition: c, hazardousComposition: {}, livestock: { bio: 0, fertiliser: 0 } });

describe("wastePath: пример 1 §2.3 — vanilla:steel_mill_v2 (500 работников)", () => {
  const steel = one("vanilla:steel_mill_v2");
  const r = wastePath(steel, infra, model);

  it("вход: смешанный 11.968, опасного нет", () => {
    near(steel.mixed, 11.968);
    expect(steel.hazardous).toBe(0);
  });

  it("общая сортировка: 1 здание, металлолом 1.710, без мусора работников переработки в печь 10.259, зола 2.221", () => {
    expect(r.sorting!.id).toBe("vanilla:waste_generalseparation");
    expect(r.sorting!.count).toBe(1);
    near(r.sorting!.load, 11.968 / 50);
    near(r.sorted.sorting.metal!, 1.71);
    near(r.sorted.total.metal!, 1.71);
    near(r.sorting!.output.other!, 8.266);
    // Без мусора работников зданий переработки — только остаток сортировки.
    near(sum(r.sorting!.output), 10.259);
    const bare = incinerate(r.sorting!.output, infraOf("vanilla:incinerator_big"));
    near(bare.burned, 8.038);
    near(bare.ash + bare.ashInComposition, 2.221);
  });

  it("с мусором работников переработки (сортировка 12 чел. × 0.6 кг = 0.0072 т): в печь 10.266, зола 2.2221; 1 большая печь", () => {
    near(r.processing.workersWaste, 0.0072, 1e-10);
    near(r.processing.workersWasteComposition.bio, 0.0012, 1e-10);
    near(r.processing.workersWasteComposition.burnable, 0.0024, 1e-10);
    near(r.processing.workersWasteComposition.other, 0.0036, 1e-10);
    expect(r.incinerator!.id).toBe("vanilla:incinerator_big");
    expect(r.incinerator!.count).toBe(1);
    near(r.incinerator!.inputPerDay, 10.266);
    near(r.ash.total, 2.2221);
    near(r.ash.inComposition, 0.553);
    expect(r.incinerator!.residue).toEqual({});
    expect(r.hazardousPlant!.count).toBe(0);
  });

  it("свалка по умолчанию — средняя 220 т: потеря 0.27 (C2 + C12), дней до заполнения 220 / (2.2221 − 0.27)", () => {
    expect(r.dump!.id).toBe("vanilla:waste_storage_basic_big");
    expect(r.dump!.capacity).toBe(220);
    expect(r.dump!.lossPerDay).toBe(0.27);
    near(r.dump!.daysToFill!, 220 / (r.ash.total - 0.27));
    expect(r.dump!.notFilling).toBe(false);
  });

  it("с первичной сортировкой: металлолом 1.965 «у производства», сортировки нет, в печь 10.003 (смешанный без металла)", () => {
    const p = wastePath(steel, infra, model, { primarySorting: true });
    near(p.primarySorted.metal!, 1.965);
    near(p.sorted.atProduction.metal!, 1.965);
    near(p.sorted.total.metal!, 1.965);
    expect(p.sorting).toBeNull();
    expect(p.incinerator!.input.metal).toBeUndefined();
    near(p.incinerator!.inputPerDay, 10.003);
    near(p.ash.total, 2.170);
    // Нет общей сортировки и завода опасных — мусора работников переработки нет; в нуждах только печь.
    expect(p.processing.workersWaste).toBe(0);
    expect(p.processing.buildings.map((b) => b.id)).toEqual(["vanilla:incinerator_big"]);
  });
});

describe("wastePath: C11А — первичная сортировка у steel_mill_v2 (фикстура 2026-12-15, допуск 0.01)", () => {
  const f = m15.primarySorting;
  const steel = one(f.producer, false);
  const r = wastePath(steel, infra, model, { primarySorting: true });

  it("A9 C1 — при остановленном производстве отделяется био работников, уменьшается зола", () => {
    const b = buildingWaste(data.buildings["vanilla:steel_mill_v2"]!, model, 485);
    const waste = splitWaste(0, b.shares, b.workers, model, 0, b.workerShares);
    const mixed = wastePath(waste, infra, model, { primarySorting: true });
    const sorted = wastePath(waste, infra, model, { primarySorting: true, primarySortingBio: true });
    expect(mixed.incinerator!.input.bio).toBeCloseTo(0.0485, 6);
    expect(sorted.primarySorted.bio).toBeCloseTo(0.0485, 6);
    expect(sorted.incinerator!.input.bio ?? 0).toBe(0);
    expect(sum(sorted.incinerator!.input)).toBeCloseTo(0.2425, 6);
    expect(sum(sorted.incinerator!.input) + sum(sorted.primarySorted)).toBeCloseTo(waste.workers, 6);
    expect(mixed.incinerator!.ash).toBeCloseTo(0.04365, 6);
    expect(sorted.incinerator!.ash).toBeCloseTo(0.0291, 6);
  });

  it("лом 1.965 ≈ 1.97; смешанный горючие 1.29 / прочие 7.86 / зола 0.55; био нет", () => {
    near(r.primarySorted.metal!, f.sorted.waste_steel, 0.01);
    near(r.incinerator!.input.burnable!, f.mixed.waste_burnable, 0.01);
    near(r.incinerator!.input.other!, f.mixed.waste_other, 0.01);
    near(r.incinerator!.input.ash!, f.mixed.waste_ash, 0.01);
    near(r.incinerator!.input.bio ?? 0, f.mixed.waste_bio, 0.01);
  });

  it("опасный контейнер не меняется: первичная сортировка берёт только из смешанного", () => {
    const chem = one("vanilla:chemical_plant");
    const a = wastePath(chem, infra, model);
    const b = wastePath(chem, infra, model, { primarySorting: true, primarySortingBio: true });
    expect(b.hazardousPlant).toEqual(a.hazardousPlant);
    // Био — только при галочке.
    near(b.primarySorted.bio!, chem.mixedComposition.bio!);
    expect(wastePath(chem, infra, model, { primarySorting: true }).primarySorted.bio).toBeUndefined();
  });
});

describe("wastePath: пример 2 §2.3 — vanilla:chemical_plant, по правилу C1", () => {
  const chem = one("vanilla:chemical_plant");
  const r = wastePath(chem, infra, model);

  it("вход: смешанный 0.960, опасный 0.442 (вид «опасные» 0.046)", () => {
    near(chem.mixed, 0.96);
    near(chem.hazardous, 0.442);
    near(chem.hazardousComposition.hazardous!, 0.046);
  });

  it("сортировка 0.101 строительных, завод опасных 0.043 строительных, уничтожено опасных 0.005", () => {
    near(r.sorted.sorting.construction!, 0.101);
    near(r.sorted.hazardousPlant.construction!, 0.043);
    near(r.sorted.total.construction!, 0.145);
    near(r.hazardousPlant!.destroyed, 0.0046);
    // 0.9 «опасных» и неизвлечённые строительные → «прочие» (C1): 0.058 + 0.35 × 0.067 + 0.9 × 0.046.
    near(r.hazardousPlant!.output.other!, 0.1234);
    expect(r.hazardousPlant!.output.hazardous).toBeUndefined();
    expect(r.hazardousPlant!.output.ash).toBeUndefined();
  });

  it("печь: вход 1.253 без мусора работников переработки, 1.25454 с ним; зола 0.10522; 1 + 1 + 1 здание; химикаты 0.0218", () => {
    near(r.incinerator!.inputPerDay - r.processing.workersWaste, 1.253);
    near(r.processing.workersWaste, 0.0012, 1e-10);
    near(r.incinerator!.inputPerDay, 1.25454);
    near(r.incinerator!.burned, 1.14932);
    near(r.ash.total, 0.10522);
    expect([r.sorting!.count, r.hazardousPlant!.count, r.incinerator!.count]).toEqual([1, 1, 1]);
    expect(r.processing.consumables).toHaveLength(1);
    expect(r.processing.consumables[0]!.resource).toBe("chemicals");
    near(r.processing.consumables[0]!.perDay, 0.442 * 0.037 * 50 / 37.5);
  });

  it("с первичной сортировкой: строительные 0.156 у производства, общей сортировки нет, завод опасных как без неё; в печь 1.19947, зола 0.09423", () => {
    const p = wastePath(chem, infra, model, { primarySorting: true });
    near(p.sorted.atProduction.construction!, 0.156);
    expect(p.sorting).toBeNull();
    expect(p.hazardousPlant).toEqual(r.hazardousPlant);
    near(p.sorted.total.construction!, 0.156 + 0.043);
    // Мусор работников — только завода опасных (1 человек).
    near(p.processing.workersWaste, 0.0006, 1e-10);
    near(p.incinerator!.inputPerDay, 1.19947);
    near(p.ash.total, 0.09423);
    expect(p.dump!.notFilling).toBe(true);
  });

  it("зола 0.10522 < потери средней свалки 0.27 — «не заполняется»", () => {
    expect(r.dump!.notFilling).toBe(true);
    expect(r.dump!.daysToFill).toBeNull();
  });
});

describe("wastePath: завод утилизации опасных отходов — C1 и C11Б", () => {
  const plant = infraOf("vanilla:waste_treatment_plant_v2");

  it("C1: вход 45.50, обработано 37.37 → строительные 4.56, алюминий 4.91, смешанный 27.14 (прочие 19.26), потеря 0.76, химикаты 1.84", () => {
    const f = m13.treatmentPlantV2;
    const processed = kinds(f.input, f.share);
    near(sum(processed), f.processed, 0.02);
    const s = sortStep(processed, plant);
    near(s.sorted.construction!, f.output.waste_gravel, 0.01);
    near(s.sorted.aluminium!, f.output.waste_aluminium, 0.01);
    near(sum(s.output), f.output.mixed.total!, 0.02);
    near(s.output.other!, f.output.mixed.waste_other!, 0.02);
    near(s.output.bio!, f.output.mixed.waste_bio!, 0.01);
    near(s.output.fertiliser!, f.output.mixed.fertiliser!, 0.01);
    near(s.destroyed, f.lostToxic, 0.01);
    const r = wastePath(withHazardous(processed), infra, model);
    expect(r.hazardousPlant!.count).toBe(1);
    near(r.processing.consumables[0]!.perDay, f.chemicals, 0.01);
  });

  it("C11Б: 13 т → химикаты 0.641 (замер 0.64)", () => {
    const f = m15.treatmentPlantLowLoad;
    const r = wastePath(withHazardous({ hazardous: f.inputT }), infra, model);
    near(r.processing.consumables[0]!.perDay, 0.641);
    near(r.processing.consumables[0]!.perDay, f.chemicalsUsed, 0.01);
  });
});

describe("wastePath: печь — C9 (incinerator_powerplant, вход 30 т)", () => {
  it("зола 6.56–6.57; строительные и алюминий проходят («остаток печи»)", () => {
    const f = m13.incineratorPowerplant;
    const r = incinerate(kinds(f.input), infraOf("vanilla:incinerator_powerplant"));
    expect(r.ash).toBeGreaterThanOrEqual(6.56 - 0.001);
    expect(r.ash).toBeLessThanOrEqual(6.57 + 0.001);
    near(r.residue.construction!, f.output.waste_gravel);
    near(r.residue.aluminium!, f.output.waste_aluminium);
  });

  it("выбор печи по параметру; число печей = ⌈вход / пропускная⌉, загрузка определяет штат обычной печи", () => {
    const r = wastePath(withMixed({ other: 100 }), infra, model, { incinerator: "dlc3:incinerator" });
    expect(r.incinerator!.id).toBe("dlc3:incinerator");
    // Сортировка: 100 т → 2 здания (2 × 50 работников × 0.6 кг = 0.06 т мусора работников в печь).
    expect(r.sorting!.count).toBe(2);
    near(r.sorting!.load, 2);
    near(r.incinerator!.inputPerDay, 100.06);
    expect(r.incinerator!.count).toBe(6);
    near(r.incinerator!.load, 100.06 / 20);
  });
});

describe("wastePath: свалка — дней до заполнения", () => {
  const big = infraOf("vanilla:waste_storage_basic_big");

  it("5 типов: вместимость и потеря золы — среднее C2 и C12 по дням, вниз до 0.01 (фикстура measurements-2026-12-15 → ashLossLong.model)", () => {
    const dumps = infra.filter((b) => b.role === "dump").map((b) => [b.id, b.capacity, b.ashLossPerDay]);
    expect(dumps).toEqual([
      ["vanilla:waste_storage_basic_small", 72, 0.16],
      ["vanilla:waste_storage_basic_big", 220, 0.27],
      ["vanilla:waste_storage_crane_small", 180, 0.27],
      ["vanilla:waste_storage_crane_big", 360, 0.4],
      ["vanilla:waste_storage_crane_big_rail", 450, 0.57],
    ]);
    for (const [id, , loss] of dumps) expect(loss).toBe(m15.ashLossLong.model[(id as string).split(":")[1]!]);
  });

  it("C12: средняя потеря за период = (первое − последнее показание) / дни; взвешенное среднее с C2 вниз до 0.01 = значение модели", () => {
    const c2 = { waste_storage_basic_small: [29.83, 25.07], waste_storage_crane_small: [61.05, 53.3], waste_storage_basic_big: [97.16, 89.63], waste_storage_crane_big_rail: [425.91, 409.85] } as const;
    const f = m15.ashLossLong;
    for (const [id, [a, b]] of Object.entries(c2)) {
      const x = f[id as keyof typeof c2];
      const first = x.readings[0]![1];
      const last = x.readings[x.readings.length - 1]![1];
      near((first - last) / x.days, x.perDay, 0.001);
      const l2 = (a - b) / f.c2Days;
      const w = (l2 * f.c2Days + ((first - last) / x.days) * x.days) / (f.c2Days + x.days);
      expect(Math.floor(w * 100) / 100).toBe(f.model[id]);
    }
  });

  it("приток 2.25 → 220 / (2.25 − 0.27) ≈ 111 дней", () => {
    const d = dumpFill(big, 2.25);
    near(d.daysToFill!, 220 / 1.98);
    expect(d.notFilling).toBe(false);
  });

  it("числа узла свалки (шаг 3б): зола 13.12 т/день, средняя 220 т, потеря 0.27 — одна за 17 дн., в год 22, чтобы не заполнялись — 49", () => {
    const d = dumpFill(big, 13.12);
    expect(Math.floor(d.daysToFill!)).toBe(17);
    expect(d.perYear).toBe(22);
    expect(d.toNotFill).toBe(49);
  });

  it("одной достаточно: приток ≤ потери — в год 1, чтобы не заполнялись — 1; нет притока — 0", () => {
    const d = dumpFill(big, 0.2);
    expect([d.notFilling, d.perYear, d.toNotFill]).toEqual([true, 1, 1]);
    expect([dumpFill(big, 0).perYear, dumpFill(big, 0).toNotFill]).toEqual([0, 0]);
  });

  it("приток ≤ потери — «не заполняется» (не бесконечность)", () => {
    for (const inflow of [0, 0.1, 0.27]) {
      const d = dumpFill(big, inflow);
      expect(d.notFilling).toBe(true);
      expect(d.daysToFill).toBeNull();
    }
  });

  it("выбор свалки по параметру", () => {
    const r = wastePath(one("vanilla:steel_mill_v2"), infra, model, { dump: "vanilla:waste_storage_crane_big_rail" });
    expect(r.dump!.capacity).toBe(450);
    near(r.dump!.daysToFill!, 450 / (r.ash.total - 0.57));
  });

  it("неизвестный id печи или свалки — шаг null, запись в missing", () => {
    const r = wastePath(one("vanilla:steel_mill_v2"), infra, model, { incinerator: "x:none", dump: "y:none" });
    expect(r.incinerator).toBeNull();
    expect(r.dump).toBeNull();
    expect(r.missing).toEqual(["incinerator: x:none", "dump: y:none"]);
  });
});

describe("wastePath: нужды зданий переработки (B2)", () => {
  it("A6.4 — 25 т на сортировке и порог второй печи с учётом отходов персонала", () => {
    const path = (other: number) => wastePath(withMixed({ other }), infra, model, { incinerator: "dlc3:incinerator" });
    const half = path(25).processing.buildings[0]!;
    expect(half.workers).toBe(25);
    near(half.maxMW, 0.015 + 0.0125, 1e-10);
    near(half.workersWaste, 0.015, 1e-10);
    // 20 работников сортировки дают 0,012 т, пропускная печи 20 т.
    expect(path(19.988).incinerator!.count).toBe(1);
    expect(path(19.989).incinerator!.count).toBe(2);
  });

  it("работники и электричество — по массе; у печи токена нет — только база работников (S-119)", () => {
    const r = wastePath(one("vanilla:chemical_plant"), infra, model);
    const by = Object.fromEntries(r.processing.buildings.map((b) => [b.id, b]));
    const mw = 0.03 * r.sorting!.inputPerDay / 50 + 0.0005;
    near(by["vanilla:waste_generalseparation"]!.maxMW, mw, 1e-10);
    near(by["vanilla:waste_generalseparation"]!.maxMWhPerDay, mw * 60, 1e-10);
    near(by["vanilla:incinerator_big"]!.maxMWhPerDay, 0.0005 * 60);
    expect(r.processing.workers).toBe(3);
    // У печи мусора работников нет ($WASTE_WORKERS_DISABLE).
    expect(by["vanilla:incinerator_big"]!.workersWaste).toBe(0);
  });

  it("электричество процесса в данных: у печей, мусорной ЭС и теплостанции — 0 (токена в ini нет), у сортировок и завода — из ini", () => {
    const mw = Object.fromEntries(infra.map((b) => [b.id, b.processMW]));
    for (const id of ["vanilla:incinerator_small", "vanilla:incinerator_big", "vanilla:incinerator_heat", "vanilla:incinerator_powerplant", "dlc3:incinerator"]) expect(mw[id], id).toBe(0);
    expect(mw["vanilla:waste_generalseparation"]).toBe(0.03);
    expect(infra.some((b) => "processMWFromCard" in b)).toBe(false);
  });

  it("нужды переработки не меняют totals, здания и спрос цепочки", () => {
    const input: ChainInput = { targets: [{ resource: "chemicals", perDay: 10 }], year: 1990, quality: 1, recipe: {}, imports: [] };
    const withPath = calculateChain(data, input);
    const { wasteInfra: _w, ...noInfra } = data;
    const without = calculateChain(noInfra, input);
    expect(withPath.wastePath).not.toBeNull();
    expect(withPath.wastePath!.processing.workers).toBeGreaterThan(0);
    expect(without.wastePath).toBeNull();
    expect(withPath.totals).toEqual(without.totals);
    expect(withPath.buildings).toEqual(without.buildings);
    expect(withPath.imports).toEqual(without.imports);
    expect(withPath.surplus).toEqual(without.surplus);
    expect(withPath.rawInputs).toEqual(without.rawInputs);
  });

  it("параметры пути — из ChainInput.wastePath", () => {
    const r = calculateChain(data, { targets: [{ resource: "steel", perDay: 10 }], year: 1990, quality: 1, recipe: { steel: "vanilla:steel_mill_v2" }, imports: [], wastePath: { primarySorting: true } });
    expect(r.wastePath!.sorting).toBeNull();
    expect(r.wastePath!.primarySorted.metal).toBeGreaterThan(0);
  });
});

describe("Мусор от скота (B12, C6): в смешанном контейнере и пути", () => {
  it("ферма 26.25 т → +0.0788 био / +0.3938 удобрения в сутки", () => {
    const f = m13.livestock;
    const l = livestockWaste(f.stockT / model.livestockStorage.fullStockShare, model); // ёмкость ini 35 т → полный склад 26.25 т (M-52)
    near(l.bio, 0.0788, 0.0001);
    near(l.fertiliser, 0.3938, 0.0001);
    near(l.bio, f.bioPerDay, 0.001);
    near(l.fertiliser, f.fertiliserPerDay, 0.001);
  });

  it("входит в смешанный контейнер и его состав (максимум при полном складе = 0.75 × ёмкость ini 35 т = 26.25 т)", () => {
    const farm = buildingWaste(data.buildings["vanilla:animal_farm"]!, model);
    const w = splitWaste(farm.production, farm.shares, farm.workers, model, farm.livestockCapacity, farm.workerShares);
    const bare = splitWaste(farm.production, farm.shares, farm.workers, model, 0, farm.workerShares);
    near(w.mixed - bare.mixed, 26.25 * 0.018);
    near((w.mixedComposition.bio ?? 0) - (bare.mixedComposition.bio ?? 0), 0.07875);
    near((w.mixedComposition.fertiliser ?? 0) - (bare.mixedComposition.fertiliser ?? 0), 0.39375);
    near(sum(w.mixedComposition), w.mixed);
    expect(w.livestock).toEqual({ bio: 26.25 * 0.003, fertiliser: 26.25 * 0.015 });
    // Путь: удобрения сгорают на 30 %, остаток — зола.
    near(wastePath(w, infra, model).ash.fromIncinerator - wastePath(bare, infra, model).ash.fromIncinerator, 0.07875 * 0.3 + 0.39375 * 0.7);
  });
});

describe("Флаги B11 у зданий цепочек и модов", () => {
  const steel = data.buildings["vanilla:steel_mill_v2"]!;

  it("$WASTE_DISABLE — нет мусора производства, мусор работников остаётся", () => {
    const w = buildingWaste({ ...steel, wasteDisabled: true }, model);
    expect(w.production).toBe(0);
    expect(w.form).toBe("none");
    near(w.workers, 0.3);
  });

  it("$WASTE_WORKERS_DISABLE — нет мусора работников, мусор производства остаётся", () => {
    const b = { ...steel, workersWasteDisabled: true as const };
    expect(workersWaste(b, model)).toBe(0);
    near(buildingWaste(b, model).production, buildingWaste(steel, model).production);
  });

  it("buildBuilding читает флаги (и оставляет их в raw для wasteInfra)", () => {
    const ini = (name: string) => buildBuilding(parseIni(readFileSync(`test/fixtures/wasteInfra/${name}.ini`, "utf8")), { kind: "vanilla", path: `buildings_types/${name}.ini` });
    const sorting = ini("waste_generalseparation");
    expect(sorting.wasteDisabled).toBe(true);
    expect(sorting.workersWasteDisabled).toBeUndefined();
    expect(sorting.raw?.WASTE_DISABLE).toBeDefined();
    const inc = ini("incinerator_big");
    expect(inc.workersWasteDisabled).toBe(true);
    expect(inc.raw?.WASTE_WORKERS_DISABLE).toBeDefined();
    expect(workersWaste(inc, model)).toBe(0);
  });
});

describe("Химикаты завода опасных в спросе цепочки (пересмотр B2, 2026-12-15)", () => {
  const base: ChainInput = { targets: [{ resource: "chemicals", perDay: 10 }], year: 1990, quality: 1, recipe: {}, imports: [] };
  const water = (skip: boolean) => ({ treat: false, quality: 1, skipTreatmentConsumables: skip });

  it("включена — химикаты в спрос не идут, показываются в нуждах", () => {
    const r = calculateChain(data, { ...base, water: water(true) });
    expect(r.nodes.chemicals!.demand).toBeCloseTo(10, 9);
    expect(r.wastePath!.processing.consumablesInDemand).toBeUndefined();
    expect(r.wastePath!.processing.consumables.find((c) => c.resource === "chemicals")!.perDay).toBeGreaterThan(0);
  });

  it("выключена — петля через химзавод сходится, спрос вырос на 0.0493 × опасный поток", () => {
    const off = calculateChain(data, { ...base, water: water(false) });
    const on = calculateChain(data, { ...base, water: water(true) });
    const hz = off.wastePath!.hazardousPlant!;
    const perT = infraOf("vanilla:waste_treatment_plant_v2").consumables![0]!.perDay / infraOf("vanilla:waste_treatment_plant_v2").throughputPerDay!;
    near(perT, 0.0493, 0.0001);
    const used = off.wastePath!.processing.consumables.find((c) => c.resource === "chemicals")!.perDay;
    near(used, perT * hz.inputPerDay, 1e-9);
    // Шаг 6: в спросе ещё и химикаты очистных стоков (та же кнопка).
    const sewageChem = off.utilities!.sewage!.chemicalsPerDay;
    expect(off.utilities!.sewage!.chemicalsInDemand).toBe(true);
    near(off.nodes.chemicals!.demand, 10 + used + sewageChem, 1e-6);
    expect(off.nodes.chemicals!.demand).toBeGreaterThan(on.nodes.chemicals!.demand);
    // Здания целые: добавка может не поднять число химзаводов, но опасного не меньше.
    expect(hz.inputPerDay).toBeGreaterThanOrEqual(on.wastePath!.hazardousPlant!.inputPerDay);
    expect(off.wastePath!.processing.consumablesInDemand).toBe(true);
    expect(off.warnings.some((w) => w.code === "chemicalsNotConverged")).toBe(false);
  });

  it("без явного false (нет поля) — как раньше", () => {
    const r = calculateChain(data, base);
    expect(r.nodes.chemicals!.demand).toBeCloseTo(10, 9);
    expect(r.wastePath!.processing.consumablesInDemand).toBeUndefined();
  });
});
