// Мусор производства — только показ (SPEC, «Мусор»). Формулы игры нет: модель по карточкам зданий и составам баков (замеры автора 2026),
// все числа — в GameData.wasteModel (scripts/config/waste-model.json).
// Масса одного здания при полном выпуске (q — т/сут материального входа по нормам ini × работники, без годового множителя;
// X_in / X_out — норма vehicles × $WORKERS_NEEDED), по порядку проверки:
//   $WASTE_PRODUCTION_DISABLE и noProduction → 0; шахта-залежь → rateMine × фактический выпуск;
//   нет материальных входов (вода и электричество — не материал) → rateMine × выпуск (правило шахты, lox);
//   D = Σq + вода + МВт·ч + X_in − Σвыходов − X_out; A0 = rateA × D;
//   A0 ≥ thresholdA → A = A0 × Σw·q / Σq; иначе B = rateB × (Σw·q + X_in + вода + МВт·ч).
// Состав — смесь профилей входов с весом w·q (vehicles — как OTHER); опасный/смешанный — по доле hazardous;
// работники — всегда смешанный; хранение скота — в смешанный, максимум при полном складе (B12).
// Флаги B11: $WASTE_DISABLE — нет мусора производства (как $WASTE_PRODUCTION_DISABLE), $WASTE_WORKERS_DISABLE — нет мусора работников.
// Состав показывается по контейнерам отдельно (mixedComposition / hazardousComposition): вид «опасные» — только в опасном.
// Производственные линии (productionLine): A/B и правило шахты не применяются; мусор производства — lineWasteOf (rate × материалы, профиль вида линии).
import { buildingFlows } from "./flows";
import { MWH_PER_MW_DAY } from "./power";
import { staff } from "./staff";
import type { Building, WasteKind, WasteModel } from "./types";
import type { LineWasteModel } from "./vehicleLine";
import { TECH_WATER } from "./water";

/** Виды в порядке показа. */
export const WASTE_KINDS: readonly WasteKind[] = ["construction", "metal", "aluminium", "plastic", "bio", "fertiliser", "burnable", "hazardous", "other", "ash"];

/** Ресурс игры для названия и иконки вида (названия из .btf). */
export const WASTE_KIND_RESOURCE: Record<WasteKind, string> = {
  construction: "waste_gravel",
  metal: "waste_steel",
  aluminium: "waste_aluminium",
  plastic: "waste_plastic",
  bio: "waste_bio",
  fertiliser: "fertiliser",
  burnable: "waste_burnable",
  hazardous: "waste_toxic",
  other: "waste_other",
  ash: "waste_ash",
};

/** Смешанные и опасные отходы — ресурсы игры. */
export const WASTE_MIXED = "waste_mixed";
export const WASTE_TOXIC = "waste_toxic";

/** Доля входов без профиля: «не определён», уходит в смешанный. */
export const WASTE_UNKNOWN = "unknown";
export type WasteShareKey = WasteKind | typeof WASTE_UNKNOWN;
/** Состав: вид → т/сут (или доля, если сумма 1). */
export type WasteComposition = Partial<Record<WasteShareKey, number>>;

/** Как посчитана масса мусора производства здания: mineRule — правило шахты у здания без материальных входов (lox). */
export type WasteForm = "A" | "B" | "mine" | "mineRule" | "none";

/** Мусор (т/сут): одного здания или суммы зданий. */
export interface WasteAmounts {
  /** Мусор производства (без работников). */
  production: number;
  /** Смешанные отходы, вместе с мусором работников. */
  mixed: number;
  /** Опасные отходы. */
  hazardous: number;
  /** Мусор работников (часть mixed). */
  workers: number;
  /** Состав смешанного контейнера по видам, т/сут, с мусором работников по его профилю; сумма = mixed. */
  mixedComposition: WasteComposition;
  /** Состав опасного контейнера по видам, т/сут; сумма = hazardous. */
  hazardousComposition: WasteComposition;
  /** От хранения скота, максимум при полном складе, т/сут: био и удобрения. Часть mixed и mixedComposition (B12, замер C6). */
  livestock: { bio: number; fertiliser: number };
}

export const NO_WASTE: WasteAmounts = { production: 0, mixed: 0, hazardous: 0, workers: 0, mixedComposition: {}, hazardousComposition: {}, livestock: { bio: 0, fertiliser: 0 } };

/** Мусор одного здания при полном выпуске (до умножения на загрузку и число зданий). */
export interface BuildingWaste {
  form: WasteForm;
  /** Мусор производства одного здания при полном выпуске, т/сут; у шахты — на 1 т выпуска (rateMine). */
  production: number;
  /** Доли состава, сумма 1 (нет мусора производства — пусто). */
  shares: WasteComposition;
  /** Мусор указанного штата, по умолчанию одного полного здания, т/сут. */
  workers: number;
  /** Доли видов в мусоре работников (сумма 1). */
  workerShares: WasteComposition;
  /** Склад скота (RESOURCE_TRANSPORT_LIVESTOCK) одного здания, т; нет склада — 0. */
  livestockCapacity: number;
}

/** Шахта-залежь модели: $TYPE_* есть в model.mines. Скважины, водозаборы, лесопункты, вышки — нет. */
export const isWasteMine = (b: Pick<Building, "kind" | "typeToken">, model: WasteModel): boolean => b.kind === "mine" && model.mines[b.typeToken] !== undefined;

/** Форма массы здания (порядок проверки — в заголовке файла). Моды — то же правило, в показе «оценка». */
export const wasteForm = (b: Building, model: WasteModel): WasteForm => productionWaste(b, model).form;

/** Потоки по нормам ini × работники, без годового множителя (мусор от года не зависит — замер автора 2026-12-07). */
function nominalFlows(b: Building) {
  const { yearFactors: _y, ...rest } = b;
  return buildingFlows(rest, { year: 0, quality: 1 });
}

/** X_in / X_out: норма vehicles × $WORKERS_NEEDED (инженеры не входят; опыты W12–W33). */
export const wasteVehicles = (b: Pick<Building, "vehicleFlows" | "workers">): { in: number; out: number } => ({
  in: (b.vehicleFlows?.consumption ?? 0) * b.workers,
  out: (b.vehicleFlows?.production ?? 0) * b.workers,
});

/**
 * Запас на сравнение с порогом: A0 = 0.05 × D в игре и в float даёт 0.25 ± 1e-16 (W6, W18 — форма A);
 * порог игры лежит в (0.24; 0.25], поэтому сдвиг на 1e-9 результат не меняет.
 */
const THRESHOLD_EPS = 1e-9;

/** Мусор производства одного здания при полном выпуске (у шахты-залежи — на 1 т выпуска) и доли состава. */
function productionWaste(b: Building, model: WasteModel): { form: WasteForm; production: number; shares: WasteComposition } {
  // $WASTE_DISABLE — как $WASTE_PRODUCTION_DISABLE: нет мусора производства, мусор работников остаётся (B11, сверка C9).
  if (b.wasteProductionDisabled || b.wasteDisabled || model.noProduction.includes(b.id)) return { form: "none", production: 0, shares: {} };
  // Производственная линия: формы A/B и правило шахты не применяются, мусор производства — от материалов (lineWasteOf).
  if (b.kind === "productionLine") return { form: "none", production: 0, shares: {} };
  if (b.kind === "mine") return isWasteMine(b, model) ? { form: "mine", production: model.rateMine, shares: { ...model.mines[b.typeToken]! } } : { form: "none", production: 0, shares: {} };
  const f = nominalFlows(b);
  const x = wasteVehicles(b);
  const out = [...f.outputs.values()].reduce((s, v) => s + v, 0);
  const shares = inputShares(f.inputs, model, x.in);
  let q = 0;
  let wq = 0;
  for (const [r, v] of f.inputs) {
    if (r === TECH_WATER || !(v > 0)) continue;
    q += v;
    wq += (model.weights[r] ?? 1) * v;
  }
  // Нет материальных входов (вода, электричество, работники и vehicles — не материал): правило шахты (W72–W74, lox). Состав — OTHER 100 %.
  if (!(q > 0)) {
    const production = Math.max(0, model.rateMine * out);
    return { form: "mineRule", production, shares: production > 0 ? { other: 1 } : {} };
  }
  const water = f.inputs.get(TECH_WATER) ?? 0;
  const mwh = b.electricity.processMW * MWH_PER_MW_DAY;
  // Порог — по A0 без веса (W36); вес — множитель на всю D (W34–W36); на выходе вес не действует (W37).
  const a0 = model.rateA * (q + water + mwh + x.in - out - x.out);
  if (a0 >= model.thresholdA - THRESHOLD_EPS) return { form: "A", production: a0 * (wq / q), shares };
  // B: выход не вычитается, вес — у входов (W41), X_in входит (W32, W33).
  const production = Math.max(0, model.rateB * (wq + x.in + water + mwh));
  return { form: "B", production, shares: production > 0 ? shares : {} };
}

/**
 * Доли состава по входам: профили с весом w·q; входы без профиля — «не определён»; vehicles на входе (vehiclesIn, т/сут) — «прочее»;
 * входов нет (lox) — всё «прочее» (замер автора 2026-12-07).
 */
export function inputShares(inputs: ReadonlyMap<string, number>, model: WasteModel, vehiclesIn = 0): WasteComposition {
  const out: WasteComposition = {};
  let total = 0;
  if (vehiclesIn > 0) {
    out.other = vehiclesIn;
    total = vehiclesIn;
  }
  for (const [r, q] of inputs) {
    if (r === TECH_WATER || !(q > 0)) continue;
    const wq = (model.weights[r] ?? 1) * q;
    total += wq;
    const p = model.profiles[r];
    if (!p) out[WASTE_UNKNOWN] = (out[WASTE_UNKNOWN] ?? 0) + wq;
    else for (const [k, v] of Object.entries(p) as [WasteKind, number][]) out[k] = (out[k] ?? 0) + wq * v;
  }
  if (!(total > 0)) return { other: 1 };
  for (const k of Object.keys(out) as WasteShareKey[]) out[k] = out[k]! / total;
  return out;
}

/** Кг мусора работников на человека в сутки: водяные скважины — workerKgWell, прочая добыча — workerKgMining, остальные — workerKg. */
export const workerKgOf = (b: Pick<Building, "kind" | "typeToken">, model: WasteModel): number =>
  b.kind === "mine" ? (model.wellMineTypes.includes(b.typeToken) ? model.workerKgWell : model.workerKgMining) : model.workerKg;

/** Доли видов в мусоре работников здания (профиль класса зданий, сумма 1); только для состава в показе. */
export function workerShares(b: Pick<Building, "kind" | "typeToken">, model: WasteModel): WasteComposition {
  const kinds = b.kind === "mine" ? (model.wellMineTypes.includes(b.typeToken) ? model.workerKinds.well : model.workerKinds.mining) : model.workerKinds.factory;
  const kg = workerKgOf(b, model);
  const out: WasteComposition = {};
  for (const [k, v] of Object.entries(kinds) as [WasteKind, number][]) if (v > 0) out[k] = v / kg;
  return out;
}

/** Мусор работников одного здания, т/сут: кг × люди (работники + с высшим образованием) / 1000; $WASTE_WORKERS_DISABLE — 0 (B11). */
export const workersWaste = (b: Building, model: WasteModel, people = staff(b)): number => (b.workersWasteDisabled ? 0 : (workerKgOf(b, model) * people) / 1000);

/** Склад скота здания, т (RESOURCE_TRANSPORT_LIVESTOCK; нет — 0). */
export const livestockCapacity = (b: Pick<Building, "storage">): number =>
  (b.storage ?? []).filter((x) => x.kind === "RESOURCE_TRANSPORT_LIVESTOCK").reduce((sum, x) => sum + x.capacity, 0);

/** Максимум склада скота, т: полный склад на карточке = 0.75 × ёмкость из ini (M-52, замер C3 2026-12-17). */
export const livestockMaxStock = (capacity: number, model: WasteModel): number => capacity * model.livestockStorage.fullStockShare;

/** От хранения скота при ёмкости из ini capacity т, т/сут: при полном складе (0.75 × capacity) 0.3 % → био, 1.5 % → удобрения (максимум; зависит от запаса). */
export const livestockWaste = (capacity: number, model: WasteModel): WasteAmounts["livestock"] => {
  const stock = livestockMaxStock(capacity, model);
  return { bio: stock * model.livestockStorage.bioPerDay, fertiliser: stock * model.livestockStorage.fertiliserPerDay };
};

/**
 * Мусор одного здания при полном выпуске. q — материальные входы без воды; вода — вход water, м³; МВт·ч — процесс × 60.
 * У шахты production — rateMine (умножается на выпуск в цепочке), shares — состав типа шахты.
 */
export function buildingWaste(b: Building, model: WasteModel, people = staff(b)): BuildingWaste {
  const { form, production, shares } = productionWaste(b, model);
  return { form, production, shares, workers: workersWaste(b, model, people), workerShares: workerShares(b, model), livestockCapacity: livestockCapacity(b) };
}

/**
 * Мусор производства производственной линии (SPEC, «Мусор» → «Производственные линии»): lineWaste.rate × масса материалов,
 * израсходованных за сутки (т/сут, все входы линии), состав — фиксированный профиль вида линии. Нет lineWaste или вида линии — 0.
 * Мусор работников линии — общее правило заводов (buildingWaste → workers), здесь его нет.
 */
export function lineWasteOf(b: Pick<Building, "line">, lineWaste: LineWasteModel | undefined, materialsPerDay: number): { production: number; shares: WasteComposition } {
  const kind = b.line?.kind;
  if (!lineWaste || !kind || !(materialsPerDay > 0)) return { production: 0, shares: {} };
  // То же, что lineProductionWaste (vehicleLine.ts): rate × материалы по профилю вида; здесь — масса и доли для splitWaste.
  const production = lineWaste.rate * materialsPerDay;
  const shares: WasteComposition = {};
  for (const [k, v] of Object.entries(lineWaste.profiles[kind]) as [WasteKind, number][]) if (v > 0) shares[k] = v;
  return { production, shares };
}

/**
 * Мусор count зданий, мусор производства которых — production т/сут (уже с загрузкой), доли shares.
 * Есть доля hazardous: опасный = hazardous + hazardShare × (остальное известное), смешанный = (1 − hazardShare) × (остальное
 * известное) + «не определён»; нет — всё в смешанный. Работники — в смешанный. Хранение скота (livestockTons — склад, т; максимум
 * при полном складе) — в смешанный: био и удобрения (B12, замер C6). Составы — отдельно по контейнерам.
 */
export function splitWaste(production: number, shares: WasteComposition, workers: number, model: WasteModel, livestockTons = 0, workerKindShares: WasteComposition = {}): WasteAmounts {
  const mixedComposition: WasteComposition = {};
  const hazardousComposition: WasteComposition = {};
  const hazShare = production > 0 ? (shares.hazardous ?? 0) : 0;
  for (const [k, v] of Object.entries(shares) as [WasteShareKey, number][]) {
    if (!(v > 0) || !(production > 0)) continue;
    const t = production * v;
    if (hazShare <= 0 || k === WASTE_UNKNOWN) mixedComposition[k] = t;
    else if (k === "hazardous") hazardousComposition[k] = t;
    else {
      hazardousComposition[k] = model.hazardShare * t;
      mixedComposition[k] = (1 - model.hazardShare) * t;
    }
  }
  const sum = (c: WasteComposition) => Object.values(c).reduce((s, v) => s + v, 0);
  const hazardous = sum(hazardousComposition);
  const livestock = livestockWaste(livestockTons, model);
  const mixed = sum(mixedComposition) + workers + livestock.bio + livestock.fertiliser;
  // Мусор работников — по его профилю в состав смешанного контейнера (суммы не меняются).
  if (workers > 0) for (const [k, v] of Object.entries(workerKindShares) as [WasteShareKey, number][]) mixedComposition[k] = (mixedComposition[k] ?? 0) + workers * v;
  // Хранение скота — в смешанный контейнер (B12).
  if (livestock.bio > 0) mixedComposition.bio = (mixedComposition.bio ?? 0) + livestock.bio;
  if (livestock.fertiliser > 0) mixedComposition.fertiliser = (mixedComposition.fertiliser ?? 0) + livestock.fertiliser;
  return { production, hazardous, mixed, workers, mixedComposition, hazardousComposition, livestock };
}

function addComposition(a: WasteComposition, b: WasteComposition): WasteComposition {
  const out: WasteComposition = { ...a };
  for (const [k, v] of Object.entries(b) as [WasteShareKey, number][]) out[k] = (out[k] ?? 0) + v;
  return out;
}

export function addWaste(a: WasteAmounts, b: WasteAmounts): WasteAmounts {
  return {
    production: a.production + b.production,
    mixed: a.mixed + b.mixed,
    hazardous: a.hazardous + b.hazardous,
    workers: a.workers + b.workers,
    mixedComposition: addComposition(a.mixedComposition, b.mixedComposition),
    hazardousComposition: addComposition(a.hazardousComposition, b.hazardousComposition),
    livestock: { bio: a.livestock.bio + b.livestock.bio, fertiliser: a.livestock.fertiliser + b.livestock.fertiliser },
  };
}
