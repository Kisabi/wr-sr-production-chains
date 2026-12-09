// Статистика сохранения (stats.ini): история $STAT_RECORD → средние в день за последние 365 дней.
// Чистые функции, без DOM и fs. Формат и правила окна — SPEC, «stats.ini» и «Статистика сохранения (2.2b)».

/** Дней в игровом году (DATE_DAY — день года с 0, 0–364). */
export const STATS_YEAR_DAYS = 365;
/** Окно усреднения, дней. */
export const STATS_WINDOW_DAYS = 365;

/** Четыре группы потребления: заводы, жители и услуги, стройка, техника. */
export interface StatsSpend {
  f: number;
  s: number;
  c: number;
  v: number;
}

/** Потоки ресурса: в записи — сумма за период, в итоге — в день. */
export interface StatsFlows {
  produced: number;
  spend: StatsSpend;
  /** ImportRUB + ImportUSD (+ International*). */
  import: number;
  /** ExportRUB + ExportUSD (+ International*). */
  export: number;
}

export interface StatsRecord {
  /** Номер $STAT_RECORD. */
  n: number;
  day: number;
  year: number;
  resources: Record<string, StatsFlows>;
}

export interface StatsParse {
  /** Записи по порядку в файле (старые первыми). */
  records: StatsRecord[];
  /** Незнакомые блоки (по одному на имя). */
  unknownBlocks: string[];
}

export interface StatsDate {
  day: number;
  year: number;
}

export interface StatsSummary {
  /** Дата последней записи (конец окна). */
  last: StatsDate;
  /** Длина покрытого периода, дней (делитель). */
  days: number;
  /** Записей в окне. */
  records: number;
  /** История короче окна: среднее за доступные дни. */
  short: boolean;
  /** Ресурс → потоки в день; только ресурсы с ненулевым потоком. */
  resources: Record<string, StatsFlows>;
  /** Незнакомые блоки и id ресурсов — строки отчёта, не ошибки. */
  unknownBlocks: string[];
  unknownResources: string[];
}

/** Блок записи → куда идёт количество. Второй столбец строки не используется. */
type Slot = "produced" | "import" | "export" | keyof StatsSpend;
const RESOURCE_BLOCKS: Record<string, Slot> = {
  Resources_Produced: "produced",
  Resources_ImportUSD: "import",
  Resources_ImportRUB: "import",
  Resources_ImportInternationalUSD: "import",
  Resources_ImportInternationalRUB: "import",
  Resources_ExportUSD: "export",
  Resources_ExportRUB: "export",
  Resources_ExportInternationalUSD: "export",
  Resources_ExportInternationalRUB: "export",
  Resources_SpendFactories: "f",
  Resources_SpendShops: "s",
  Resources_SpendConstructions: "c",
  Resources_SpendVehicles: "v",
};

/** Известные блоки, которые калькулятору не нужны: цены (Economy_*) и отходы (Waste_Production*, тема отходов). */
const isSkippedBlock = (name: string): boolean => name.startsWith("Economy_") || name.startsWith("Waste_Production");

/** Id из статистики, которых нет в данных калькулятора и которые не нужны: рабочие·дни, проданная техника. */
export const STATS_IGNORED_IDS: ReadonlySet<string> = new Set(["workers", "vehicles", "trains"]);

export const emptyFlows = (): StatsFlows => ({ produced: 0, spend: { f: 0, s: 0, c: 0, v: 0 }, import: 0, export: 0 });

const toT = (d: StatsDate): number => d.year * STATS_YEAR_DAYS + d.day;

/**
 * Записи истории из текста stats.ini или его хвоста. Всё до первого заголовка $STAT_RECORD отбрасывается (в хвосте это обрезанная
 * запись), разбор кончается на $STAT_CURRENT / $STAT_CITY. Блок — строка `$Имя` без значения до `$end`; строка блока — `id число [число]`.
 */
export function parseStatsRecords(text: string): StatsParse {
  const records: StatsRecord[] = [];
  const unknown = new Set<string>();
  let rec: StatsRecord | null = null;
  let block: string | null = null;
  let slot: Slot | null = null;

  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "") continue;
    if (line.startsWith("$")) {
      const sp = line.search(/\s/);
      const name = (sp < 0 ? line : line.slice(0, sp)).slice(1);
      const rest = sp < 0 ? "" : line.slice(sp).trim();
      if (name === "STAT_CURRENT" || name === "STAT_CITY") break;
      if (name === "STAT_RECORD") {
        rec = { n: Number.parseInt(rest, 10), day: NaN, year: NaN, resources: {} };
        records.push(rec);
        block = slot = null;
        continue;
      }
      if (!rec) continue;
      if (name === "end") {
        block = slot = null;
        continue;
      }
      if (name === "DATE_DAY") rec.day = Number.parseInt(rest, 10);
      else if (name === "DATE_YEAR") rec.year = Number.parseInt(rest, 10);
      else if (rest === "") {
        // Начало блока.
        block = name;
        slot = RESOURCE_BLOCKS[name] ?? null;
        if (!slot && !isSkippedBlock(name)) unknown.add(name);
      }
      continue;
    }
    if (!rec || !block || !slot) continue;
    const [id, v] = line.split(/\s+/);
    const x = Number(v);
    if (!id || !Number.isFinite(x) || x === 0) continue;
    const f = (rec.resources[id] ??= emptyFlows());
    if (slot === "produced" || slot === "import" || slot === "export") f[slot] += x;
    else f.spend[slot] += x;
  }
  return { records: records.filter((r) => Number.isFinite(r.day) && Number.isFinite(r.year)), unknownBlocks: [...unknown] };
}

/**
 * Хватает ли записей для окна: есть запись 0 (начало истории) или запись не позже T − 365 (граница окна).
 * Нет — хвост файла нужно взять длиннее.
 */
export function statsHasWindow(records: readonly StatsRecord[], windowDays = STATS_WINDOW_DAYS): boolean {
  if (records.length === 0) return false;
  const last = records[records.length - 1]!;
  const T = toT(last);
  return records.some((r) => r.n === 0 || toT(r) <= T - windowDays);
}

/**
 * Среднее в день за окно. T — дата последней записи; граница B — последняя запись с t ≤ T − 365, а если её нет — запись 0
 * (она покрывает неизвестный период от старта и в сумму не входит). Суммируются записи после B, делитель — T − t(B).
 * null — статистики ещё нет (одна запись, нет границы или нулевой период).
 * known — id ресурсов калькулятора: прочие (кроме STATS_IGNORED_IDS) идут строкой в отчёт.
 */
export function summarizeStats(parse: StatsParse, known?: ReadonlySet<string>, windowDays = STATS_WINDOW_DAYS): StatsSummary | null {
  const recs = parse.records.map((r, i) => ({ r, i, t: toT(r) })).sort((a, b) => a.t - b.t || a.i - b.i);
  if (recs.length < 2) return null;
  const last = recs[recs.length - 1]!;
  let b = -1;
  for (let i = recs.length - 1; i >= 0; i--) {
    if (recs[i]!.t <= last.t - windowDays) {
      b = i;
      break;
    }
  }
  if (b < 0) b = recs.findIndex((x) => x.r.n === 0);
  if (b < 0) return null;
  const days = last.t - recs[b]!.t;
  const window = recs.slice(b + 1);
  if (days <= 0 || window.length === 0) return null;

  const sum: Record<string, StatsFlows> = {};
  for (const { r } of window) {
    for (const [id, f] of Object.entries(r.resources)) {
      const s = (sum[id] ??= emptyFlows());
      s.produced += f.produced;
      s.import += f.import;
      s.export += f.export;
      s.spend.f += f.spend.f;
      s.spend.s += f.spend.s;
      s.spend.c += f.spend.c;
      s.spend.v += f.spend.v;
    }
  }
  const resources: Record<string, StatsFlows> = {};
  const unknownResources: string[] = [];
  for (const id of Object.keys(sum).sort()) {
    if (STATS_IGNORED_IDS.has(id)) continue;
    if (known && !known.has(id)) {
      unknownResources.push(id);
      continue;
    }
    const s = sum[id]!;
    resources[id] = {
      produced: s.produced / days,
      import: s.import / days,
      export: s.export / days,
      spend: { f: s.spend.f / days, s: s.spend.s / days, c: s.spend.c / days, v: s.spend.v / days },
    };
  }
  return {
    last: { day: last.r.day, year: last.r.year },
    days,
    records: window.length,
    short: days < windowDays,
    resources,
    unknownBlocks: parse.unknownBlocks,
    unknownResources,
  };
}

export const spendTotal = (f: StatsFlows): number => f.spend.f + f.spend.s + f.spend.c + f.spend.v;

/** Остаток в день: P − S − E; экспорт свободен — P − S. Импорт не прибавляется (его и заменяем). */
export const statsRemainder = (f: StatsFlows, exportFree: boolean): number => f.produced - spendTotal(f) - (exportFree ? 0 : f.export);

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** День года с 0 (год 365 дней) → месяц 1–12 и число. */
export function statsDayToDate(day: number): { month: number; date: number } {
  let d = Math.max(0, Math.min(STATS_YEAR_DAYS - 1, Math.floor(day)));
  for (let m = 0; m < 12; m++) {
    if (d < MONTH_DAYS[m]!) return { month: m + 1, date: d + 1 };
    d -= MONTH_DAYS[m]!;
  }
  return { month: 12, date: 31 };
}
