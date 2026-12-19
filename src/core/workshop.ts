// Разбор мода Workshop (SPEC, «Источники данных», «Моды в браузере»). Чистая функция без DOM и fs:
// файлы мода читает вызывающий (браузер — File System entries, тесты — фикстуры).
import { buildBuilding, isKnownToken, isProducingBuilding } from "./buildBuilding";
import { buildVehicle } from "./buildVehicle";
import { decodeIni } from "./decodeIni";
import { parseIni, type Token } from "./parseIni";
import { markRecycling } from "./recycling";
import type { Building, GameData, Vehicle } from "./types";
import { buildVehicles, type VehicleBuildOptions, type VehicleBuildReport, type VehicleIniFile, type VehicleRecord } from "./vehicleBuild";

/** Единственный тип мода, который читается. */
export const WORKSHOP_BUILDING_TYPE = "WORKSHOP_ITEMTYPE_BUILDING";
/** Тип мода техники из $OBJECT_VEHICLE. */
export const WORKSHOP_VEHICLE_TYPE = "WORKSHOP_ITEMTYPE_VEHICLE";
/** Иконка здания в его папке. */
export const MOD_BUILDING_ICON = "imagegui.png";
/** Картинка мода в корне (запасная иконка). */
export const MOD_PREVIEW_IMAGE = "previewimage.png";
export const WORKSHOP_CONFIG = "workshopconfig.ini";
export const BUILDING_INI = "building.ini";
export const VEHICLE_INI = "script.ini";
/** Префикс id зданий модов: workshop:<ITEM_ID>/<папка>. */
export const WORKSHOP_PREFIX = "workshop:";

/**
 * Причины пропуска: notSupportedType — неподдерживаемый $ITEM_TYPE (весь мод); noItemId — нет $ITEM_ID и не задан запасной id (весь мод);
 * noBuildingIni — в папке $OBJECT_BUILDING нет building.ini; parseError — ошибка разбора building.ini;
 * noVehicleIni — в папке $OBJECT_VEHICLE нет script.ini; notChainBuilding — здание не того типа (не factory / mine / станция водоподготовки
 * или без $PRODUCTION) — как в build-data.
 */
export type ModSkipReason = "notSupportedType" | "noItemId" | "noBuildingIni" | "noVehicleIni" | "parseError" | "notChainBuilding" | "vehicleExcluded" | "unresolvedVehiclePart";

export interface ModSkip {
  reason: ModSkipReason;
  /** Папка объекта; у причин всего мода — нет. */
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
  /** Результат разбора $OBJECT_VEHICLE; отсутствует у модов зданий и неподдерживаемых типов. */
  vehicles?: ModVehicleReport;
}

export interface ModVehicleReport {
  /** Модели, прошедшие фильтр сборки (части составов и внеохватные типы сюда не входят). */
  models: number;
  excluded: VehicleBuildReport["excluded"];
  unresolved: VehicleBuildReport["unresolved"];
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
  /** Модели техники; записей нет у модов зданий и неподдерживаемых типов. */
  vehicles?: VehicleRecord[];
  /** Машины с навыком добычи для GameData.vehicles; отдельны от VehicleRecord каталога линий. */
  miningVehicles?: Vehicle[];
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
  /** Те же коэффициенты и списки токенов, что build-vehicles; обязательны при разборе WORKSHOP_ITEMTYPE_VEHICLE. */
  vehicleBuild?: VehicleBuildOptions;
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
 * Разбор одного мода: workshopconfig.ini → здания из $OBJECT_BUILDING либо техника из $OBJECT_VEHICLE.
 * Для техники сначала читаются все script.ini пакета, затем единый buildVehicles разрешает составы целиком.
 * decodeIni: UTF-8, иначе windows-1250.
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

  if (itemType !== WORKSHOP_BUILDING_TYPE && itemType !== WORKSHOP_VEHICLE_TYPE) {
    report.skipped.push({ reason: "notSupportedType", detail: itemType || "—" });
    return result;
  }
  if (!itemId) {
    report.skipped.push({ reason: "noItemId" });
    return result;
  }

  const unknown = new Map<string, number>();
  if (itemType === WORKSHOP_VEHICLE_TYPE) {
    if (!ctx.vehicleBuild) throw new Error("vehicleBuild options are required to parse WORKSHOP_ITEMTYPE_VEHICLE");
    const folders = [...new Set(config.filter((t) => t.key === "OBJECT_VEHICLE").map((t) => arg0(t)?.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "")).filter((f): f is string => !!f))];
    const vehicleFiles: VehicleIniFile[] = [];
    for (const folder of folders) {
      const iniPath = `${folder}/${VEHICLE_INI}`;
      let bytes: Uint8Array | undefined;
      try {
        bytes = await files.read(iniPath);
      } catch (e) {
        report.skipped.push({ reason: "parseError", folder, detail: e instanceof Error ? e.message : String(e) });
        continue;
      }
      if (!bytes) {
        report.skipped.push({ reason: "noVehicleIni", folder });
        continue;
      }
      if (isCp1250(bytes)) report.cp1250.push(iniPath);
      try {
        vehicleFiles.push({ src: "workshop", workshopId: itemId, folder, path: `${itemId}/${iniPath}`, tokens: parseIni(decodeIni(bytes)) });
      } catch (e) {
        report.skipped.push({ reason: "parseError", folder, detail: e instanceof Error ? e.message : String(e) });
      }
    }
    const built = buildVehicles(vehicleFiles, ctx.vehicleBuild);
    result.vehicles = built.vehicles.map((v) => ({
      ...v,
      nameRaw: v.nameRaw?.trim() || `${itemName} · ${v.id.slice(v.id.indexOf("/") + 1)}`,
    }));
    result.miningVehicles = vehicleFiles.flatMap((file) => {
      const vehicle = buildVehicle(file.tokens, { kind: "workshop", path: file.path, workshopId: itemId, folder: file.folder, itemName });
      if (!vehicle) return [];
      vehicle.nameRaw = vehicle.nameRaw?.trim() || `${itemName} · ${file.folder}`;
      return [vehicle];
    });
    report.vehicles = { models: result.vehicles.length, excluded: built.report.excluded, unresolved: built.report.unresolved };
    for (const u of built.report.unknownTokens) unknown.set(u.key, (unknown.get(u.key) ?? 0) + u.files);
    report.unknownTokens = [...unknown].map(([key, uses]) => ({ key, uses })).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    return result;
  }

  // Папка может быть вложенной и записанной по-виндовому: «Barriers\Concrete» → «Barriers/Concrete».
  const folders = [...new Set(config.filter((t) => t.key === "OBJECT_BUILDING").map((t) => arg0(t)?.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "")).filter((f): f is string => !!f))];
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
