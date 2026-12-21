// Каталог техники vehicles.json (SPEC, «Цель-техника в цепочке»; план 2.2.0, п. 1.2): грузится лениво — по «+ Техника» и при
// старте, если в targets.v2 есть цели-техника. Без целей-техники файл не запрашивается. Один запрос на страницу (промис кэшируется);
// после ошибки «Повторить» сбрасывает кэш. Ошибка возвращается значением, исключений нет — как у data.json (data.ts).
import type { LineWasteModel, VehicleCatalog, VehicleCatalogModel } from "../core";
import type { CargoRules } from "../core/cargo";
import { isRecord } from "./data";

export const VEHICLES_SCHEMA_VERSION = 1;

/** Модель каталога с полями, нужными интерфейсу (остальные поля файла не мешают). */
export interface VehicleModel extends VehicleCatalogModel {
  /** Источник: vanilla, cwc, dlc3, dlc5. */
  src: string;
  /** Группы фильтра игры «Фильтр по типам» (ключи каталога cats), по приоритету; пусто — ни одной (итерация 6, п. 4). */
  cats: string[];
  /** Годы выпуска: [от, до]; до = null — «всегда»; null — токена нет. */
  years: [number, number | null] | null;
  names: { en?: string; ru?: string };
  nameRaw?: string;
  /** Иконка, путь относительно public: icons/models/<id>.webp. */
  icon?: string;
  /** $MOVEMENT_SPEED головы, км/ч; нет поля — токена нет или 0 (сортировка «Скорость»). */
  speed?: number;
  /** Размеры из bbox.bin, м (целые): длина — у всех; ширина (у самолёта — размах) — у самолётов и судов; высота над ватерлинией — у судов. Нет поля — нет bbox.bin. */
  size?: { l: number; w?: number; h?: number };
  /** Валюта покупки: рубли или доллары ($COST_RUB / $COST_USD головы); нет поля — не определена. */
  currency?: "rub" | "usd";
  /** Тип груза ($RESOURCE_TRANSPORT_TYPE без префикса: OPEN, COVERED, PASSANGER, …). */
  transport?: string;
  /** $RESOURCE_ALLOW_ONLY: везёт только эти ресурсы (id в нижнем регистре). */
  only?: string[];
  /** Контейнерное судно / платформа: груз — контейнеры, без разбивки по ресурсам. */
  container?: true;
  /** Реактивный самолёт ($PARTICLE_JETPOINT): мощность на карточке — в кН. */
  jet?: true;
  /** Разбег самолёта ($TAKEOFF_DISTANCE головы), м. */
  takeoff?: number;
  /** Модель можно загрузить техникой (карточка игры: «Możliwość załadunku maszyny o wadze» = вместимость). */
  loadVehicles?: true;
  /** Навыки $SKILL_* головы как в файле: токен и аргументы (итерация 5, п. 7). */
  skills?: { token: string; args: (number | string)[] }[];
}

/** Группа фильтра игры в каталоге: название из локализации игры (en, ru) и вкладка окна выбора. */
export interface VehicleCatInfo {
  names: { en?: string; ru?: string };
  tab: "vehicle" | "rail" | "air" | "dock";
}

/** Навык в каталоге: название из локализации игры (нет — ключ i18n skill_<токен без SKILL_>), номер аргумента-значения или null. */
export interface VehicleSkillInfo {
  names?: { en?: string; ru?: string };
  valueArg: number | null;
  /** Игра навык не показывает — чип в карточке не рисуется. */
  hidden?: true;
}

export interface VehiclesFile extends VehicleCatalog {
  schemaVersion: number;
  game: { build: number | null };
  vehicles: VehicleModel[];
  lineWaste?: LineWasteModel;
  /**
   * Груз (scripts/config/cargo-types.json): rules — тип груза → ресурс → плотность (не из файлов игры); types — название типа
   * (строка .btf из конфига, en / ru).
   */
  cargo?: { source: string; rules: CargoRules; types?: Record<string, { names: { en?: string; ru?: string } }> };
  /** Навыки: токен → название и аргумент-значение (scripts/config/vehicle-skills.json). Нет поля — навыки показываются по ключам i18n. */
  skills?: Record<string, VehicleSkillInfo>;
  /** Группы фильтра игры (scripts/config/vehicle-cats.json): ключ → название и вкладка, в порядке приоритета. Нет поля — подпись группы — её ключ. */
  cats?: Record<string, VehicleCatInfo>;
}

export type VehiclesLoadResult =
  | { ok: false; error: "structure" }
  | { ok: true; data: VehiclesFile }
  | { ok: false; error: "fetch"; detail: string }
  | { ok: false; error: "schema"; got: string };

export const VEHICLES_URL = () => import.meta.env.BASE_URL + "data/vehicles.json";

export function checkVehiclesSchema(json: unknown): VehiclesLoadResult {
  const v = typeof json === "object" && json !== null ? (json as { schemaVersion?: unknown }).schemaVersion : undefined;
  if (v !== VEHICLES_SCHEMA_VERSION) return { ok: false, error: "schema", got: String(v) };
  if (!isRecord(json) || !isRecord(json.game) || !(json.game.build === null || Number.isFinite(json.game.build))
    || !isRecord(json.costModel) || !isRecord(json.costModel.groups) || !Object.keys(json.costModel.groups).length
    || !isRecord(json.lineKinds) || !validLineKinds(json.lineKinds)
    || !Array.isArray(json.lines) || !json.lines.length
    || !json.lines.every(line => isRecord(line) && typeof line.id === "string" && typeof line.kind === "string" && Number.isFinite(line.workers))
    || !Array.isArray(json.vehicles) || !json.vehicles.length
    || !json.vehicles.every(m => isRecord(m) && typeof m.id === "string" && isRecord(m.names)
      && typeof m.group === "string" && (m.status === "ok" || m.status === "unverified")
      && Array.isArray(m.units) && m.units.length && m.units.every(isRecord))) {
    return { ok: false, error: "structure" };
  }
  return { ok: true, data: json as unknown as VehiclesFile };
}

function validLineKinds(kinds: Record<string, unknown>): boolean {
  return ["vehicle", "rail", "air", "dock"].every(id => {
    const kind = kinds[id];
    return isRecord(kind) && Array.isArray(kind.groups) && Array.isArray(kind.outOfScope);
  });
}

/** Один запрос без кэша. */
export async function fetchVehicles(url: string, fetchFn: typeof fetch = fetch): Promise<VehiclesLoadResult> {
  let json: unknown;
  try {
    const res = await fetchFn(url);
    if (!res.ok) return { ok: false, error: "fetch", detail: `HTTP ${res.status}` };
    json = await res.json();
  } catch (e) {
    return { ok: false, error: "fetch", detail: e instanceof Error ? e.message : String(e) };
  }
  return checkVehiclesSchema(json);
}

let cached: Promise<VehiclesLoadResult> | null = null;

/** Каталог техники: первый вызов делает запрос, следующие получают тот же промис (и ту же ошибку — до retryVehicles). */
export function loadVehicles(url?: string, fetchFn?: typeof fetch): Promise<VehiclesLoadResult> {
  cached ??= fetchVehicles(url ?? VEHICLES_URL(), fetchFn);
  return cached;
}

/** «Повторить»: кэш сбрасывается, запрос делается заново. */
export function retryVehicles(url?: string, fetchFn?: typeof fetch): Promise<VehiclesLoadResult> {
  cached = null;
  return loadVehicles(url, fetchFn);
}

/** Сборки data.json и vehicles.json различаются (оба файла коммитятся вместе; расхождение — только в консоль браузера). */
export const buildMismatch = (vehicles: Pick<VehiclesFile, "game">, gameBuild: string | undefined): boolean =>
  vehicles.game.build !== null && gameBuild !== undefined && gameBuild !== "" && String(vehicles.game.build) !== gameBuild;
