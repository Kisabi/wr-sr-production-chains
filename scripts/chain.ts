// Консольная сверка с игрой: то же, что таблица «Здания» + импорт + излишки на сайте.
// Использование: npm run chain -- <resourceId> <тонн/день> [год=1960] [качество%=100] [--en]
import { readFileSync } from "node:fs";
import { calculateChain, producersOf, type GameData } from "../src/core";
import { dicts, type Lang } from "../src/i18n";
import { checkSchema } from "../src/ui/data";
import { resourceName } from "../src/ui/names";
import { toViewModel, type BuildingRow, type Cell } from "../src/ui/viewModel";

const DATA = "public/data/data.json";

function fail(message: string): never {
  console.error(`Ошибка: ${message}`);
  process.exit(1);
}

const args = process.argv.slice(2);
const lang: Lang = args.includes("--en") ? "en" : "ru";
const [resource, perDayArg, yearArg = "1960", qualityArg = "100"] = args.filter((a) => a !== "--en");
const usage = "Использование: npm run chain -- <resourceId> <тонн/день> [год] [качество%] [--en]";

const loaded = checkSchema(JSON.parse(readFileSync(DATA, "utf8")));
if (!loaded.ok) fail(`${DATA}: schemaVersion ${loaded.error === "schema" ? loaded.got : "?"}, ожидается 1`);
const data: GameData = loaded.data;

const producible = Object.keys(data.resources)
  .filter((r) => producersOf(data, r).length > 0)
  .sort();
if (!resource) fail(`не указан ресурс.\n${usage}\nРесурсы: ${producible.join(", ")}`);
if (!producible.includes(resource)) fail(`у ресурса «${resource}» нет производителя.\nРесурсы: ${producible.join(", ")}`);

const perDay = Number(perDayArg);
const year = Number(yearArg);
const quality = Number(qualityArg);
if (!(perDay > 0)) fail(`тонн в день должно быть > 0, получено «${perDayArg}».\n${usage}`);
if (!Number.isInteger(year)) fail(`год должен быть целым, получено «${yearArg}»`);
if (!(quality >= 0 && quality <= 100)) fail(`качество 0–100 %, получено «${qualityArg}»`);

const result = calculateChain(data, { resource, perDay, year, quality: quality / 100, recipe: {}, imports: [] });
const vm = toViewModel(result, data, lang);
const t = dicts[lang];

const text = (c: string | Cell) => (typeof c === "string" ? c : c.text);
function table(head: string[], rows: string[][]): string {
  const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i]!.length)));
  const line = (r: string[]) => r.map((c, i) => (i === 0 ? c.padEnd(w[i]!) : c.padStart(w[i]!))).join("  ");
  const sep = w.map((n) => "─".repeat(n)).join("  ");
  return [line(head), sep, ...rows.slice(0, -1).map(line), sep, line(rows[rows.length - 1]!)].join("\n");
}
const bRow = (r: BuildingRow) => [r.id ? `${r.name} [${r.id}]` : r.name, r.count, r.workers, r.water, r.processMW, text(r.totalMW), text(r.totalMWh)];

console.log(`${resourceName(data, resource, lang)} [${resource}]: ${perDay} t/день, год ${year}, качество ${quality} %`);
console.log(`data.json: сборка ${data.gameBuild || "?"}, ${data.generatedAt}\n`);

if (vm.warnings.length > 0) console.log(vm.warnings.map((w) => `! ${w}`).join("\n") + "\n");

console.log(`${t.buildingsTitle}`);
console.log(
  table([t.colBuilding, t.colCount, t.colWorkers, t.colWater, t.colProcessMW, t.colTotalMW, t.colTotalMWh], [...vm.buildings.map(bRow), bRow(vm.total)]),
);
if (vm.total.estimate) console.log(`≥ — ${t.estimateHint}`);

for (const [title, rows] of [
  [t.importsTitle, vm.imports],
  [t.surplusTitle, vm.surplus],
] as const) {
  console.log(`\n${title}`);
  if (rows.length === 0) console.log(`  ${t.none}`);
  const w = Math.max(...rows.map((r) => `${r.name} [${r.resource}]`.length), 0);
  for (const r of rows) console.log(`  ${`${r.name} [${r.resource}]`.padEnd(w)}  ${r.perDay.padStart(10)} ${t.colPerDay}`);
}
