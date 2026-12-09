// «Уже есть» из статистики сохранения (S-62, вариант а; 2.2c): слой «ресурс → остаток», который buildChainInput накладывает
// под ручные записи режима. В modes значения из статистики не хранятся; ручная запись (в том числе «Производить») главнее.
import { statsRemainder, type StatsSummary } from "../../core";

/**
 * Не заполняются из статистики: добыча воды и тепла в статистике не учитывается (только потребление), рабочие — не ресурс
 * цепочки; питьевая вода и стоки — ресурсы калькулятора, в статистике их нет.
 */
export const STATS_NOT_FILLED: ReadonlySet<string> = new Set(["water", "heat", "workers", "drinking_water", "sewage"]);

/** Число для «Уже есть»: остаток в день, округлённый вниз до сотых (не обещаем больше, чем есть); ≤ 0 — null. */
export function statsAmount(summary: StatsSummary, resource: string, exportFree: boolean): number | null {
  if (STATS_NOT_FILLED.has(resource)) return null;
  const f = summary.resources[resource];
  if (!f) return null;
  const v = Math.floor(statsRemainder(f, exportFree) * 100 + 1e-9) / 100;
  return v > 0 ? v : null;
}

/**
 * Слой статистики: все ресурсы статистики с остатком > 0 (не только ресурсы текущей цепочки). Запись для ресурса вне цепочки
 * на расчёт не влияет, поэтому результат не зависит от порядка и от прошлых расчётов. Цели расчёт обрабатывает сам (S-59).
 */
export function statsLayer(summary: StatsSummary, exportFree: boolean): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of Object.keys(summary.resources)) {
    const v = statsAmount(summary, r, exportFree);
    if (v !== null) out[r] = v;
  }
  return out;
}
