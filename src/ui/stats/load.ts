// Чтение stats.ini в браузере: только хвост файла (до 150 МБ целиком не читаем). Срез с конца, начиная с 4 МБ, удваивается,
// пока в нём не найдётся граница окна (запись не позже T − 365) или запись 0. Работает с любым Blob (File в браузере, Blob в тестах).
import { isLineResource, parseStatsRecords, statsHasWindow, summarizeStats, type GameData, type StatsSummary } from "../../core";

export const STATS_FIRST_SLICE = 4 * 1024 * 1024;

export type StatsLoad =
  | { kind: "ok"; summary: StatsSummary; bytesRead: number }
  /** Одна запись (или нулевой период): «статистики ещё нет». */
  | { kind: "empty" }
  /** В файле нет ни одной записи $STAT_RECORD. */
  | { kind: "notStats" };

/** Текст ASCII; latin1 не ломается ни на каком байте. */
const decode = (buf: ArrayBuffer): string => new TextDecoder("latin1").decode(buf);

/** Ресурсы, которые статистика сохранения заполняет: все ресурсы данных, кроме трудодней линий (line:*, S-45). */
export const statsResources = (data: Pick<GameData, "resources">): ReadonlySet<string> => new Set(Object.keys(data.resources).filter((r) => !isLineResource(r)));

export async function readStatsBlob(file: Blob, known?: ReadonlySet<string>, first = STATS_FIRST_SLICE): Promise<StatsLoad> {
  let n = Math.min(first, file.size);
  for (;;) {
    const text = decode(await file.slice(file.size - n).arrayBuffer());
    const parse = parseStatsRecords(text);
    const whole = n >= file.size;
    if (whole || statsHasWindow(parse.records)) {
      if (parse.records.length === 0) return { kind: "notStats" };
      const summary = summarizeStats(parse, known);
      return summary ? { kind: "ok", summary, bytesRead: n } : { kind: "empty" };
    }
    n = Math.min(file.size, n * 2);
  }
}
