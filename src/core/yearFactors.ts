import type { Building } from "./types";

export type ProductionYearFactor = NonNullable<NonNullable<Building["yearFactors"]>["production"]>;
export type ConsumptionYearFactor = NonNullable<NonNullable<Building["yearFactors"]>["consumption"]>;

/**
 * Множитель выпуска по году ($PRODUCTION_DECREASE_ACCORDING_YEAR p1 p2 min).
 * Нет токена → 1. Раньше p1 обрезается до 1 (SPEC: предположение, открытый вопрос).
 */
export function fProd(year: number, f?: ProductionYearFactor): number {
  if (!f) return 1;
  return Math.min(1, Math.max(1 - (year - f.p1) / f.p2, f.min));
}

/**
 * Множитель потребления по году ($CONSUMPTION_INCREASE_ACCORDING_YEAR p1 p2 cap).
 * Потолок cap ограничивает весь множитель, а не добавку. Раньше p1 обрезается до 1.
 */
export function fCons(year: number, f?: ConsumptionYearFactor): number {
  if (!f) return 1;
  return Math.max(1, Math.min(1 + (year - f.p1) / f.p2, f.cap));
}
