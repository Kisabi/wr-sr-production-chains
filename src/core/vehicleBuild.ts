// Чистый разбор техники из разобранных script.ini и сборка записей vehicles.json (SPEC → «Техника: данные и сборка»).
// Без fs и sharp: ввод-вывод остаётся в scripts/build-vehicles.ts; этот модуль работает и в браузере.
import type { Token } from "./parseIni";
import type { LineKind } from "./types";
import { sizeOfUnits, type Bbox, type ModelSize } from "./bbox";
import { resolveGroup, yearUncertain, type CostModel, type CostUnit, type Traction } from "./vehicleCost";

export type VehicleSrc = "vanilla" | "cwc" | "dlc3" | "dlc5" | "workshop";
export type { Traction };
export type UnitRole = "head" | "set" | "rev";
export type VehicleStatus = "ok" | "unverified";

/**
 * Коды причин status = "unverified" (тексты — в i18n, вместе с интерфейсом).
 * noFormula — у группы нет формулы; groupHypothesis — формулы группы пока гипотеза; yearThreshold — у модели есть единица с годом внутри
 * интервала, в котором порог года (пластик, электроника; M-36) подтверждён только интервалом (или правило года не подтверждено);
 * steamTender / noWeight — у единицы нет массы и подстановки (M-07) нет или она не подтверждена; metroComma — масса строкой «32,5»,
 * а чтение как atof (M-38) выключено или не подтверждено; wagonPower — у состава есть единицы RAIL_VAGON с P, а правило HP не подтверждено;
 * fabricShip — ткань пассажирских судов не подтверждена; traction — вид тяги не определён (M-12); unresolvedUnit — часть состава не найдена.
 */
export const REASON_CODES = ["noFormula", "groupHypothesis", "yearThreshold", "steamTender", "noWeight", "metroComma", "wagonPower", "fabricShip", "traction", "unresolvedUnit"] as const;
export type ReasonCode = (typeof REASON_CODES)[number];

/**
 * Группы фильтра игры «Фильтр по типам» (pl «Filtruj wg rodzaju», .btf № 1928) — поле cats модели и список «Вид» окна выбора
 * (правки 2.2.0, итерация 6; SPEC «Группы техники»). Названия — строки .btf (scripts/config/vehicle-cats.json → nameId), правила —
 * catsOf. Порядок списка — приоритет: первая группа модели показывается в шапке карточки. Модель может быть в нескольких группах.
 */
export const VEHICLE_CATS = [
  // Дорожная: признак модели и навыки $SKILL_*, затем пассажиры и тип груза.
  "horse", "trolleybus", "personalCar", "ambulance", "policeCar", "prisonBus", "fireTruck",
  "harvester", "tractor", "excavator", "bulldozer", "paver", "roller", "roadCrane", "towerCrane", "woodCarrier", "snowplow", "forklift", "wasteTruck", "disassembled",
  "bus", "openHull", "dumpTruck", "coveredHull", "refrigerated", "livestock", "oilTank", "dryBulkTank", "waterTank", "sewageTank", "concreteMixer", "cryoTank", "hypergolicTank",
  "cablewayCabins", "cablewayCars",
  // Ж/д.
  "locoE", "locoD", "steam", "motorWagon", "trainset", "tram", "metro", "trackBuilder", "wagonPass", "wagonCargo",
  // Авиация, суда.
  "heli", "heliCargo", "planePass", "planeCargo",
  "shipPass", "shipCargo",
] as const;
export type VehicleCat = (typeof VEHICLE_CATS)[number];

/** Вкладка окна выбора (вид линии), в которой игра показывает группу. Канатная дорога — дорожная вкладка игры; моделей в охвате нет. */
export const CAT_LINE: Readonly<Record<VehicleCat, LineKind>> = {
  horse: "vehicle", trolleybus: "vehicle", personalCar: "vehicle", ambulance: "vehicle", policeCar: "vehicle", prisonBus: "vehicle", fireTruck: "vehicle",
  harvester: "vehicle", tractor: "vehicle", excavator: "vehicle", bulldozer: "vehicle", paver: "vehicle", roller: "vehicle", roadCrane: "vehicle",
  towerCrane: "vehicle", woodCarrier: "vehicle", snowplow: "vehicle", forklift: "vehicle", wasteTruck: "vehicle", disassembled: "vehicle",
  bus: "vehicle", openHull: "vehicle", dumpTruck: "vehicle", coveredHull: "vehicle", refrigerated: "vehicle", livestock: "vehicle", oilTank: "vehicle", dryBulkTank: "vehicle",
  waterTank: "vehicle", sewageTank: "vehicle", concreteMixer: "vehicle", cryoTank: "vehicle", hypergolicTank: "vehicle",
  cablewayCabins: "vehicle", cablewayCars: "vehicle",
  locoE: "rail", locoD: "rail", steam: "rail", motorWagon: "rail", trainset: "rail", tram: "rail", metro: "rail", trackBuilder: "rail", wagonPass: "rail", wagonCargo: "rail",
  heli: "air", heliCargo: "air", planePass: "air", planeCargo: "air",
  shipPass: "dock", shipCargo: "dock",
};

/** Навык $SKILL_* → группа. GRAVELMINING группы не даёт (у экскаваторов есть GROUNDWORKS; у бульдозера — BULLDOZER). CONSTRUCTION_CRANE — см. catsOf. */
export const SKILL_GROUPS: Readonly<Record<string, VehicleCat>> = {
  SKILL_PERSONAL: "personalCar",
  SKILL_AMBULANCE: "ambulance",
  SKILL_POLICECAR: "policeCar",
  SKILL_POLICEBUS: "prisonBus",
  SKILL_FIRETRUCK: "fireTruck",
  SKILL_HARVESTING: "harvester",
  SKILL_SEEDING: "tractor",
  SKILL_CONSTRUCTION_GROUNDWORKS: "excavator",
  SKILL_CONSTRUCTION_BULLDOZER: "bulldozer",
  SKILL_CONSTRUCTION_ASPHALT_LAYING: "paver",
  SKILL_CONSTRUCTION_ROLLING: "roller",
  SKILL_WOODCARRING: "woodCarrier",
  SKILL_SNOWPLOW: "snowplow",
  SKILL_FORKLIFT: "forklift",
  SKILL_WASTE_CONTAINER_BIG: "wasteTruck",
  SKILL_WASTE_CONTAINER_SMALL: "wasteTruck",
};

/**
 * $RESOURCE_TRANSPORT_TYPE дорожной модели → группа. GRAVEL (самосвалы) — «Wywrotka» / «Самосвал» (№ 1782; S-100 (а) закрыт
 * дополнением итерации 6). GENERAL группы не даёт (погрузчики — по навыку). PASSANGER — «Автобус», если нет навыков и это не троллейбус.
 */
export const TRANSPORT_GROUPS: Readonly<Record<string, VehicleCat>> = {
  OPEN: "openHull",
  GRAVEL: "dumpTruck",
  COVERED: "coveredHull",
  COOLER: "refrigerated",
  LIVESTOCK: "livestock",
  OIL: "oilTank",
  CEMENT: "dryBulkTank",
  WATER: "waterTank",
  SEWAGE: "sewageTank",
  CONCRETE: "concreteMixer",
  CRYO: "cryoTank",
  HYPERGOLIC: "hypergolicTank",
  WASTE: "wasteTruck",
};

/** Известные навыки по умолчанию (без конфига навыков): дающие группу и CONSTRUCTION_CRANE. */
const DEFAULT_SKILLS: Readonly<Record<string, unknown>> = { ...SKILL_GROUPS, SKILL_CONSTRUCTION_CRANE: true };

const RAIL_GROUPS: Readonly<Record<string, VehicleCat>> = {
  railE: "locoE",
  railD: "locoD",
  steam: "steam",
  motorvagon: "motorWagon",
  trainset: "trainset",
  tram: "tram",
  metro: "metro",
  track: "trackBuilder",
};

/**
 * Группы фильтра игры для модели (SPEC «Группы техники»). Каждое правило проверяется отдельно, модель получает все совпавшие группы
 * (порядок — VEHICLE_CATS). Ж/д — одна группа по группе формул (она уже по $TRAINGROUP_* и тяге); вагон — по PASSANGER;
 * авиация — по $TYPE и PASSANGER; суда — по группе формул. Дорожная: $HORSE, троллейбус (частица train_eletric), навыки $SKILL_*,
 * автокран / башенный кран (CONSTRUCTION_CRANE с $PARTICLE_MOVEMENT / без), $TRAINBOX, «Автобус» (PASSANGER без навыков, не троллейбус),
 * тип груза. Пустой список — модель ни в одной группе (видна только в «Все»).
 */
export function catsOf(tokens: readonly Token[], type: string, group: string, transport: string | undefined): VehicleCat[] {
  const pass = transport === "PASSANGER";
  const out = new Set<VehicleCat>();
  if (group === "railWagon") out.add(pass ? "wagonPass" : "wagonCargo");
  else if (RAIL_GROUPS[group]) {
    out.add(RAIL_GROUPS[group]!);
    // «Parowóz» показывает и паровую автомотрису, и паровые путевые машины: любая модель с $TRAINGROUP_LOCOMOTIVE_STEAM (замер 2026-12-12, S-101).
    if (type === "RAIL_LOCOMOTIVE" && tokens.some((t) => t.key === "TRAINGROUP_LOCOMOTIVE_STEAM")) out.add("steam");
  }
  else if (group === "shipPassenger") out.add("shipPass");
  else if (group === "ship") out.add("shipCargo");
  else if (type === "HELICOPTER") out.add(pass ? "heli" : "heliCargo");
  else if (type === "AIRPLANE") out.add(pass ? "planePass" : "planeCargo");
  else if (type === "ROAD") {
    const horse = group === "horse" || tokens.some((t) => t.key === "HORSE");
    const trolley = tokens.some((t) => (t.key === "PARTICLE_MOVEMENT" || t.key === "PARTICLE_MOVEMENT_JOINT") && String(t.args[0] ?? "").toLowerCase().includes("train_eletric"));
    const skills = tokens.filter((t) => t.key.startsWith("SKILL_")).map((t) => t.key);
    if (horse) out.add("horse");
    if (trolley) out.add("trolleybus");
    for (const s of skills) {
      if (SKILL_GROUPS[s]) out.add(SKILL_GROUPS[s]!);
      // Автокран и башенный кран — один навык; у башенных кранов нет $PARTICLE_MOVEMENT (выхлопа), у автокранов есть (S-100).
      if (s === "SKILL_CONSTRUCTION_CRANE") out.add(horse || tokens.some((t) => t.key === "PARTICLE_MOVEMENT") ? "roadCrane" : "towerCrane");
    }
    // Дорожные модели ж/д путевой техники (кран «Веймар», ЛТК, АГМу, МУВ-69) — «Rozłożony zestaw» / “Disassembled” (замер 2026-12-12, S-100).
    if (tokens.some((t) => t.key === "TRAINBOX")) out.add("disassembled");
    if (pass && skills.length === 0 && !trolley) out.add("bus");
    if (transport && TRANSPORT_GROUPS[transport]) out.add(TRANSPORT_GROUPS[transport]!);
  }
  return VEHICLE_CATS.filter((c) => out.has(c));
}

export interface VehicleUnit extends CostUnit {
  role: UnitRole;
}

export interface VehicleRecord {
  /** источник:папка (в нижнем регистре), как у зданий. */
  id: string;
  src: VehicleSrc;
  /** $TYPE без префикса VEHICLETYPE_. */
  type: string;
  /** Группа формул (ключ costModel.groups). */
  group: string;
  /** $TRAINGROUP_* (в нижнем регистре, через «+»), если есть. */
  tg?: string;
  /** $RESOURCE_TRANSPORT_TYPE без префикса (PASSANGER, OPEN, …). */
  transport?: string;
  /** Группы фильтра игры «Фильтр по типам» (catsOf): все совпавшие, в порядке VEHICLE_CATS; пусто — ни одной. */
  cats: VehicleCat[];
  /** $AVAILABLE головы: [от, до]; до = null — «всегда»; нет токена — null. */
  years: [number, number | null] | null;
  /** Вид тяги по звуку / частице (только ж/д локомотивы); null — не определён. */
  traction: Traction | null;
  /** $MOVEMENT_SPEED головы (км/ч, единица не проверена: SPEC, журнал 2026-12-11); токена нет или 0 — поля нет. Сортировка окна выбора (итерация 7, п. 2). */
  speed?: number;
  /** $RESOURCE_ALLOW_ONLY: ресурсы, которые модель везёт только (лесовоз — wood), в нижнем регистре. Нет поля — любые ресурсы своего типа груза. */
  only?: string[];
  /** Контейнерный носитель: судно / вагон с вместимостью без $RESOURCE_TRANSPORT_TYPE (контейнерное судно, платформа): груз — контейнеры, без разбивки по ресурсам. */
  container?: true;
  /**
   * Размеры из bbox.bin, м (целые, как в игре): l — длина (сумма по единицам состава), w — ширина (у самолёта — размах), h — высота над
   * ватерлинией (у судов). w — только у самолётов и судов, h — только у судов. Нет bbox.bin у головы или части состава — нет поля (строка в отчёте).
   */
  size?: ModelSize;
  /** Валюта покупки: $COST_RUB (rub) или $COST_USD (usd) головы. Нет поля — токена нет или заданы оба (строка в отчёте). Сама цена не берётся. */
  currency?: "rub" | "usd";
  /** Реактивный самолёт ($PARTICLE_JETPOINT у головы, без винтов $PROPELER_STATIC): на карточке игры мощность в кН = ⌊P / 100⌋. Нет поля — не реактивный (Ан-22 — винтовой, кВт; замер 2026-12-12). */
  jet?: true;
  /** $TAKEOFF_DISTANCE головы — разбег самолёта, м («Take-off distance» карточки игры). Нет токена — нет поля. */
  takeoff?: number;
  /** Есть $CARGOVEHICLE_VISUALIZATION* (кроме типа LIVESTOCK, где он значит лошадей): карточка игры — «Możliwość załadunku maszyny o wadze» = вместимость. */
  loadVehicles?: true;
  /** Навыки головы $SKILL_* в порядке файла: токен (без «$») и аргументы как есть. Нет навыков — нет поля. */
  skills?: VehicleSkill[];
  units: VehicleUnit[];
  names: { en?: string; ru?: string };
  /** $NAME_STR — текст прямо в ini, без перевода. */
  nameRaw?: string;
  icon?: string;
  status: VehicleStatus;
  reasons?: ReasonCode[];
}

/** Навык модели: «$SKILL_SEEDING 28» → { token: "SKILL_SEEDING", args: [28] }. */
export interface VehicleSkill {
  token: string;
  args: (number | string)[];
}

/** Запись scripts/config/vehicle-skills.json: id строки локализации (.btf) и номер аргумента-значения («Скорость/уровень»). */
export interface SkillConfig {
  nameId?: number;
  valueArg: number | null;
  /** Игра навык в «Особенностях» не показывает (личный автомобиль, погрузчик, земляные работы): чип в карточке не рисуется. */
  hidden?: true;
}

/** Навык в каталоге vehicles.json → skills: название из локализации игры (нет — интерфейс берёт свой ключ i18n), аргумент-значение. */
export interface SkillCatalogEntry {
  names?: { en?: string; ru?: string };
  /** Номер аргумента, который показывается числом; null — только название. */
  valueArg: number | null;
  /** Чип в карточке не рисуется (игра навык не показывает). */
  hidden?: true;
}

export interface VehicleIniFile {
  src: VehicleSrc;
  /** ITEM_ID Workshop-пакета; обязателен для src: "workshop" и нужен ссылкам $TRAINSET вида <ITEM_ID>/<папка>. */
  workshopId?: string;
  /** Папка модели (регистр как в игре). */
  folder: string;
  /** Путь к script.ini относительно папки игры — только для отчёта и поиска иконки. */
  path: string;
  tokens: Token[];
  /** Габариты из bbox.bin рядом с script.ini (parseBbox); файла нет — не задано. */
  bbox?: Bbox;
}

export interface Locale {
  en: ReadonlyMap<number, string>;
  ru: ReadonlyMap<number, string>;
  pl: ReadonlyMap<number, string>;
}

export interface VehicleBuildOptions {
  costModel: CostModel;
  locale: Locale;
  /** Токены, которые сборка сознательно не читает (scripts/config/vehicle-ignored-tokens.json). */
  ignoredTokens: ReadonlySet<string>;
  /**
   * Известные навыки (scripts/config/vehicle-skills.json). Навык вне списка всё равно пишется у модели, но в отчёте — неизвестный токен.
   * Нет опции — известны навыки SKILL_GROUPS и CONSTRUCTION_CRANE.
   */
  skills?: Readonly<Record<string, SkillConfig>>;
}

export type ExcludeReason = "purchaseExclude" | "rocket" | "cabinContainer" | "noType";

export interface VehicleBuildReport {
  /** Всего script.ini на входе. */
  total: number;
  excluded: Record<ExcludeReason, number>;
  /** Неизвестные токены: ключ → число файлов и пример. */
  unknownTokens: { key: string; files: number; example: string }[];
  /** Ссылки $TRAINSET* на папки, которых нет. */
  unresolved: { model: string; ref: string }[];
  /** Тяга по звуку и по частице не совпала (id, звук, частица). */
  tractionConflicts: { id: string; sound: Traction; particle: Traction }[];
  /** Польские названия для сверки с карточками автора: id → pl (в vehicles.json не попадают). */
  plNames: Map<string, string>;
  /** Модели без размеров: у головы или части состава нет bbox.bin (id модели, папки без файла). */
  noBbox: { model: string; folders: string[] }[];
  /** Модели без однозначной валюты: нет $COST_RUB / $COST_USD или заданы оба (id). */
  noCurrency: string[];
  /** Модели без названия: нет ни en, ни ru, ни $NAME_STR. */
  noName: string[];
  /** Модели, у которых вместо P стоит не число (id). */
  badPower: string[];
}

export interface VehicleBuildResult {
  vehicles: VehicleRecord[];
  report: VehicleBuildReport;
}

/** Читаемые сборкой токены (остальные — в vehicle-ignored-tokens.json или неизвестные). */
const USED_TOKENS = new Set([
  "TYPE",
  "NAME",
  "NAME_STR",
  "AVAILABLE",
  "MOVEMENT_POWER_KW",
  "MOVEMENT_EMPTY_WEIGHT",
  "MOVEMENT_SPEED",
  "RESOURCE_CAPACITY",
  "RESOURCE_TRANSPORT_TYPE",
  "TRAINSET",
  "TRAINSET_REVERSE",
  "PURCHASE_EXCLUDE",
  "SOUND_PARAMS",
  "PARTICLE_MOVEMENT",
  "PARTICLE_JETPOINT",
  "HORSE",
  "TRAINBOX",
  "RESOURCE_ALLOW_ONLY",
  "PROPELER_STATIC",
  "TAKEOFF_DISTANCE",
  "CARGOVEHICLE_VISUALIZATION",
  "CARGOVEHICLE_VISUALIZATION_JOINT",
]);
const isKnownVehicleToken = (key: string, ignored: ReadonlySet<string>, skills: Readonly<Record<string, unknown>>) =>
  USED_TOKENS.has(key) || key in skills || key.startsWith("TRAINGROUP_") || key.startsWith("ROCKET_") || key.startsWith("SPACE_") || ignored.has(key);

/** $AVAILABLE to ≥ этого года — «всегда». */
const AVAILABLE_FOREVER = 3000;

const first = (tokens: readonly Token[], key: string) => tokens.find((t) => t.key === key);
const has = (tokens: readonly Token[], key: string) => tokens.some((t) => t.key === key);

/** Тип без префикса VEHICLETYPE_; нет токена → undefined. */
function typeOf(tokens: readonly Token[]): string | undefined {
  const t = first(tokens, "TYPE")?.args[0];
  return typeof t === "string" ? t.replace(/^VEHICLETYPE_/i, "").toUpperCase() : undefined;
}

/** Все навыки $SKILL_* головы в порядке файла; повтор токена — одна запись (первая). */
export function skillsOf(tokens: readonly Token[]): VehicleSkill[] {
  const out: VehicleSkill[] = [];
  for (const t of tokens) if (t.key.startsWith("SKILL_") && !out.some((x) => x.token === t.key)) out.push({ token: t.key, args: [...t.args] });
  return out;
}

/**
 * Каталог навыков vehicles.json → skills: каждый навык, встреченный у моделей. Название — строки nameId из локализации игры (en, ru);
 * nameId нет или строки нет — без names (интерфейс берёт ключ i18n skill_<токен без SKILL_>). Навыка нет в конфиге — valueArg null.
 * models — число моделей с навыком и источник названия (для отчёта сборки).
 */
export function buildSkillCatalog(vehicles: readonly Pick<VehicleRecord, "skills">[], config: Readonly<Record<string, SkillConfig>>, locale: Locale) {
  const count = new Map<string, number>();
  for (const v of vehicles) for (const sk of v.skills ?? []) count.set(sk.token, (count.get(sk.token) ?? 0) + 1);
  const catalog: Record<string, SkillCatalogEntry> = {};
  const report: { token: string; models: number; source: "btf" | "i18n" | "unknown"; nameId?: number }[] = [];
  for (const token of [...count.keys()].sort()) {
    const c = config[token];
    const names: { en?: string; ru?: string } = {};
    if (c?.nameId !== undefined) {
      const en = locale.en.get(c.nameId)?.trim();
      const ru = locale.ru.get(c.nameId)?.trim();
      if (en) names.en = en;
      if (ru) names.ru = ru;
    }
    const fromBtf = names.en !== undefined || names.ru !== undefined;
    catalog[token] = { ...(fromBtf && { names }), valueArg: c?.valueArg ?? null, ...(c?.hidden && { hidden: true as const }) };
    report.push({ token, models: count.get(token)!, source: !c ? "unknown" : fromBtf ? "btf" : "i18n", ...(c?.nameId !== undefined && { nameId: c.nameId }) });
  }
  return { catalog, report };
}

/** Группа в каталоге vehicles.json → cats: названия из локализации игры (en, ru) и вкладка окна выбора. */
export interface CatCatalogEntry {
  names: { en?: string; ru?: string };
  tab: LineKind;
}

/**
 * Каталог групп vehicles.json → cats: все группы VEHICLE_CATS в порядке приоритета (пустые тоже — интерфейс их не показывает).
 * Название — строка nameId конфига (scripts/config/vehicle-cats.json) из .btf. errors — группа без номера, номер без группы,
 * строки нет ни на одном языке (для отчёта сборки; сборка не падает).
 */
export function buildCatCatalog(config: Readonly<Record<string, number>>, locale: Locale) {
  const catalog: Record<string, CatCatalogEntry> = {};
  const errors: string[] = [];
  for (const id of VEHICLE_CATS) {
    const nameId = config[id];
    const names: { en?: string; ru?: string } = {};
    if (nameId === undefined) errors.push(`${id}: нет номера строки`);
    else {
      const en = locale.en.get(nameId)?.trim();
      const ru = locale.ru.get(nameId)?.trim();
      if (en) names.en = en;
      if (ru) names.ru = ru;
      if (!en && !ru) errors.push(`${id}: строки ${nameId} нет в .btf`);
    }
    catalog[id] = { names, tab: CAT_LINE[id] };
  }
  for (const id of Object.keys(config)) if (!(VEHICLE_CATS as readonly string[]).includes(id)) errors.push(`${id}: такой группы нет в VEHICLE_CATS`);
  return { catalog, errors };
}

const tgOf =(tokens: readonly Token[]): string[] => tokens.filter((t) => t.key.startsWith("TRAINGROUP_")).map((t) => t.key.slice("TRAINGROUP_".length).toLowerCase());

const transportOf = (tokens: readonly Token[]): string | undefined => {
  const t = first(tokens, "RESOURCE_TRANSPORT_TYPE")?.args[0];
  return typeof t === "string" ? t.replace(/^RESOURCE_TRANSPORT_/i, "").toUpperCase() : undefined;
};

/** Вид тяги по именам файлов звука и по частице движения. */
function tractionBySound(tokens: readonly Token[]): Traction | null {
  for (const t of tokens.filter((x) => x.key === "SOUND_PARAMS")) {
    const s = String(t.args[0] ?? "").toLowerCase();
    if (s.includes("train_electro")) return "E";
    if (s.includes("train_diesel")) return "D";
    if (s.includes("train_steamengine") || s.includes("train2_steam")) return "S";
  }
  return null;
}
function tractionByParticle(tokens: readonly Token[]): Traction | null {
  const s = String(first(tokens, "PARTICLE_MOVEMENT")?.args[0] ?? "").toLowerCase();
  if (s.includes("train_eletric")) return "E";
  if (s.includes("trainsteam")) return "S";
  if (s.includes("train_medium") || s.includes("train_small") || s.includes("vehicle_medium")) return "D";
  return null;
}

/** Единица по токенам одного script.ini (одиночная модель, часть состава, голова). */
export function unitOf(tokens: readonly Token[], role: UnitRole): VehicleUnit {
  const p = first(tokens, "MOVEMENT_POWER_KW")?.args[0];
  const w = first(tokens, "MOVEMENT_EMPTY_WEIGHT")?.args[0];
  const c = first(tokens, "RESOURCE_CAPACITY")?.args[0];
  const from = first(tokens, "AVAILABLE")?.args[0];
  return {
    role,
    P: typeof p === "number" ? p : 0,
    W: w === undefined ? null : w,
    C: typeof c === "number" ? c : 0,
    from: typeof from === "number" ? from : null,
    pass: transportOf(tokens) === "PASSANGER",
    ...(typeOf(tokens) === "RAIL_VAGON" && { wagon: true }),
  };
}

/** Группа формул (ключ costModel.groups). */
export function groupOf(type: string, tg: readonly string[], traction: Traction | null, transport: string | undefined, horse: boolean): string {
  if (horse) return "horse";
  if (type === "ROAD") return "road";
  if (type === "SHIP") return transport === "PASSANGER" ? "shipPassenger" : "ship";
  if (type === "AIRPLANE" || type === "HELICOPTER") return "air";
  const has = (g: string) => tg.includes(g);
  if (has("metro")) return "metro";
  if (has("tram")) return "tram";
  if (has("motorvagon")) return "motorvagon";
  if (has("trackbuilder") || has("trackbuilder_steam")) return "track";
  if (has("trainset")) return "trainset";
  if (type === "RAIL_VAGON") return "railWagon";
  if (traction === "S" || has("locomotive_steam")) return "steam";
  if (traction === "E") return "railE";
  if (traction === "D") return "railD";
  return "railUnknown";
}

/**
 * Причины «не проверено»; пустой список + подтверждённые формулы группы = ok.
 * traction нужен группам, чьи формулы зависят от вида тяги (составы, моторвагоны, путевая техника).
 */
export function reasonsOf(group: string, units: readonly VehicleUnit[], unresolved: boolean, model: CostModel, traction: Traction | null = null): ReasonCode[] {
  const reasons: ReasonCode[] = [];
  const g = resolveGroup(model, group, traction);
  if (group === "railUnknown" || (!g && model.groups[group]?.likeByTraction)) reasons.push("traction");
  else if (!g) reasons.push("noFormula");
  else if (g.status !== "confirmed") reasons.push(group === "shipPassenger" ? "fabricShip" : "groupHypothesis");
  const strings = units.some((u) => typeof u.W === "string");
  if (strings && !(model.weightAtof.enabled && model.weightAtof.status === "confirmed")) reasons.push("metroComma");
  const noWeight = units.some((u) => u.W === null) && !(model.defaultUnitWeight.value !== null && model.defaultUnitWeight.status === "confirmed");
  if (noWeight) reasons.push(group === "steam" && units.some((u) => u.W === null && u.role !== "head") ? "steamTender" : "noWeight");
  if (model.wagonPower.status !== "confirmed" && units.some((u) => u.wagon && u.P > 0)) reasons.push("wagonPower");
  if (unresolved) reasons.push("unresolvedUnit");
  // M-36: правило года подтверждено не для всей группы — единица с годом внутри интервала порога под вопросом.
  if (g && (model.yearRule.status !== "confirmed" || yearUncertain(units, group, model, traction))) reasons.push("yearThreshold");
  return reasons;
}

/** Ключ модели: источник + имя в нижнем регистре; Workshop включает ITEM_ID пакета. */
const key = (src: VehicleSrc, folder: string, workshopId?: string) =>
  src === "workshop" ? `workshop:${workshopId ?? ""}/${folder.toLowerCase()}` : `${src}:${folder.toLowerCase()}`;

const fileKey = (file: VehicleIniFile) => key(file.src, file.folder, file.workshopId);

/**
 * Ссылка $TRAINSET*: DLC3_ / CWC_ / DLC5_ указывает на другой источник; vanilla — на свой источник, затем vanilla.
 * Workshop-ссылка <ITEM_ID>/<папка> указывает на часть в том же пакете; внешний ITEM_ID не разрешаем.
 */
function resolveRef(ref: string, from: VehicleIniFile, index: ReadonlyMap<string, VehicleIniFile>): VehicleIniFile | undefined {
  if (from.src === "workshop") {
    const m = /^(\d+)[/\\](.+)$/.exec(ref);
    const folder = m ? m[2]! : ref;
    if (m && m[1] !== from.workshopId) return undefined;
    return index.get(key("workshop", folder, from.workshopId));
  }
  const m = /^(dlc3|cwc|dlc5)_(.+)$/i.exec(ref);
  if (m) return index.get(key(m[1]!.toLowerCase() as VehicleSrc, m[2]!));
  return index.get(key(from.src, ref)) ?? index.get(key("vanilla", ref));
}

/**
 * Записи техники из всех script.ini. Охват: vanilla, cwc, dlc3, dlc5; без $PURCHASE_EXCLUDE (части составов), ракет
 * ($ROCKET_* / $SPACE_*), кабин и контейнеров. Workshop-пакет передаётся целиком с workshopId; ссылки его составов разрешаются внутри пакета.
 * Составы — одна запись с единицами; модели отсортированы по id.
 */
export function buildVehicles(files: readonly VehicleIniFile[], opts: VehicleBuildOptions): VehicleBuildResult {
  const index = new Map<string, VehicleIniFile>();
  for (const f of files) index.set(fileKey(f), f);

  const report: VehicleBuildReport = {
    total: files.length,
    excluded: { purchaseExclude: 0, rocket: 0, cabinContainer: 0, noType: 0 },
    unknownTokens: [],
    unresolved: [],
    tractionConflicts: [],
    plNames: new Map(),
    noName: [],
    noCurrency: [],
    noBbox: [],
    badPower: [],
  };
  const unknown = new Map<string, { files: number; example: string }>();
  const vehicles: VehicleRecord[] = [];

  for (const f of files) {
    const { tokens } = f;
    const seen = new Set<string>();
    for (const t of tokens) {
      if (isKnownVehicleToken(t.key, opts.ignoredTokens, opts.skills ?? DEFAULT_SKILLS) || seen.has(t.key)) continue;
      seen.add(t.key);
      const u = unknown.get(t.key) ?? { files: 0, example: f.path };
      u.files++;
      unknown.set(t.key, u);
    }

    const type = typeOf(tokens);
    if (!type) {
      report.excluded.noType++;
      continue;
    }
    if (type === "CABIN" || type === "CONTAINER") report.excluded.cabinContainer++;
    else if (tokens.some((t) => t.key.startsWith("ROCKET_") || t.key.startsWith("SPACE_"))) report.excluded.rocket++;
    else if (has(tokens, "PURCHASE_EXCLUDE")) report.excluded.purchaseExclude++;
    else {
      const id = fileKey(f);
      const tg = tgOf(tokens);
      const transport = transportOf(tokens);
      const sound = type === "RAIL_LOCOMOTIVE" ? tractionBySound(tokens) : null;
      const particle = type === "RAIL_LOCOMOTIVE" ? tractionByParticle(tokens) : null;
      if (sound && particle && sound !== particle) report.tractionConflicts.push({ id, sound, particle });
      let traction = sound ?? particle;

      const units: VehicleUnit[] = [unitOf(tokens, "head")];
      const boxFiles: VehicleIniFile[] = [f];
      let unresolved = false;
      for (const t of tokens) {
        if (t.key !== "TRAINSET" && t.key !== "TRAINSET_REVERSE") continue;
        const ref = String(t.args[0] ?? "");
        const part = resolveRef(ref, f, index);
        if (part) {
          units.push(unitOf(part.tokens, t.key === "TRAINSET" ? "set" : "rev"));
          boxFiles.push(part);
        } else {
          unresolved = true;
          report.unresolved.push({ model: id, ref });
          units.push({ role: t.key === "TRAINSET" ? "set" : "rev", P: 0, W: null, C: 0, from: null, pass: false });
        }
      }
      // Вид тяги состава: голова не говорит (ER1) — по первой локомотивной единице; путевая техника на паровозе без звука (9P) — по $TRAINGROUP_LOCOMOTIVE_STEAM.
      if (type === "RAIL_LOCOMOTIVE" && !traction) {
        for (const t of tokens) {
          if (t.key !== "TRAINSET" && t.key !== "TRAINSET_REVERSE") continue;
          const part = resolveRef(String(t.args[0] ?? ""), f, index);
          if (part && typeOf(part.tokens) === "RAIL_LOCOMOTIVE") traction = tractionBySound(part.tokens) ?? tractionByParticle(part.tokens);
          if (traction) break;
        }
      }
      if (type === "RAIL_LOCOMOTIVE" && !traction && (tg.includes("locomotive_steam") || tg.includes("trackbuilder_steam"))) traction = "S";
      if (typeof first(tokens, "MOVEMENT_POWER_KW")?.args[0] !== "number" && has(tokens, "MOVEMENT_POWER_KW")) report.badPower.push(id);

      const group = groupOf(type, tg, traction, transport, has(tokens, "HORSE"));
      const reasons = reasonsOf(group, units, unresolved, opts.costModel, traction);
      const status: VehicleStatus = reasons.length === 0 && resolveGroup(opts.costModel, group, traction)?.status === "confirmed" ? "ok" : "unverified";

      // Размеры: bbox.bin нужен у всех единиц состава, иначе длина была бы неполной — тогда поля нет.
      const noBox = [...new Set(boxFiles.filter((b) => !b.bbox).map((b) => b.folder))];
      if (noBox.length > 0 || unresolved) report.noBbox.push({ model: id, folders: noBox.length > 0 ? noBox : ["(часть состава не найдена)"] });
      const size = noBox.length === 0 && !unresolved ? sizeOfUnits(boxFiles.map((b) => b.bbox!), { w: type === "AIRPLANE" || type === "SHIP", h: type === "SHIP" }) : null;

      const priced = (k: string) => { const a = first(tokens, k)?.args[0]; return typeof a === "number" && a > 0; };
      const currency = priced("COST_RUB") !== priced("COST_USD") ? (priced("COST_RUB") ? ("rub" as const) : ("usd" as const)) : undefined;
      if (!currency) report.noCurrency.push(id);

      const speedArg = first(tokens, "MOVEMENT_SPEED")?.args[0];
      const speed = typeof speedArg === "number" && speedArg > 0 ? speedArg : undefined;
      const takeoffArg = type === "AIRPLANE" ? first(tokens, "TAKEOFF_DISTANCE")?.args[0] : undefined;
      const skills = skillsOf(tokens);
      const only = tokens.filter((t) => t.key === "RESOURCE_ALLOW_ONLY").flatMap((t) => t.args.filter((a): a is string => typeof a === "string").map((a) => a.toLowerCase()));
      const nameId = first(tokens, "NAME")?.args[0];
      const names: VehicleRecord["names"] = {};
      if (typeof nameId === "number") {
        const en = opts.locale.en.get(nameId)?.trim();
        const ru = opts.locale.ru.get(nameId)?.trim();
        const pl = opts.locale.pl.get(nameId)?.trim();
        if (en) names.en = en;
        if (ru) names.ru = ru;
        if (pl) report.plNames.set(id, pl);
      }
      const nameRaw = String(first(tokens, "NAME_STR")?.args[0] ?? "").trim();
      if (!names.en && !names.ru && !nameRaw) report.noName.push(id);

      const [from, to] = first(tokens, "AVAILABLE")?.args ?? [];
      const years: VehicleRecord["years"] = typeof from === "number" ? [from, typeof to === "number" && to < AVAILABLE_FOREVER ? to : null] : null;

      vehicles.push({
        id,
        src: f.src,
        type,
        group,
        ...(tg.length > 0 && { tg: tg.join("+") }),
        ...(transport && { transport }),
        cats: catsOf(tokens, type, group, transport),
        years,
        traction,
        ...(speed !== undefined && { speed }),
        ...(size && { size }),
        ...(currency && { currency }),
        ...(only.length > 0 && { only }),
        ...(!transport && (group === "ship" || group === "railWagon") && units.some((u) => u.C > 0) && { container: true as const }),
        ...(has(tokens, "PARTICLE_JETPOINT") && !has(tokens, "PROPELER_STATIC") && { jet: true as const }),
        ...(typeof takeoffArg === "number" && takeoffArg > 0 && { takeoff: takeoffArg }),
        ...((has(tokens, "CARGOVEHICLE_VISUALIZATION") || has(tokens, "CARGOVEHICLE_VISUALIZATION_JOINT")) && transport !== "LIVESTOCK" && { loadVehicles: true as const }),
        ...(skills.length > 0 && { skills }),
        units,
        names,
        ...(nameRaw && { nameRaw }),
        status,
        ...(reasons.length > 0 && { reasons }),
      });
    }
  }

  vehicles.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  report.unknownTokens = [...unknown].map(([k, v]) => ({ key: k, ...v })).sort((a, b) => b.files - a.files || (a.key < b.key ? -1 : 1));
  return { vehicles, report };
}

