// Показ статистики сохранения: строка «статистика на …», таблица ресурсов, отчёт. Чистые функции (тесты без DOM).
import { spendTotal, statsDayToDate, statsRemainder, type GameData, type StatsDate, type StatsSummary } from "../../core";
import { dicts, fill, type Lang } from "../../i18n";
import { DASH, formatQuantity } from "../format";
import { pickName } from "../names";
import { STATS_NOT_FILLED } from "./fill";
import type { StoredStats } from "./store";

const pad = (n: number): string => String(n).padStart(2, "0");

/** Дата записи: «14.10.2053» / «Oct 14, 2053». */
export function statsDateText(d: StatsDate, lang: Lang): string {
  const { month, date } = statsDayToDate(d.day);
  if (lang === "ru") return `${pad(date)}.${pad(month)}.${d.year}`;
  const mon = dicts.en.statsMonths.split(" ")[month - 1] ?? String(month);
  return `${mon} ${date}, ${d.year}`;
}

export interface StatsRowView {
  resource: string;
  name: string;
  icon?: string;
  unit: string;
  produced: string;
  spend: string;
  /** Разбивка потребления по группам — подсказка. */
  spendTitle: string;
  import: string;
  export: string;
  /** Свободный остаток; «—» у ресурсов, которые из статистики не заполняются. */
  free: string;
  /** Остаток > 0 и ресурс заполняется: идёт в «Уже есть». */
  fillable: boolean;
  /** Пометка у строки (вода: добыча не учитывается). */
  note?: string;
}

export interface StatsView {
  /** «Статистика на 14.10.2053 (stats.ini)». */
  title: string;
  /** «Среднее за 365 дней, 101 запись». */
  period: string;
  /** История короче года. */
  shortWarning?: string;
  rows: StatsRowView[];
  /** Строки отчёта: незнакомые блоки и ресурсы. */
  report: string[];
}

const fmt = (v: number, lang: Lang): string => (v === 0 ? DASH : formatQuantity(v, 2, lang));

function unitOf(data: GameData, r: string, lang: Lang): string {
  const u = data.resources[r]?.unit;
  const t = dicts[lang];
  return u === "m3" ? t.colPerDayM3 : u === "MWh" ? t.statsPerDayMWh : t.colPerDay;
}

/** Строки — ресурсы с хотя бы одним ненулевым потоком в день, по названию. */
export function statsView(data: GameData, stored: StoredStats, exportFree: boolean, lang: Lang): StatsView {
  const t = dicts[lang];
  const s: StatsSummary = stored.summary;
  const rows: StatsRowView[] = [];
  for (const [r, f] of Object.entries(s.resources)) {
    const spend = spendTotal(f);
    if (![f.produced, spend, f.import, f.export].some((v) => v !== 0)) continue;
    const blocked = STATS_NOT_FILLED.has(r);
    const balance = statsRemainder(f, exportFree);
    // Взаимное вычитание равных потоков может оставить машинный шум.
    const free = Math.abs(balance) <= Number.EPSILON * 4 * Math.max(f.produced, spend, exportFree ? 0 : f.export) ? 0 : balance;
    rows.push({
      resource: r,
      name: pickName(data.resources[r], r, lang),
      icon: data.resources[r]?.icon,
      unit: unitOf(data, r, lang),
      produced: fmt(f.produced, lang),
      spend: fmt(spend, lang),
      spendTitle: fill(t.statsSpendTitle, { f: fmt(f.spend.f, lang), s: fmt(f.spend.s, lang), c: fmt(f.spend.c, lang), v: fmt(f.spend.v, lang) }),
      import: fmt(f.import, lang),
      export: fmt(f.export, lang),
      free: blocked ? DASH : fmt(free, lang),
      fillable: !blocked && Math.floor(free * 100 + 1e-9) / 100 > 0,
      ...(r === "water" || r === "heat" ? { note: t.statsWaterNote } : {}),
    });
  }
  rows.sort((a, b) => a.name.localeCompare(b.name, lang));
  const report = [
    ...s.unknownBlocks.map((b) => fill(t.statsUnknownBlock, { name: b })),
    ...s.unknownResources.map((r) => fill(t.statsUnknownResource, { id: r })),
  ];
  return {
    title: fill(t.statsAsOf, { date: statsDateText(s.last, lang), file: stored.fileName }),
    period: fill(t.statsPeriod, { days: s.days, records: s.records }),
    ...(s.short ? { shortWarning: s.days === 1 ? t.statsShortOne : fill(t.statsShort, { days: s.days }) } : {}),
    rows,
    report,
  };
}
