// Цель расчёта: «N зданий» или «т/день». Чистые функции, без DOM.
import type { TargetMode } from "./storage";

export interface Target {
  /** Цель для calculateChain, т/день; null — ввод некорректен. */
  perDay: number | null;
  /** Сколько зданий выбранного производителя даёт цель (дробное); null — не определено. */
  buildings: number | null;
}

/**
 * Режим «зданий»: целое ≥ 1, perDay = N × выпуск одного здания.
 * Режим «т/день»: число > 0, зданий = perDay / выпуск одного здания.
 * outPerBuilding — выпуск одного здания выбранного производителя (0, если производителя нет).
 */
export function resolveTarget(mode: TargetMode, raw: string, outPerBuilding: number): Target {
  const v = raw.trim() === "" ? NaN : Number(raw);
  if (mode === "buildings") {
    if (!Number.isInteger(v) || v < 1) return { perDay: null, buildings: null };
    return { perDay: v * outPerBuilding, buildings: v };
  }
  if (!Number.isFinite(v) || v <= 0) return { perDay: null, buildings: null };
  return { perDay: v, buildings: outPerBuilding > 0 ? v / outPerBuilding : null };
}

/** Значение поля «т/день» при смене ресурса: выпуск одного здания, 2 знака, без хвостовых нулей. */
export function perDayFieldValue(outPerBuilding: number): string {
  if (!(outPerBuilding > 0)) return "1";
  const r = Math.round(outPerBuilding * 100) / 100;
  return String(r > 0 ? r : Number(outPerBuilding.toPrecision(3)));
}
