// Урезанные фикстуры stats.ini для тестов (test/fixtures/stats/) из сохранений автора.
// Использование: npx tsx scripts/make-stats-fixtures.ts <папка save>   (…\media_soviet\save)
// Только читает сохранения. Оставляет заголовки записей, даты и строки нужных ресурсов в блоках Resources_*; пустые блоки
// выбрасываются. В первой оставленной записи сохраняются по одному блоку цен и отходов (с теми же ресурсами) — для проверки,
// что они пропускаются. Хвост ($STAT_CURRENT) — с теми же ресурсами, для проверки, что он не читается.
import { existsSync, mkdirSync, openSync, readSync, statSync, writeFileSync, closeSync } from "node:fs";
import { join } from "node:path";
import { parseStatsRecords } from "../src/core/stats";

const saveDir = process.argv[2];
if (!saveDir || !existsSync(saveDir)) throw new Error("Укажите папку save первым аргументом");
const OUT = "test/fixtures/stats";

interface Job {
  save: string;
  out: string;
  keep: string[];
  /** С какой записи начинать: last — номер последней, rec — записи; null — с начала файла (вместе с заголовком). */
  start: ((recs: { n: number; day: number; year: number }[]) => number) | null;
}

const T = (r: { day: number; year: number }) => r.year * 365 + r.day;
/** Последняя запись не позже T − days. */
const boundary = (days: number) => (recs: { n: number; day: number; year: number }[]) => {
  const last = T(recs[recs.length - 1]!);
  return [...recs].reverse().find((r) => T(r) <= last - days)!.n;
};

const JOBS: Job[] = [
  {
    save: "4231 - 18.06.2053-54,583",
    out: "4231.ini",
    keep: ["plants", "steel", "oil", "eletric", "cement", "rawcoal", "water"],
    // С последней записи 2051 года: покрывает весь 2052 год (эталон SPEC) и окно 365 дней.
    start: (recs) => [...recs].reverse().find((r) => r.year <= 2051)!.n,
  },
  { save: "2943 - unsupported letters", out: "2943.ini", keep: ["steel", "gravel", "concrete", "prefabpanels", "eletric", "water", "workers"], start: boundary(365) },
  { save: "27347 - test4-06.02.1960", out: "27347.ini", keep: ["rawbauxite", "oil", "steel", "eletric", "workers"], start: null },
];

/** Хвост файла (до 8 МБ) — история за 365 дней + запас. */
function readTail(path: string, max = 8_000_000): { text: string; whole: boolean } {
  const size = statSync(path).size;
  const n = Math.min(size, max);
  const buf = Buffer.alloc(n);
  const fd = openSync(path, "r");
  readSync(fd, buf, 0, n, size - n);
  closeSync(fd);
  return { text: buf.toString("latin1"), whole: n === size };
}

function trim(text: string, keep: ReadonlySet<string>, startN: number | null): string {
  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  let started = startN === null;
  let firstRecord = true;
  const samplesLeft = new Set(["Economy", "Waste"]);
  let block: { head: string; body: string[]; skip: boolean } | null = null;
  let inRecord = false;
  for (const line of lines) {
    const t = line.trim();
    if (!started) {
      if (t === `$STAT_RECORD ${startN}`) started = true;
      else continue;
    }
    if (t.startsWith("$STAT_CITY")) break;
    if (t.startsWith("$STAT_RECORD") || t.startsWith("$STAT_CURRENT")) {
      if (inRecord) firstRecord = false;
      inRecord = true;
      out.push(t);
      continue;
    }
    if (!inRecord) {
      // Заголовок файла до записи 0: одна строка для правдоподобия.
      if (t.startsWith("$CRIME_SENTENCES")) out.push(t);
      continue;
    }
    if (t.startsWith("$DATE_DAY") || t.startsWith("$DATE_YEAR")) {
      out.push(t);
      continue;
    }
    if (block) {
      if (t === "$end") {
        if (!block.skip && block.body.length > 0) out.push(block.head, ...block.body, "$end");
        block = null;
      } else {
        const id = t.split(/\s+/)[0]!;
        if (keep.has(id)) block.body.push(`   ${t}`);
      }
      continue;
    }
    if (/^\$\w+$/.test(t)) {
      const name = t.slice(1);
      const kind = name.startsWith("Resources_") ? "Resources" : name.startsWith("Economy_") ? "Economy" : name.startsWith("Waste_") ? "Waste" : "Other";
      const sample = firstRecord && samplesLeft.has(kind);
      if (sample) samplesLeft.delete(kind);
      block = { head: t, body: [], skip: kind !== "Resources" && !sample };
      continue;
    }
  }
  return out.join("\r\n") + "\r\n";
}

mkdirSync(OUT, { recursive: true });
for (const job of JOBS) {
  const path = join(saveDir, job.save, "stats.ini");
  const { text, whole } = readTail(path);
  const recs = parseStatsRecords(text).records;
  const startN = job.start ? job.start(recs) : null;
  if (startN === null && !whole) throw new Error(`${job.save}: файл больше 8 МБ, начало не прочитано`);
  // Обрезанная запись перед первой: две строки, как в настоящем хвосте.
  const partial = startN === null ? "" : "   steel 1.000000 0.000000\r\n$end\r\n";
  const body = partial + trim(text, new Set(job.keep), startN);
  writeFileSync(join(OUT, job.out), body);
  console.log(`${job.out}: с записи ${startN ?? 0}, ${(body.length / 1024).toFixed(0)} КБ`);
}
