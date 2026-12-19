import type { Token } from "./parseIni";
import { horseByPrefix } from "./horse";
import type { Building, BuildingWater, Flow } from "./types";

export type BuildingSource = Building["source"];

const ELECTRIC = "eletric"; // игровая опечатка, так и в ini

/**
 * Ресурсы, которые в $PRODUCTION/$CONSUMPTION не являются потоком и уходят в raw:
 * - eletric — электричество живёт только в electricity (SPEC);
 * - vehicles — служебный механизм игры: на выходе превращается в контейнер с произведённым ресурсом
 *   (notes/QUESTIONS.md, Q-21). У производственных линий (kind other) в raw попадает и настоящая техника.
 */
export const NON_FLOW_RESOURCES: ReadonlySet<string> = new Set([ELECTRIC, "vehicles"]);

/** Токены погрузки: хоть один → общая мощность «estimate» (SPEC, «Электричество и вода»). */
const LOADING_TOKENS = new Set([
  "VEHICLE_LOADING_FACTOR",
  "VEHICLE_UNLOADING_FACTOR",
  "ELETRIC_CONSUMPTION_LOADING_FIXED",
  "ELETRIC_CONSUMPTION_UNLOADING_FIXED",
]);

const WORKER_FACTORS = {
  ELETRIC_CONSUMPTION_LIVING_WORKER_FACTOR: "living",
  ELETRIC_CONSUMPTION_LIGHTING_WORKER_FACTOR: "lighting",
  ELETRIC_CONSUMPTION_HEATING_WORKER_FACTOR: "heating",
  ELETRIC_WITHOUT_WORKING_FACTOR: "withoutWorking",
  ELETRIC_WITHOUT_LIGHTING_FACTOR: "withoutLighting",
} as const;

const LOADING_FIELDS = {
  ELETRIC_CONSUMPTION_LOADING_FIXED: "loadingFixedMW",
  ELETRIC_CONSUMPTION_UNLOADING_FIXED: "unloadingFixedMW",
  VEHICLE_LOADING_FACTOR: "loadingFactor",
  VEHICLE_UNLOADING_FACTOR: "unloadingFactor",
  VEHICLE_UNLOADINGLOADING_MAXVAGONS: "maxWagons",
} as const;

const KNOWN_KEYS = new Set<string>([
  "OBSOLETE",
  "NAME",
  "NAME_STR",
  "WORKERS_NEEDED",
  "PROFESORS_NEEDED",
  "PRODUCTION",
  "CONSUMPTION",
  "CONSUMPTION_PER_SECOND",
  "PRODUCTION_DECREASE_ACCORDING_YEAR",
  "CONSUMPTION_INCREASE_ACCORDING_YEAR",
  "WORKING_VEHICLES_NEEDED",
  "CONSUMPTION_WATER_REQUIRED_QUALITY",
  "OUTWATER_MAX_QUALITY",
  "PRODUCTION_SEWAGE_POLLUTION",
  "WATER_NOT_PRODUCE_SEWAGE_FROM_PRODUCTION",
  "WATERSEWAGE_DISABLE",
  "HORSE_WORKPLACE",
  "WASTE_PRODUCTION_DISABLE",
  // Путь переработки мусора (core/wasteInfra.ts): остаются в raw, читаются там.
  "WASTE_EXTRACTION",
  "WASTE_CONSUMPTION",
  "WASTE_CONSUMPTION_RATIO",
  "WASTE_PRODUCTION_ASH",
  "TREATMENT_CONSUMPTION",
  "WASTE_DISABLE",
  "WASTE_WORKERS_DISABLE",
  // dlc5: здание открывается после миссии кампании; в песочнице все здания доступны (S-56, замер 2026-12-17). Значение не используется, токен остаётся в raw.
  "LOCKED_UNTIL_SUCCESS_MISSION",
  ...Object.keys(WORKER_FACTORS),
  ...Object.keys(LOADING_FIELDS),
]);

/**
 * Ключ есть в таблице «Токены и поля» notes/SPEC.md. $POLLUTION_* в таблице есть (→ raw, вне v1),
 * поэтому тоже считается известным, хотя и попадает в raw.
 */
export function isKnownToken(key: string): boolean {
  return KNOWN_KEYS.has(key) || key.startsWith("TYPE_") || key.startsWith("STORAGE") || key.startsWith("POLLUTION_");
}

export function kindOf(typeToken: string): Building["kind"] {
  if (typeToken === "TYPE_FACTORY") return "factory";
  if (typeToken.startsWith("TYPE_MINE_")) return "mine";
  if (typeToken === "TYPE_WATER_TREATMENT") return "waterTreatment";
  if (typeToken === "TYPE_STORAGE") return "storage";
  if (typeToken === "TYPE_CARGO_STATION") return "station";
  return "other";
}

/** id здания по источнику: vanilla:<файл без .ini>, dlc3:<папка>, workshop:<$ITEM_ID>/<папка> (в моде бывает несколько зданий). */
export function buildingId(source: BuildingSource): string {
  if (source.kind === "workshop") return `workshop:${source.workshopId ?? ""}/${source.folder ?? ""}`;
  const parts = source.path.split(/[\\/]/).filter(Boolean);
  if (source.kind === "dlc") return `${source.dlc ?? "dlc"}:${parts[parts.length - 2] ?? ""}`;
  return `vanilla:${(parts[parts.length - 1] ?? "").replace(/\.ini$/i, "")}`;
}

/**
 * Здание с $PRODUCTION вида factory, mine или станция водоподготовки — кандидат в расчёт цепочек (SPEC, «Токены и поля»).
 * Общий фильтр сборки данных (scripts/build-data.ts) и модов из браузера (core/workshop.ts).
 */
export function isProducingBuilding(b: Pick<Building, "kind" | "production">): boolean {
  return (b.kind === "factory" || b.kind === "mine" || b.kind === "waterTreatment") && b.production.length > 0;
}

function fail(t: Token, what: string): never {
  throw new Error(`строка ${t.line}: $${t.key} ${t.args.join(" ")} — ${what}`);
}

function num(t: Token, i: number): number {
  const v = t.args[i];
  if (typeof v !== "number") fail(t, `аргумент ${i + 1} должен быть числом`);
  return v;
}

function str(t: Token, i: number): string {
  const v = t.args[i];
  if (v === undefined) fail(t, `нет аргумента ${i + 1}`);
  return String(v);
}

/**
 * Собирает Building из токенов одного building.ini строго по таблице «Токены и поля».
 * Чистая функция: без fs и без локализации (names заполняет сборка).
 * Бросает Error на известном токене с неверными аргументами — сборка пропускает такой файл.
 */
export function buildBuilding(tokens: Token[], source: BuildingSource): Building {
  const raw: Record<string, (string | number)[][]> = {};
  const toRaw = (t: Token) => (raw[t.key] ??= []).push(t.args);

  let typeToken = "";
  let obsolete = false;
  let nameId: number | undefined;
  let nameRaw: string | undefined;
  let workers = 0;
  let professors: number | undefined;
  const production: Flow[] = [];
  const consumption: Flow[] = [];
  const yearFactors: NonNullable<Building["yearFactors"]> = {};
  let processMW = 0;
  const workerFactors: Building["electricity"]["workerFactors"] = { living: 1 };
  const loading: NonNullable<Building["electricity"]["loading"]> = {};
  let hasLoading = false;
  let workingNeeded: number | undefined;
  const storage: NonNullable<Building["storage"]> = [];
  const water: BuildingWater = {};
  let horseToken = false;
  let wasteProductionDisabled = false;
  let wasteDisabled = false;
  let workersWasteDisabled = false;
  const vehicleFlows: NonNullable<Building["vehicleFlows"]> = {};

  for (const t of tokens) {
    const k = t.key;

    if (k.startsWith("TYPE_") && t.args.length === 0) {
      // Первый $TYPE_* — тип здания; повторный (co_museum_pyramid: MONUMENT + ATTRACTION) — в raw.
      if (typeToken === "") typeToken = k;
      else toRaw(t);
      continue;
    }

    switch (k) {
      case "OBSOLETE":
        obsolete = true;
        continue;
      case "NAME":
        // nameId только для vanilla/DLC: моды часто несут чужой id имени.
        if (source.kind !== "workshop") nameId = num(t, 0);
        continue;
      case "NAME_STR":
        nameRaw = str(t, 0);
        continue;
      case "WORKERS_NEEDED":
        workers = num(t, 0);
        continue;
      case "PROFESORS_NEEDED":
        professors = num(t, 0);
        continue;
      case "PRODUCTION":
      case "CONSUMPTION": {
        const resource = str(t, 0);
        const perWorkerDay = num(t, 1);
        // eletric и vehicles — не потоки (см. NON_FLOW_RESOURCES), сохраняем сырыми.
        if (NON_FLOW_RESOURCES.has(resource)) {
          toRaw(t);
          // Норма vehicles нужна мусору (SPEC, «Мусор»): X = норма × $WORKERS_NEEDED.
          if (resource === "vehicles") {
            const side = k === "PRODUCTION" ? "production" : "consumption";
            vehicleFlows[side] = (vehicleFlows[side] ?? 0) + perWorkerDay;
          }
        } else (k === "PRODUCTION" ? production : consumption).push({ resource, perWorkerDay });
        continue;
      }
      case "CONSUMPTION_PER_SECOND":
        // Другие ресурсы не встречались, а поля perSecond в схеме нет — в raw.
        if (str(t, 0) === ELECTRIC) processMW += num(t, 1);
        else toRaw(t);
        continue;
      case "PRODUCTION_DECREASE_ACCORDING_YEAR":
        yearFactors.production = { p1: num(t, 0), p2: num(t, 1), min: num(t, 2) };
        continue;
      case "CONSUMPTION_INCREASE_ACCORDING_YEAR":
        yearFactors.consumption = { p1: num(t, 0), p2: num(t, 1), cap: num(t, 2) };
        continue;
      case "WORKING_VEHICLES_NEEDED":
        workingNeeded = num(t, 0);
        continue;
      case "CONSUMPTION_WATER_REQUIRED_QUALITY":
        water.requiredQuality = num(t, 0);
        continue;
      case "OUTWATER_MAX_QUALITY":
        water.outMaxQuality = num(t, 0);
        continue;
      case "PRODUCTION_SEWAGE_POLLUTION":
        water.sewagePollution = num(t, 0);
        continue;
      case "WATER_NOT_PRODUCE_SEWAGE_FROM_PRODUCTION":
        water.noSewageFromProduction = true;
        continue;
      case "WATERSEWAGE_DISABLE":
        water.disabled = true;
        continue;
      case "HORSE_WORKPLACE":
        horseToken = true;
        continue;
      case "WASTE_PRODUCTION_DISABLE":
        wasteProductionDisabled = true;
        continue;
      // B11: флаги мусора; остаются и в raw — их читает core/wasteInfra.ts.
      case "WASTE_DISABLE":
        wasteDisabled = true;
        toRaw(t);
        continue;
      case "WASTE_WORKERS_DISABLE":
        workersWasteDisabled = true;
        toRaw(t);
        continue;
    }

    if (k in WORKER_FACTORS) {
      workerFactors[WORKER_FACTORS[k as keyof typeof WORKER_FACTORS]] = num(t, 0);
      continue;
    }
    if (k in LOADING_FIELDS) {
      loading[LOADING_FIELDS[k as keyof typeof LOADING_FIELDS]] = num(t, 0);
      if (LOADING_TOKENS.has(k)) hasLoading = true;
      continue;
    }
    if (k.startsWith("STORAGE")) {
      // $STORAGE* <тип> <объём> [ресурс]. Другие формы ($STORAGE_LIVING_AUTO и т. п.) — в raw.
      const [kind, capacity, resource] = t.args;
      if (typeof kind === "string" && typeof capacity === "number") {
        storage.push(resource === undefined ? { kind, capacity } : { kind, capacity, resource: String(resource) });
      } else {
        toRaw(t);
      }
      continue;
    }
    // $POLLUTION_* (вне v1) и всё неизвестное.
    toRaw(t);
  }

  // Ключи в порядке интерфейса Building (SPEC), необязательные — только если есть.
  const id = buildingId(source);
  // Гужевое: $HORSE_WORKPLACE или префикс h_ (у модов только токен). Конфиг include/exclude — в сборке данных (core/horse.ts).
  const horse = horseToken || horseByPrefix({ id, source });
  return {
    id,
    source,
    kind: kindOf(typeToken),
    typeToken,
    obsolete,
    ...(nameId !== undefined && { nameId }),
    ...(nameRaw !== undefined && { nameRaw }),
    names: {},
    workers,
    ...(professors !== undefined && { professors }),
    production,
    consumption,
    ...((yearFactors.production || yearFactors.consumption) && {
      yearFactors: {
        ...(yearFactors.production && { production: yearFactors.production }),
        ...(yearFactors.consumption && { consumption: yearFactors.consumption }),
      },
    }),
    electricity: {
      processMW,
      workerFactors: {
        living: workerFactors.living,
        ...(workerFactors.lighting !== undefined && { lighting: workerFactors.lighting }),
        ...(workerFactors.heating !== undefined && { heating: workerFactors.heating }),
        ...(workerFactors.withoutWorking !== undefined && { withoutWorking: workerFactors.withoutWorking }),
        ...(workerFactors.withoutLighting !== undefined && { withoutLighting: workerFactors.withoutLighting }),
      },
      ...(Object.keys(loading).length > 0 && { loading: orderLoading(loading) }),
      totalAccuracy: hasLoading ? "estimate" : "exact",
    },
    ...(horse && { horse: true as const }),
    ...(workingNeeded !== undefined && { vehicles: { workingNeeded } }),
    ...(storage.length > 0 && { storage }),
    ...(wasteProductionDisabled && { wasteProductionDisabled: true as const }),
    ...(wasteDisabled && { wasteDisabled: true as const }),
    ...(workersWasteDisabled && { workersWasteDisabled: true as const }),
    ...(Object.keys(vehicleFlows).length > 0 && {
      vehicleFlows: {
        ...(vehicleFlows.consumption !== undefined && { consumption: vehicleFlows.consumption }),
        ...(vehicleFlows.production !== undefined && { production: vehicleFlows.production }),
      },
    }),
    ...(Object.keys(water).length > 0 && { water: orderWater(water) }),
    ...(Object.keys(raw).length > 0 && { raw }),
  };
}

const WATER_ORDER: (keyof BuildingWater)[] = ["requiredQuality", "outMaxQuality", "sewagePollution", "noSewageFromProduction", "disabled"];

function orderWater(w: BuildingWater): BuildingWater {
  const out: Record<string, unknown> = {};
  for (const k of WATER_ORDER) if (w[k] !== undefined) out[k] = w[k];
  return out as BuildingWater;
}

type Loading = NonNullable<Building["electricity"]["loading"]>;
const LOADING_ORDER: (keyof Loading)[] = ["loadingFixedMW", "unloadingFixedMW", "loadingFactor", "unloadingFactor", "maxWagons"];

function orderLoading(l: Loading): Loading {
  const out: Loading = {};
  for (const k of LOADING_ORDER) if (l[k] !== undefined) out[k] = l[k];
  return out;
}
