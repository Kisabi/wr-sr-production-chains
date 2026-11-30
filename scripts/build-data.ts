// Сборка public/data/data.json и reports/build-report.md из папки игры (vanilla + DLC Early Start).
// Игру скрипт только читает. Использование: npm run build-data -- "<путь к игре>"
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { buildBuilding, isKnownToken, NON_FLOW_RESOURCES, type BuildingSource } from "../src/core/buildBuilding";
import { decodeIni } from "../src/core/decodeIni";
import { parseIni } from "../src/core/parseIni";
import type { Building, GameData, Resource } from "../src/core/types";
import { readBtf } from "./lib/btf";
import { gameBuild } from "./lib/gameBuild";

/** Чистый файл для сайта: только здания для расчёта цепочек, без raw. */
const OUT_JSON = "public/data/data.json";
/** Полный файл для отладки: все здания со всеми токенами (включая raw). */
const OUT_RAW_JSON = "reports/data.raw.json";
const OUT_REPORT = "reports/build-report.md";
const RESOURCE_TABLE = "scripts/data/resources.json";

type ResourceEntry = { btf: number | null; unit: Resource["unit"] };
const resourceTable = (JSON.parse(readFileSync(RESOURCE_TABLE, "utf8")) as { resources: Record<string, ResourceEntry> }).resources;

/** В расчёт цепочек попадают только factory и mine с хотя бы одним $PRODUCTION (SPEC, «Токены и поля»). */
const isChainBuilding = (b: Building) => (b.kind === "factory" || b.kind === "mine") && b.production.length > 0;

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

const dlcDir = join(media, "dlc3", "buildings");
const dlcNoIni: string[] = [];
if (isDir(dlcDir)) {
  for (const d of readdirSync(dlcDir).sort()) {
    if (!isDir(join(dlcDir, d))) continue;
    const p = join(dlcDir, d, "building.ini");
    if (isFile(p)) candidates.push({ path: p, source: { kind: "dlc", dlc: "dlc3", path: rel(p) } });
    else dlcNoIni.push(rel(join(dlcDir, d)));
  }
} else {
  console.warn(`Нет папки DLC Early Start: ${dlcDir}`);
}

// ---------- разбор ----------
const buildings: [string, Building][] = [];
const errors: { path: string; message: string }[] = [];
const cp1250: string[] = [];
const unknown = new Map<string, { files: number; uses: number; example: string }>();
const prodButOther: Building[] = [];
const nonFlows: { id: string; key: string; resource: string; value: number }[] = [];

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
    const b = buildBuilding(tokens, c.source);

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
    for (const key of ["PRODUCTION", "CONSUMPTION"]) {
      for (const args of b.raw?.[key] ?? []) nonFlows.push({ id: b.id, key, resource: String(args[0]), value: Number(args[1]) });
    }
  } catch (e) {
    errors.push({ path: c.source.path, message: e instanceof Error ? e.message : String(e) });
  }
}

const dupIds = buildings.map(([id]) => id).filter((id, i, all) => all.indexOf(id) !== i);
for (const id of dupIds) errors.push({ path: id, message: "повторный id здания, оставлено первое" });
const buildingMap = new Map<string, Building>();
for (const [id, b] of buildings) if (!buildingMap.has(id)) buildingMap.set(id, b);

// ---------- ресурсы ----------
// Все ресурсы из таблицы scripts/data/resources.json (моды могут ссылаться на любой) плюс встреченные в ini.
// Названия — по номеру строки .btf из таблицы.
const usedResources = new Set<string>();
for (const b of buildingMap.values()) for (const f of [...b.production, ...b.consumption]) usedResources.add(f.resource);
const notInTable = [...usedResources].filter((r) => !(r in resourceTable)).sort();

const resources: [string, Resource][] = [];
const unnamed: { id: string; why: string }[] = [];
for (const rid of [...new Set([...Object.keys(resourceTable), ...usedResources])].sort()) {
  const entry = resourceTable[rid];
  const names: Resource["names"] = {};
  if (!entry) {
    unnamed.push({ id: rid, why: `нет в ${RESOURCE_TABLE}` });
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

// ---------- вывод JSON ----------
const build = gameBuild(gameRoot);
const header = {
  schemaVersion: 1 as const,
  generatedAt: new Date().toISOString().slice(0, 10),
  ...(build !== undefined ? { gameBuild: build } : {}),
};
const rawData: GameData = { ...header, resources: sortedRecord(resources), buildings: sortedRecord([...buildingMap]) };
const cleanData: GameData = {
  ...header,
  resources: rawData.resources,
  buildings: sortedRecord(
    [...buildingMap].filter(([, b]) => isChainBuilding(b)).map(([id, { raw: _raw, ...b }]): [string, Building] => [id, b]),
  ),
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
const kinds: Building["kind"][] = ["factory", "mine", "storage", "station", "other"];
const sources = [
  { label: "vanilla", test: (b: Building) => b.source.kind === "vanilla" },
  { label: "dlc3", test: (b: Building) => b.source.dlc === "dlc3" },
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
md.push(`Помечены $OBSOLETE: ${count((b) => b.obsolete)}.`, "");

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
    "eletric — для него в SPEC нет поля (QUESTIONS.md, Q-16), vehicles — упаковка в контейнер (Q-21).",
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

md.push("## Ресурсы из ini, которых нет в таблице", "");
md.push(notInTable.length ? notInTable.map((r) => `- ${r}`).join("\n") : "Нет.", "");

md.push("## Единицы измерения", "");
md.push(`Из ${RESOURCE_TABLE}; всё, что не перечислено ниже, — t.`, "");
md.push(resources.filter(([, r]) => r.unit !== "t").map(([id, r]) => `- ${id}: ${r.unit}`).join("\n"), "");

md.push("## Неизвестные токены", "");
md.push("Ключи, которых нет в таблице «Токены и поля» SPEC.md. Попадают в raw.", "");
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
console.log(`Здания: ${all.length} из ${candidates.length} файлов (vanilla ${count(sources[0].test)}, dlc3 ${count(sources[1].test)})`);
console.log(`  ${kinds.map((k) => `${k} ${count((b) => b.kind === k)}`).join(", ")}; с $PRODUCTION: ${count(withProd)}`);
console.log(`Ресурсы: ${resources.length}, без названия: ${unnamed.length}${unnamed.length ? ` (${unnamed.map((r) => r.id).join(", ")})` : ""}; нет в таблице: ${notInTable.length}`);
console.log(`Неизвестных токенов: ${unknown.size}; $PRODUCTION при kind other: ${prodButOther.length}`);
console.log(`windows-1250: ${cp1250.length}; ошибок: ${errLines.length}`);
console.log(`Записано: ${OUT_JSON} (${Object.keys(cleanData.buildings).length} зданий, ${kb(json)}), ${OUT_RAW_JSON} (${kb(rawJson)}), ${OUT_REPORT}`);
