// Настройки пути переработки мусора цепочки (этап 2.4.0, шаг 3): печь, свалка, первичная сортировка, «био отдельно».
// Хранятся в текущем состоянии (wrsr-chains:v1 → wastePath) и в сохранённой цепочке (state.wastePath, формат версии 2).
// Чистые функции, без DOM.
import { DEFAULT_WASTE_PATH, type GameData, type WasteInfraBuilding, type WastePathParams } from "../core";

export type WasteOptions = WastePathParams;

export const DEFAULT_WASTE_OPTIONS: WasteOptions = { ...DEFAULT_WASTE_PATH };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === "string" && v !== "" ? v : undefined);
const bool = (v: unknown): boolean | undefined => (typeof v === "boolean" ? v : undefined);

/**
 * Разбор из хранилища или снимка. Не объект — undefined (поле неверно). Нет поля или поле неверного типа — значение по умолчанию;
 * ok = false, если хоть одно присутствующее поле отброшено. id зданий с данными не сверяются (checkWasteOptions).
 */
export function parseWasteOptions(v: unknown): { options: WasteOptions; ok: boolean } | undefined {
  if (!isObj(v)) return undefined;
  let ok = true;
  const pick = <T>(k: keyof WasteOptions, parse: (x: unknown) => T | undefined, fallback: T): T => {
    if (v[k] === undefined) return fallback;
    const got = parse(v[k]);
    if (got === undefined) ok = false;
    return got ?? fallback;
  };
  return {
    options: {
      incinerator: pick("incinerator", str, DEFAULT_WASTE_OPTIONS.incinerator),
      dump: pick("dump", str, DEFAULT_WASTE_OPTIONS.dump),
      primarySorting: pick("primarySorting", bool, DEFAULT_WASTE_OPTIONS.primarySorting),
      primarySortingBio: pick("primarySortingBio", bool, DEFAULT_WASTE_OPTIONS.primarySortingBio),
    },
    ok,
  };
}

/** Печи для выбора (роль incinerator), в порядке data.json. */
export const incineratorsOf = (data: Pick<GameData, "wasteInfra">): WasteInfraBuilding[] => (data.wasteInfra ?? []).filter((b) => b.role === "incinerator");
/** Свалки для выбора (роль dump; «Бесплатная» в данные не входит, B3). */
export const dumpsOf = (data: Pick<GameData, "wasteInfra">): WasteInfraBuilding[] => (data.wasteInfra ?? []).filter((b) => b.role === "dump");

/**
 * Сверка с данными: печь или свалка, которой нет в wasteInfra, заменяется значением по умолчанию; unknown — отброшенные id.
 * В данных нет wasteInfra (старый data.json) — без изменений.
 */
export function checkWasteOptions(data: Pick<GameData, "wasteInfra">, o: WasteOptions): { options: WasteOptions; unknown: string[] } {
  if (!data.wasteInfra) return { options: o, unknown: [] };
  const unknown: string[] = [];
  const keep = (id: string, list: WasteInfraBuilding[], fallback: string) => {
    if (list.some((b) => b.id === id)) return id;
    unknown.push(id);
    return fallback;
  };
  const incinerator = keep(o.incinerator, incineratorsOf(data), DEFAULT_WASTE_OPTIONS.incinerator);
  const dump = keep(o.dump, dumpsOf(data), DEFAULT_WASTE_OPTIONS.dump);
  return { options: unknown.length === 0 ? o : { ...o, incinerator, dump }, unknown };
}
