// Сборка public/data/vehicles.json, иконок моделей и reports/vehicles-build-report.md из папки игры.
// Игру скрипт только читает. Использование: npm run build-vehicles -- "<путь к игре>"
// data.json и иконки data.json (buildings / resources / vehicles) не трогаются: иконки моделей лежат в icons/models/.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { decodeIni } from "../src/core/decodeIni";
import { parseIni } from "../src/core/parseIni";
import type { CostModel } from "../src/core/vehicleCost";
import { parseBbox } from "../src/core/bbox";
import { readBtf } from "./lib/btf";
import { gameBuild } from "./lib/gameBuild";
import { findVehicleImage, ICON_SIZE, iconKey, syncIcons, type IconJob } from "./lib/icons";
import { buildCargoRules, cargoTypeNameIds, type CargoConfig } from "./lib/cargoRules";
import { checkSpecial, specialPairs } from "./lib/specialTokens";
import { buildLines, type LineConfig, type LineIniFile, type LineWasteConfig } from "./lib/lineBuild";
import { buildCatCatalog, buildSkillCatalog, buildVehicles, CAT_LINE, type SkillConfig, REASON_CODES, VEHICLE_CATS, type VehicleIniFile, type VehicleRecord, type VehicleSrc } from "../src/core/vehicleBuild";
import { lineKindOfGroup, LINE_KINDS } from "../src/core/vehicleLine";

const OUT_JSON = "public/data/vehicles.json";
const OUT_REPORT = "reports/vehicles-build-report.md";
const COST_CONFIG = "scripts/config/vehicle-cost.json";
const IGNORED_TOKENS = "scripts/config/vehicle-ignored-tokens.json";
const LINES_CONFIG = "scripts/config/vehicle-lines.json";
const WASTE_CONFIG = "scripts/config/waste-model.json";
const CARGO_CONFIG = "scripts/config/cargo-types.json";
const SKILLS_CONFIG = "scripts/config/vehicle-skills.json";
const CATS_CONFIG = "scripts/config/vehicle-cats.json";
const DATA_JSON = "public/data/data.json";
const ICONS_MANIFEST = "reports/icons-manifest-models.json";
const ICONS_MANIFEST_LG = "reports/icons-manifest-models-lg.json";
const SCHEMA_VERSION = 1;

function fail(message: string): never {
  console.error(`Ошибка: ${message}`);
  process.exit(1);
}
const isDir = (p: string) => existsSync(p) && statSync(p).isDirectory();
const isFile = (p: string) => existsSync(p) && statSync(p).isFile();
const kb = (n: number) => `${(n / 1024).toFixed(1)} КБ`;

const arg = process.argv[2];
if (!arg) fail('не указан путь к папке игры.\nИспользование: npm run build-vehicles -- "<путь к игре>"');
const gameRoot = resolve(arg);
const media = join(gameRoot, "media_soviet");
if (!isDir(media)) fail(`в папке игры нет media_soviet/: ${media}`);

// ---------- конфиги ----------
const { _comment: _c1, ...costModel } = JSON.parse(readFileSync(COST_CONFIG, "utf8")) as CostModel & { _comment?: string };
const skillConfig = (JSON.parse(readFileSync(SKILLS_CONFIG, "utf8")) as { skills: Record<string, SkillConfig> }).skills;
const catConfig = (JSON.parse(readFileSync(CATS_CONFIG, "utf8")) as { cats: Record<string, number> }).cats;
const ignoredTokens = new Set((JSON.parse(readFileSync(IGNORED_TOKENS, "utf8")) as { tokens: string[] }).tokens);

const { _comment: _c2, ...lineConfig } = JSON.parse(readFileSync(LINES_CONFIG, "utf8")) as LineConfig & { _comment?: string };
const wasteConfig = JSON.parse(readFileSync(WASTE_CONFIG, "utf8")) as LineWasteConfig;

// ---------- локализация ----------
function loadBtf(name: string): Map<number, string> {
  const p = join(media, name);
  if (!isFile(p)) {
    console.warn(`Нет файла локализации ${name}: названия на этом языке не заполнены.`);
    return new Map();
  }
  return readBtf(new Uint8Array(readFileSync(p)));
}
const locale = { en: loadBtf("sovietEnglish.btf"), ru: loadBtf("sovietRussian.btf"), pl: loadBtf("sovietPolish.btf") };

// ---------- файлы ----------
// Охват 2.2.0: vanilla, cwc, dlc3, dlc5 (отбор по $TYPE и признакам — в buildVehicles). Кабины и контейнеры читаются только ради отчёта.
const ROOTS: [VehicleSrc, string][] = [
  ["vanilla", "vehicles"],
  ["vanilla", "trains"],
  ["vanilla", "ships"],
  ["vanilla", "airplanes"],
  ["vanilla", "helicopters"],
  ["vanilla", "cabins"],
  ["vanilla", "containers"],
  ["cwc", "cwc/vehicles"],
  ["dlc3", "dlc3/vehicles"],
  ["dlc5", "dlc5/vehicles"],
];
const files: VehicleIniFile[] = [];
const warnings: string[] = [];
const cp1250: string[] = [];
const utf8 = new TextDecoder("utf-8", { fatal: true });
for (const [src, dir] of ROOTS) {
  const abs = join(media, dir);
  if (!isDir(abs)) {
    warnings.push(`нет папки ${dir}`);
    continue;
  }
  for (const folder of readdirSync(abs).sort()) {
    const p = join(abs, folder, "script.ini");
    if (!isFile(p)) continue;
    const bytes = new Uint8Array(readFileSync(p));
    try {
      utf8.decode(bytes);
    } catch {
      cp1250.push(`${dir}/${folder}`);
    }
    const bboxPath = join(abs, folder, "bbox.bin");
    const bbox = isFile(bboxPath) ? parseBbox(new Uint8Array(readFileSync(bboxPath))) : null;
    files.push({ src, folder, path: `media_soviet/${dir}/${folder}/script.ini`, tokens: parseIni(decodeIni(bytes)), ...(bbox && { bbox }) });
  }
}

// Линии (здания $TYPE_PRODUCTION_LINE): vanilla — buildings_types/*.ini, DLC — <dlc>/buildings/<папка>/building.ini.
const lineFiles: LineIniFile[] = [];
const readLine = (src: VehicleSrc, folder: string, p: string) => {
  if (isFile(p)) lineFiles.push({ src, folder, path: p.slice(gameRoot.length + 1).split("\\").join("/"), tokens: parseIni(decodeIni(new Uint8Array(readFileSync(p)))) });
};
if (isDir(join(media, "buildings_types"))) {
  for (const f of readdirSync(join(media, "buildings_types")).sort()) if (f.toLowerCase().endsWith(".ini")) readLine("vanilla", f.replace(/\.ini$/i, ""), join(media, "buildings_types", f));
}
for (const dlc of ["cwc", "dlc3", "dlc5"] as const) {
  const dir = join(media, dlc, "buildings");
  if (isDir(dir)) for (const d of readdirSync(dir).sort()) readLine(dlc, d, join(dir, d, "building.ini"));
}

// ---------- сборка записей ----------
const { vehicles, report } = buildVehicles(files, { costModel, locale, ignoredTokens, skills: skillConfig });
const skillBuild = buildSkillCatalog(vehicles, skillConfig, locale);
const catBuild = buildCatCatalog(catConfig, locale);
const lineBuild = buildLines(lineFiles, lineConfig, wasteConfig, Object.keys(costModel.groups));
const byId = new Map(vehicles.map((v) => [v.id, v]));
const fileOf = new Map(files.map((f) => [`${f.src}:${f.folder.toLowerCase()}`, f]));

// ---------- иконки ----------
// Одинаковые картинки (по sha256 исходника) — один файл: имя берёт первая модель по id.
const jobs: IconJob[] = [];
const canonical = new Map<string, string>(); // sha256 → имя файла
const iconName = new Map<string, string>(); // id модели → имя файла
let noImage = 0;
for (const v of vehicles) {
  const f = fileOf.get(v.id)!;
  const src = findVehicleImage(join(gameRoot, dirname(f.path)));
  const name = v.id.replace(":", "-");
  if (!src) {
    noImage++;
    jobs.push({ kind: "models", name, src: undefined, srcLabel: `imagegui.png / preview.dds в ${dirname(f.path)}/` });
    continue;
  }
  const sha = createHash("sha256").update(readFileSync(src)).digest("hex");
  const known = canonical.get(sha);
  if (known) {
    iconName.set(v.id, known);
    continue;
  }
  canonical.set(sha, name);
  iconName.set(v.id, name);
  jobs.push({ kind: "models", name, src, srcLabel: src.slice(gameRoot.length + 1).split("\\").join("/") });
}
const iconRes = await syncIcons(jobs, { publicDir: "public", manifestPath: ICONS_MANIFEST, kinds: ["models"] });
// Крупные иконки для карточки (192 px, не растягиваются выше исходника): те же имена файлов, своя папка и манифест.
const jobsLg: IconJob[] = jobs.map((j) => ({ ...j, kind: "models-lg" }));
const iconResLg = await syncIcons(jobsLg, { publicDir: "public", manifestPath: ICONS_MANIFEST_LG, kinds: ["models-lg"] });
const withoutIcon: string[] = [];
for (const v of vehicles) {
  const icon = iconRes.icons.get(iconKey("models", iconName.get(v.id) ?? ""));
  if (icon) v.icon = icon;
  else withoutIcon.push(v.id);
}

// ---------- груз: типы и плотности (scripts/config/cargo-types.json) ----------
const { _comment: _c3, ...cargoConfig } = JSON.parse(readFileSync(CARGO_CONFIG, "utf8")) as CargoConfig & { _comment?: string };
// Ресурсы игры — из data.json (если он уже собран): для сверки конфига с игрой; сами плотности от него не зависят.
const gameResources: string[] | undefined = isFile(DATA_JSON)
  ? (() => {
      const r = (JSON.parse(readFileSync(DATA_JSON, "utf8")) as { resources: Record<string, unknown> | { id: string }[] }).resources;
      return (Array.isArray(r) ? r.map((x) => x.id) : Object.keys(r)).filter((id) => !id.startsWith("line:"));
    })()
  : undefined;
const cargoBuild = buildCargoRules(cargoConfig, gameResources);
if (cargoBuild.badSources.length > 0) fail(`в ${CARGO_CONFIG} неизвестный src: ${cargoBuild.badSources.join(", ")}`);
if (cargoBuild.unknownResources.length > 0) fail(`в ${CARGO_CONFIG} ресурсы, которых нет в data.json: ${cargoBuild.unknownResources.join(", ")}`);
// Названия типов груза — строки .btf из конфига (en, ru); без названия тип не получает строку «Тип груза».
const cargoTypeCatalog: Record<string, { names: { en?: string; ru?: string } }> = {};
const cargoNameErrors: string[] = [];
for (const [type, { btf }] of Object.entries(cargoTypeNameIds(cargoConfig))) {
  const names = { en: locale.en.get(btf), ru: locale.ru.get(btf) };
  if (!names.en && !names.ru) cargoNameErrors.push(`${type}: нет строки № ${btf}`);
  cargoTypeCatalog[type] = { names: Object.fromEntries(Object.entries(names).filter(([, v]) => v)) };
}
if (cargoNameErrors.length > 0) fail(`в ${CARGO_CONFIG} нет строк локализации: ${cargoNameErrors.join("; ")}`);
// Сверка со SPECIAL-токенами складов зданий (vanilla buildings_types, cwc / dlc3 / dlc5 buildings): отчёт, сборку не останавливает.
const specialSet = new Set<string>();
const specialFiles: string[] = [];
const addSpecial = (p: string) => {
  if (!isFile(p)) return;
  specialFiles.push(p);
  for (const pair of specialPairs(decodeIni(new Uint8Array(readFileSync(p))))) specialSet.add(pair);
};
if (isDir(join(media, "buildings_types"))) for (const f of readdirSync(join(media, "buildings_types")).sort()) if (f.toLowerCase().endsWith(".ini")) addSpecial(join(media, "buildings_types", f));
for (const dlc of ["cwc", "dlc3", "dlc5"] as const) {
  const dir = join(media, dlc, "buildings");
  if (isDir(dir)) for (const d of readdirSync(dir).sort()) addSpecial(join(dir, d, "building.ini"));
}
const specialCheck = checkSpecial(cargoConfig, specialSet);

// ---------- vehicles.json ----------
const build = gameBuild(gameRoot);
const out = { schemaVersion: SCHEMA_VERSION, game: { build: build ? Number(build) : null }, costModel, lineKinds: lineBuild.lineKinds, lines: lineBuild.lines, lineWaste: lineBuild.lineWaste, cargo: { source: cargoConfig.source, rules: cargoBuild.rules, types: cargoTypeCatalog }, skills: skillBuild.catalog, cats: catBuild.catalog, vehicles };
const json = JSON.stringify(out);
mkdirSync(dirname(OUT_JSON), { recursive: true });
writeFileSync(OUT_JSON, json + "\n");
const rawBytes = Buffer.byteLength(json);
const gzBytes = gzipSync(json).length;

// ---------- отчёт ----------
const groupsSeen = [...new Set(vehicles.map((v) => v.group))].sort();
const sources: VehicleSrc[] = ["vanilla", "cwc", "dlc3", "dlc5"];
const count = (pred: (v: VehicleRecord) => boolean) => vehicles.filter(pred).length;
const row = (cells: (string | number)[]) => `| ${cells.join(" | ")} |`;
const md: string[] = [];
md.push("# Отчёт сборки vehicles.json", "");
md.push(`- Дата: ${new Date().toISOString().slice(0, 10)}. Игра: \`${gameRoot}\`, сборка ${build ?? "не определена (нет appmanifest_784150.acf)"}. Игру скрипт только читает.`);
md.push(`- Всего script.ini на входе: ${report.total}. В vehicles.json — **${vehicles.length}** моделей (ok ${count((v) => v.status === "ok")}, unverified ${count((v) => v.status === "unverified")}).`);
md.push(
  `- Не вошли: $PURCHASE_EXCLUDE (части составов, в меню не показываются) ${report.excluded.purchaseExclude}; ракеты и их части ($ROCKET_* / $SPACE_*) ${report.excluded.rocket}; кабины и контейнеры ${report.excluded.cabinContainer}; без $TYPE ${report.excluded.noType}.`,
  "",
);

md.push("## Модели по группе × статусу", "", row(["Группа", "статус формул", "ok", "unverified", "всего"]), row(["---", "---", "---:", "---:", "---:"]));
for (const g of groupsSeen) {
  md.push(row([g, costModel.groups[g]?.status ?? "нет в costModel", count((v) => v.group === g && v.status === "ok"), count((v) => v.group === g && v.status === "unverified"), count((v) => v.group === g)]));
}
md.push(row(["**всего**", "", count((v) => v.status === "ok"), count((v) => v.status === "unverified"), vehicles.length]), "");

md.push("## Модели по группе × источнику", "", row(["Группа", ...sources, "всего"]), row(["---", ...sources.map(() => "---:"), "---:"]));
for (const g of groupsSeen) md.push(row([g, ...sources.map((s) => count((v) => v.group === g && v.src === s)), count((v) => v.group === g)]));
md.push(row(["**всего**", ...sources.map((s) => count((v) => v.src === s)), vehicles.length]), "");

md.push("## Источник × статус", "", row(["Источник", "ok", "unverified", "всего"]), row(["---", "---:", "---:", "---:"]));
for (const s of sources) md.push(row([s, count((v) => v.src === s && v.status === "ok"), count((v) => v.src === s && v.status === "unverified"), count((v) => v.src === s)]));
md.push("");

md.push("## Причины unverified", "", "Модель может иметь несколько причин; коды и их смысл — SPEC, «Техника: данные и сборка».", "", row(["Код", "моделей", "по группам"]), row(["---", "---:", "---"]));
for (const r of REASON_CODES) {
  const withR = vehicles.filter((v) => v.reasons?.includes(r));
  const perGroup = groupsSeen.map((g) => [g, withR.filter((v) => v.group === g).length] as const).filter(([, n]) => n > 0);
  md.push(row([r, withR.length, perGroup.map(([g, n]) => `${g} ${n}`).join(", ") || "—"]));
}
md.push("");

// Группы фильтра игры: правило, число моделей по вкладкам; модели вне групп; временные правила (S-100).
const RULES: Record<string, string> = {
  horse: "$HORSE (группа формул horse)", trolleybus: "ROAD + $PARTICLE_MOVEMENT train_eletric", personalCar: "$SKILL_PERSONAL", ambulance: "$SKILL_AMBULANCE",
  policeCar: "$SKILL_POLICECAR", prisonBus: "$SKILL_POLICEBUS", fireTruck: "$SKILL_FIRETRUCK", harvester: "$SKILL_HARVESTING", tractor: "$SKILL_SEEDING",
  excavator: "$SKILL_CONSTRUCTION_GROUNDWORKS", bulldozer: "$SKILL_CONSTRUCTION_BULLDOZER", paver: "$SKILL_CONSTRUCTION_ASPHALT_LAYING", roller: "$SKILL_CONSTRUCTION_ROLLING",
  roadCrane: "$SKILL_CONSTRUCTION_CRANE + $PARTICLE_MOVEMENT (или $HORSE)", towerCrane: "$SKILL_CONSTRUCTION_CRANE без $PARTICLE_MOVEMENT (11 моделей, сверено с игрой 2026-12-12)",
  woodCarrier: "$SKILL_WOODCARRING", snowplow: "$SKILL_SNOWPLOW", forklift: "$SKILL_FORKLIFT", wasteTruck: "$SKILL_WASTE_CONTAINER_* или груз WASTE",
  bus: "ROAD, груз PASSANGER, без $SKILL_*, не троллейбус", openHull: "груз OPEN", dumpTruck: "груз GRAVEL", coveredHull: "груз COVERED", refrigerated: "груз COOLER",
  livestock: "груз LIVESTOCK", oilTank: "груз OIL", dryBulkTank: "груз CEMENT", waterTank: "груз WATER", sewageTank: "груз SEWAGE", concreteMixer: "груз CONCRETE",
  cryoTank: "груз CRYO", hypergolicTank: "груз HYPERGOLIC", cablewayCabins: "кабина канатной дороги (CABIN) — вне охвата", cablewayCars: "вагончик канатной дороги (CABIN) — вне охвата",
  locoE: "$TRAINGROUP_LOCOMOTIVE, тяга E", locoD: "$TRAINGROUP_LOCOMOTIVE, тяга D", steam: "$TRAINGROUP_LOCOMOTIVE_STEAM (в т. ч. автомотриса и путевые машины — они и в своей группе)",
  motorWagon: "$TRAINGROUP_MOTORVAGON", trainset: "$TRAINGROUP_TRAINSET", tram: "$TRAINGROUP_TRAM", metro: "$TRAINGROUP_METRO",
  trackBuilder: "$TRAINGROUP_TRACKBUILDER*",
  disassembled: "ROAD с $TRAINBOX (замер 2026-12-12)", wagonPass: "RAIL_VAGON, груз PASSANGER", wagonCargo: "RAIL_VAGON, не PASSANGER",
  heli: "HELICOPTER, груз PASSANGER", heliCargo: "HELICOPTER, не PASSANGER", planePass: "AIRPLANE, груз PASSANGER", planeCargo: "AIRPLANE, не PASSANGER",
  shipPass: "группа формул shipPassenger", shipCargo: "группа формул ship",
};
const tabOfModel = (v: VehicleRecord) => lineKindOfGroup(lineBuild.lineKinds, v.group);
md.push("## Группы фильтра игры (поле cats)", "", "Группы — фильтр игры «Фильтр по типам» (.btf № 1928), названия — строки .btf (`" + CATS_CONFIG + "`), правила — `catsOf` (`src/core/vehicleBuild.ts`), SPEC «Группы техники». Модель — во всех группах, чьё правило совпало; порядок строк — приоритет (первая группа — в шапке карточки). Числа — моделей по вкладке модели.", "");
md.push(row(["Группа", "строка", "ru", "правило", ...LINE_KINDS, "всего"]), row(["---", "---:", "---", "---", ...LINE_KINDS.map(() => "---:"), "---:"]));
for (const c of VEHICLE_CATS) {
  const inCat = vehicles.filter((v) => v.cats.includes(c));
  md.push(row([`\`${c}\``, catConfig[c] ?? "—", catBuild.catalog[c]?.names.ru ?? "—", RULES[c] ?? "—", ...LINE_KINDS.map((k) => inCat.filter((v) => tabOfModel(v) === k).length), inCat.length]));
}
md.push("");
for (const e of catBuild.errors) md.push(`- Ошибка конфига групп: ${e}.`);
const noCat = vehicles.filter((v) => v.cats.length === 0);
const multiCat = vehicles.filter((v) => v.cats.length > 1);
const otherTab = vehicles.filter((v) => v.cats.some((c) => CAT_LINE[c] !== tabOfModel(v)));
const nm = (v: VehicleRecord) => v.names.ru ?? v.names.en ?? v.nameRaw ?? "";
md.push(`- Модели ни в одной группе (${noCat.length}): ${noCat.map((v) => `\`${v.id}\` ${nm(v)} (${v.group}, ${v.transport ?? "без груза"})`).join("; ") || "нет"}.`);
md.push(`- Модели в нескольких группах: ${multiCat.length}; сочетания: ${[...new Map(multiCat.map((v) => [v.cats.join(" + "), multiCat.filter((x) => x.cats.join(" + ") === v.cats.join(" + ")).length])).entries()].map(([k, n]) => `${k} ${n}`).join("; ") || "нет"}.`);
md.push(`- Группа не своей вкладки (модель видна в чужой группе на своей вкладке): ${otherTab.map((v) => `\`${v.id}\` (${v.cats.join(", ")})`).join(", ") || "нет"}.`);
md.push(`- Группы по замерам автора 2026-12-12: «Разобрано» (ROAD + $TRAINBOX) — ${count((v) => v.cats.includes("disassembled"))} (${vehicles.filter((v) => v.cats.includes("disassembled")).map((v) => `\`${v.id}\``).join(", ")}); башенные краны — ${count((v) => v.cats.includes("towerCrane"))}; «Паровоз» — ${count((v) => v.cats.includes("steam"))}; электровозы ${count((v) => v.cats.includes("locoE"))}, тепловозы ${count((v) => v.cats.includes("locoD"))}.`);

md.push("## Составы", "");
const multi = vehicles.filter((v) => v.units.length > 1);
md.push(`Моделей с несколькими единицами: ${multi.length}. Единиц без массы (W = null): ${vehicles.reduce((s, v) => s + v.units.filter((u) => u.W === null).length, 0)}; с массой-строкой: ${vehicles.reduce((s, v) => s + v.units.filter((u) => typeof u.W === "string").length, 0)}.`, "");
const er2 = byId.get("vanilla:russian_set_er2");
if (er2) {
  const sum = (k: "P" | "C") => er2.units.reduce((s, u) => s + u[k], 0);
  md.push(`Контроль ЭР2 (\`vanilla:russian_set_er2\`): единиц ${er2.units.length}, ΣP ${sum("P")}, ΣW ${er2.units.reduce((s, u) => s + (typeof u.W === "number" ? u.W : 0), 0)}, ΣC ${sum("C")}.`, "");
}

md.push("## Линии", "");
md.push(`- Линий в охвате: ${lineBuild.lines.length} (${lineBuild.lines.map((l) => `\`${l.id}\` ${l.kind} ${l.workers}+${l.engineers}${l.groupsStatus === "analogy" ? " (по аналогии)" : ""}`).join("; ")}).`);
md.push(`- Не вошли: $OBSOLETE — ${lineBuild.report.obsolete.join(", ") || "нет"}; подтип вне охвата — ${lineBuild.report.skipped.map((s) => `${s.id} (${s.subtype || "без подтипа"})`).join(", ") || "нет"}.`);
for (const w of lineBuild.report.warnings) md.push(`- Предупреждение: ${w}.`);
md.push("");

md.push("## Иконки", "");
const modelsDir = `public/icons/models`;
md.push(`- Моделей ${vehicles.length}; уникальных картинок (по sha256 исходника) ${jobs.length - noImage}; дедупликация убрала ${vehicles.length - noImage - (jobs.length - noImage)} повторов; исходника нет у ${noImage}.`);
md.push(`- Файлов в \`${modelsDir}\`: ${iconRes.count.models}, ${ICON_SIZE.models}×${ICON_SIZE.models} webp, ${kb(iconRes.bytes.models)}. Записано ${iconRes.written.length}, без изменений ${iconRes.unchanged}, удалено лишних ${iconRes.removed.length}.`);
md.push(`- Файлов в \`public/icons/models-lg\`: ${iconResLg.count["models-lg"]}, до ${ICON_SIZE["models-lg"]}×${ICON_SIZE["models-lg"]} webp (без растяжения выше исходника), ${kb(iconResLg.bytes["models-lg"])}. Записано ${iconResLg.written.length}, без изменений ${iconResLg.unchanged}, удалено лишних ${iconResLg.removed.length}.`);
md.push(`- Модели без иконки: ${withoutIcon.length ? withoutIcon.join(", ") : "нет"}.`, "");

md.push("## Названия", "");
const noEn = vehicles.filter((v) => !v.names.en);
const noRu = vehicles.filter((v) => !v.names.ru);
md.push(`- Без названия (нет en, ru и $NAME_STR — в интерфейсе будет id): ${report.noName.length ? report.noName.join(", ") : "нет"}.`);
md.push(`- Нет английской строки: ${noEn.length}; русской: ${noRu.length}; без польской строки: ${vehicles.length - [...report.plNames.keys()].filter((id) => byId.has(id)).length}. Цепочка выбора имени — как у зданий: en → ru → $NAME_STR → id.`, "");

md.push(
  "## Навыки ($SKILL_*)",
  "",
  `Все навыки головы пишутся у модели (\`skills\`: токен и аргументы как есть). Названия и аргумент-значение — \`${SKILLS_CONFIG}\`; источник названия: btf — строка локализации игры (id), i18n — свой ключ сайта \`skill_<токен без SKILL_>\`, unknown — навыка нет в конфиге (в интерфейсе — токен; строка и в «Неизвестных токенах»).`,
  "",
  row(["Навык", "моделей", "название", "значение (аргумент)", "en", "ru"]),
  row(["---", "---:", "---", "---", "---", "---"]),
  ...skillBuild.report.map((r) => {
    const c = skillBuild.catalog[r.token]!;
    return row([`\`$${r.token}\``, r.models, r.source === "btf" ? `btf ${r.nameId}` : r.source, c.valueArg === null ? "—" : String(c.valueArg), c.names?.en ?? "—", c.names?.ru ?? "—"]);
  }),
  "",
);

md.push("## Неизвестные токены и прочие замечания", "");
md.push(
  report.unknownTokens.length
    ? ["Токены вне списков «читаются» и `scripts/config/vehicle-ignored-tokens.json` (не ошибка):", "", row(["Токен", "файлов", "пример"]), row(["---", "---:", "---"]), ...report.unknownTokens.map((u) => row([`\`$${u.key}\``, u.files, u.example]))].join("\n")
    : "Неизвестных токенов нет.",
  "",
);
md.push(
  `- Размеры (bbox.bin): у ${count((v) => !!v.size)} из ${vehicles.length} моделей; ширина — у ${count((v) => v.size?.w !== undefined)} (самолёты, суда), высота — у ${count((v) => v.size?.h !== undefined)} (суда). Без размеров: ${report.noBbox.length ? report.noBbox.map((n) => `\`${n.model}\` (нет bbox.bin: ${n.folders.join(", ")})`).join("; ") : "нет"}.`,
);
md.push(`- Валюта покупки ($COST_RUB / $COST_USD): рубли ${count((v) => v.currency === "rub")}, доллары ${count((v) => v.currency === "usd")}; без однозначной валюты: ${report.noCurrency.length ? report.noCurrency.join(", ") : "нет"}.`);
md.push(`- Не найдены части составов ($TRAINSET*): ${report.unresolved.length ? report.unresolved.map((u) => `${u.model} → ${u.ref}`).join("; ") : "нет"}.`);
md.push(`- Тяга по звуку и по частице не совпала: ${report.tractionConflicts.length ? report.tractionConflicts.map((c) => `${c.id} (звук ${c.sound}, частица ${c.particle})`).join("; ") : "нет"}.`);
md.push(`- Вид тяги не определён у ж/д локомотивов (группа railUnknown): ${vehicles.filter((v) => v.group === "railUnknown").map((v) => v.id).join(", ") || "нет"}.`);
md.push(`- \`$MOVEMENT_POWER_KW\` не числом: ${report.badPower.length ? report.badPower.join(", ") : "нет"}.`);
md.push(`- ini не в UTF-8 (прочитаны как windows-1250): ${cp1250.length ? cp1250.join(", ") : "нет"}.`);
for (const w of warnings) md.push(`- Предупреждение: ${w}.`);
md.push("");

md.push("## Размер", "", `- \`${OUT_JSON}\`: ${kb(rawBytes)} сырых, ${kb(gzBytes)} gzip.`, `- Иконки моделей: ${kb(iconRes.bytes.models)} (${iconRes.count.models} файлов); крупные (карточка): ${kb(iconResLg.bytes["models-lg"])} (${iconResLg.count["models-lg"]} файлов).`, "");

md.push(
  "## Польские названия для сверки с карточками автора",
  "",
  "В vehicles.json польских названий нет; карточки игры у автора польские — по этой таблице id находится по названию с карточки.",
  "",
  row(["id", "pl", "en"]),
  row(["---", "---", "---"]),
  ...vehicles.map((v) => row([`\`${v.id}\``, report.plNames.get(v.id) ?? "—", v.names.en ?? v.nameRaw ?? "—"])),
  "",
);
const fmtPairs = (a: string[]) => (a.length > 0 ? a.map((x) => `\`${x}\``).join(", ") : "нет");
md.push(
  "## Груз по ресурсам",
  "",
  `Типы груза, плотности и источники — \`${CARGO_CONFIG}\` (file — SPECIAL-токен склада игры, measure — замер автора, table — таблица сообщества, unconfirmed — в карточке не показывается). Плотностей в файлах игры нет. Типов с правилами: ${Object.keys(cargoBuild.rules).join(", ")}.`,
  "",
  `Пары «тип/ресурс» с src unconfirmed (в конфиге, в карточке нет): ${fmtPairs(cargoBuild.unconfirmed)}.`,
  "",
  `Ресурсы игры вне конфига (в карточке модели не показываются): ${cargoBuild.outsideConfig.length > 0 ? cargoBuild.outsideConfig.map((id) => `\`${id}\``).join(", ") : "нет"}.`,
  "",
  `### Сверка со SPECIAL-токенами складов (${specialFiles.length} файлов зданий, ${specialCheck.total} различных пар «тип/ресурс»)`,
  "",
  `- Пара есть в SPECIAL, но нет в конфиге: ${fmtPairs(specialCheck.missingInConfig)}.`,
  `- Пара в конфиге с src file, но нет в SPECIAL: ${fmtPairs(specialCheck.notInSpecial)}.`,
  "",
  `Модели с $RESOURCE_ALLOW_ONLY: ${vehicles.filter((v) => v.only).map((v) => `\`${v.id}\` (${v.only!.join(", ")})`).join(", ") || "нет"}.`,
  "",
  `Контейнерные носители (судно / вагон с вместимостью без типа груза): ${vehicles.filter((v) => v.container).map((v) => `\`${v.id}\``).join(", ") || "нет"}.`,
  "",
);
mkdirSync(dirname(OUT_REPORT), { recursive: true });
writeFileSync(OUT_REPORT, md.join("\n"));

console.log(
  `vehicles.json: ${vehicles.length} моделей (ok ${count((v) => v.status === "ok")}, unverified ${count((v) => v.status === "unverified")}); ` +
    `${kb(rawBytes)} / ${kb(gzBytes)} gzip; иконок ${iconRes.count.models} (${kb(iconRes.bytes.models)}), без иконки ${withoutIcon.length}; ` +
    `неизвестных токенов ${report.unknownTokens.length}, не найдено частей ${report.unresolved.length}. Отчёт: ${OUT_REPORT}`,
);
