// Статистика сохранения в localStorage: хранится итог (не файл), переключатели «Считать экспорт свободным» и «Уже есть» из статистики.
// Любая ошибка доступа — работаем без запоминания.
import type { StatsFlows, StatsSummary } from "../../core";

export const STATS_KEY = "wrsr-chains:stats.v1";

export interface StoredStats {
  /** Имя выбранного файла (обычно stats.ini). */
  fileName: string;
  summary: StatsSummary;
}

export interface StatsState {
  /** Экспорт считать свободным: «Уже есть» = P − S вместо P − S − E. По умолчанию выкл. */
  exportFree: boolean;
  /** «Уже есть» из статистики (S-62, вариант а): остаток накладывается под ручные записи всех цепочек. По умолчанию вкл. */
  autofill: boolean;
  stats: StoredStats | null;
}

export const emptyStatsState = (): StatsState => ({ exportFree: false, autofill: true, stats: null });

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

function parseFlows(v: unknown): StatsFlows | null {
  if (!isObj(v) || !isObj(v.spend)) return null;
  const { produced, import: imp, export: exp } = v;
  const { f, s, c, v: veh } = v.spend;
  if (![produced, imp, exp, f, s, c, veh].every(num)) return null;
  return { produced: produced as number, import: imp as number, export: exp as number, spend: { f: f as number, s: s as number, c: c as number, v: veh as number } };
}

function parseSummary(v: unknown): StatsSummary | null {
  if (!isObj(v) || !isObj(v.last) || !isObj(v.resources)) return null;
  const { day, year } = v.last;
  if (!num(day) || !num(year) || !num(v.days) || v.days <= 0) return null;
  const resources: Record<string, StatsFlows> = {};
  for (const [id, f] of Object.entries(v.resources)) {
    const p = parseFlows(f);
    if (p) resources[id] = p;
  }
  return {
    last: { day, year },
    days: v.days,
    records: num(v.records) ? v.records : 0,
    short: v.short === true,
    resources,
    unknownBlocks: strings(v.unknownBlocks),
    unknownResources: strings(v.unknownResources),
  };
}

/** Испорченный ключ → пусто; неверные записи ресурсов отбрасываются. */
export function parseStatsState(raw: string | null): StatsState {
  if (raw === null) return emptyStatsState();
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return emptyStatsState();
  }
  if (!isObj(v)) return emptyStatsState();
  const summary = isObj(v.stats) ? parseSummary(v.stats.summary) : null;
  const fileName = isObj(v.stats) && typeof v.stats.fileName === "string" ? v.stats.fileName : "stats.ini";
  return { exportFree: v.exportFree === true, autofill: v.autofill !== false, stats: summary ? { fileName, summary } : null };
}

export function loadStatsState(): StatsState {
  try {
    return parseStatsState(localStorage.getItem(STATS_KEY));
  } catch {
    return emptyStatsState();
  }
}

export function saveStatsState(s: StatsState): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(s));
  } catch {
    // localStorage недоступен — работаем без запоминания
  }
}
