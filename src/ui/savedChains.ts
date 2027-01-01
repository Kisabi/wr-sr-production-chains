// Сохранённые цепочки (v2, этап 2): снимок состояния цепочки, список в localStorage, экспорт и импорт .json.
// Чистые функции, без DOM; исключение — readSavedChains / writeSavedChains (обёртки над localStorage).
// Внутри снимка — те же формы и единицы, что в хранилище (строки полей, проценты): разбор идёт существующими
// parseChain / parseSaved / parseSavedDeposits, второго парсера нет.
import { readFixedStock, type FixedStock } from "./fixedStock";
import { isLineResource, producersOf, resolveVehicleTargets, type GameData, type VehicleCatalog } from "../core";
import { dicts, fill, type Lang } from "../i18n";
import { choiceStatus, isPendingVehicleModel, requiredMods } from "./mods/pending";
import { checkUtilityOptions, DEFAULT_UTILITY_OPTIONS, parseUtilityOptions, type UtilityOptions } from "./utilityOptions";
import { checkWasteOptions, DEFAULT_WASTE_OPTIONS, parseWasteOptions, type WasteOptions } from "./wasteOptions";
import { vehicleRateText, formatBuildings, formatFactories, formatGoals, formatSignificant } from "./format";
import { perDayUnit, resourceName } from "./names";
import {
  DEFAULT_EXACT_LOAD,
  DEFAULT_EXCLUDE_RAW,
  DEFAULT_EXCLUDE_TREATMENT_CHEMICALS,
  DEFAULT_QUALITY,
  DEFAULT_YEAR,
  parseSaved,
  parseSavedDeposits,
  type Saved,
  type SavedDeposits,
} from "./storage";
import {
  defaultTarget,
  MAX_TARGETS,
  MAX_VEHICLE_TARGETS,
  parseAmount, vehicleAmount,
  parseChain,
  parseTarget,
  parseVehicleTarget,
  parseVehicleTargets,
  pruneUnknownVehicles,
  factoryModelsOf,
  serializeVehicle,
  pruneExactOverrides,
  pruneModes,
  serializeChain,
  type ResourceModes,
  type TargetInput,
  type VehicleTargetInput,
} from "./targets";

export const SAVED_CHAINS_KEY = "wrsr-chains:saved.v1";
export const CHAIN_FORMAT = "wrsr-chains/chain";
export const BUNDLE_FORMAT = "wrsr-chains/bundle";
/**
 * Версия формата снимка и пачки. 2 (2.4.0): в состоянии — wastePath (настройки пути переработки мусора). 3 (2.4.0, шаг 6):
 * utilities (электростанция, очистные, скважина сводки «Что подключить»). 4 — фиксированные остатки. Снимки версий 1–3 читаются: недостающие поля
 * по умолчанию, без предупреждения. Файл новее CHAIN_VERSION — отказ.
 */
export const CHAIN_VERSION = 5;
const snapshotVersion = (state: ChainSnapshotState): 4 | 5 => state.vehicleTargets.some(v => v.queue) ? 5 : 4;
/** Имя по умолчанию — названия целей (ресурсы, затем модели) через «, », не длиннее (с многоточием). */
export const DEFAULT_NAME_MAX = 40;

/** Состояние цепочки в снимке: формы и единицы — как в targets.v2 и wrsr-chains:v1. */
export interface ChainSnapshotState {
  fixedStock?: FixedStock;
  targets: TargetInput[];
  /** Переопределения производителя: ресурс → id здания (targets.v2.recipe). */
  recipe: Record<string, string>;
  /** «Без излишков» по ресурсам поверх общего (targets.v2.exactLoad). */
  exactLoadByResource: Record<string, boolean>;
  /** «Уже есть» и «Импорт» по ресурсам (targets.v2.modes). Нет поля в старом снимке — {} без предупреждения. */
  modeByResource: ResourceModes;
  excludeRaw: boolean;
  exactLoad: boolean;
  excludeTreatmentChemicals: boolean;
  /** Строка поля «Год». */
  year: string;
  /** Строка поля «Богатство залежей», %. */
  quality: string;
  /** Залежи, богатство в % (wrsr-chains:v1.deposits). */
  deposits: SavedDeposits;
  /**
   * Цели-техника (2.2.0): та же форма, что targets.v2.vehicles. Нет поля в старом снимке — [] без предупреждения;
   * CHAIN_VERSION не меняется (поле добавлено, как modeByResource). С каталогом сверяется отдельно — checkVehicles.
   */
  vehicleTargets: VehicleTargetInput[];
  /** Путь переработки мусора (формат 2, 2.4.0): печь, свалка, первичная сортировка. Нет поля (формат 1) — по умолчанию. */
  wastePath: WasteOptions;
  /** Здания сводки «Что подключить» (формат 3): электростанция, очистные, скважина. Нет поля (формат 1, 2) — по умолчанию. */
  utilities: UtilityOptions;
}

export interface ChainSnapshot {
  format: typeof CHAIN_FORMAT;
  version: 4 | typeof CHAIN_VERSION;
  id: string;
  name: string;
  /** ISO 8601. */
  createdAt: string;
  updatedAt: string;
  /** Сборка игры из data.json (`gameBuild`), с которой сохранено; нет в данных — поля нет. */
  dataBuild?: string;
  /** Моды, без которых цепочка неполна (requiredMods). */
  requiredMods: string[];
  state: ChainSnapshotState;
}

export interface ChainBundle {
  format: typeof BUNDLE_FORMAT;
  version: 4 | typeof CHAIN_VERSION;
  chains: ChainSnapshot[];
}

// ---------------------------------------------------------------------------
// Нужные моды
// ---------------------------------------------------------------------------

/**
 * Нужные моды: ITEM_ID модов Workshop из зданий переопределений и залежей (id здания `workshop:<ITEM_ID>/<папка>`).
 * По алфавиту, без повторов. Правило — в mods/pending.ts (requiredMods), здесь — реэкспорт.
 */
export { requiredMods };

// ---------------------------------------------------------------------------
// Предупреждения и ошибки разбора
// ---------------------------------------------------------------------------

export type StateField =
  | "targets"
  | "recipe"
  | "exactLoadByResource"
  | "modeByResource"
  | "excludeRaw"
  | "exactLoad"
  | "excludeTreatmentChemicals"
  | "year"
  | "quality"
  | "deposits"
  | "vehicleTargets"
  | "wastePath"
  | "utilities";

/** Что отброшено при разборе снимка (показывается списком в диалоге). */
export type ChainWarning =
  /** Поле неверно или отсутствует: взято значение по умолчанию (у recipe / exactLoadByResource — отброшены неверные записи). */
  | { kind: "badField"; field: StateField }
  /** Неверные цели (не объект, нет ресурса) отброшены. */
  | { kind: "badTargets"; count: number }
  /** Целей больше MAX_TARGETS — лишние отброшены. */
  | { kind: "tooManyTargets"; max: number }
  /** Ни одной цели не осталось — цель по умолчанию. */
  | { kind: "noTargets" }
  /** Цель с ресурсом, которого нет в data.json. */
  | { kind: "unknownResource"; resource: string }
  /** Переопределение на здание, которого нет (или оно не производит ресурс). */
  | { kind: "unknownBuilding"; resource: string; building: string }
  /** «Без излишков» для ресурса, которого нет в data.json. */
  | { kind: "unknownExactResource"; resource: string }
  /** «Уже есть» / «Импорт» для ресурса, которого нет в data.json. */
  | { kind: "unknownModeResource"; resource: string }
  /** Залежи шахты, которой нет в данных (id vanilla / dlc3 / cwc), отброшены; у модов — «в ожидании», не отбрасываются. */
  | { kind: "unknownDepositBuilding"; building: string }
  /** У залежей типа шахты отброшены неверные группы или «остальные». */
  | { kind: "badDeposits"; building: string }
  /** Неверные цели-техника (нет модели, период не из двух, количество не строка и не число) отброшены. */
  | { kind: "badVehicleTargets"; count: number }
  /** Целей-техника больше MAX_VEHICLE_TARGETS — лишние отброшены. */
  | { kind: "tooManyVehicleTargets"; max: number }
  /** Печи или свалки нет в данных (wasteInfra) — взято значение по умолчанию. */
  | { kind: "unknownWasteBuilding"; building: string }
  /** Электростанции, очистных или скважины нет в данных (utilityInfra) — взято значение по умолчанию. */
  | { kind: "unknownUtilityBuilding"; building: string }
  /** Модели нет в vehicles.json — цель-техника удалена. */
  | { kind: "unknownVehicle"; model: string }
  /** Workshop-модели нет в объединённом каталоге — цель остаётся «в ожидании». */
  | { kind: "vehiclePending"; model: string }
  /** Модель «не считается»: цель остаётся с пометкой, в расчёт не входит. */
  | { kind: "vehicleNotComputed"; model: string; codes?: string[] }
  /** Цепочка из файла-пачки не прочитана. */
  | { kind: "skippedChain"; index: number; error: ParseError };

export type ParseError =
  | { kind: "notJson" }
  /** Не цепочка и не пачка (нет format, нет state и т. п.). */
  | { kind: "format" }
  /** Версия формата новее, чем умеет сайт. */
  | { kind: "version"; version: number };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

// ---------------------------------------------------------------------------
// Разбор состояния
// ---------------------------------------------------------------------------

/**
 * Состояние из снимка без сверки с данными игры: существующими парсерами хранилища. Неверное поле — значение
 * по умолчанию и предупреждение; неверные цели и записи отбрасываются с предупреждением.
 */
export function normalizeState(raw: Obj): { state: ChainSnapshotState; warnings: ChainWarning[] } {
  const warnings: ChainWarning[] = [];
  const chain = parseChain(JSON.stringify({ targets: raw.targets, recipe: raw.recipe, exactLoad: raw.exactLoadByResource, modes: raw.modeByResource, vehicles: raw.vehicleTargets }));
  // Цели-техника: нет поля (снимок 2.1.0) — [] молча; не список — badField; неверные записи и лишние сверх 10 отбрасываются.
  const rawVehicles = raw.vehicleTargets;
  const vehicleTargets = parseVehicleTargets(rawVehicles);
  if (rawVehicles !== undefined && !Array.isArray(rawVehicles)) warnings.push({ kind: "badField", field: "vehicleTargets" });
  else if (Array.isArray(rawVehicles)) {
    const valid = rawVehicles.map(parseVehicleTarget).filter((x) => x !== null).length;
    if (valid < rawVehicles.length) warnings.push({ kind: "badVehicleTargets", count: rawVehicles.length - valid });
    if (valid > MAX_VEHICLE_TARGETS) warnings.push({ kind: "tooManyVehicleTargets", max: MAX_VEHICLE_TARGETS });
  }
  // Цепочка может состоять только из техники: тогда targets: [] — не ошибка (как в targets.v2).
  const rawTargets = Array.isArray(raw.targets) ? raw.targets : null;
  if (rawTargets === null) warnings.push({ kind: "badField", field: "targets" });
  else {
    const valid = rawTargets.map(parseTarget).filter((x) => x !== null).length;
    if (valid < rawTargets.length) warnings.push({ kind: "badTargets", count: rawTargets.length - valid });
    if (valid > MAX_TARGETS) warnings.push({ kind: "tooManyTargets", max: MAX_TARGETS });
    if (valid === 0 && vehicleTargets.length === 0) warnings.push({ kind: "noTargets" });
  }
  const entries = (field: "recipe" | "exactLoadByResource" | "modeByResource", parsed: object) => {
    const v = raw[field];
    if (v === undefined) return;
    if (!isObj(v) || Object.keys(v).length !== Object.keys(parsed).length) warnings.push({ kind: "badField", field });
  };
  entries("recipe", chain.recipe);
  entries("exactLoadByResource", chain.exactLoad);
  entries("modeByResource", chain.modes);

  const v1 = parseSaved(
    JSON.stringify({ year: raw.year, quality: raw.quality, excludeRaw: raw.excludeRaw, exactLoad: raw.exactLoad, excludeTreatmentChemicals: raw.excludeTreatmentChemicals, deposits: raw.deposits }),
  );
  const pick = <K extends "year" | "quality" | "excludeRaw" | "exactLoad" | "excludeTreatmentChemicals">(k: K, fallback: NonNullable<Saved[K]>): NonNullable<Saved[K]> => {
    const v = v1[k];
    if (v === undefined) {
      warnings.push({ kind: "badField", field: k });
      return fallback;
    }
    return v as NonNullable<Saved[K]>;
  };
  const year = pick("year", DEFAULT_YEAR);
  const quality = pick("quality", DEFAULT_QUALITY);
  const excludeRaw = pick("excludeRaw", DEFAULT_EXCLUDE_RAW);
  const exactLoad = pick("exactLoad", DEFAULT_EXACT_LOAD);
  const excludeTreatmentChemicals = pick("excludeTreatmentChemicals", DEFAULT_EXCLUDE_TREATMENT_CHEMICALS);

  // Путь переработки: нет поля (формат 1) — по умолчанию молча; неверное — по умолчанию и badField.
  const waste = raw.wastePath === undefined ? { options: { ...DEFAULT_WASTE_OPTIONS }, ok: true } : parseWasteOptions(raw.wastePath);
  if (!waste || !waste.ok) warnings.push({ kind: "badField", field: "wastePath" });
  const wastePath = waste?.options ?? { ...DEFAULT_WASTE_OPTIONS };
  // Сводка «Что подключить»: нет поля (формат 1, 2) — по умолчанию молча; неверное — по умолчанию и badField.
  const util = raw.utilities === undefined ? { options: { ...DEFAULT_UTILITY_OPTIONS }, ok: true } : parseUtilityOptions(raw.utilities);
  if (!util || !util.ok) warnings.push({ kind: "badField", field: "utilities" });
  const utilities = util?.options ?? { ...DEFAULT_UTILITY_OPTIONS };

  const deposits = parseSavedDeposits(raw.deposits);
  if (raw.deposits !== undefined && !isObj(raw.deposits)) warnings.push({ kind: "badField", field: "deposits" });
  else if (isObj(raw.deposits)) {
    for (const [id, d] of Object.entries(raw.deposits)) {
      const got = deposits[id];
      const o = isObj(d) ? d : {};
      const groups = Array.isArray(o.groups) ? o.groups.length : 0;
      const badMachine = (Array.isArray(o.groups) ? o.groups : []).some((g, i) => isObj(g) && g.machine !== undefined && got?.groups[i]?.machine !== g.machine) || (o.restMachine !== undefined && got?.restMachine !== o.restMachine);
      if (!got || got.groups.length !== groups || (o.rest !== undefined) !== (got.rest !== undefined) || badMachine) warnings.push({ kind: "badDeposits", building: id });
    }
  }

  return {
    state: {
      // Снимки библиотеки сохраняют прежнюю совместимость, в отличие от локального черновика.
      targets: chain.targets.length || vehicleTargets.length ? chain.targets : [defaultTarget()],
      recipe: chain.recipe,
      exactLoadByResource: chain.exactLoad,
      modeByResource: chain.modes,
      excludeRaw,
      exactLoad,
      excludeTreatmentChemicals,
      year,
      quality,
      deposits,
      vehicleTargets,
      wastePath,
      utilities,
    },
    warnings,
  };
}

/**
 * Сверка с данными игры: цель с ресурсом, которого нет в data.json, отбрасывается (не осталось ни одной — цель
 * по умолчанию); переопределение на здание, которого нет или которое не производит ресурс, — тоже (как pruneOverrides);
 * «без излишков» для неизвестного ресурса — тоже. Здания модов, которых нет в данных, — «в ожидании» (choiceStatus):
 * переопределения и залежи на них остаются; залежи с неизвестным id vanilla / dlc3 / cwc отбрасываются.
 */
export function checkState(data: GameData, state: ChainSnapshotState): { state: ChainSnapshotState; warnings: ChainWarning[] } {
  const warnings: ChainWarning[] = [];
  // Трудодни линий (line:*) — не ресурс цели и режима: в снимке считаются неизвестными.
  const known = (r: string) => data.resources[r] !== undefined && !isLineResource(r);
  let targets = state.targets.filter((t) => {
    const ok = known(t.resource);
    if (!ok) warnings.push({ kind: "unknownResource", resource: t.resource });
    return ok;
  });
  // Цели-техника с данными игры не сверяются (checkVehicles, после загрузки vehicles.json): пока они есть, целей-ресурсов может не быть.
  if (targets.length === 0 && state.vehicleTargets.length === 0) {
    targets = [defaultTarget()];
    if (state.targets.length > 0) warnings.push({ kind: "noTargets" });
  }
  const recipe = Object.fromEntries(
    Object.entries(state.recipe).filter(([r, id]) => {
      const ok = choiceStatus(data, id, (x) => producersOf(data, r).some((b) => b.id === x)) !== "drop";
      if (!ok) warnings.push({ kind: "unknownBuilding", resource: r, building: id });
      return ok;
    }),
  );
  const exactLoadByResource = Object.fromEntries(
    Object.entries(state.exactLoadByResource).filter(([r]) => {
      const ok = known(r);
      if (!ok) warnings.push({ kind: "unknownExactResource", resource: r });
      return ok;
    }),
  );
  const modeByResource = Object.fromEntries(
    Object.entries(state.modeByResource).filter(([r]) => {
      const ok = known(r);
      if (!ok) warnings.push({ kind: "unknownModeResource", resource: r });
      return ok;
    }),
  );
  const deposits = Object.fromEntries(
    Object.entries(state.deposits).filter(([id]) => {
      const ok = choiceStatus(data, id, (x) => x in data.buildings) !== "drop";
      if (!ok) warnings.push({ kind: "unknownDepositBuilding", building: id });
      return ok;
    }),
  );
  const waste = checkWasteOptions(data, state.wastePath);
  for (const building of waste.unknown) warnings.push({ kind: "unknownWasteBuilding", building });
  const util = checkUtilityOptions(data, state.utilities);
  for (const building of util.unknown) warnings.push({ kind: "unknownUtilityBuilding", building });
  return { state: { ...state, targets, recipe, exactLoadByResource, modeByResource, deposits, wastePath: waste.options, utilities: util.options }, warnings };
}

// ---------------------------------------------------------------------------
// Разбор снимка, списка и файла
// ---------------------------------------------------------------------------

export type ParseResult<T> = { ok: true; value: T; warnings: ChainWarning[] } | { ok: false; error: ParseError };

export interface ParseContext {
  newId: () => string;
  now: Date;
}

const isDate = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v));

/** Проверка format и version: версия новее CHAIN_VERSION — отказ. */
function checkHeader(o: unknown, format: string): ParseError | null {
  if (!isObj(o) || o.format !== format) return { kind: "format" };
  if (typeof o.version !== "number" || !Number.isInteger(o.version) || o.version < 1) return { kind: "format" };
  if (o.version > CHAIN_VERSION) return { kind: "version", version: o.version };
  return null;
}

/**
 * Снимок без сверки с данными: заголовок, поля и состояние (normalizeState). Нет id — новый; имя — строка
 * (нет — пустое, показывается «Без названия»); неверные даты — сейчас; requiredMods — строки из файла.
 */
export function parseSnapshot(v: unknown, ctx: ParseContext): ParseResult<ChainSnapshot> {
  const err = checkHeader(v, CHAIN_FORMAT);
  if (err) return { ok: false, error: err };
  const o = v as Obj;
  if (!isObj(o.state)) return { ok: false, error: { kind: "format" } };
  const { state, warnings } = normalizeState(o.state);
  if ("fixedStock" in o.state) {
    const fixed = readFixedStock(o.state.fixedStock);
    if ((o.version !== 4 && o.version !== 5) || !fixed) return { ok: false, error: { kind: "format" } };
    state.fixedStock = fixed;
  }
  const now = ctx.now.toISOString();
  const createdAt = isDate(o.createdAt) ? o.createdAt : now;
  const snapshot: ChainSnapshot = {
    format: CHAIN_FORMAT,
    version: snapshotVersion(state),
    id: typeof o.id === "string" && o.id !== "" ? o.id : ctx.newId(),
    name: typeof o.name === "string" ? o.name.trim() : "",
    createdAt,
    updatedAt: isDate(o.updatedAt) ? o.updatedAt : createdAt,
    ...(typeof o.dataBuild === "string" && o.dataBuild !== "" ? { dataBuild: o.dataBuild } : {}),
    requiredMods: Array.isArray(o.requiredMods) ? o.requiredMods.filter((m): m is string => typeof m === "string") : [],
    state,
  };
  return { ok: true, value: snapshot, warnings };
}

/**
 * Сверка целей-техника с каталогом vehicles.json (отдельно от checkState: каталог грузится лениво). Модели нет — запись удаляется
 * (unknownVehicle); модель «не считается» (resolveVehicleTargets → notComputed) — остаётся (vehicleNotComputed), в расчёт не входит.
 * Не осталось ни одной цели (ни ресурсов, ни техники) — цель по умолчанию и noTargets. Пока каталог не загружен, функция
 * не вызывается: записи «в ожидании».
 */
export function checkVehicles(catalog: VehicleCatalog, state: ChainSnapshotState): { state: ChainSnapshotState; warnings: ChainWarning[] } {
  const warnings: ChainWarning[] = [];
  if (state.vehicleTargets.length === 0) return { state, warnings };
  const ids = new Set(catalog.vehicles.map((v) => v.id));
  // Завод: неизвестные модели выпадают из ряда, строка остаётся, пока в ряду есть известные (pruneUnknownVehicles).
  const pruned = pruneUnknownVehicles(state.vehicleTargets, (id) => ids.has(id) || isPendingVehicleModel(catalog, id));
  for (const model of pruned.unknown) warnings.push({ kind: "unknownVehicle", model });
  const vehicleTargets = pruned.list;
  const modelIds = vehicleTargets.flatMap((v) => factoryModelsOf(v).map((m) => m.model));
  const pending = new Set(modelIds.filter((id) => isPendingVehicleModel(catalog, id)));
  for (const model of pending) warnings.push({ kind: "vehiclePending", model });
  const { errors } = resolveVehicleTargets(catalog, modelIds.filter((id) => !pending.has(id) && ids.has(id)).map((model) => ({ model, unitsPerDay: 1 })));
  for (const e of errors) if (e.reason === "notComputed") warnings.push({ kind: "vehicleNotComputed", model: e.model, ...(e.codes ? { codes: e.codes } : {}) });
  let targets = state.targets;
  if (targets.length === 0 && vehicleTargets.length === 0) {
    targets = [defaultTarget()];
    warnings.push({ kind: "noTargets" });
  }
  // Ничего не удалено — тот же объект состояния.
  if (vehicleTargets === state.vehicleTargets) return { state, warnings };
  return { state: { ...state, targets, vehicleTargets }, warnings };
}

/** Снимок со сверкой целей-техника — для загрузки и импорта, когда каталог техники уже есть. */
export function resolveSnapshotVehicles(catalog: VehicleCatalog, s: ChainSnapshot): { snapshot: ChainSnapshot; warnings: ChainWarning[] } {
  const { state, warnings } = checkVehicles(catalog, s.state);
  return { snapshot: state === s.state ? s : { ...s, state }, warnings };
}

/** Снимок со сверкой с данными игры — для загрузки и импорта. */
export function resolveSnapshot(data: GameData, s: ChainSnapshot): { snapshot: ChainSnapshot; warnings: ChainWarning[] } {
  const { state, warnings } = checkState(data, s.state);
  return { snapshot: { ...s, state }, warnings };
}

/**
 * Список из wrsr-chains:saved.v1, без сверки с данными (данные ещё не загружены). Нет ключа → пусто.
 * Не JSON, нет `chains` или хоть одна запись не прочитана → `unreadable`: показать предупреждение и не перезаписывать
 * ключ до первого явного действия пользователя со списком; прочитанные записи остаются в списке.
 */
export function parseSavedChains(raw: string | null, ctx: ParseContext): { chains: ChainSnapshot[]; unreadable: boolean } {
  if (raw === null) return { chains: [], unreadable: false };
  let s: unknown;
  try {
    s = JSON.parse(raw);
  } catch {
    return { chains: [], unreadable: true };
  }
  if (!isObj(s) || !Array.isArray(s.chains)) return { chains: [], unreadable: true };
  const chains: ChainSnapshot[] = [];
  let unreadable = false;
  for (const c of s.chains) {
    const r = parseSnapshot(c, ctx);
    if (r.ok) chains.push(r.value);
    else unreadable = true;
  }
  return { chains, unreadable };
}

export const serializeSavedChains = (chains: readonly ChainSnapshot[]): string => JSON.stringify({ chains });

/**
 * Файл импорта: один снимок или пакет wrsr-chains/bundle. Оба формата читаем с версии 1 до CHAIN_VERSION.
 * Каждая цепочка сверяется с данными игры; не прочитанная цепочка пачки пропускается с предупреждением.
 */
export function parseImportText(text: string, data: GameData, ctx: ParseContext): ParseResult<ChainSnapshot[]> {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return { ok: false, error: { kind: "notJson" } };
  }
  const one = (x: unknown) => {
    const r = parseSnapshot(x, ctx);
    if (!r.ok) return r;
    const { snapshot, warnings } = resolveSnapshot(data, r.value);
    return { ok: true as const, value: snapshot, warnings: [...r.warnings, ...warnings] };
  };
  if (isObj(v) && v.format === BUNDLE_FORMAT) {
    const err = checkHeader(v, BUNDLE_FORMAT);
    if (err) return { ok: false, error: err };
    if (!Array.isArray(v.chains)) return { ok: false, error: { kind: "format" } };
    const chains: ChainSnapshot[] = [];
    const warnings: ChainWarning[] = [];
    v.chains.forEach((x, index) => {
      const r = one(x);
      if (r.ok) {
        chains.push(r.value);
        warnings.push(...r.warnings);
      } else warnings.push({ kind: "skippedChain", index, error: r.error });
    });
    return { ok: true, value: chains, warnings };
  }
  const r = one(v);
  return r.ok ? { ok: true, value: [r.value], warnings: r.warnings } : r;
}

// ---------------------------------------------------------------------------
// Действия со списком
// ---------------------------------------------------------------------------

export interface SaveContext extends ParseContext {
  /** `data.gameBuild`; пусто — поле dataBuild не пишется. */
  dataBuild?: string;
}

/** Копия состояния без лишних полей (ключи строк целей и т. п.). */
const cleanState = (s: ChainSnapshotState): ChainSnapshotState => ({
  targets: s.targets.map(({ resource, targetMode, perDay, buildings, coversChain }) => ({ resource, targetMode, perDay, buildings, ...(coversChain ? { coversChain: true } : {}) })),
  recipe: { ...s.recipe },
  exactLoadByResource: { ...s.exactLoadByResource },
  modeByResource: JSON.parse(JSON.stringify(s.modeByResource)) as ResourceModes,
  excludeRaw: s.excludeRaw,
  exactLoad: s.exactLoad,
  excludeTreatmentChemicals: s.excludeTreatmentChemicals,
  year: s.year,
  quality: s.quality,
  deposits: JSON.parse(JSON.stringify(s.deposits)) as SavedDeposits,
  vehicleTargets: (s.vehicleTargets ?? []).map(serializeVehicle),
  wastePath: { ...(s.wastePath ?? DEFAULT_WASTE_OPTIONS) },
  utilities: { ...(s.utilities ?? DEFAULT_UTILITY_OPTIONS) },
  ...(s.fixedStock ? { fixedStock: { ...s.fixedStock, amounts: { ...s.fixedStock.amounts } } } : {}),
});

export function makeSnapshot(state: ChainSnapshotState, name: string, ctx: SaveContext): ChainSnapshot {
  const now = ctx.now.toISOString();
  const s = cleanState(state);
  return {
    format: CHAIN_FORMAT,
    version: snapshotVersion(s),
    id: ctx.newId(),
    name: name.trim(),
    createdAt: now,
    updatedAt: now,
    ...(ctx.dataBuild ? { dataBuild: ctx.dataBuild } : {}),
    requiredMods: requiredMods(s),
    state: s,
  };
}

type NameTarget = Pick<TargetInput, "resource"> & Partial<TargetInput>;

/** Та же величина в предлагаемом имени и у сохранённой цели с собственным именем. */
export function chainQuantity(data: GameData | null, targets: readonly NameTarget[], vehicles: readonly VehicleTargetInput[], lang: Lang): string {
  const count = targets.length + vehicles.reduce((sum, v) => sum + factoryModelsOf(v).length, 0);
  if (count > 1) return formatGoals(count, lang);
  const v = vehicles[0];
  if (v) {
    const n = vehicleAmount(v);
    if (n === null) return "";
    if (v.period === "buildings") return formatFactories(n, lang);
    return vehicleRateText(formatSignificant(n, 12, lang), v.period, lang);
  }
  const t = targets[0];
  if (!t?.targetMode) return "";
  const n = parseAmount((t.targetMode === "buildings" ? t.buildings : t.perDay) ?? "");
  if (n === null) return "";
  if (t.targetMode === "buildings") {
    if (!Number.isInteger(n)) return "";
    const producers = data ? producersOf(data, t.resource) : [];
    return producers.length && producers.every(b => b.kind === "factory") ? formatFactories(n, lang) : formatBuildings(n, lang);
  }
  if (!data) return "";
  const unit = data.resources[t.resource]?.unit === "t" ? dicts[lang].chainMassPerDay : perDayUnit(data, t.resource, lang);
  return formatSignificant(n, 12, lang) + " " + unit;
}

/** Сохраняем количество или +N при сокращении длинных названий. */
export function defaultChainName(data: GameData | null, targets: readonly NameTarget[], lang: Lang, vehicleNames: readonly string[] = [], vehicles: readonly VehicleTargetInput[] = []): string {
  const names = [...targets.map(t => data ? resourceName(data, t.resource, lang) : t.resource), ...vehicleNames];
  const amount = names.length === 1 ? chainQuantity(data, targets, vehicles, lang) : "";
  const suffix = amount ? " — " + amount : names.length > 2 ? " +" + (names.length - 2) : "";
  const budget = DEFAULT_NAME_MAX - suffix.length;
  const shorten = (name: string, limit: number) => name.length <= limit ? name : name.slice(0, limit - 1).trimEnd() + "…";
  const [a = "", b] = names;
  if (!b) return budget < 2 ? shorten(a, DEFAULT_NAME_MAX) : shorten(a, budget) + suffix;
  const first = shorten(a, Math.max(Math.floor((budget - 2) / 2), budget - 2 - b.length));
  return first + ", " + shorten(b, budget - 2 - first.length) + suffix;
}

/** Занятые имена: пустое имя в списке показывается запасным (untitled), поэтому занимает его. */
const takenNames = (chains: readonly ChainSnapshot[], untitled: string | undefined): Set<string> =>
  new Set(chains.map((c) => (c.name === "" && untitled ? untitled : c.name)));

/**
 * «Сохранить как…»: новая цепочка в начало списка. Имя занято — «Имя (2)» (решение автора 2026-12-11, S-52); пустое имя
 * при заданном запасном (untitled, «Без названия») получает запасное, тоже с номером (P-15).
 */
export function saveAsNew(chains: readonly ChainSnapshot[], state: ChainSnapshotState, name: string, ctx: SaveContext, untitled?: string): { chains: ChainSnapshot[]; snapshot: ChainSnapshot } {
  if (!state.targets.length && !state.vehicleTargets.length) throw new Error("Cannot save an empty chain");
  const trimmed = name.trim();
  const base = trimmed === "" ? untitled ?? "" : trimmed;
  const unique = base === "" ? "" : uniqueName(base, takenNames(chains, untitled));
  const snapshot = makeSnapshot(state, unique, ctx);
  return { chains: [snapshot, ...chains], snapshot };
}

/** Перезаписать: тот же id, имя и createdAt; новое состояние и updatedAt. Нет такого id — список без изменений. */
export function overwriteChain(chains: readonly ChainSnapshot[], id: string, state: ChainSnapshotState, ctx: SaveContext): ChainSnapshot[] {
  if (!state.targets.length && !state.vehicleTargets.length) return [...chains];
  return chains.map((c) => {
    if (c.id !== id) return c;
    const next = makeSnapshot(state, c.name, { ...ctx, newId: () => c.id });
    return { ...next, createdAt: c.createdAt };
  });
}

/** Переименовать: updatedAt не меняется (состояние то же). Пустое имя — без изменений. */
export function renameChain(chains: readonly ChainSnapshot[], id: string, name: string): ChainSnapshot[] {
  const n = name.trim();
  if (n === "") return [...chains];
  return chains.map((c) => (c.id === id ? { ...c, name: n } : c));
}

export const removeChain = (chains: readonly ChainSnapshot[], id: string): ChainSnapshot[] => chains.filter((c) => c.id !== id);

/** «Имя (2)», «Имя (3)»…: первое свободное. */
export function uniqueName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  for (let n = 2; ; n++) {
    const candidate = `${name} (${n})`;
    if (!taken.has(candidate)) return candidate;
  }
}

/**
 * Импорт: при совпадении id — новый id, при совпадении имени — «Имя (2)». Импортированные — в начало списка
 * в порядке файла; даты из файла сохраняются.
 */
export function importChains(chains: readonly ChainSnapshot[], incoming: readonly ChainSnapshot[], newId: () => string, untitled?: string): { chains: ChainSnapshot[]; added: ChainSnapshot[] } {
  const ids = new Set(chains.map((c) => c.id));
  const names = takenNames(chains, untitled);
  const added: ChainSnapshot[] = [];
  for (const c of incoming) {
    let id = c.id;
    while (ids.has(id)) id = newId();
    const base = c.name === "" ? untitled ?? "" : c.name;
    const name = base === "" ? "" : uniqueName(base, names);
    ids.add(id);
    if (name !== "") names.add(name);
    added.push({ ...c, id, name });
  }
  return { chains: [...added, ...chains], added };
}

/** По updatedAt, новые сверху. */
export const sortChains = (chains: readonly ChainSnapshot[]): ChainSnapshot[] =>
  [...chains].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

// ---------------------------------------------------------------------------
// «Изменено»
// ---------------------------------------------------------------------------

/** JSON с ключами объектов по алфавиту (порядок ключей не важен, порядок списков — важен). */
function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  if (isObj(v)) return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stableJson(v[k])}`).join(",")}}`;
  return JSON.stringify(v);
}

/**
 * Нормализованное состояние для сравнения. pruneRecipe — сверка переопределений с умолчанием (pruneOverrides
 * с текущими настройками): запись, совпавшая с умолчанием, не делает цепочку изменённой.
 */
export function normalizedState(s: ChainSnapshotState, pruneRecipe?: (r: Record<string, string>) => Record<string, string>): string {
  const c = cleanState(s);
  return stableJson({ ...c, recipe: pruneRecipe ? pruneRecipe(c.recipe) : c.recipe, exactLoadByResource: pruneExactOverrides(c.exactLoadByResource, c.exactLoad), modeByResource: pruneModes(c.modeByResource) });
}

/** Признак «изменено»: текущее состояние ≠ состояние снимка. */
export const isChainModified = (current: ChainSnapshotState, saved: ChainSnapshotState, pruneRecipe?: (r: Record<string, string>) => Record<string, string>): boolean =>
  normalizedState(current, pruneRecipe) !== normalizedState(saved, pruneRecipe);

// ---------------------------------------------------------------------------
// Связь с хранилищем текущей цепочки
// ---------------------------------------------------------------------------

/** Состояние цепочки из полей wrsr-chains:v1 и targets.v2 (как их держит интерфейс). */
export function chainStateOf(
  v1: Pick<Saved, "fixedStock" | "year" | "quality" | "excludeRaw" | "exactLoad" | "excludeTreatmentChemicals" | "deposits" | "wastePath" | "utilities">,
  chain: { targets: readonly TargetInput[]; recipe: Record<string, string>; exactLoad: Record<string, boolean>; modes?: ResourceModes; vehicles?: readonly VehicleTargetInput[] },
): ChainSnapshotState {
  return cleanState({
    fixedStock: v1.fixedStock,
    targets: [...chain.targets],
    recipe: chain.recipe,
    exactLoadByResource: chain.exactLoad,
    modeByResource: chain.modes ?? {},
    excludeRaw: v1.excludeRaw ?? DEFAULT_EXCLUDE_RAW,
    exactLoad: v1.exactLoad ?? DEFAULT_EXACT_LOAD,
    excludeTreatmentChemicals: v1.excludeTreatmentChemicals ?? DEFAULT_EXCLUDE_TREATMENT_CHEMICALS,
    year: v1.year ?? DEFAULT_YEAR,
    quality: v1.quality ?? DEFAULT_QUALITY,
    deposits: v1.deposits ?? {},
    vehicleTargets: [...(chain.vehicles ?? [])],
    wastePath: v1.wastePath ?? DEFAULT_WASTE_OPTIONS,
    utilities: v1.utilities ?? DEFAULT_UTILITY_OPTIONS,
  });
}

/**
 * Состояние «Новой цепочки» — без целей, год и богатство залежей
 * по умолчанию, залежей по шахтам и выбора производителей нет, переключатели таблицы по умолчанию.
 */
export const emptyChainState = (): ChainSnapshotState =>
  chainStateOf({}, { targets: [], recipe: {}, exactLoad: {} });

/**
 * Загрузка снимка в хранилище текущей цепочки: wrsr-chains:v1 — меняются только поля снимка и currentChainId,
 * остальные (язык, тема, вкладка, вода на схеме, панель…) остаются; targets.v2 — целиком из снимка.
 */
export function applySnapshot(v1: Saved, s: ChainSnapshot): { v1: Saved; targetsV2: string } {
  const st = s.state;
  return {
    v1: {
      ...v1,
      year: st.year,
      quality: st.quality,
      excludeRaw: st.excludeRaw,
      exactLoad: st.exactLoad,
      excludeTreatmentChemicals: st.excludeTreatmentChemicals,
      deposits: st.deposits,
      wastePath: st.wastePath,
      utilities: st.utilities,
      currentChainId: s.id,
      fixedStock: st.fixedStock,
    },
    targetsV2: serializeChain(st.targets, st.recipe, st.exactLoadByResource, st.modeByResource, st.vehicleTargets),
  };
}

// ---------------------------------------------------------------------------
// Экспорт
// ---------------------------------------------------------------------------

export const exportChainText = (s: ChainSnapshot): string => `${JSON.stringify(s, null, 2)}\n`;

export const exportBundleText = (chains: readonly ChainSnapshot[]): string =>
  `${JSON.stringify({ format: BUNDLE_FORMAT, version: chains.some(c => c.version === 5) ? 5 : 4, chains: [...chains] } satisfies ChainBundle, null, 2)}\n`;

/** wrsr-chain-<имя>.json: в имени — буквы любого языка, цифры, пробел, «-», «_»; пробелы → «-». */
export function chainFileName(name: string): string {
  const clean = name.replace(/[^\p{L}\p{N} _-]/gu, "").trim().replace(/\s+/g, "-");
  return clean === "" ? "wrsr-chain.json" : `wrsr-chain-${clean}.json`;
}

/** wrsr-chains-YYYY-MM-DD.json (местная дата). */
export function bundleFileName(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `wrsr-chains-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

// ---------------------------------------------------------------------------
// Тексты
// ---------------------------------------------------------------------------

export function parseErrorText(e: ParseError, lang: Lang): string {
  const t = dicts[lang];
  if (e.kind === "notJson") return t.chainsErrNotJson;
  if (e.kind === "version") return fill(t.chainsErrVersion, { version: e.version, supported: CHAIN_VERSION });
  return t.chainsErrFormat;
}

/** Подпись поля состояния — та же, что на панели и над таблицей. */
const FIELD_LABEL: Record<StateField, keyof (typeof dicts)["ru"]> = {
  targets: "targetsTitle",
  recipe: "chainsFieldRecipe",
  exactLoadByResource: "chainsFieldExactRows",
  modeByResource: "chainsFieldModes",
  excludeRaw: "toggleExcludeRaw",
  exactLoad: "toggleExactLoad",
  excludeTreatmentChemicals: "toggleExcludeTreatmentChemicals",
  year: "inputYear",
  quality: "inputQuality",
  deposits: "depositsTitle",
  vehicleTargets: "chainsFieldVehicles",
  wastePath: "chainsFieldWastePath",
  utilities: "chainsFieldUtilities",
};

/**
 * Строки предупреждений диалога «Цепочки» с заголовками: «При чтении отброшено:» — всё, что убрано из цепочки, и отдельно
 * «Цель остаётся, но не считается:» — vehicleNotComputed и vehiclePending (цели остаются, в расчёт не входят).
 */
export function groupedWarningItems(
  ws: readonly ChainWarning[],
  t: { chainsWarnTitle: string; chainsKeptTitle: string },
  text: (w: ChainWarning) => string,
): string[] {
  const kept = ws.filter((w) => w.kind === "vehicleNotComputed" || w.kind === "vehiclePending");
  const dropped = ws.filter((w) => w.kind !== "vehicleNotComputed" && w.kind !== "vehiclePending");
  return [
    ...(dropped.length > 0 ? [t.chainsWarnTitle, ...dropped.map(text)] : []),
    ...(kept.length > 0 ? [t.chainsKeptTitle, ...kept.map(text)] : []),
  ];
}

/**
 * Текст предупреждения. vehicleName — название модели на языке интерфейса (каталог не загружен — id);
 * reason — причина «не считается» по кодам (vehicleRows.reasonText).
 */
export function warningText(
  w: ChainWarning,
  data: GameData | null,
  lang: Lang,
  vehicles: { name?: (model: string) => string; reason?: (codes: readonly string[] | undefined) => string } = {},
): string {
  const t = dicts[lang];
  const res = (r: string) => (data?.resources[r] ? resourceName(data, r, lang) : r);
  switch (w.kind) {
    case "badField":
      return fill(t.chainsWarnField, { field: t[FIELD_LABEL[w.field]] });
    case "badTargets":
      return fill(t.chainsWarnBadTargets, { n: w.count });
    case "tooManyTargets":
      return fill(t.chainsWarnTooMany, { n: w.max });
    case "noTargets":
      return t.chainsWarnNoTargets;
    case "unknownResource":
      return fill(t.chainsWarnUnknownResource, { resource: w.resource });
    case "unknownBuilding":
      return fill(t.chainsWarnUnknownBuilding, { resource: res(w.resource), building: w.building });
    case "unknownExactResource":
      return fill(t.chainsWarnUnknownExact, { resource: w.resource });
    case "unknownModeResource":
      return fill(t.chainsWarnUnknownMode, { resource: w.resource });
    case "badDeposits":
      return fill(t.chainsWarnDeposits, { building: w.building });
    case "unknownDepositBuilding":
      return fill(t.chainsWarnUnknownDeposit, { building: w.building });
    case "badVehicleTargets":
      return fill(t.chainsWarnBadVehicles, { n: w.count });
    case "tooManyVehicleTargets":
      return fill(t.chainsWarnTooManyVehicles, { n: w.max });
    case "unknownVehicle":
      return fill(t.chainsWarnUnknownVehicle, { id: w.model });
    case "vehiclePending":
      return fill(t.warnVehiclePending, { model: vehicles.name?.(w.model) ?? w.model });
    case "unknownWasteBuilding":
      return fill(t.chainsWarnUnknownWaste, { building: w.building });
    case "unknownUtilityBuilding":
      return fill(t.chainsWarnUnknownUtility, { building: w.building });
    case "vehicleNotComputed":
      return fill(t.warnVehicleNotComputed, { model: vehicles.name?.(w.model) ?? w.model, reason: vehicles.reason?.(w.codes) ?? (w.codes ?? []).join(", ") });
    case "skippedChain":
      return fill(t.chainsWarnSkipped, { n: w.index + 1, reason: parseErrorText(w.error, lang) });
  }
}

// ---------------------------------------------------------------------------
// Хранилище (DOM)
// ---------------------------------------------------------------------------

/** Новый id: crypto.randomUUID, без него — время и случайное число. */
export const newChainId = (): string =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Чтение списка; localStorage недоступен — пустой список (не «испорчен»). */
export function readSavedChains(): { chains: ChainSnapshot[]; unreadable: boolean } {
  let raw: string | null;
  try {
    raw = localStorage.getItem(SAVED_CHAINS_KEY);
  } catch {
    return { chains: [], unreadable: false };
  }
  return parseSavedChains(raw, { newId: newChainId, now: new Date() });
}

/** Запись списка; false — не удалось (квота, localStorage недоступен): список в памяти остаётся. */
export function writeSavedChains(chains: readonly ChainSnapshot[]): boolean {
  try {
    localStorage.setItem(SAVED_CHAINS_KEY, serializeSavedChains(chains));
    return true;
  } catch {
    return false;
  }
}
