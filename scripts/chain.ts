// Консольная сверка с игрой: то же, что таблица «Здания» + импорт + излишки на сайте.
// Использование: npm run chain -- <res>:<значение>[b] [<res>:<значение>[b] ...] [год=1960] [качество%=100] [--en]
//   [--machines <vehicleId>:<count>] [--water-quality <%>] [--chemicals] [--fixed] [--raw|--exclude-raw] [--exact-load]
// Умолчания — те же, что на сайте (одно место: ui/storage.ts, ui/settings.ts, ui/chainInput.ts): год 1960, богатство залежей 60 %,
// «Исключить сырьё» вкл. (--raw — строить и сырьё), «Без излишков» выкл. (--exact-load), качество скважин 90 %, выбор «меньше всего работников».
// Суффикс b — зданий, без суффикса — т/день; все цели считаются одной цепочкой (общий спрос, одно округление).
// Старый формат «<resourceId> <тонн/день> [год] [качество%]» тоже работает.
// --machines задаёт технику всем карьерам цепочки (без него — по умолчанию: все слоты Э-10011Д).
// Вода — как на сайте по умолчанию: станции очистки в цепочке, их химикаты не учитываются (--chemicals — учитываются,
// как при выключенном «Исключить потребление ресурсов очистки»), качество скважин 90 %.
// Здание для ресурса — как на сайте по умолчанию: «меньше всего работников»; --fixed — фиксированное умолчание.
// Залежи по шахтам: dep:<здание>=<N>x<%>[@<машина>][,<N>x<%>[@<машина>]...] и rest:<здание>=<%>[@<машина>] (как на панели сайта).
// Режим ресурса: have:<ресурс>=<N|all> — «Уже есть» (т/день, м³/сут.), import:<ресурс> — «Импорт».
// Статистика сохранения: --stats <путь к stats.ini> — как включённое «Уже есть» из статистики на сайте (остаток P − S − E за 365 дней
// у всех ресурсов; --stats-export-free — P − S); have:/import: из строки — ручные записи, они главнее.
// Цель-техника: veh:<id модели>=<N>[m|y] — N штук в месяц (m, по умолчанию; месяц = 365/12 сут) или в год (y), в любом месте строки,
// вместе с целями-ресурсами или без них; каталог — public/data/vehicles.json. Вывод — блок «Техника» (модели, шт/сут, линии, загрузка,
// материалы, мусор линий) и обычные таблицы.
import { openAsBlob, readFileSync } from "node:fs";
import {
  calculateChain,
  isLineResource,
  lineResourceId,
  LINE_KINDS,
  outputPerBuilding,
  resolveVehicleTargets,
  unitsPerDay,
  producersOf,
  selectedProducer,
  usesDepositQuality,
  usesMachines,
  withoutDepositGroups,
  type Deposits,
  type GameData,
  type MachineChoice,
  type VehicleCatalog,
  type VehicleDemand,
} from "../src/core";
import { dicts, fill, type Lang } from "../src/i18n";
import { baselineInput, buildChainInput } from "../src/ui/chainInput";
import { buildingTargetResources } from "../src/ui/deposits";
import { emptySettings } from "../src/ui/settings";
import type { ResourceModes } from "../src/ui/targets";
import { statsLayer } from "../src/ui/stats/fill";
import { readStatsBlob, statsResources } from "../src/ui/stats/load";
import { statsDateText } from "../src/ui/stats/view";
import { DEFAULT_EXACT_LOAD, DEFAULT_EXCLUDE_RAW, DEFAULT_EXCLUDE_TREATMENT_CHEMICALS } from "../src/ui/storage";
import { checkSchema } from "../src/ui/data";
import { formatBuildings, formatTons } from "../src/ui/format";
import { parseChainArgs } from "./lib/chainArgs";
import { buildingName, labelText, perDayUnit, resourceName, vehicleName } from "../src/ui/names";
import { toViewModel, type BuildingRow, type Cell } from "../src/ui/viewModel";

const DATA = "public/data/data.json";
const VEHICLES = "public/data/vehicles.json";

function fail(message: string): never {
  console.error(`Ошибка: ${message}`);
  process.exit(1);
}

const usage =
  "Использование: npm run chain -- <res>:<значение>[b] [<res>:<значение>[b] ...] [год] [качество%] [--en] [--machines <vehicleId>:<count>] [--water-quality <%>] [--chemicals] [--fixed]\n" +
  "  b — зданий, без суффикса — т/день. Старый формат: <res> <тонн/день> [год] [качество%].\n" +
  "  Залежи: dep:<здание>=<N>x<%>[@<машина>][,...] rest:<здание>=<%>[@<машина>], например dep:vanilla:bauxite_mine=2x80@vanilla:service_caterpilar_big,1x40 rest:vanilla:bauxite_mine=60 (без @ — техника из Настроек).\n" +
  "  Режим ресурса: have:<ресурс>=<N|all> («Уже есть», т/день), import:<ресурс> («Импорт»), например have:bauxite=50 import:chemicals.\n" +
  "  Статистика сохранения: --stats <путь к stats.ini> [--stats-export-free] — «Уже есть» из остатка за 365 дней.\n" +
  "  Техника: veh:<модель>=<N>[m|y] — N штук в месяц (m, по умолчанию) или в год (y), например veh:vanilla:personal_f125=30 veh:vanilla:an12=12y.";
const args = process.argv.slice(2);
const lang: Lang = args.includes("--en") ? "en" : "ru";
let machinesArg: string | undefined;
let waterQualityArg: string | undefined;
let statsArg: string | undefined;
const statsExportFree = args.includes("--stats-export-free");
const defaults = emptySettings();
const excludeTreatmentChemicals = args.includes("--chemicals") ? false : DEFAULT_EXCLUDE_TREATMENT_CHEMICALS;
const chemicals = !excludeTreatmentChemicals;
const producerMode = args.includes("--fixed") ? "fixed" : defaults.producerMode;
const excludeRaw = args.includes("--raw") ? false : args.includes("--exclude-raw") ? true : DEFAULT_EXCLUDE_RAW;
const exactLoad = args.includes("--exact-load") ? true : DEFAULT_EXACT_LOAD;
const positional: string[] = [];
for (let i = 0; i < args.length; i++) {
  if (["--en", "--chemicals", "--fixed", "--raw", "--exclude-raw", "--exact-load", "--stats-export-free"].includes(args[i]!)) continue;
  if (args[i] === "--stats") {
    statsArg = args[++i];
    if (statsArg === undefined) fail(`после --stats нужен путь к stats.ini.\n${usage}`);
    continue;
  }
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

// Трудодни линий (line:*) — не цель и не режим: их задаёт только цель-техника (veh:).
const resourceIds = Object.keys(data.resources).filter((r) => !isLineResource(r)).sort();
const producible = resourceIds.filter((r) => producersOf(data, r).length > 0);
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
  deposits[id] = { groups: d.groups.map((g) => ({ count: g.count, quality: g.quality / 100, ...(g.machine !== undefined ? { machine: g.machine } : {}) })), ...(d.rest !== undefined ? { rest: d.rest / 100 } : {}), ...(d.restMachine !== undefined ? { restMachine: d.restMachine } : {}) };
}
// Режимы ресурсов: ресурс должен быть в data.json; в UI-форме — строки полей, как в хранилище сайта.
const modes: ResourceModes = {};
for (const [r, v] of Object.entries(parsed.args.existing)) {
  if (!resourceIds.includes(r)) fail(`have:${r}: такого ресурса нет в data.json.\nРесурсы: ${resourceIds.join(", ")}`);
  modes[r] = { mode: "existing", amount: v === "all" ? "" : String(v), all: v === "all" };
}
for (const r of parsed.args.imports) {
  if (!resourceIds.includes(r)) fail(`import:${r}: такого ресурса нет в data.json.\nРесурсы: ${resourceIds.join(", ")}`);
  modes[r] = { mode: "import" };
}
for (const tg of parsed.args.targets) {
  if (!producible.includes(tg.resource)) fail(`у ресурса «${tg.resource}» нет производителя.\nРесурсы: ${producible.join(", ")}`);
}
const waterQuality = waterQualityArg === undefined ? defaults.water.quality : Number(waterQualityArg);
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
// Цель «N зданий» у ресурса: залежи этого ресурса не используются (S-50, вариант (г)); «остальные» и их машина остаются.
const buildingRes = buildingTargetResources(parsed.args.targets.map((tg) => ({ resource: tg.resource, targetMode: tg.mode })));
const usedDeposits = withoutDepositGroups(data, deposits, buildingRes);
if (usedDeposits !== deposits) {
  const skipped = Object.keys(deposits).filter((id) => deposits[id]!.groups.length > 0 && usedDeposits[id]?.groups.length !== deposits[id]!.groups.length);
  console.log(`${lang === "en" ? "Sources not used (target set in buildings)" : "Залежи не используются (цель задана числом зданий)"}: ${skipped.join(", ")}`);
}
const outOpts = { year, quality: quality / 100, machines, deposits: usedDeposits };
const recipe: Record<string, string> = {};
const targets = parsed.args.targets.map((tg) => {
  if (tg.mode === "perDay") return { resource: tg.resource, perDay: tg.value };
  const p = selectedProducer(data, tg.resource, {}, outOpts);
  const out = p ? outputPerBuilding(data, p.id, tg.resource, outOpts) : 0;
  if (!(out > 0)) fail(`выпуск «${tg.resource}» одним зданием в ${year} году равен 0 — цель в зданиях не задать`);
  if (producerMode === "minWorkers") recipe[tg.resource] = p!.id;
  return { resource: tg.resource, perDay: tg.value * out };
});

// Цели-техника: каталог читается, только если есть veh:.
type CatalogFile = Omit<VehicleCatalog, "vehicles"> & { vehicles: (VehicleCatalog["vehicles"][number] & { names: { en?: string; ru?: string }; nameRaw?: string })[] };
let catalog: CatalogFile | undefined;
let vehicleDemands: VehicleDemand[] | undefined;
const vehicleArgs = parsed.args.vehicles ?? [];
const vehicleWarnings: string[] = [];
if (vehicleArgs.length > 0) {
  catalog = JSON.parse(readFileSync(VEHICLES, "utf8")) as CatalogFile;
  const res = resolveVehicleTargets(catalog, vehicleArgs.map((v) => ({ model: v.model, unitsPerDay: unitsPerDay(v.amount, v.period) })));
  for (const e of res.errors) {
    if (e.reason === "unknown") fail(`veh:${e.model}: такой модели нет в ${VEHICLES}`);
    vehicleWarnings.push(`${e.model}: расход не известен (${(e.codes ?? []).join(", ")}), цель не учтена`);
  }
  vehicleDemands = res.demands;
  if (vehicleDemands.length === 0 && parsed.args.targets.length === 0) fail(`ни одна цель-техника не считается.\n${vehicleWarnings.join("\n")}`);
}
const modelName = (id: string) => {
  const v = catalog?.vehicles.find((x) => x.id === id);
  return v ? (v.names[lang] ?? v.names.en ?? v.names.ru ?? v.nameRaw ?? id) : id;
};

const settings = { ...defaults, machines: machines ?? defaults.machines, water: { ...defaults.water, quality: waterQuality }, producerMode };
const chainState = {
  targets,
  year,
  quality: quality / 100,
  settings,
  recipe,
  excludeRaw,
  exactLoad,
  excludeTreatmentChemicals,
  deposits: usedDeposits,
  ...(vehicleDemands ? { vehicles: vehicleDemands, lineWaste: catalog!.lineWaste } : {}),
};
const run = (m: ResourceModes, layer?: Record<string, number>) => calculateChain(data, buildChainInput({ ...chainState, modes: m, stats: layer }));
// --stats: слой «Уже есть» из статистики под ручными записями (как на сайте при включённом автозаполнении).
let stats: Record<string, number> | undefined;
let statsLines: string[] = [];
if (statsArg !== undefined) {
  let blob: Blob;
  try {
    blob = await openAsBlob(statsArg);
  } catch {
    fail(`--stats: не удалось открыть «${statsArg}»`);
  }
  const st = await readStatsBlob(blob, statsResources(data));
  if (st.kind === "notStats") fail(`--stats: ${dicts[lang].statsErrNotStats}`);
  if (st.kind === "empty") fail(`--stats: ${dicts[lang].statsErrEmpty}`);
  const s = st.summary;
  stats = statsLayer(s, statsExportFree);
  const tt = dicts[lang];
  statsLines = [
    `${fill(tt.statsAsOf, { date: statsDateText(s.last, lang), file: statsArg })}; ${fill(tt.statsPeriod, { days: s.days, records: s.records })}${statsExportFree ? `; ${tt.statsExportFree}` : ""}`,
    ...(s.short ? [fill(tt.statsShort, { days: s.days })] : []),
    ...[...s.unknownBlocks.map((b) => fill(tt.statsUnknownBlock, { name: b })), ...s.unknownResources.map((r) => fill(tt.statsUnknownResource, { id: r }))],
  ];
}
const result = run(modes, stats);
// «Не учтено × N»: тот же расчёт с «Производить» у всех ресурсов.
const baseline = Object.keys(modes).length > 0 || Object.keys(stats ?? {}).length > 0 ? calculateChain(data, baselineInput(chainState, result)) : undefined;
const vm = toViewModel(result, data, lang, { modes, ...(stats ? { stats } : {}), ...(baseline ? { baseline } : {}) });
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
  if (tg.internal) continue;
  const n = tg.outPerBuilding > 0 ? ` (${formatBuildings(tg.perDay / tg.outPerBuilding, lang, 2)})` : "";
  console.log(`${resourceName(data, tg.resource, lang)} [${tg.resource}]: ${formatTons(tg.perDay, lang)} ${perDayUnit(data, tg.resource, lang)}${n}`);
}
console.log(`Год ${year}, качество ${quality} %`);
console.log(`Вода: качество скважин ${waterQuality} %, химикаты очистки ${chemicals ? "учтены" : "не учтены"}`);
console.log(`Исключить сырьё: ${excludeRaw ? "да" : "нет"}, без излишков: ${exactLoad ? "да" : "нет"}`);
console.log(`Выбор здания: ${producerMode === "fixed" ? "фиксированный" : "меньше всего работников"}`);
for (const l of statsLines) console.log(l);
console.log(`data.json: сборка ${data.gameBuild || "?"}, ${data.generatedAt}\n`);

const machineLines = Object.entries(result.machines).map(
  ([id, m]) =>
    `  ${buildingName(data, id, lang)} [${id}]: ${m.count}/${m.max} × ${vehicleName(data, m.vehicleId, lang)} [${m.vehicleId}], ` +
    fill(t.machineSkill, { skill: m.skill }),
);
if (machineLines.length > 0) console.log(`${t.machinesTitle}\n${machineLines.join("\n")}\n`);

// Техника: модели, линии (по видам), материалы и мусор линий.
if (result.vehicles && result.vehicles.length > 0) {
  const num = (x: number, d = 3) => x.toLocaleString(lang === "ru" ? "ru-RU" : "en-US", { maximumFractionDigits: d, minimumFractionDigits: 0 });
  console.log("Техника");
  for (const v of result.vehicles) {
    const arg = vehicleArgs.find((a) => a.model === v.model);
    const per = arg ? `${num(arg.amount)} шт/${arg.period === "month" ? "мес" : "год"}, ` : "";
    console.log(`  ${modelName(v.model)} [${v.model}]: ${per}${num(v.unitsPerDay, 4)} шт/сут, ${num(v.workDaysPerDay, 2)} трудодней/сут → ${v.producerId ? buildingName(data, v.producerId, lang) : "—"}`);
    const mats = Object.entries(v.resources).filter(([, x]) => x > 0);
    const total = mats.reduce((s, [, x]) => s + x, 0);
    console.log(`    материалы, т/сут: ${mats.map(([r, x]) => `${resourceName(data, r, lang)} ${num(x, 4)}`).join(", ")}; всего ${num(total, 4)}`);
  }
  for (const k of LINE_KINDS) {
    const node = result.nodes[lineResourceId(k)];
    if (!node || !node.producerId) continue;
    const id = node.producerId;
    const row = result.buildings[id];
    const auto = result.autoProducers[node.resource] ? ` (${t.autoBadge})` : "";
    console.log(
      `  ${buildingName(data, id, lang)} [${id}]${auto}: линий ${node.built}, трудодней ${num(node.demand, 2)} из ${num(node.built * node.outPerBuilding, 0)} в сутки, загрузка ${num(node.load * 100, 1)} %`,
    );
    const w = row?.waste;
    if (w) console.log(`    мусор линий, т/сут: производство ${num(w.production, 4)}, работники ${num(w.workers, 4)} (смешанный ${num(w.mixed, 4)})`);
  }
  for (const l of vehicleWarnings) console.log(`! ${l}`);
  console.log("");
} else for (const l of vehicleWarnings) console.log(`! ${l}`);

if (vm.warnings.length > 0) console.log(vm.warnings.map((w) => `! ${w}`).join("\n") + "\n");
if (vm.skippedChemicals) console.log(`! ${vm.skippedChemicals.label}\n`);

console.log(`${t.buildingsTitle}`);
console.log(
  table([t.colBuilding, t.colCount, t.colWorkers, t.colDrinking, t.colTechnical, t.colProcessMW, t.colTotalMW, t.colTotalMWh], [...vm.buildings.filter(r => !r.well && !r.treatment).map(bRow), bRow(vm.total)]),
  ...(vm.buildings.some(r => r.well || r.treatment) ? [t.staffWater,
    table([t.colBuilding, t.colCount, t.colWorkers, t.colDrinking, t.colTechnical, t.colProcessMW, t.colTotalMW, t.colTotalMWh], vm.buildings.filter(r => r.well || r.treatment).map(bRow))] : []),
);
if (vm.notCounted) console.log(`${fill(t.notCountedRow, { n: vm.notCounted.count })}: ${vm.notCounted.items.map((x) => `${x.name} [${x.id}] × ${x.count}`).join(", ")}`);
console.log(`≥ — ${t.powerMinNote}`);

for (const [title, rows] of [
  ...(excludeRaw ? ([[t.rawInputsTitle, vm.rawInputs]] as const) : []),
  [t.importsTitle, vm.imports],
  [t.surplusTitle, vm.surplus],
] as const) {
  console.log(`\n${title}`);
  if (rows.length === 0) console.log(`  ${t.none}`);
  const w = Math.max(...rows.map((r) => `${r.name} [${r.resource}]`.length), 0);
  for (const r of rows) console.log(`  ${`${r.name} [${r.resource}]`.padEnd(w)}  ${r.perDay.padStart(10)} ${r.unit}${r.reasonText ? `  (${r.reasonText})` : ""}`);
}
// «Уже есть» с источником: вручную (have:) или из статистики (--stats).
const existingRows = vm.resources.filter((r) => r.existing);
if (existingRows.length > 0) {
  console.log(`\n${t.existingTitle}`);
  const w = Math.max(...existingRows.map((r) => `${r.name} [${r.resource}]`.length));
  for (const r of existingRows) {
    const e = r.existing!;
    const value = e.all ? t.resAllLabel : `${e.used} ${r.unit}`;
    console.log(`  ${`${r.name} [${r.resource}]`.padEnd(w)}  ${value}  (${e.src === "stats" ? t.resSrcStats : t.resSrcManual}${e.sub ? `; ${e.sub}` : ""})`);
  }
}

console.log(`
${t.howGroupWater}`);
for (const line of vm.water.lines) console.log(`  ${line}`);
