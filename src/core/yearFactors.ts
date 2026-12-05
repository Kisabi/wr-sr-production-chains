import type { Building } from "./types";

export type ProductionYearFactor = NonNullable<NonNullable<Building["yearFactors"]>["production"]>;
export type ConsumptionYearFactor = NonNullable<NonNullable<Building["yearFactors"]>["consumption"]>;

/**
 * Множитель выпуска по году ($PRODUCTION_DECREASE_ACCORDING_YEAR p1 p2 min).
 * Нет токена → 1. Раньше p1 множитель обрезается до 1 (замер 2026-12-05, S-02).
 */
export function fProd(year: number, f?: ProductionYearFactor): number {
  if (!f) return 1;
  return Math.min(1, Math.max(1 - (year - f.p1) / f.p2, f.min));
}

/**
 * Множитель потребления по году ($CONSUMPTION_INCREASE_ACCORDING_YEAR p1 p2 cap).
 * Потолок cap ограничивает весь множитель, а не добавку. Нижней границы нет: раньше p1
 * множитель меньше 1 (замер 2026-12-05: 0.9 и 0.6 в 1920, S-02).
 */
export function fCons(year: number, f?: ConsumptionYearFactor): number {
  if (!f) return 1;
  return Math.min(1 + (year - f.p1) / f.p2, f.cap);
}
