// Сборка public/data/data.json и reports/build-report.md из папки игры (vanilla + DLC dlc3, cwc и dlc5).
// Игру скрипт только читает. Использование: npm run build-data -- "<путь к игре>"
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { buildBuilding, isKnownToken, isProducingBuilding, NON_FLOW_RESOURCES, type BuildingSource } from "../src/core/buildBuilding";
import { applyHorseConfig, type HorseConfig } from "../src/core/horse";
import { buildVehicle, type VehicleSource } from "../src/core/buildVehicle";
import { decodeIni } from "../src/core/decodeIni";
import { parseIni } from "../src/core/parseIni";
import { markRecycling } from "../src/core/recycling";
import { buildWasteInfra, isWasteInfraRole } from "../src/core/wasteInfra";
import { buildUtilityInfra, isUtilityRole } from "../src/core/utilityInfra";
import type { Building, GameData, LineKind, Resource, UtilityBuilding, Vehicle, VehicleSkill, WasteInfraBuilding } from "../src/core/types";
import { isLineResource, LINE_KINDS, lineResourceId } from "../src/core/vehicleLine";
import { DRINKING_WATER, SEWAGE } from "../src/core/water";
import { readBtf } from "./lib/btf";
import { buildWasteModel, type WasteModelConfig } from "./lib/wasteModel";
import { classifyLine, toLineBuilding, type LineConfig } from "./lib/lineBuild";
import { gameBuild } from "./lib/gameBuild";
import { findVehicleImage, ICON_KINDS, ICON_QUALITY, ICON_SIZE, iconKey, syncIcons, type IconJob } from "./lib/icons";

/** Чистый файл для сайта: только здания для расчёта цепочек, без raw. */
const OUT_JSON = "public/data/data.json";
/** Полный файл для отладки: все здания со всеми токенами (включая raw). */
const OUT_RAW_JSON = "reports/data.raw.json";
const OUT_REPORT = "reports/build-report.md";
const RESOURCE_TABLE = "scripts/data/resources.json";
const VEHICLE_MINING = "scripts/config/vehicle-mining.json";
const HIDDEN_BUILDINGS = "scripts/config/hidden-buildings.json";
/** Гужевые здания: include / exclude поверх признака «префикс h_ или $HORSE_WORKPLACE» (core/horse.ts). */
const HORSE_BUILDINGS = "scripts/config/horse-buildings.json";
const WASTE_RESOURCES = "scripts/config/waste-resources.json";
/** Модель мусора производства (SPEC, «Мусор»): все числа модели; в data.json → wasteModel. */
const WASTE_MODEL = "scripts/config/waste-model.json";
/** Здания пути переработки мусора (этап 2.4.0): id → роль; в data.json → wasteInfra, в граф цепочек не входят. */
const WASTE_INFRA = "scripts/config/waste-infra.json";
/** Здания раздела «Коммуникации» (этап 2.4.0, шаги 6, 6б): электростанции, очистные стоков, мусорная ЭС; в data.json → utilityInfra. */
const UTILITY_INFRA = "scripts/config/utility-infra.json";
/** Здания, убранные из калькулятора совсем: нет в data.json и в интерфейсе, в data.raw.json остаются. */
const EXCLUDED_BUILDINGS = "scripts/config/excluded-buildings.json";
/** Псевдоресурсы калькулятора (SPEC, «Вода — два ресурса»): названия, единица, иконка игры. */
const PSEUDO_RESOURCES_CONFIG = "scripts/config/pseudo-resources.json";
/** Производственные линии техники: подтип → вид линии (общая классификация с build-vehicles, scripts/lib/lineBuild.ts). */
const LINES_CONFIG = "scripts/config/vehicle-lines.json";
/** Размер и sha256 исходников иконок: неизменённые не перезаписываются. */
const ICONS_MANIFEST = "reports/icons-manifest.json";
/**
 * Псевдоресурсы калькулятора: в ini их нет, в общей таблице ресурсов тоже. Вода — названия свои (короткой строки
 * в .btf игры для них нет); icon — имя png игры в media_soviet/resources/. Трудодни линий (line:<вид>) — название vanilla-линии вида,
 * иконка — значок рабочих игры (uiIcons.workers).
 */
type PseudoResource = { names?: Resource["names"]; unit: Resource["unit"]; icon?: string; line?: LineKind };
const PSEUDO_RESOURCES = Object.fromEntries(
  Object.entries(JSON.parse(readFileSync(PSEUDO_RESOURCES_CONFIG, "utf8")) as Record<string, PseudoResource | string>).filter((e): e is [string, PseudoResource] => typeof e[1] !== "string"),
);
/** Ресурсы, у которых иконка в игре под другим именем (у псевдоресурсов — поле icon конфига). */
const RESOURCE_ICON_ALIAS: Record<string, string> = {
  waste: "waste_mixed",
  ...Object.fromEntries(Object.entries(PSEUDO_RESOURCES).flatMap(([id, r]) => (r.icon ? [[id, r.icon]] : []))),
};

/** names — название, заданное вручную (в .btf строки нет); берётся вместо .btf. */
type ResourceEntry = { btf: number | null; names?: Resource["names"]; unit: Resource["unit"]; unitUnverified?: true };
const resourceTable = (JSON.parse(readFileSync(RESOURCE_TABLE, "utf8")) as { resources: Record<string, ResourceEntry> }).resources;

/** Техника в карьерах: какие здания считают навык машин и машина по умолчанию (SPEC, «Техника в карьерах»). */
const vehicleMining = JSON.parse(readFileSync(VEHICLE_MINING, "utf8")) as { default: string; buildings: Record<string, VehicleSkill> };
/** Дубли с одинаковыми нормами: попадают в data.json с hidden: true. */
const hiddenBuildings = JSON.parse(readFileSync(HIDDEN_BUILDINGS, "utf8")) as string[];
const horseConfig = JSON.parse(readFileSync(HORSE_BUILDINGS, "utf8")) as HorseConfig;
/** Ресурсы-отходы: здание с таким входом — переработка отходов (recycling). */
const wasteResources = JSON.parse(readFileSync(WASTE_RESOURCES, "utf8")) as string[];
const wasteConfig = JSON.parse(readFileSync(WASTE_MODEL, "utf8")) as WasteModelConfig;
const wasteInfraConfig = JSON.parse(readFileSync(WASTE_INFRA, "utf8")) as {
  buildings: Record<string, string>;
  excluded: Record<string, string>;
  ashLossPerDay: Record<string, number>;
};
const utilityInfraConfig = JSON.parse(readFileSync(UTILITY_INFRA, "utf8")) as { buildings: Record<string, string>; excluded: Record<string, string> };
const excludedBuildings = new Set(JSON.parse(readFileSync(EXCLUDED_BUILDINGS, "utf8")) as string[]);
const lineConfig = JSON.parse(readFileSync(LINES_CONFIG, "utf8")) as LineConfig;

/** Здание с $PRODUCTION вида factory, mine или водоочистная — кандидат в расчёт цепочек (общий фильтр с модами, core/buildBuilding.ts). */
const isProducing = isProducingBuilding;
/** В расчёт цепочек попадают производящие здания, кроме исключённых (scripts/config/excluded-buildings.json). */
const isChainBuilding = (b: Building) => isProducing(b) && !excludedBuildings.has(b.id);
/** Производственная линия в охвате vehicle-lines.json (kind productionLine): в data.json, но не в производители ресурсов. */
const isLineBuilding = (b: Building) => b.kind === "productionLine";
/** Что попадает в data.json: здания цепочек и линии. */
const isDataBuilding = (b: Building) => isChainBuilding(b) || (isLineBuilding(b) && !excludedBuildings.has(b.id));

function fail(message: string): never {
  console.error(`Ошибка: ${message}`);
  process.exit(1);
}

const isDir = (p: string) => existsSync(p) && statSync(p).isDirectory();
const isFile = (p: string) => existsSync(p) && statSync(p).isFile();
const byKey = <T>(a: [string, T], b: [string, T]) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
const sortedRecord = <T>(entries: [string, T][]): Record<string, T> => Object.fromEntries([...entries].sort(byKey));

// ---------- аргументы ----------
const arg = process.argv[2];
if (!arg) fail('не указан путь к папке игры.\nИспользование: npm run build-data -- "<путь к игре>"');
const gameRoot = resolve(arg);
const media = join(gameRoot, "media_soviet");
if (!isDir(media)) fail(`в папке игры нет media_soviet/: ${media}`);

// ---------- локализация ----------
function loadBtf(name: string): Map<number, string> {
  const p = join(media, name);
  if (!isFile(p)) {
    console.warn(`Нет файла локализации ${name}: названия на этом языке не заполнены.`);
    return new Map();
  }
  return readBtf(new Uint8Array(readFileSync(p)));
}
const locEn = loadBtf("sovietEnglish.btf");
const locRu = loadBtf("sovietRussian.btf");

// ---------- список файлов ----------
type Candidate = { path: string; source: BuildingSource };
const candidates: Candidate[] = [];
const rel = (p: string) => relative(gameRoot, p).split("\\").join("/");

const vanillaDir = join(media, "buildings_types");
if (!isDir(vanillaDir)) fail(`нет папки vanilla-зданий: ${vanillaDir}`);
for (const f of readdirSync(vanillaDir).sort()) {
  const p = join(vanillaDir, f);
  if (f.toLowerCase().endsWith(".ini") && isFile(p)) candidates.push({ path: p, source: { kind: "vanilla", path: rel(p) } });
}

// DLC: dlc3 (Early Start), cwc (название DLC в файлах игры не найдено) и dlc5 (Space Program: в данные идут только фабрики —
// остальные здания, как у всех DLC, отсеивает общий фильтр isChainBuilding). dlc2 не читается: в нём нет $PRODUCTION.
const dlcNoIni: string[] = [];
for (const dlc of ["dlc3", "cwc", "dlc5"] as const) {
  const dlcDir = join(media, dlc, "buildings");
  if (!isDir(dlcDir)) {
    console.warn(`Нет папки DLC ${dlc}: ${dlcDir}`);
    continue;
  }
  for (const d of readdirSync(dlcDir).sort()) {
    if (!isDir(join(dlcDir, d))) continue;
    const p = join(dlcDir, d, "building.ini");
    if (isFile(p)) candidates.push({ path: p, source: { kind: "dlc", dlc, path: rel(p) } });
    // В cwc рядом со зданиями лежат папки ресурсов (Material, mtl, textures…): это не ошибка.
    else if (dlc !== "cwc") dlcNoIni.push(rel(join(dlcDir, d)));
  }
}

// ---------- разбор ----------
const buildings: [string, Building][] = [];
const errors: { path: string; message: string }[] = [];
const cp1250: string[] = [];
const unknown = new Map<string, { files: number; uses: number; example: string }>();
const prodButOther: Building[] = [];
const nonFlows: { id: string; key: string; resource: string; value: number }[] = [];
/** Здания $TYPE_PRODUCTION_LINE: вид линии (null — вне охвата), подтип, $OBSOLETE. */
const lineClasses = new Map<string, NonNullable<ReturnType<typeof classifyLine>>>();

const utf8 = new TextDecoder("utf-8", { fatal: true });
for (const c of candidates) {
  try {
    const bytes = new Uint8Array(readFileSync(c.path));
    try {
      utf8.decode(bytes);
    } catch {
      cp1250.push(c.source.path);
    }
    const tokens = parseIni(decodeIni(bytes));
    const built = buildBuilding(tokens, c.source);
    // Линия в охвате: kind productionLine, трудодни line:<вид>; нормы ini — в raw (lineBuild.toLineBuilding).
    const lc = classifyLine(tokens, lineConfig);
    const b = lc?.kind ? toLineBuilding(built, lc.kind) : built;
    if (lc) lineClasses.set(b.id, lc);

    if (b.nameId !== undefined) {
      const en = locEn.get(b.nameId)?.trim();
      const ru = locRu.get(b.nameId)?.trim();
      if (en) b.names.en = en;
      if (ru) b.names.ru = ru;
    }
    buildings.push([b.id, b]);

    const seen = new Set<string>();
    for (const t of tokens) {
      if (isKnownToken(t.key)) continue;
      const u = unknown.get(t.key) ?? { files: 0, uses: 0, example: c.source.path };
      u.uses++;
      if (!seen.has(t.key)) u.files++;
      seen.add(t.key);
      unknown.set(t.key, u);
    }
    if (b.kind === "other" && tokens.some((t) => t.key === "PRODUCTION")) prodButOther.push(b);
    // По зданию до превращения в линию: нормы линий — отдельной строкой в разделе «Производственные линии».
    for (const key of ["PRODUCTION", "CONSUMPTION"]) {
      for (const args of built.raw?.[key] ?? []) nonFlows.push({ id: b.id, key, resource: String(args[0]), value: Number(args[1]) });
    }
  } catch (e) {
    errors.push({ path: c.source.path, message: e instanceof Error ? e.message : String(e) });
  }
}

const dupIds = buildings.map(([id]) => id).filter((id, i, all) => all.indexOf(id) !== i);
for (const id of dupIds) errors.push({ path: id, message: "повторный id здания, оставлено первое" });
const buildingMap = new Map<string, Building>();
for (const [id, b] of buildings) if (!buildingMap.has(id)) buildingMap.set(id, b);

// ---------- конфиги зданий ----------
const configWarnings: string[] = [];
for (const [id, skill] of Object.entries(vehicleMining.buildings)) {
  const b = buildingMap.get(id);
  if (!b) {
    configWarnings.push(`${VEHICLE_MINING}: здания ${id} нет в игре`);
    continue;
  }
  b.vehicles = { ...b.vehicles, miningSkill: skill };
}
for (const id of excludedBuildings) {
  if (!buildingMap.has(id)) configWarnings.push(`${EXCLUDED_BUILDINGS}: здания ${id} нет в игре`);
}
for (const id of hiddenBuildings) {
  const b = buildingMap.get(id);
  if (b) b.hidden = true;
  else configWarnings.push(`${HIDDEN_BUILDINGS}: здания ${id} нет в игре`);
}
configWarnings.push(...applyHorseConfig(buildingMap, horseConfig, HORSE_BUILDINGS));

// ---------- техника ----------
// media_soviet/vehicles/*/script.ini и media_soviet/dlc3/vehicles/*/script.ini; только машины с $SKILL_GRAVELMINING.
const vehicleFiles: { path: string; source: VehicleSource }[] = [];
for (const [dir, dlc] of [[join(media, "vehicles"), undefined], [join(media, "dlc3", "vehicles"), "dlc3"]] as const) {
  if (!isDir(dir)) {
    configWarnings.push(`нет папки техники: ${rel(dir)}`);
    continue;
  }
  for (const d of readdirSync(dir).sort()) {
    const p = join(dir, d, "script.ini");
    if (isFile(p)) vehicleFiles.push({ path: p, source: dlc ? { kind: "dlc", dlc, path: rel(p) } : { kind: "vanilla", path: rel(p) } });
  }
}
const vehicleMap = new Map<string, Vehicle>();
for (const f of vehicleFiles) {
  try {
    const v = buildVehicle(parseIni(decodeIni(new Uint8Array(readFileSync(f.path)))), f.source);
    if (!v) continue;
    const { nameId, countryId, ...vehicle } = v;
    if (nameId !== undefined) {
      const en = locEn.get(nameId)?.trim();
      const ru = locRu.get(nameId)?.trim();
      if (en) vehicle.names.en = en;
      if (ru) vehicle.names.ru = ru;
    }
    // Страна — как localize_country в wr-sr-wagons: строка языка, иначе английская.
    if (countryId !== undefined) {
      const en = locEn.get(countryId)?.trim();
      const ru = locRu.get(countryId)?.trim() || en;
      if (en || ru) vehicle.country = { ...(en ? { en } : {}), ...(ru ? { ru } : {}) };
      else configWarnings.push(`${f.source.path}: $COUNTRY ${countryId} — нет строки в .btf`);
    }
    if (vehicleMap.has(vehicle.id)) errors.push({ path: f.source.path, message: "повторный id машины, оставлена первая" });
    else vehicleMap.set(vehicle.id, vehicle);
  } catch (e) {
    errors.push({ path: f.source.path, message: e instanceof Error ? e.message : String(e) });
  }
}
if (!vehicleMap.has(vehicleMining.default)) configWarnings.push(`${VEHICLE_MINING}: машины по умолчанию ${vehicleMining.default} нет среди машин с навыком добычи`);

// ---------- ресурсы ----------
// Все ресурсы из таблицы scripts/data/resources.json (моды могут ссылаться на любой) плюс встреченные в ini.
// Названия — по номеру строки .btf из таблицы.
const usedResources = new Set<string>();
// Трудодни линий (line:*) — псевдоресурсы из конфига, не ресурсы игры.
for (const b of buildingMap.values()) for (const f of [...b.production, ...b.consumption]) if (!isLineResource(f.resource)) usedResources.add(f.resource);
const notInTable = [...usedResources].filter((r) => !(r in resourceTable)).sort();

const resources: [string, Resource][] = [];
const unnamed: { id: string; why: string }[] = [];
/** Ресурсы с названием из таблицы, а не из .btf — в отчёт сборки. */
const manualNames: string[] = [];
for (const rid of [...new Set([...Object.keys(resourceTable), ...usedResources])].sort()) {
  const entry = resourceTable[rid];
  const names: Resource["names"] = {};
  if (!entry) {
    unnamed.push({ id: rid, why: `нет в ${RESOURCE_TABLE}` });
  } else if (entry.names) {
    // Задано вручную в таблице: вместо строки .btf или поверх неё (kerosene: в игре опечатка «Kerosen»).
    const en = entry.btf !== null ? locEn.get(entry.btf)?.trim() : undefined;
    const ru = entry.btf !== null ? locRu.get(entry.btf)?.trim() : undefined;
    if (en) names.en = en;
    if (ru) names.ru = ru;
    if (entry.names.en) names.en = entry.names.en;
    if (entry.names.ru) names.ru = entry.names.ru;
    manualNames.push(rid);
  } else if (entry.btf === null) {
    unnamed.push({ id: rid, why: "в игре нет строки с названием (btf: null)" });
  } else {
    const en = locEn.get(entry.btf)?.trim();
    const ru = locRu.get(entry.btf)?.trim();
    if (en) names.en = en;
    if (ru) names.ru = ru;
    if (!en && !ru) unnamed.push({ id: rid, why: `строки ${entry.btf} нет в .btf` });
  }
  resources.push([rid, { id: rid, names, unit: entry?.unit ?? "t" }]);
}
/** Название vanilla-линии вида (первая не устаревшая по id) — вторая часть названия трудодней. */
const lineNameOf = (kind: LineKind): Building | undefined =>
  [...buildingMap.values()].filter((b) => b.line?.kind === kind && b.source.kind === "vanilla" && !b.obsolete).sort((a, b) => (a.id < b.id ? -1 : 1))[0];
for (const [rid, p] of Object.entries(PSEUDO_RESOURCES)) {
  if (resources.some(([id]) => id === rid)) {
    configWarnings.push(`${PSEUDO_RESOURCES_CONFIG}: псевдоресурс ${rid} уже есть среди ресурсов игры`);
    continue;
  }
  let names: Resource["names"] = { ...p.names };
  if (p.line) {
    if (rid !== lineResourceId(p.line)) configWarnings.push(`${PSEUDO_RESOURCES_CONFIG}: ${rid} — вид линии ${p.line}, ожидается id ${lineResourceId(p.line)}`);
    const line = lineNameOf(p.line);
    if (!line) configWarnings.push(`${PSEUDO_RESOURCES_CONFIG}: ${rid} — нет vanilla-линии вида ${p.line}`);
    names = {};
    // Название — название vanilla-линии вида, без приписки «Трудодни:» (единица «трудодней» в строках есть; итерация 3, п. 2.2).
    for (const lang of ["en", "ru"] as const) {
      const lineName = line?.names[lang];
      if (lineName) names[lang] = lineName;
      else configWarnings.push(`${PSEUDO_RESOURCES_CONFIG}: ${rid} — нет названия (${lang}): нет имени линии`);
    }
  }
  resources.push([rid, { id: rid, names, unit: p.unit, ...(p.line && { line: p.line }) }]);
}
// Каждому виду линии — свой ресурс трудодней, и наоборот.
for (const k of LINE_KINDS) {
  const p = PSEUDO_RESOURCES[lineResourceId(k)];
  if (p?.line !== k) configWarnings.push(`${PSEUDO_RESOURCES_CONFIG}: нет псевдоресурса ${lineResourceId(k)} (line: ${k})`);
}
// Ядро ссылается на эти id: без них в data.json не будет названий и иконок.
for (const rid of [DRINKING_WATER, SEWAGE]) {
  if (!(rid in PSEUDO_RESOURCES)) configWarnings.push(`${PSEUDO_RESOURCES_CONFIG}: нет псевдоресурса ${rid}, которого ждёт ядро`);
}
resources.sort(byKey);

// ---------- переработка отходов ----------
for (const rid of wasteResources) {
  if (!resources.some(([id]) => id === rid)) configWarnings.push(`${WASTE_RESOURCES}: ресурса ${rid} нет в игре`);
}
const recyclingIds = markRecycling(buildingMap.values(), new Set(wasteResources));

// ---------- иконки ----------
// Только для того, что попадает в data.json: здания для расчёта (и hidden/obsolete), все ресурсы, машины с навыком.
const iconJobs: IconJob[] = [];
const chainBuildings = [...buildingMap.values()].filter(isDataBuilding);
for (const b of chainBuildings) {
  const ini = join(gameRoot, b.source.path);
  const src =
    b.source.kind === "dlc"
      ? join(dirname(ini), "imagegui.png")
      : join(media, "editor", `tool_${basename(ini).replace(/\.ini$/i, "")}.png`);
  iconJobs.push({ kind: "buildings", name: b.id.replace(":", "-"), src, srcLabel: rel(src) });
}
for (const [rid, r] of resources) {
  // Трудодни линий — значок рабочих (uiIcons.workers), своего файла нет (в имени файла было бы «:»).
  if (r.line) continue;
  const src = join(media, "resources", `${RESOURCE_ICON_ALIAS[rid] ?? rid}.png`);
  iconJobs.push({ kind: "resources", name: rid, src, srcLabel: rel(src) });
}
/** Иконки интерфейса: имя в public/icons/resources → png игры в media_soviet/resources/. Не ресурсы, в resources не попадают. */
const UI_ICONS = { workers: "workers" } as const;
for (const [name, png] of Object.entries(UI_ICONS)) {
  const src = join(media, "resources", `${png}.png`);
  iconJobs.push({ kind: "resources", name, src, srcLabel: rel(src) });
}
/** Иконки интерфейса из media_soviet/editor/ (значки зданий, не входящих в data.json): площадка для больших контейнеров — узел первичной сортировки на схеме пути мусора. */
const UI_BUILDING_ICONS = { wasteSite: "bigcontainerstand_big" } as const;
for (const [name, tool] of Object.entries(UI_BUILDING_ICONS)) {
  const src = join(media, "editor", `tool_${tool}.png`);
  iconJobs.push({ kind: "buildings", name: `ui-${name}`, src, srcLabel: rel(src) });
}
/** Здания пути переработки мусора (wasteInfra, этап 2.4.0): в buildings data.json их нет, иконка — своя. */
const wasteInfraIconIds = Object.keys(wasteInfraConfig.buildings).filter((id) => {
  const b = buildingMap.get(id);
  return b !== undefined && !isDataBuilding(b);
});
/** Здания раздела «Коммуникации» не из buildings (электростанции, очистные стоков): иконка — своя. */
for (const id of Object.keys(utilityInfraConfig.buildings)) {
  const b = buildingMap.get(id);
  if (b && !isDataBuilding(b) && !wasteInfraIconIds.includes(id)) wasteInfraIconIds.push(id);
}
for (const id of wasteInfraIconIds) {
  const b = buildingMap.get(id)!;
  const ini = join(gameRoot, b.source.path);
  const src = b.source.kind === "dlc" ? join(dirname(ini), "imagegui.png") : join(media, "editor", `tool_${basename(ini).replace(/\.ini$/i, "")}.png`);
  iconJobs.push({ kind: "buildings", name: id.replace(":", "-"), src, srcLabel: rel(src) });
}
for (const v of vehicleMap.values()) {
  const src = findVehicleImage(join(gameRoot, dirname(v.source.path)));
  iconJobs.push({ kind: "vehicles", name: v.id.replace(":", "-"), src, srcLabel: src ? rel(src) : `*.png / preview.dds в ${rel(join(gameRoot, dirname(v.source.path)))}/` });
}
const iconRes = await syncIcons(iconJobs, { publicDir: "public", manifestPath: ICONS_MANIFEST });
for (const b of chainBuildings) {
  const icon = iconRes.icons.get(iconKey("buildings", b.id.replace(":", "-")));
  if (icon) b.icon = icon;
}
for (const [rid, r] of resources) {
  const icon = iconRes.icons.get(iconKey("resources", rid));
  if (icon) r.icon = icon;
}
for (const v of vehicleMap.values()) {
  const icon = iconRes.icons.get(iconKey("vehicles", v.id.replace(":", "-")));
  if (icon) v.icon = icon;
}

const uiIcons: NonNullable<GameData["uiIcons"]> = {};
for (const name of Object.keys(UI_ICONS) as (keyof typeof UI_ICONS)[]) {
  const icon = iconRes.icons.get(iconKey("resources", name));
  if (icon) uiIcons[name] = icon;
}
for (const name of Object.keys(UI_BUILDING_ICONS) as (keyof typeof UI_BUILDING_ICONS)[]) {
  const icon = iconRes.icons.get(iconKey("buildings", `ui-${name}`));
  if (icon) uiIcons[name] = icon;
}

for (const [, r] of resources) if (r.line && uiIcons.workers) r.icon = uiIcons.workers;

// Трудодни линий — значок рабочих игры (файла «line:…» нет: своего png у них в игре нет).
for (const [, r] of resources) if (r.line && uiIcons.workers) r.icon = uiIcons.workers;

// ---------- путь переработки мусора ----------
const wasteInfra: WasteInfraBuilding[] = [];
for (const [id, role] of Object.entries(wasteInfraConfig.buildings)) {
  const b = buildingMap.get(id);
  if (!b) {
    configWarnings.push(`${WASTE_INFRA}: здания ${id} нет в игре`);
    continue;
  }
  if (!isWasteInfraRole(role)) {
    configWarnings.push(`${WASTE_INFRA}: у ${id} неизвестная роль «${role}»`);
    continue;
  }
  const ashLossPerDay = wasteInfraConfig.ashLossPerDay[id];
  const r = buildWasteInfra(b, role, { ...(ashLossPerDay !== undefined && { ashLossPerDay }) });
  const icon = iconRes.icons.get(iconKey("buildings", id.replace(":", "-")));
  if (icon) r.building.icon = icon;
  wasteInfra.push(r.building);
  configWarnings.push(...r.warnings.map((w) => `${WASTE_INFRA}: ${w}`));
}
for (const id of Object.keys(wasteInfraConfig.ashLossPerDay)) {
  if (!(id in wasteInfraConfig.buildings)) configWarnings.push(`${WASTE_INFRA}: ${id} нет в buildings`);
}
for (const id of Object.keys(wasteInfraConfig.excluded)) {
  if (!buildingMap.has(id)) configWarnings.push(`${WASTE_INFRA} (excluded): здания ${id} нет в игре`);
}

// ---------- сводка «Что подключить»: электростанции, очистные, скважины ----------
const utilityInfra: UtilityBuilding[] = [];
for (const [id, role] of Object.entries(utilityInfraConfig.buildings)) {
  const b = buildingMap.get(id);
  if (!b) {
    configWarnings.push(`${UTILITY_INFRA}: здания ${id} нет в игре`);
    continue;
  }
  if (!isUtilityRole(role)) {
    configWarnings.push(`${UTILITY_INFRA}: у ${id} неизвестная роль «${role}»`);
    continue;
  }
  if (b.obsolete) configWarnings.push(`${UTILITY_INFRA}: ${id} — $OBSOLETE`);
  const r = buildUtilityInfra(b, role);
  const icon = iconRes.icons.get(iconKey("buildings", id.replace(":", "-")));
  if (icon) r.building.icon = icon;
  utilityInfra.push(r.building);
  configWarnings.push(...r.warnings.map((w) => `${UTILITY_INFRA}: ${w}`));
}
for (const id of Object.keys(utilityInfraConfig.excluded)) {
  if (!buildingMap.has(id)) configWarnings.push(`${UTILITY_INFRA} (excluded): здания ${id} нет в игре`);
}
// Все электростанции игры должны быть либо в выборе, либо в excluded с причиной.
for (const b of buildingMap.values()) {
  if (b.typeToken === "TYPE_POWERPLANT" && b.source.kind !== "workshop" && !(b.id in utilityInfraConfig.buildings) && !(b.id in utilityInfraConfig.excluded)) {
    configWarnings.push(`${UTILITY_INFRA}: электростанция ${b.id} не в buildings и не в excluded`);
  }
}

// ---------- мусор производства ----------
const waste = buildWasteModel(wasteConfig, [...buildingMap.values()].filter(isChainBuilding), WASTE_MODEL);
configWarnings.push(...waste.warnings);

// ---------- вывод JSON ----------
const build = gameBuild(gameRoot);
const header = {
  schemaVersion: 1 as const,
  generatedAt: new Date().toISOString().slice(0, 10),
  ...(build !== undefined ? { gameBuild: build } : {}),
};
const vehiclesJson = sortedRecord([...vehicleMap]);
const rawData: GameData = {
  ...header,
  resources: sortedRecord(resources),
  buildings: sortedRecord([...buildingMap]),
  vehicles: vehiclesJson,
  defaultVehicle: vehicleMining.default,
  ...(Object.keys(uiIcons).length > 0 ? { uiIcons } : {}),
  wasteModel: waste.model,
  wasteInfra,
  utilityInfra,
};
const cleanData: GameData = {
  ...header,
  resources: rawData.resources,
  buildings: sortedRecord(
    [...buildingMap].filter(([, b]) => isDataBuilding(b)).map(([id, { raw: _raw, ...b }]): [string, Building] => [id, b]),
  ),
  vehicles: vehiclesJson,
  defaultVehicle: vehicleMining.default,
  ...(Object.keys(uiIcons).length > 0 ? { uiIcons } : {}),
  wasteModel: waste.model,
  wasteInfra,
  utilityInfra,
};
mkdirSync("public/data", { recursive: true });
mkdirSync("reports", { recursive: true });
const json = JSON.stringify(cleanData, null, 1) + "\n";
const rawJson = JSON.stringify(rawData, null, 1) + "\n";
writeFileSync(OUT_JSON, json);
writeFileSync(OUT_RAW_JSON, rawJson);
const kb = (s: string) => `${(Buffer.byteLength(s) / 1024).toFixed(0)} КБ`;
const data = cleanData;

// ---------- отчёт ----------
const all = [...buildingMap.values()];
const excludedList = all.filter((b) => excludedBuildings.has(b.id));
/** Ресурсы, у которых производители были только среди исключённых зданий. */
const producedBy = (pred: (b: Building) => boolean) => new Set(all.filter(pred).flatMap((b) => b.production.map((f) => f.resource)));
const keptProduced = producedBy(isChainBuilding);
const orphaned = [...producedBy((b) => isProducing(b) && excludedBuildings.has(b.id))].filter((r) => !keptProduced.has(r)).sort();
const kinds: Building["kind"][] = ["factory", "mine", "waterTreatment", "productionLine", "storage", "station", "other"];
const sources = [
  { label: "vanilla", test: (b: Building) => b.source.kind === "vanilla" },
  { label: "dlc3", test: (b: Building) => b.source.dlc === "dlc3" },
  { label: "cwc", test: (b: Building) => b.source.dlc === "cwc" },
  { label: "dlc5", test: (b: Building) => b.source.dlc === "dlc5" },
];
const count = (pred: (b: Building) => boolean) => all.filter(pred).length;
const withProd = (b: Building) => b.production.length > 0;

const md: string[] = [];
md.push("# Отчёт сборки данных", "");
md.push(`- Сборка игры (buildid): ${build ?? "не найдена"}`);
md.push(`- Дата: ${data.generatedAt}`);
md.push(`- Файлов зданий: ${candidates.length}, собрано: ${all.length}, с ошибками: ${errors.length}`);
md.push(`- Ресурсов: ${resources.length}, без названия: ${unnamed.length}`);
md.push(`- ${OUT_JSON} (чистый): ${Object.keys(cleanData.buildings).length} зданий для расчёта цепочек, без raw, ${kb(json)}`);
md.push(`- ${OUT_RAW_JSON} (полный): ${all.length} зданий со всеми токенами, ${kb(rawJson)}`, "");

md.push("## Здания по kind и источнику", "");
md.push(`| kind | ${sources.map((s) => s.label).join(" | ")} | всего | из них с $PRODUCTION |`);
md.push(`|---|${sources.map(() => "---:").join("|")}|---:|---:|`);
for (const k of kinds) {
  md.push(`| ${k} | ${sources.map((s) => count((b) => b.kind === k && s.test(b))).join(" | ")} | ${count((b) => b.kind === k)} | ${count((b) => b.kind === k && withProd(b))} |`);
}
md.push(`| **всего** | ${sources.map((s) => count(s.test)).join(" | ")} | ${all.length} | ${count(withProd)} |`, "");
md.push(`Помечены $OBSOLETE: ${count((b) => b.obsolete)}; hidden (${HIDDEN_BUILDINGS}): ${count((b) => b.hidden === true)}; гужевых ($HORSE_WORKPLACE, префикс h_, ${HORSE_BUILDINGS}): ${count((b) => b.horse === true)}.`, "");

md.push("## Производственные линии", "");
md.push(`Здания $TYPE_PRODUCTION_LINE с подтипом из ${LINES_CONFIG} → kind productionLine (классификация — scripts/lib/lineBuild.ts, общая с build-vehicles). Выпуск — трудодни line:<вид>, 1 на работника в сутки; consumption пустой.`, "");
md.push("| id | вид | штат | $OBSOLETE | электричество | процесс, МВт | вода работникам |", "|---|---|---|---|---|---:|---|");
const lineBuildings = all.filter(isLineBuilding).sort((a, b) => (a.id < b.id ? -1 : 1));
for (const b of lineBuildings) {
  md.push(`| ${b.id} | ${b.line!.kind} | ${b.workers}+${b.professors ?? 0} | ${b.obsolete ? "да" : ""} | ${b.electricity.totalAccuracy}${b.electricity.loading ? " (погрузка)" : ""} | ${b.electricity.processMW} | ${b.water?.disabled ? "нет" : "да"} |`);
}
md.push("");
const lineNorms = lineBuildings.map((b) => `${b.id} (${(b.raw?.CONSUMPTION ?? []).map((a) => `${a[0]} ${a[1]}`).join(", ") || "нет"})`);
md.push(`Нормы линии не используются ($CONSUMPTION … 1.0 из ini — не расход, recon-lines п. 3; остаются в raw): ${lineNorms.join("; ") || "нет"}.`, "");
const outOfScope = [...lineClasses].filter(([, c]) => !c.kind).sort(byKey);
md.push(`Вне охвата (подтип не из ${LINES_CONFIG}, в data.json не попадают): ${outOfScope.map(([id, c]) => `${id} (${c.subtype || "без подтипа"})`).join(", ") || "нет"}.`, "");
md.push(`Трудодни: ${resources.filter(([, r]) => r.line).map(([id, r]) => `${id} — «${r.names.ru ?? ""}» / “${r.names.en ?? ""}”`).join("; ") || "нет"}.`, "");

md.push("## Исключённые здания", "");
md.push(`Из ${EXCLUDED_BUILDINGS}: в ${OUT_JSON} и интерфейс не попадают, в ${OUT_RAW_JSON} остаются.`, "");
md.push(excludedList.length ? excludedList.map((b) => `- ${b.id} — ${b.names.ru ?? b.names.en ?? b.nameRaw ?? ""} (${b.production.map((f) => f.resource).join(", ")})`).join("\n") : "Нет.", "");
md.push("Ресурсы, которые из-за этого остались без производителя (в цепочке — импорт):", "");
md.push(orphaned.length ? orphaned.map((r) => `- ${r}`).join("\n") : "Нет.", "");

md.push("## Переработка отходов", "");
md.push(`Ресурсы-отходы (${WASTE_RESOURCES}): ${wasteResources.join(", ")}.`, "");
md.push("Здания с входом-отходом (recycling, в расчёте цепочек):", "");
const recyclingChain = recyclingIds.filter((id) => isChainBuilding(buildingMap.get(id)!));
md.push(recyclingChain.length ? recyclingChain.map((id) => `- ${id}`).join("\n") : "Нет.", "");

md.push("## Путь переработки мусора (wasteInfra)", "");
md.push(`Здания и роли — ${WASTE_INFRA} (в ${OUT_JSON} → wasteInfra; в граф цепочек не входят). Числа — из ini.`, "");
md.push("| id | роль | штат | вход | т/сут | извлечение | уничтожение | зола | МВт | расходники т/сут | вместимость т | потеря золы т/сут | флаги |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
const shares = (r?: Record<string, number>) => (r ? Object.entries(r).map(([k, v]) => `${k} ${v}`).join(", ") : "");
for (const w of wasteInfra) {
  const flags = [w.wasteDisabled && "WASTE_DISABLE", w.workersWasteDisabled && "WASTE_WORKERS_DISABLE"].filter(Boolean).join(", ");
  md.push(`| ${w.id} | ${w.role} | ${w.workers} | ${w.input ?? ""} | ${w.throughputPerDay ?? ""} | ${shares(w.extraction)} | ${shares(w.destruction)} | ${w.ash ? "да" : ""} | ${w.processMW || ""} | ${(w.consumables ?? []).map((c) => `${c.resource} ${c.perDay}`).join(", ")} | ${w.capacity ?? ""} | ${w.ashLossPerDay ?? ""} | ${flags} |`);
}
md.push("", "Не входят (решения автора):", "", ...Object.entries(wasteInfraConfig.excluded).map(([id, why]) => `- ${id}: ${why}`), "");

md.push("## Раздел «Коммуникации» (utilityInfra)", "");
md.push(`Здания и роли — ${UTILITY_INFRA} (в ${OUT_JSON} → utilityInfra; в граф цепочек не входят). Выработка: power и wastePower — МВт·ч/сут, sewage — Fmax м³/сут.`, "");
md.push("| id | роль | штат | инженеры | выработка | Pmax | качество | входы на здание в сутки | МВт процесса |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
for (const u of utilityInfra) {
  md.push(`| ${u.id} | ${u.role} | ${u.workers} | ${u.professors ?? ""} | ${u.outputPerDay} | ${u.maxPollutionPerDay ?? ""} | ${u.outQuality ?? ""} | ${(u.consumables ?? []).map((c) => `${c.resource} ${c.perDay}`).join(", ")} | ${u.processMW || ""} |`);
}
md.push("", "Не входят (решения автора):", "", ...Object.entries(utilityInfraConfig.excluded).map(([id, why]) => `- ${id}: ${why}`), "");

md.push("## Мусор производства (модель)", "");
md.push(`Числа модели — ${WASTE_MODEL} (в ${OUT_JSON} → wasteModel). Формулы игры нет; модель — SPEC, «Мусор».`, "");
md.push(`Форма вычисляется по правилу: A0 = ${waste.model.rateA} × D ≥ ${waste.model.thresholdA} → A, иначе B; без материальных входов — правило шахты.`, "");
md.push(`- Форма A: ${waste.forms.A.join(", ") || "нет"}`);
md.push(`- Форма B: ${waste.forms.B.join(", ") || "нет"}`);
md.push(`- Без материальных входов, правило шахты: ${waste.forms.mineRule.join(", ") || "нет"}`);
md.push(`- Шахты-залежи: ${waste.forms.mine.join(", ") || "нет"}`, "");
md.push(`Без производственного мусора вне флага (noProduction): ${waste.model.noProduction.join(", ") || "нет"}.`, "");
md.push(`Без мусора производства ($WASTE_PRODUCTION_DISABLE): ${[...buildingMap.values()].filter((b) => isChainBuilding(b) && b.wasteProductionDisabled).map((b) => b.id).join(", ") || "нет"}.`, "");
md.push("Входы без профиля состава (их доля — «не определён», в смешанный):", "");
const unprofiled = Object.entries(waste.unprofiled).sort(byKey);
md.push(unprofiled.length ? unprofiled.map(([r, ids]) => `- ${r}: ${ids.join(", ")}`).join("\n") : "Нет.", "");

md.push("## Техника в карьерах", "");
md.push(`Файлов техники: ${vehicleFiles.length}, машин с $SKILL_GRAVELMINING: ${vehicleMap.size}. По умолчанию: ${vehicleMining.default}.`, "");
md.push("| id | название | навык | годы |", "|---|---|---:|---|");
for (const v of vehicleMap.values()) {
  const years = v.available ? `${v.available.from}–${v.available.to ?? ""}` : "";
  md.push(`| ${v.id} | ${v.names.ru ?? v.names.en ?? v.nameRaw ?? ""} | ${v.skills.gravelMining} | ${years} |`);
}
md.push("", "Здания с техникой в выпуске:", "");
for (const b of all.filter((b) => b.vehicles?.miningSkill)) md.push(`- ${b.id}: ${b.vehicles!.miningSkill}, машин ${b.vehicles!.workingNeeded ?? 0}`);
md.push("");

const iconKb = (n: number) => `${(n / 1024).toFixed(1)} КБ`;
const iconTotal = ICON_KINDS.reduce((s, k) => s + iconRes.bytes[k], 0);
md.push("## Иконки", "");
md.push(`webp, quality ${ICON_QUALITY}, contain с прозрачными полями. Манифест исходников: ${ICONS_MANIFEST}.`, "");
md.push("| тип | размер | заданий | иконок | без иконки | объём |", "|---|---:|---:|---:|---:|---:|");
for (const k of ICON_KINDS) {
  const jobs = iconJobs.filter((j) => j.kind === k).length;
  const miss = iconRes.missing.filter((j) => j.kind === k).length;
  md.push(`| ${k} | ${ICON_SIZE[k]}×${ICON_SIZE[k]} | ${jobs} | ${iconRes.count[k]} | ${miss} | ${iconKb(iconRes.bytes[k])} |`);
}
md.push(`| **всего** | | ${iconJobs.length} | ${ICON_KINDS.reduce((s, k) => s + iconRes.count[k], 0)} | ${iconRes.missing.length} | ${iconKb(iconTotal)} |`, "");
md.push(`Записано: ${iconRes.written.length}, без изменений: ${iconRes.unchanged}, удалено лишних: ${iconRes.removed.length}.`, "");
md.push("Без иконки:", "");
md.push(iconRes.missing.length ? iconRes.missing.map((j) => `- ${j.kind}/${j.name}: нет ${j.srcLabel ?? "png"}`).join("\n") : "Нет.", "");
if (iconRes.removed.length) md.push("Удалены:", "", iconRes.removed.map((p) => `- ${p}`).join("\n"), "");

md.push("## Предупреждения конфигов", "");
md.push(configWarnings.length ? configWarnings.map((w) => `- ${w}`).join("\n") : "Нет.", "");

md.push("## Здания с $PRODUCTION, но kind other", "");
md.push("В расчёт цепочек не попадают (SPEC: только factory и mine).", "");
md.push("| id | typeToken | production |", "|---|---|---|");
for (const b of prodButOther.sort((a, b) => (a.id < b.id ? -1 : 1))) {
  const flows = [...b.production.map((f) => f.resource), ...(b.raw?.PRODUCTION ?? []).map((a) => String(a[0]))];
  md.push(`| ${b.id} | ${b.typeToken} | ${flows.join(", ")} |`);
}
md.push("");

md.push("## $PRODUCTION / $CONSUMPTION, которые не считаются потоками", "");
md.push(
  `Ресурсы ${[...NON_FLOW_RESOURCES].join(", ")} не попадают в production/consumption и сохранены в raw: ` +
    "eletric — для него в SPEC нет поля (notes/QUESTIONS.md, Q-16), vehicles — упаковка в контейнер (Q-21).",
  "",
);
md.push("| id | kind | токен | значение |", "|---|---|---|---:|");
for (const e of nonFlows.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
  md.push(`| ${e.id} | ${buildingMap.get(e.id)?.kind ?? ""} | $${e.key} ${e.resource} | ${e.value} |`);
}
md.push("");

md.push("## Ресурсы без названия", "");
md.push(`Названия берутся по номеру строки .btf из ${RESOURCE_TABLE}.`, "");
md.push(unnamed.length ? unnamed.map((r) => `- ${r.id}: ${r.why}`).join("\n") : "Нет.", "");
md.push(`Название задано вручную в таблице (вместо строки .btf или поверх неё): ${manualNames.join(", ") || "нет"}.`);
md.push(`Единица не проверена в игре (unitUnverified, QUESTIONS M-03): ${Object.entries(resourceTable).filter(([, e]) => e.unitUnverified).map(([id, e]) => `${id} (${e.unit})`).join(", ") || "нет"}.`, "");

md.push("## Ресурсы из ini, которых нет в таблице", "");
md.push(notInTable.length ? notInTable.map((r) => `- ${r}`).join("\n") : "Нет.", "");

md.push("## Единицы измерения", "");
md.push(`Из ${RESOURCE_TABLE}; всё, что не перечислено ниже, — t.`, "");
md.push(resources.filter(([, r]) => r.unit !== "t").map(([id, r]) => `- ${id}: ${r.unit}`).join("\n"), "");

md.push("## Неизвестные токены", "");
md.push("Ключи, которых нет в таблице «Токены и поля» notes/SPEC.md. Попадают в raw.", "");
md.push("| токен | файлов | вхождений | пример |", "|---|---:|---:|---|");
for (const [k, u] of [...unknown].sort((a, b) => b[1].files - a[1].files || byKey([a[0], 0], [b[0], 0]))) {
  md.push(`| ${k} | ${u.files} | ${u.uses} | ${u.example} |`);
}
md.push("");

md.push("## Файлы, прочитанные как windows-1250", "");
md.push(cp1250.length ? cp1250.map((p) => `- ${p}`).join("\n") : "Нет.", "");

md.push("## Файлы с ошибками", "");
const errLines = [...errors.map((e) => `- ${e.path}: ${e.message}`), ...dlcNoIni.map((p) => `- ${p}: нет building.ini`)];
md.push(errLines.length ? errLines.join("\n") : "Нет.", "");

mkdirSync("reports", { recursive: true });
writeFileSync(OUT_REPORT, md.join("\n"));

// ---------- консоль ----------
console.log(`buildid: ${build ?? "не найден"}`);
console.log(`Здания: ${all.length} из ${candidates.length} файлов (vanilla ${count(sources[0].test)}, dlc3 ${count(sources[1].test)}, cwc ${count(sources[2].test)}, dlc5 ${count(sources[3].test)})`);
console.log(`  ${kinds.map((k) => `${k} ${count((b) => b.kind === k)}`).join(", ")}; с $PRODUCTION: ${count(withProd)}`);
console.log(`Ресурсы: ${resources.length}, без названия: ${unnamed.length}${unnamed.length ? ` (${unnamed.map((r) => r.id).join(", ")})` : ""}; нет в таблице: ${notInTable.length}`);
console.log(`Неизвестных токенов: ${unknown.size}; $PRODUCTION при kind other: ${prodButOther.length}`);
console.log(`Техника: ${vehicleMap.size} машин с $SKILL_GRAVELMINING из ${vehicleFiles.length} файлов; зданий с техникой: ${count((b) => b.vehicles?.miningSkill !== undefined)}; hidden: ${count((b) => b.hidden === true)}`);
console.log(
  `Иконки: ${ICON_KINDS.map((k) => `${k} ${iconRes.count[k]}`).join(", ")}; ${iconKb(iconTotal)}; ` +
    `записано ${iconRes.written.length}, без изменений ${iconRes.unchanged}, удалено ${iconRes.removed.length}`,
);
const missingByKind = ICON_KINDS.map((k) => [k, iconRes.missing.filter((j) => j.kind === k).map((j) => j.name)] as const).filter(([, n]) => n.length);
for (const [k, names] of missingByKind) console.log(`  без иконки (${k}): ${names.join(", ")}`);
console.log(`Исключено зданий: ${excludedList.length} (${excludedList.map((b) => b.id).join(", ")}); без производителя: ${orphaned.join(", ") || "нет"}`);
console.log(`Мусор: форма A ${waste.forms.A.length} зданий, B ${waste.forms.B.length}, правило шахты ${waste.forms.mineRule.length}; входы без профиля: ${Object.keys(waste.unprofiled).join(", ") || "нет"}`);
for (const w of configWarnings) console.warn(`Предупреждение: ${w}`);
console.log(`windows-1250: ${cp1250.length}; ошибок: ${errLines.length}`);
console.log(`Записано: ${OUT_JSON} (${Object.keys(cleanData.buildings).length} зданий, ${kb(json)}), ${OUT_RAW_JSON} (${kb(rawJson)}), ${OUT_REPORT}`);
