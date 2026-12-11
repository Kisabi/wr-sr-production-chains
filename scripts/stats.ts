// Статистика сохранения в консоли: та же таблица, что в Настройках → «Статистика сохранения» (сверка с игрой и разведкой).
// Использование: npm run stats -- <путь к stats.ini> [--export-free] [--en]
// Только читает файл (хвост, как сайт).
import { openAsBlob, readFileSync } from "node:fs";
import { basename } from "node:path";
import type { GameData } from "../src/core";
import { dicts, type Lang } from "../src/i18n";
import { readStatsBlob, statsResources } from "../src/ui/stats/load";
import { statsView } from "../src/ui/stats/view";

const args = process.argv.slice(2);
const lang: Lang = args.includes("--en") ? "en" : "ru";
const exportFree = args.includes("--export-free");
const path = args.find((a) => !a.startsWith("--"));
if (!path) {
  console.error("Использование: npm run stats -- <путь к stats.ini> [--export-free] [--en]");
  process.exit(1);
}
const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const t = dicts[lang];
const r = await readStatsBlob(await openAsBlob(path), statsResources(data));
if (r.kind !== "ok") {
  console.error(r.kind === "empty" ? t.statsErrEmpty : t.statsErrNotStats);
  process.exit(1);
}
const v = statsView(data, { fileName: basename(path), summary: r.summary }, exportFree, lang);
console.log(v.title);
console.log(`${v.period}; ${(r.bytesRead / 1024 / 1024).toFixed(1)} MB${exportFree ? `; ${t.statsExportFree}` : ""}`);
if (v.shortWarning) console.log(v.shortWarning);
const head = [t.statsColResource, t.statsColProduced, t.statsColSpend, t.statsColImport, t.statsColExport, t.statsColFree];
const rows = v.rows.map((x) => [`${x.fillable ? "* " : "  "}${x.name} [${x.resource}], ${x.unit}`, x.produced, x.spend, x.import, x.export, x.free]);
const w = head.map((h, i) => Math.max(h.length, ...rows.map((row) => row[i]!.length)));
const line = (row: string[]) => row.map((c, i) => (i === 0 ? c.padEnd(w[i]!) : c.padStart(w[i]!))).join("  ");
console.log(line(head));
console.log(w.map((n) => "─".repeat(n)).join("  "));
for (const row of rows) console.log(line(row));
console.log(`* — ${t.statsColFree} > 0. ${t.statsTableHint}`);
for (const x of v.report) console.log(x);
