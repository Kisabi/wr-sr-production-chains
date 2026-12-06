// Разбор мода Workshop (SPEC, «Источники данных», «Моды в браузере»). Чистая функция без DOM и fs:
// файлы мода читает вызывающий (браузер — File System entries, тесты — фикстуры).
import { buildBuilding, isKnownToken, isProducingBuilding } from "./buildBuilding";
import { decodeIni } from "./decodeIni";
import { parseIni, type Token } from "./parseIni";
import { markRecycling } from "./recycling";
import type { Building, GameData } from "./types";

/** Единственный тип мода, который читается. */
export const WORKSHOP_BUILDING_TYPE = "WORKSHOP_ITEMTYPE_BUILDING";
/** Иконка здания в его папке. */
export const MOD_BUILDING_ICON = "imagegui.png";
/** Картинка мода в корне (запасная иконка). */
export const MOD_PREVIEW_IMAGE = "previewimage.png";
export const WORKSHOP_CONFIG = "workshopconfig.ini";
export const BUILDING_INI = "building.ini";
/** Префикс id зданий модов: workshop:<ITEM_ID>/<папка>. */
export const WORKSHOP_PREFIX = "workshop:";

/**
 * Причины пропуска: notBuilding — $ITEM_TYPE не здание (весь мод); noItemId — нет $ITEM_ID и не задан запасной id (весь мод);
 * noBuildingIni — в папке $OBJECT_BUILDING нет building.ini; parseError — ошибка разбора building.ini;
 * notChainBuilding — здание не того типа (не factory / mine / станция водоподготовки или без $PRODUCTION) — как в build-data.
 */
export type ModSkipReason = "notBuilding" | "noItemId" | "noBuildingIni" | "parseError" | "notChainBuilding";

export interface ModSkip {
  reason: ModSkipReason;
  /** Папка здания; у причин всего мода — нет. */
  folder?: string;
  /** Подробность: тип мода, текст ошибки, typeToken. */
  detail?: string;
}

export interface ModReport {
  skipped: ModSkip[];
  /** Неизвестные токены building.ini (как «Неизвестные токены» отчёта сборки): ключ и число вхождений. */
  unknownTokens: { key: string; uses: number }[];
  /** Ресурсы, которых нет в data.json (новые ресурсы модами в обычной игре не добавляются — предупреждение). */
  unknownResources: { buildingId: string; resource: string }[];
  /** Файлы, прочитанные как windows-1250 (относительные пути внутри мода). */
  cp1250: string[];
}

export interface ModBuilding {
  building: Building;
  /** Путь иконки внутри мода: <папка>/imagegui.png, иначе previewimage.png; нет обоих — нет поля (запасная иконка у сайта). */
  icon?: string;
}

export interface ParsedMod {
  itemId: string;
  /** $ITEM_NAME; нет — itemId. */
  itemName: string;
  /** $ITEM_TYPE как в файле ("" — нет токена). */
  itemType: string;
  buildings: ModBuilding[];
  report: ModReport;
}

/** Файлы мода по относительному пути от корня мода ("plant/building.ini", "previewimage.png"). */
export interface ModFiles {
  read(path: string): Promise<Uint8Array | undefined>;
  has(path: string): boolean | Promise<boolean>;
}

export interface WorkshopContext {
  /** nameId → названия зданий data.json (vanilla/DLC/cwc): имя мода по числовому $NAME. */
  names: ReadonlyMap<number, Building["names"]>;
  /** Ресурсы data.json: незнакомые — предупреждение. */
  resources: Readonly<Record<string, unknown>>;
  /** Ресурсы-отходы (scripts/config/waste-resources.json): здание с таким входом — переработка отходов. */
  waste?: ReadonlySet<string>;
  /** id мода, если в workshopconfig.ini нет $ITEM_ID (имя папки мода). */
  fallbackItemId?: string;
}

/** Словарь nameId → names по зданиям данных (для правила имени мода). */
export function nameIndex(data: Pick<GameData, "buildings">): Map<number, Building["names"]> {
  const out = new Map<number, Building["names"]>();
  for (const b of Object.values(data.buildings)) {
    if (b.source.kind === "workshop" || b.nameId === undefined || out.has(b.nameId)) continue;
    if (b.names.en || b.names.ru) out.set(b.nameId, b.names);
  }
  return out;
}

const first = (tokens: Token[], key: string): Token | undefined => tokens.find((t) => t.key === key);
const arg0 = (t: Token | undefined): string | undefined => (t && t.args.length > 0 ? String(t.args[0]).trim() : undefined);

/** Есть ли невалидный UTF-8 (тогда decodeIni читает windows-1250). */
function isCp1250(bytes: Uint8Array): boolean {
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return false;
  } catch {
    return true;
  }
}

/** id мода по id здания workshop:<ITEM_ID>/<папка>; не мод — undefined. */
export function workshopItemId(buildingId: string): string | undefined {
  if (!buildingId.startsWith(WORKSHOP_PREFIX)) return undefined;
  const rest = buildingId.slice(WORKSHOP_PREFIX.length);
  const slash = rest.indexOf("/");
  return slash >= 0 ? rest.slice(0, slash) : rest;
}

/**
 * Разбор одного мода: workshopconfig.ini → здания из папок $OBJECT_BUILDING.
 * Только $ITEM_TYPE WORKSHOP_ITEMTYPE_BUILDING; каждое $OBJECT_BUILDING → <папка>/building.ini (decodeIni: UTF-8, иначе windows-1250),
 * parseIni + buildBuilding; в данные идут здания того же типа, что берёт build-data (isProducingBuilding).
 * Имя (решение автора 2026-12-06): $NAME_STR → числовой $NAME, совпавший с nameId здания данных (его names) →
 * $ITEM_NAME (зданий в моде больше одного — «$ITEM_NAME · <папка>»).
 * Иконка: <папка>/imagegui.png → previewimage.png → нет (запасная у сайта). Неизвестные токены и ресурсы — в отчёт, не ошибка.
 */
export async function parseWorkshopMod(configText: string, files: ModFiles, ctx: WorkshopContext): Promise<ParsedMod> {
  const config = parseIni(configText);
  const itemId = arg0(first(config, "ITEM_ID")) || ctx.fallbackItemId || "";
  const itemName = arg0(first(config, "ITEM_NAME")) || itemId;
  const itemType = arg0(first(config, "ITEM_TYPE")) ?? "";
  const report: ModReport = { skipped: [], unknownTokens: [], unknownResources: [], cp1250: [] };
  const result: ParsedMod = { itemId, itemName, itemType, buildings: [], report };

  if (itemType !== WORKSHOP_BUILDING_TYPE) {
    report.skipped.push({ reason: "notBuilding", detail: itemType || "—" });
    return result;
  }
  if (!itemId) {
    report.skipped.push({ reason: "noItemId" });
    return result;
  }

  // Папка может быть вложенной и записанной по-виндовому: «Barriers\Concrete» → «Barriers/Concrete».
  const folders = [...new Set(config.filter((t) => t.key === "OBJECT_BUILDING").map((t) => arg0(t)?.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "")).filter((f): f is string => !!f))];
  const unknown = new Map<string, number>();
  const hasPreview = await files.has(MOD_PREVIEW_IMAGE);

  for (const folder of folders) {
    const iniPath = `${folder}/${BUILDING_INI}`;
    const bytes = await files.read(iniPath);
    if (!bytes) {
      report.skipped.push({ reason: "noBuildingIni", folder });
      continue;
    }
    if (isCp1250(bytes)) report.cp1250.push(iniPath);
    let building: Building;
    let tokens: Token[];
    try {
      tokens = parseIni(decodeIni(bytes));
      building = buildBuilding(tokens, { kind: "workshop", path: `${itemId}/${iniPath}`, workshopId: itemId, folder, itemName });
    } catch (e) {
      report.skipped.push({ reason: "parseError", folder, detail: e instanceof Error ? e.message : String(e) });
      continue;
    }
    if (!isProducingBuilding(building)) {
      report.skipped.push({ reason: "notChainBuilding", folder, detail: building.typeToken || "—" });
      continue;
    }
    // Неизвестные токены — только у принятых зданий (у жилья, станций и т. п. их сотни, и в расчёт они не идут).
    for (const t of tokens) if (!isKnownToken(t.key)) unknown.set(t.key, (unknown.get(t.key) ?? 0) + 1);

    // Имя: $NAME_STR (nameRaw из buildBuilding) → числовой $NAME из данных → $ITEM_NAME (· папка).
    if (building.nameRaw === undefined || building.nameRaw.trim() === "") {
      const nameArg = first(tokens, "NAME")?.args[0];
      const known = typeof nameArg === "number" ? ctx.names.get(nameArg) : undefined;
      if (known) {
        building.names = { ...(known.en ? { en: known.en } : {}), ...(known.ru ? { ru: known.ru } : {}) };
        delete building.nameRaw;
      } else {
        building.nameRaw = folders.length > 1 ? `${itemName} · ${folder}` : itemName;
      }
    }
    // Сырой раздел для отладки в браузер не нужен (как в чистом data.json).
    delete building.raw;
    if (ctx.waste) markRecycling([building], ctx.waste);

    for (const f of [...building.production, ...building.consumption]) {
      if (!(f.resource in ctx.resources)) report.unknownResources.push({ buildingId: building.id, resource: f.resource });
    }

    const iconPath = `${folder}/${MOD_BUILDING_ICON}`;
    const icon = (await files.has(iconPath)) ? iconPath : hasPreview ? MOD_PREVIEW_IMAGE : undefined;
    result.buildings.push(icon ? { building, icon } : { building });
  }

  report.unknownTokens = [...unknown].map(([key, uses]) => ({ key, uses })).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return result;
}
