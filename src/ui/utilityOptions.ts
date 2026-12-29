// Выбор зданий раздела «Коммуникации» (этап 2.4.0, шаги 6, 6б): электростанция и очистные стоков.
// Хранится в текущем состоянии (wrsr-chains:v1 → utilities) и в сохранённой цепочке (state.utilities, начиная с версии 3).
// Чистые функции, без DOM.
import { DEFAULT_UTILITIES, utilitiesOf, type GameData, type UtilityParams } from "../core";

export type UtilityOptions = UtilityParams;

export const DEFAULT_UTILITY_OPTIONS: UtilityOptions = { ...DEFAULT_UTILITIES };

/** Поле `well` (скважина, шаг 6) в шаге 6б убрано: в старых сохранениях игнорируется без предупреждения. */
const KEYS = ["power", "sewage"] as const;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Разбор из хранилища или снимка. Не объект — undefined (поле неверно). Нет поля или поле не строка — по умолчанию; лишние поля (прежняя `well`) игнорируются;
 * ok = false, если хоть одно присутствующее поле отброшено. id с данными не сверяются (checkUtilityOptions).
 */
export function parseUtilityOptions(v: unknown): { options: UtilityOptions; ok: boolean } | undefined {
  if (!isObj(v)) return undefined;
  let ok = true;
  const options = { ...DEFAULT_UTILITY_OPTIONS };
  for (const k of KEYS) {
    const x = v[k];
    if (x === undefined) continue;
    if (typeof x === "string" && x !== "") options[k] = x;
    else ok = false;
  }
  return { options, ok };
}

/**
 * Сверка с данными: здание, которого нет в utilityInfra с нужной ролью, заменяется значением по умолчанию; unknown — отброшенные id.
 * В данных нет utilityInfra (старый data.json) — без изменений.
 */
export function checkUtilityOptions(data: Pick<GameData, "utilityInfra">, o: UtilityOptions): { options: UtilityOptions; unknown: string[] } {
  if (!data.utilityInfra) return { options: o, unknown: [] };
  const unknown: string[] = [];
  const options = { ...o };
  for (const k of KEYS) {
    if (utilitiesOf(data, k).some((b) => b.id === o[k])) continue;
    unknown.push(o[k]);
    options[k] = DEFAULT_UTILITY_OPTIONS[k];
  }
  return { options: unknown.length === 0 ? o : options, unknown };
}
