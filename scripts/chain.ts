// Консольная сверка с игрой: то же, что таблица «Здания» + импорт + излишки на сайте.
// Использование: npm run chain -- <res>:<значение>[b] [<res>:<значение>[b] ...] [год=1960] [качество%=100] [--en]
//   [--machines <vehicleId>:<count>] [--water-quality <%>] [--chemicals] [--fixed]
// Суффикс b — зданий, без суффикса — т/день; все цели считаются одной цепочкой (общий спрос, одно округление).
// Старый формат «<resourceId> <тонн/день> [год] [качество%]» тоже работает.
// --machines задаёт технику всем карьерам цепочки (без него — по умолчанию: все слоты Э-10011Д).
// Вода — как на сайте по умолчанию: станции очистки в цепочке, их химикаты не учитываются (--chemicals — учитываются,
// как при выключенном «Исключить потребление ресурсов очистки»), качество скважин 90 %.
// Здание для ресурса — как на сайте по умолчанию: «меньше всего рабочих»; --fixed — фиксированное умолчание.
// Залежи по шахтам: dep:<здание>=<N>x<%>[,<N>x<%>...] и rest:<здание>=<%> (как на панели сайта).
import { readFileSync } from "node:fs";
import {
  calculateChain,
  DEFAULT_WELL_QUALITY,
  outputPerBuilding,
  producersOf,
  selectedProducer,
  usesDepositQuality,
  usesMachines,
  type Deposits,
  type GameData,
  type MachineChoice,
} from "../src/core";
import { dicts, fill, type Lang } from "../src/i18n";
import { checkSchema } from "../src/ui/data";
import { formatBuildings, formatTons } from "../src/ui/format";
import { parseChainArgs } from "./lib/chainArgs";
import { buildingName, labelText, perDayUnit, resourceName, vehicleName } from "../src/ui/names";
import { toViewModel, type BuildingRow, type Cell } from "../src/ui/viewModel";

const DATA = "public/data/data.json";

function fail(message: string): never {
  console.error(`Ошибка: ${message}`);
  process.exit(1);
}

const usage =
  "Использование: npm run chain -- <res>:<значение>[b] [<res>:<значение>[b] ...] [год] [качество%] [--en] [--machines <vehicleId>:<count>] [--water-quality <%>] [--chemicals] [--fixed]\n" +
  "  b — зданий, без суффикса — т/день. Старый формат: <res> <тонн/день> [год] [качество%].\n" +
  "  Залежи: dep:<здание>=<N>x<%>[,<N>x<%>...] rest:<здание>=<%>, например dep:vanilla:bauxite_mine=2x80,1x40 rest:vanilla:bauxite_mine=60.";
const args = process.argv.slice(2);
const lang: Lang = args.includes("--en") ? "en" : "ru";
let machinesArg: string | undefined;
let waterQualityArg: string | undefined;
const chemicals = args.includes("--chemicals");
const producerMode = args.includes("--fixed") ? "fixed" : "minWorkers";
const positional: string[] = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--en" || args[i] === "--chemicals" || args[i] === "--fixed") continue;
  if (args[i] === "--water-quality") {
    waterQualityArg = args[++i];
    if (waterQualityArg === undefined) fail(`после --water-quality нужно число 0–100.\n${usage}`);
    continue;
  }
  if (args[i] === "--machines") {
    machinesArg = args[++i];
    if (machinesArg === undefined) fail(`после --machines нужно <vehicleId>:<count>.\n${usage}`);
  } else positional.push(args[i]!);
}

const loaded = checkSchema(JSON.parse(readFileSync(DATA, "utf8")));
if (!loaded.ok) fail(`${DATA}: schemaVersion ${loaded.error === "schema" ? loaded.got : "?"}, ожидается 1`);
const data: GameData = loaded.data;

const producible = Object.keys(data.resources)
  .filter((r) => producersOf(data, r).length > 0)
  .sort();
const parsed = parseChainArgs(positional);
if (!parsed.ok) fail(`${parsed.error}.\n${usage}\nРесурсы: ${producible.join(", ")}`);
const { year, quality } = parsed.args;
// Залежи: только шахты (не водозаборы) из data.json; % → 0–1.
const deposits: Deposits = {};
for (const [id, d] of Object.entries(parsed.args.deposits)) {
  const b = data.buildings[id];
  if (!b || !usesDepositQuality(b)) {
    const mines = Object.values(data.buildings).filter(usesDepositQuality).map((x) => x.id).sort();
    fail(`залежи: «${id}» — не шахта или нет в data.json.\nШахты:${mines.join(", ")}`);
  }
  deposits[id] = { groups: d.groups.map((g) => ({ count: g.count, quality: g.quality / 100 })), ...(d.rest !== undefined ? { rest: d.rest / 100 } : {}) };
}
for (const tg of parsed.args.targets) {
  if (!producible.includes(tg.resource)) fail(`у ресурса «${tg.resource}» нет производителя.\nРесурсы: ${producible.join(", ")}`);
}
const waterQuality = waterQualityArg === undefined ? DEFAULT_WELL_QUALITY * 100 : Number(waterQualityArg);
if (!(waterQuality >= 0 && waterQuality <= 100)) fail(`--water-quality: 0–100 %, получено «${waterQualityArg}»`);

// --machines vanilla:service_caterpilar_big:3 — id машины сам содержит «:», поэтому делим по последнему.
let machines: Record<string, MachineChoice> | undefined;
if (machinesArg !== undefined) {
  const at = machinesArg.lastIndexOf(":");
  const vehicleId = machinesArg.slice(0, at);
  const count = Number(machinesArg.slice(at + 1));
  if (at <= 0 || !Number.isInteger(count)) fail(`--machines: ожидается <vehicleId>:<count>, получено «${machinesArg}»`);
  if (!data.vehicles?.[vehicleId]) fail(`--machines: машины «${vehicleId}» нет.\nМашины: ${Object.keys(data.vehicles ?? {}).join(", ")}`);
  machines = {};
  for (const b of Object.values(data.buildings)) if (usesMachines(b)) machines[b.id] = { vehicleId, count };
}

// Цель «N зданий» → N × выпуск одного здания производителя по умолчанию (как на сайте); это здание и строится.
const outOpts = { year, quality: quality / 100, machines, deposits };
const recipe: Record<string, string> = {};
const targets = parsed.args.targets.map((tg) => {
  if (tg.mode === "perDay") return { resource: tg.resource, perDay: tg.value };
  const p = selectedProducer(data, tg.resource, {}, outOpts);
  const out = p ? outputPerBuilding(data, p.id, tg.resource, outOpts) : 0;
  if (!(out > 0)) fail(`выпуск «${tg.resource}» одним зданием в ${year} году равен 0 — цель в зданиях не задать`);
  if (producerMode === "minWorkers") recipe[tg.resource] = p!.id;
  return { resource: tg.resource, perDay: tg.value * out };
});

const result = calculateChain(data, { targets, year, quality: quality / 100, recipe, imports: [], machines, water: { treat: true, quality: waterQuality / 100, skipTreatmentConsumables: !chemicals }, producerMode, deposits });
const vm = toViewModel(result, data, lang);
const t = dicts[lang];

const text = (c: string | Cell) => (typeof c === "string" ? c : c.text);
function table(head: string[], rows: string[][]): string {
  const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i]!.length)));
  const line = (r: string[]) => r.map((c, i) => (i === 0 ? c.padEnd(w[i]!) : c.padStart(w[i]!))).join("  ");
  const sep = w.map((n) => "─".repeat(n)).join("  ");
  return [line(head), sep, ...rows.slice(0, -1).map(line), sep, line(rows[rows.length - 1]!)].join("\n");
}
const bRow = (r: BuildingRow) => [r.id ? `${labelText(r, lang)} [${r.id}]${r.auto ? ` (${t.autoBadge})` : ""}${r.deposits ? ` {${r.deposits}}` : ""}` : r.name, r.count, r.professors ? `${r.workers} ${r.professors.text}` : r.workers, r.water, r.techWater, r.processMW, text(r.totalMW), text(r.totalMWh)];

for (const tg of result.targets) {
  const n = tg.outPerBuilding > 0 ? ` (${formatBuildings(tg.perDay / tg.outPerBuilding, lang, 2)})` : "";
  console.log(`${resourceName(data, tg.resource, lang)} [${tg.resource}]: ${formatTons(tg.perDay, lang)} ${perDayUnit(data, tg.resource, lang)}${n}`);
}
console.log(`Год ${year}, качество ${quality} %`);
console.log(`Вода: качество скважин ${waterQuality} %, химикаты очистки ${chemicals ? "учтены" : "не учтены"}`);
console.log(`Выбор здания: ${producerMode === "fixed" ? "фиксированный" : "меньше всего рабочих"}`);
console.log(`data.json: сборка ${data.gameBuild || "?"}, ${data.generatedAt}\n`);

const machineLines = Object.entries(result.machines).map(
  ([id, m]) =>
    `  ${buildingName(data, id, lang)} [${id}]: ${m.count}/${m.max} × ${vehicleName(data, m.vehicleId, lang)} [${m.vehicleId}], ` +
    fill(t.machineSkill, { skill: m.skill }),
);
if (machineLines.length > 0) console.log(`${t.machinesTitle}\n${machineLines.join("\n")}\n`);

if (vm.warnings.length > 0) console.log(vm.warnings.map((w) => `! ${w}`).join("\n") + "\n");
if (vm.skippedChemicals) console.log(`! ${vm.skippedChemicals.label}\n`);

console.log(`${t.buildingsTitle}`);
console.log(
  table([t.colBuilding, t.colCount, t.colWorkers, t.colDrinking, t.colTechnical, t.colProcessMW, t.colTotalMW, t.colTotalMWh], [...vm.buildings.map(bRow), bRow(vm.total)]),
);
console.log(`≥ — ${t.summaryPowerHint}`);

for (const [title, rows] of [
  [t.importsTitle, vm.imports],
  [t.surplusTitle, vm.surplus],
] as const) {
  console.log(`\n${title}`);
  if (rows.length === 0) console.log(`  ${t.none}`);
  const w = Math.max(...rows.map((r) => `${r.name} [${r.resource}]`.length), 0);
  for (const r of rows) console.log(`  ${`${r.name} [${r.resource}]`.padEnd(w)}  ${r.perDay.padStart(10)} ${r.unit}`);
}

console.log(`
${t.waterTitle}`);
for (const line of vm.water.lines) console.log(`  ${line}`);
