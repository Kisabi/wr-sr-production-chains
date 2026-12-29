// Вода — два ресурса (notes/SPEC.md, «Вода — два ресурса»).
// water — техническая вода из скважин и водозаборов ($CONSUMPTION water у заводов);
// drinking_water — очищенная вода: работникам (workers × 0.02) и заводам, которым мало качества скважин;
// sewage — сточные воды, только выход (по гайду, не проверено в игре).
import { outputWorkers, staff } from "./staff";
import type { Building } from "./types";

export const TECH_WATER = "water";
/** Псевдоресурс: в ini его нет, его производит станция водоподготовки (kind waterTreatment). */
export const DRINKING_WATER = "drinking_water";
/** Псевдоресурс: сточные воды цепочки, м³/день. Только выход, дальше решает пользователь. */
export const SEWAGE = "sewage";
/**
 * $CONSUMPTION usagewater у станции водоподготовки — не вход и не сток, а лимит убираемых загрязнений
 * (Pmax = usagewater × workers, м³ загрязнений/день; SPEC, «Водоочистная»). Как поток не учитывается.
 */
export const TREATMENT_POLLUTION_LIMIT = "usagewater";
/** Химикаты станции водоподготовки. */
export const CHEMICALS = "chemicals";

/** м³ воды на рабочего в день. */
export const WATER_PER_WORKER_DAY = 0.02;
/** Качество воды скважин по умолчанию (настройка пользователя): 90 %. */
export const DEFAULT_WELL_QUALITY = 0.9;
/** Качество воды на выходе станции водоподготовки, если в ini нет $OUTWATER_MAX_QUALITY. У всех станций игры 0.99. */
export const DEFAULT_OUT_QUALITY = 0.99;
/** Загрязненность сточных вод от вод работникам (по гайду). */
export const WORKERS_SEWAGE_POLLUTION = 0.52;

export const isWaterTreatment = (b: Building): boolean => b.kind === "waterTreatment";

/** Вода работникам одного здания, м³/день: люди (workers + professors) × 0.02; у зданий с $WATERSEWAGE_DISABLE — 0. */
export function workersWaterPerDay(b: Building, people = staff(b)): number {
  return b.water?.disabled ? 0 : people * WATER_PER_WORKER_DAY;
}

/** Нужна ли заводу доочистка технической воды при качестве скважин wellQuality (0–1). */
export function needsTreatedWater(b: Building, wellQuality: number): boolean {
  const req = b.water?.requiredQuality;
  return req !== undefined && req > wellQuality + 1e-9;
}

// ---------------------------------------------------------------------------
// Станция водоподготовки (по гайду Steam 2973142931 и замеру с панели)
// ---------------------------------------------------------------------------

export interface TreatmentCapacity {
  /** Fmax = $PRODUCTION water × workers, м³/день: предел потока. */
  maxFlow: number;
  /** Pmax = $CONSUMPTION usagewater × workers, м³ загрязнений/день: предел убираемых загрязнений. */
  maxPollution: number;
  /** Cmax = $CONSUMPTION chemicals × workers, т/день: химикаты при Pmax. */
  maxChemicals: number;
  /** Qout = $OUTWATER_MAX_QUALITY (0.99). */
  outQuality: number;
  /** ΔQ = Qout − Qin; ≤ 0 — очистка не нужна. */
  deltaQ: number;
  /** Реальная мощность одной станции F = min(Fmax, Pmax / ΔQ), м³/день (при ΔQ ≤ 0 — Fmax). */
  flow: number;
  /** Что ограничивает F: поток (Fmax) или загрязнения (Pmax / ΔQ). */
  limitedBy: "flow" | "pollution";
  /** Химикаты на 1 м³ очищенной воды: ΔQ × Cmax / Pmax, т (0 при ΔQ ≤ 0 или Pmax = 0). */
  chemicalsPerM3: number;
}

const flowOf = (flows: Building["production"], resource: string) =>
  flows.filter((f) => f.resource === resource).reduce((s, f) => s + f.perWorkerDay, 0);

/** Качество воды на выходе станции водоподготовки b. */
export const treatmentOutQuality = (b: Building | undefined): number => b?.water?.outMaxQuality ?? DEFAULT_OUT_QUALITY;

/**
 * Мощность станции водоподготовки b при качестве скважин wellQuality (0–1):
 * F = min(Fmax, Pmax / ΔQ), химикаты на м³ = ΔQ × Cmax / Pmax.
 */
export function treatmentCapacity(b: Building, wellQuality: number): TreatmentCapacity {
  const k = outputWorkers(b);
  const maxFlow = flowOf(b.production, TECH_WATER) * k;
  const maxPollution = flowOf(b.consumption, TREATMENT_POLLUTION_LIMIT) * k;
  const maxChemicals = flowOf(b.consumption, CHEMICALS) * k;
  const outQuality = treatmentOutQuality(b);
  const deltaQ = outQuality - wellQuality;
  if (!(deltaQ > 0)) {
    return { maxFlow, maxPollution, maxChemicals, outQuality, deltaQ, flow: maxFlow, limitedBy: "flow", chemicalsPerM3: 0 };
  }
  const byPollution = maxPollution / deltaQ;
  const limitedBy = byPollution < maxFlow ? "pollution" : "flow";
  const chemicalsPerM3 = maxPollution > 0 ? (deltaQ * maxChemicals) / maxPollution : 0;
  return { maxFlow, maxPollution, maxChemicals, outQuality, deltaQ, flow: Math.min(maxFlow, byPollution), limitedBy, chemicalsPerM3 };
}

// ---------------------------------------------------------------------------
// Сточные воды (по гайду, не проверено в игре)
// ---------------------------------------------------------------------------

export interface Sewage {
  /** Объём сточных вод, м³/день. */
  perDay: number;
  /** Σ объём × загрязненность по частям с известной загрязнённостью, м³/день. */
  pollutant: number;
  /** Объём частей с известной загрязнённостью, м³/день. */
  knownPerDay: number;
}

export const NO_SEWAGE: Sewage = { perDay: 0, pollutant: 0, knownPerDay: 0 };

/**
 * Сточные воды count зданий b: вод работникам (загрязненность 52 %) + техническая вода на входе
 * (techWaterPerDay — всех count зданий; загрязненность $PRODUCTION_SEWAGE_POLLUTION).
 * Техническая вода не идёт в сточные воды у зданий с $WATER_NOT_PRODUCE_SEWAGE_FROM_PRODUCTION и у станции водоподготовки
 * (её вход проходной). Нет $PRODUCTION_SEWAGE_POLLUTION — объём считается, в среднюю загрязненность не входит.
 */
export function sewageOf(b: Building, count: number, techWaterPerDay: number, people = count * staff(b)): Sewage {
  const workers = workersWaterPerDay(b, people);
  const tech = isWaterTreatment(b) || b.water?.noSewageFromProduction ? 0 : techWaterPerDay;
  const pollution = b.water?.sewagePollution;
  const techKnown = pollution !== undefined ? tech : 0;
  return {
    perDay: workers + tech,
    pollutant: workers * WORKERS_SEWAGE_POLLUTION + techKnown * (pollution ?? 0),
    knownPerDay: workers + techKnown,
  };
}

export const addSewage = (a: Sewage, b: Sewage): Sewage => ({
  perDay: a.perDay + b.perDay,
  pollutant: a.pollutant + b.pollutant,
  knownPerDay: a.knownPerDay + b.knownPerDay,
});

/** Средневзвешенная по объёму загрязненность сточных вод, 0–1; null — сточных вод с известной загрязнённостью нет. */
export const sewagePollution = (s: Sewage): number | null => (s.knownPerDay > 0 ? s.pollutant / s.knownPerDay : null);
