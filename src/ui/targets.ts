// Список целей панели ввода: хранение (targets.v2 — цели, переопределения производителя и «без излишков»), миграция с targets.v1
// и со старой одной цели, новая цель, смена режима. Чистые функции, без DOM (кроме load/save — обёрток над localStorage).
import { MAX_FACTORY_QUEUE, type FactoryBatch, MAX_FACTORY_MODELS, buildingDlcOn, isLineResource, producersOf, selectedProducer, unitsPerDay, type ChainResult, type ChainTarget, type DlcId, type GameData, type OutputOptions, type ProducerMode, type VehicleTargetMode } from "../core";
import type { Lang } from "../i18n";
import { formatBuildings, formatTons } from "./format";
import { perDayUnit, resourceName } from "./names";
import { choiceStatus } from "./mods/pending";
import { isTargetMode, type Saved, type TargetMode } from "./storage";
import { perDayFieldValue, resolveTarget, type Target } from "./target";

/**
 * Цели и переопределения: `{ targets: [...], recipe: { ресурс: id здания }, exactLoad: { ресурс: bool } }`.
 * exactLoad добавлен позже без смены ключа: нет поля → `{}` (старая версия сайта поле просто не читает).
 * modes («Уже есть» / «Импорт» по ресурсам) добавлены так же: `{ ресурс: { mode: "existing", amount, all } | { mode: "import" } }`.
 */
export const TARGETS_KEY = "wrsr-chains:targets.v2";
/** Только цели (`{ targets: [...] }`); читается для переноса в targets.v2. */
export const TARGETS_KEY_V1 = "wrsr-chains:targets.v1";
/** Локальный черновик может быть пустым. */
export const MIN_TARGETS = 0;
export const MAX_TARGETS = 10;
/** Целей-техника — до 10, отдельно от целей-ресурсов (S-76). */
export const MAX_VEHICLE_TARGETS = 10;
/** Ресурс по умолчанию, если сохранения нет или оно испорчено: электродетали. */
export const DEFAULT_RESOURCE = "ecomponents";

/** Одна строка ввода; значения — как в поле (строки), у каждого режима своё. */
export interface TargetInput {
  resource: string;
  targetMode: TargetMode;
  perDay: string;
  buildings: string;
  /** «Покрывает нужды цепочки» (ChainTarget.coversChain); нет поля — выкл. В хранилище пишется только включённым. */
  coversChain?: boolean;
}

export const defaultTarget = (resource = DEFAULT_RESOURCE): TargetInput => ({ resource, targetMode: "buildings", perDay: "10", buildings: "1" });

const str = (v: unknown, fallback: string): string => (typeof v === "string" ? v : fallback);

/** Одна цель из хранилища; неверная — null. */
export function parseTarget(v: unknown): TargetInput | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  if (typeof o.resource !== "string" || o.resource === "") return null;
  const d = defaultTarget(o.resource);
  return {
    resource: o.resource,
    targetMode: isTargetMode(o.targetMode) ? o.targetMode : d.targetMode,
    perDay: str(o.perDay, d.perDay),
    buildings: str(o.buildings, d.buildings),
    ...(o.coversChain === true ? { coversChain: true } : {}),
  };
}

/**
 * Цели из targets.v1. Ключа нет → перенос старой одной цели (resource/targetMode/perDay/buildings из wrsr-chains:v1),
 * а без неё — цель по умолчанию. Ключ есть, но испорчен (не JSON, не список, нет ни одной верной цели) → пустой черновик.
 * Неверные элементы отбрасываются, больше MAX_TARGETS — обрезаются.
 */
export function parseTargets(raw: string | null, old: Saved = {}): TargetInput[] {
  if (raw === null) {
    if (!old.resource) return [defaultTarget()];
    const d = defaultTarget(old.resource);
    return [{ resource: old.resource, targetMode: old.targetMode ?? d.targetMode, perDay: old.perDay ?? d.perDay, buildings: old.buildings ?? d.buildings }];
  }
  let s: unknown;
  try {
    s = JSON.parse(raw);
  } catch {
    return [];
  }
  return targetList(s);
}

/** Верные цели-ресурсы из объекта хранилища (без цели по умолчанию); больше MAX_TARGETS — обрезаются. */
function targetList(s: unknown): TargetInput[] {
  const list = typeof s === "object" && s !== null && Array.isArray((s as { targets?: unknown }).targets) ? (s as { targets: unknown[] }).targets : null;
  return (list ?? []).map(parseTarget).filter((t): t is TargetInput => t !== null).slice(0, MAX_TARGETS);
}

export const serializeTargets = (targets: readonly TargetInput[]): string =>
  JSON.stringify({ targets: targets.map(({ resource, targetMode, perDay, buildings, coversChain }) => ({ resource, targetMode, perDay, buildings, ...(coversChain ? { coversChain: true } : {}) })) });

/**
 * Режим ресурса: «Производить» — по умолчанию, записи нет. «Уже есть»: amount — строка поля (т/день, м³/сут.), all — «Всё: ветка
 * не строится» (число при этом хранится, но не действует). «Импорт» — весь ресурс ввозится; recipe ресурса при этом не стирается.
 * Это разные механизмы: в экономике импорт будет стоить денег.
 * Все записи — ручные: значения из статистики сохранения в modes не хранятся, их накладывает buildChainInput (2.2c, S-62), и ручная
 * запись главнее. Поэтому { mode: "build" } — явное «Производить» поверх статистики; без статистики она ничего не меняет.
 * Старые записи с пометкой src: "stats" (2.2b) при чтении отбрасываются.
 */
export type ModeEntry = { mode: "existing"; amount: string; all: boolean } | { mode: "import" } | { mode: "build" };
/** Ресурс → режим; по одному на ресурс. */
export type ResourceModes = Record<string, ModeEntry>;
/** Режим для показа: нет записи — «Производить». */
export type ResourceMode = "build" | ModeEntry["mode"];

/** Цепочка в хранилище: цели и переопределения только для неё. */
export interface ChainState {
  /** Не удалось восстановить цели локального черновика. В хранилище не пишется. */
  damaged?: boolean;
  targets: TargetInput[];
  /** Производитель: ресурс → id здания. */
  recipe: Record<string, string>;
  /** «Без излишков» для ресурса поверх общего переключателя; совпадающее с общим не хранится. */
  exactLoad: Record<string, boolean>;
  /** «Уже есть» и «Импорт» по ресурсам. */
  modes: ResourceModes;
  /** Цели-техника (этап «Техника», шаг 4): модель, количество за период; нет поля — целей-техника нет. */
  vehicles?: VehicleTargetInput[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Цепочка из targets.v2. Ключа нет → цели из targets.v1 (или старой одной цели, см. parseTargets), переопределений нет.
 * Ключ испорчен → пустой черновик с предупреждением; неверные записи recipe (не строка) отбрасываются, с данными игры не сверяются.
 */
export function parseChain(rawV2: string | null, rawV1: string | null = null, old: Saved = {}): ChainState {
  const damaged: ChainState = { damaged: true, targets: [], recipe: {}, exactLoad: {}, modes: {} };
  if (rawV2 === null) {
    const targets = parseTargets(rawV1, old);
    return targets.length ? { targets, recipe: {}, exactLoad: {}, modes: {} } : damaged;
  }
  let s: unknown;
  try {
    s = JSON.parse(rawV2);
  } catch {
    return damaged;
  }
  const recipe = isObj(s) && isObj(s.recipe) ? Object.fromEntries(Object.entries(s.recipe).filter(([, id]) => typeof id === "string")) : {};
  const exactLoad = isObj(s) && isObj(s.exactLoad) ? Object.fromEntries(Object.entries(s.exactLoad).filter(([, v]) => typeof v === "boolean")) : {};
  const vehicles = isObj(s) ? parseVehicleTargets(s.vehicles) : [];
  const targets = targetList(s);
  const intentionallyEmpty = isObj(s) && Array.isArray(s.targets) && s.targets.length === 0 &&
    (s.vehicles === undefined || (Array.isArray(s.vehicles) && s.vehicles.length === 0));
  if (!targets.length && !vehicles.length && !intentionallyEmpty) return damaged;
  return { targets, recipe: recipe as Record<string, string>, exactLoad: exactLoad as Record<string, boolean>, modes: isObj(s) ? parseModes(s.modes) : {}, ...(vehicles.length > 0 ? { vehicles } : {}) };
}

/**
 * Одна запись режима из хранилища; неверная — null. amount — строка (число из файла приводится к строке).
 * Запись из статистики 2.2b (src: "stats") отбрасывается: такие значения теперь накладываются при расчёте (S-62).
 */
export function parseModeEntry(v: unknown): ModeEntry | null {
  if (!isObj(v)) return null;
  if (v.mode === "import") return { mode: "import" };
  if (v.mode === "build") return { mode: "build" };
  if (v.mode !== "existing" || v.src === "stats") return null;
  const amount = typeof v.amount === "string" ? v.amount : typeof v.amount === "number" && Number.isFinite(v.amount) ? String(v.amount) : "";
  return { mode: "existing", amount, all: v.all === true };
}

/** Режимы из хранилища: нет поля или не объект → {}; неверные записи отбрасываются. */
export function parseModes(v: unknown): ResourceModes {
  if (!isObj(v)) return {};
  const out: ResourceModes = {};
  for (const [r, e] of Object.entries(v)) {
    const entry = parseModeEntry(e);
    if (entry) out[r] = entry;
  }
  return out;
}

/** Поле vehicles пишется, только если цели-техника есть: без них запись та же, что до этапа «Техника». */
export const serializeChain = (
  targets: readonly TargetInput[],
  recipe: Record<string, string>,
  exactLoad: Record<string, boolean> = {},
  modes: ResourceModes = {},
  vehicles: readonly VehicleTargetInput[] = [],
): string =>
  JSON.stringify({
    ...(JSON.parse(serializeTargets(targets)) as object),
    recipe,
    exactLoad,
    modes: pruneModes(modes),
    ...(vehicles.length > 0 ? { vehicles: vehicles.map(serializeVehicle) } : {}),
  });

export function loadChain(old: Saved): ChainState {
  try {
    return parseChain(localStorage.getItem(TARGETS_KEY), localStorage.getItem(TARGETS_KEY_V1), old);
  } catch {
    return parseChain(null, null, old);
  }
}

/** Пишется только targets.v2; targets.v1 остаётся как был (для отката на старую версию сайта). */
export function saveChain(
  targets: readonly TargetInput[],
  recipe: Record<string, string>,
  exactLoad: Record<string, boolean> = {},
  modes: ResourceModes = {},
  vehicles: readonly VehicleTargetInput[] = [],
): void {
  try {
    localStorage.setItem(TARGETS_KEY, serializeChain(targets, recipe, exactLoad, modes, vehicles));
  } catch {
    // localStorage недоступен — работаем без запоминания
  }
}

// ---------------------------------------------------------------------------
// Переопределение производителя для цепочки (поверх «по умолчанию» из настроек)
// ---------------------------------------------------------------------------

/**
 * Производитель ресурса по умолчанию — как его выбрал бы расчёт с настройками (settingsRecipe, год, качество, техника).
 * «Меньше всего рабочих»: умолчание — только запись в настройках; без неё выбор зависит от спроса, умолчания нет (undefined).
 */
const defaultOf = (data: GameData, resource: string, settingsRecipe: Record<string, string>, opts: OutputOptions, mode: ProducerMode) =>
  mode === "minWorkers" && settingsRecipe[resource] === undefined ? undefined : selectedProducer(data, resource, settingsRecipe, opts)?.id;

/**
 * Выбор в таблице: совпадает с умолчанием из настроек → записи нет, иначе ресурс → id здания.
 * В режиме «меньше всего рабочих» без записи в настройках выбор всегда записывается: здание закрепляется вместо автовыбора.
 */
export function setOverride(
  data: GameData,
  overrides: Record<string, string>,
  resource: string,
  buildingId: string,
  settingsRecipe: Record<string, string>,
  opts: OutputOptions,
  mode: ProducerMode = "fixed",
): Record<string, string> {
  const next = { ...overrides };
  if (defaultOf(data, resource, settingsRecipe, opts, mode) === buildingId) delete next[resource];
  else next[resource] = buildingId;
  return next;
}

/**
 * Сверка с данными и настройками: отбрасываются здания, которые не производят ресурс (или стали obsolete/hidden),
 * и записи, совпавшие с умолчанием (например, после смены умолчания в настройках). Здание мода, которого нет в данных
 * (мод не загружен или выключен), — «в ожидании»: запись остаётся (choiceStatus). Ничего не изменилось → тот же объект.
 */
export function pruneOverrides(
  data: GameData,
  overrides: Record<string, string>,
  settingsRecipe: Record<string, string>,
  opts: OutputOptions,
  mode: ProducerMode = "fixed",
): Record<string, string> {
  const keep = Object.entries(overrides).filter(
    ([r, id]) => choiceStatus(data, id, (x) => producersOf(data, r).some((b) => b.id === x) && defaultOf(data, r, settingsRecipe, opts, mode) !== x) !== "drop",
  );
  return keep.length === Object.keys(overrides).length ? overrides : Object.fromEntries(keep);
}

// ---------------------------------------------------------------------------
// «Без излишков» для отдельного ресурса (поверх общего переключателя)
// ---------------------------------------------------------------------------

/** Переключатель в строке: совпадает с общим → записи нет, иначе ресурс → значение. */
export function setExactOverride(overrides: Record<string, boolean>, resource: string, value: boolean, global: boolean): Record<string, boolean> {
  const next = { ...overrides };
  if (value === global) delete next[resource];
  else next[resource] = value;
  return next;
}

/** После смены общего переключателя: записи, совпавшие с ним, удаляются. Ничего не изменилось → тот же объект. */
export function pruneExactOverrides(overrides: Record<string, boolean>, global: boolean): Record<string, boolean> {
  const keep = Object.entries(overrides).filter(([, v]) => v !== global);
  return keep.length === Object.keys(overrides).length ? overrides : Object.fromEntries(keep);
}

// ---------------------------------------------------------------------------
// Режим ресурса: «Производить» / «Уже есть» / «Импорт»
// ---------------------------------------------------------------------------

/** Число из поля «Сколько есть» (запятая или точка): > 0 и конечное, иначе null. */
export function parseAmount(raw: string): number | null {
  const v = raw.trim() === "" ? NaN : Number(raw.trim().replace(",", "."));
  return Number.isFinite(v) && v > 0 ? v : null;
}

export const modeOf = (modes: ResourceModes, resource: string): ResourceMode => modes[resource]?.mode ?? "build";

/**
 * Ресурсы, у которых в данных нет ни одного производителя (с устаревшими зданиями), — сейчас зерно. Режим по умолчанию
 * у них «Импорт» (2.2c, итерация 3): ядро и так ввозит их с причиной noProducer, интерфейс показывает это режимом,
 * а не предупреждением. Порядок: ручная запись → «Уже есть» из статистики → умолчание. Трудодни линий (line:*) — не ресурс выбора: режима у них нет.
 */
export function noProducerResources(data: GameData, dlcs?: readonly DlcId[], recipe: Readonly<Record<string, string>> = {}): ReadonlySet<string> {
  // Производители выключенных DLC не считаются: ресурс без остальных — в импорт (S-79, Q3). Явный выбор такого здания (recipe) остаётся
  // в силе (Q2): ядро его строит с предупреждением, поэтому режим «Импорт» по умолчанию ему не нужен.
  return new Set(
    Object.keys(data.resources).filter((r) => {
      if (isLineResource(r)) return false;
      const all = producersOf(data, r, { includeObsolete: true });
      return !all.some((b) => buildingDlcOn(b, dlcs) || b.id === recipe[r]);
    }),
  );
}

/** «Уже есть» без действия: не «весь спрос» и число не > 0. Такая запись при сохранении и сравнении чистится. */
const isEmptyEntry = (e: ModeEntry): boolean => e.mode === "existing" && !e.all && parseAmount(e.amount) === null;

/** Запись ресурса: null — записи нет (статистика или «Производить»). Остальные ресурсы не трогаются. */
export function setMode(modes: ResourceModes, resource: string, entry: ModeEntry | null): ResourceModes {
  const next = { ...modes };
  if (entry === null) delete next[resource];
  else next[resource] = entry;
  return next;
}

/** Убирает записи режима у перечисленных ресурсов (кнопка «Сбросить режимы вне цепочки»); остальные записи остаются. Нечего убирать — тот же объект. */
export function resetModes(modes: ResourceModes, resources: readonly string[]): ResourceModes {
  const drop = new Set(resources);
  const keep = Object.entries(modes).filter(([r]) => !drop.has(r));
  return keep.length === Object.keys(modes).length ? modes : Object.fromEntries(keep);
}

/** Пустые записи («Уже есть» без числа и без «весь спрос») убираются. Ничего не изменилось → тот же объект. */
export function pruneModes(modes: ResourceModes): ResourceModes {
  const keep = Object.entries(modes).filter(([, e]) => !isEmptyEntry(e));
  return keep.length === Object.keys(modes).length ? modes : Object.fromEntries(keep);
}

/**
 * Режимы для расчёта (ChainInput.imports и existing): «Импорт» → imports; «Уже есть» с «Всё» → "all", иначе число из поля
 * (неверное — записи нет). stats — остаток из статистики сохранения (ресурс → число, уже отобранный statsLayer): действует,
 * только если у ресурса нет ручной записи (в том числе { mode: "build" }).
 */
export function modesToInput(modes: ResourceModes, stats: Readonly<Record<string, number>> = {}): { imports: string[]; existing: Record<string, number | "all"> } {
  const imports: string[] = [];
  const existing: Record<string, number | "all"> = {};
  for (const [r, v] of Object.entries(stats)) if (modes[r] === undefined && v > 0) existing[r] = v;
  for (const [r, e] of Object.entries(modes)) {
    if (e.mode === "import") imports.push(r);
    else if (e.mode === "build") continue;
    else if (e.all) existing[r] = "all";
    else {
      const n = parseAmount(e.amount);
      if (n !== null) existing[r] = n;
    }
  }
  return { imports, existing };
}

/**
 * Рецепт для расчёта: настройки, поверх — переопределения цепочки. В режиме «меньше всего рабочих» цель в режиме «зданий»
 * без записи закрепляется за фиксированным умолчанием: N зданий посчитаны по выпуску этого здания (resolveInput), и автовыбор
 * не должен подменить его другим.
 */
export function chainRecipe(
  data: GameData,
  settingsRecipe: Record<string, string>,
  overrides: Record<string, string>,
  targets: readonly { resource: string; targetMode: TargetMode }[],
  opts: OutputOptions,
  mode: ProducerMode,
): Record<string, string> {
  const recipe = { ...settingsRecipe, ...overrides };
  if (mode !== "minWorkers") return recipe;
  for (const t of targets) {
    if (t.targetMode !== "buildings" || recipe[t.resource] !== undefined) continue;
    const p = selectedProducer(data, t.resource, recipe, opts);
    if (p) recipe[t.resource] = p.id;
  }
  return recipe;
}

/** Новая цель: первый ресурс из списка (порядок сетки), которого ещё нет среди целей; режим «зданий = 1». null — достигнут максимум. */
export function newTarget(targets: readonly TargetInput[], resources: readonly string[]): TargetInput | null {
  if (targets.length >= MAX_TARGETS) return null;
  const used = new Set(targets.map((t) => t.resource));
  return defaultTarget(resources.find((r) => !used.has(r)) ?? resources[0] ?? DEFAULT_RESOURCE);
}

/** Строка поля для текущего режима. */
export const targetRaw = (t: TargetInput): string => (t.targetMode === "buildings" ? t.buildings : t.perDay);

/** Цель строки: т/день и зданий при выпуске одного здания outPerBuilding. */
export const resolveInput = (t: TargetInput, outPerBuilding: number): Target => resolveTarget(t.targetMode, targetRaw(t), outPerBuilding);

/**
 * Смена режима сохраняет цель: «3 здания» → «3 × выпуск т/день», «10 т/день» → ⌈10 / выпуск⌉ зданий.
 * Неверный ввод — только режим меняется.
 */
export function switchMode(t: TargetInput, mode: TargetMode, outPerBuilding: number): TargetInput {
  if (mode === t.targetMode) return t;
  const cur = resolveInput(t, outPerBuilding);
  const next = { ...t, targetMode: mode };
  if (mode === "perDay" && cur.perDay !== null && cur.perDay > 0) next.perDay = perDayFieldValue(cur.perDay);
  else if (mode === "buildings" && cur.buildings !== null) next.buildings = String(Math.max(1, Math.ceil(cur.buildings - 1e-9)));
  return next;
}

/** Смена ресурса: в режиме «т/день» поле становится выпуском одного здания нового производителя. */
export function changeResource(t: TargetInput, resource: string, outPerBuilding: number): TargetInput {
  return t.targetMode === "perDay" ? { ...t, resource, perDay: perDayFieldValue(outPerBuilding) } : { ...t, resource };
}

/** Число для поля без хвоста float (0.1 + 0.2 → «0.3»). */
export const fieldNumber = (v: number): string => String(Number(v.toFixed(6)));

/**
 * Сумма двух целей с одним ресурсом (S-15): режим и место — у into. Оба в «зданиях» — зданий сумма;
 * оба в «т/день» — т/день сумма; режимы разные — «т/день» (N зданий × выпуск одного здания + т/день), иначе дробь зданий.
 * Неверный ввод в одной из строк не добавляет ничего; неверен into — берётся значение from.
 */
export function addTarget(into: TargetInput, from: TargetInput, outPerBuilding: number): TargetInput {
  const a = resolveInput(into, outPerBuilding);
  const b = resolveInput(from, outPerBuilding);
  // Флажок «покрывает нужды цепочки» у слитой цели — если он был у любой из двух.
  const covers = into.coversChain || from.coversChain ? { coversChain: true } : {};
  if (b.perDay === null) return { ...into, ...covers };
  if (a.perDay === null) return { ...into, ...covers, targetMode: from.targetMode, perDay: from.perDay, buildings: from.buildings };
  if (into.targetMode === "buildings" && from.targetMode === "buildings") return { ...into, ...covers, buildings: String(a.buildings! + b.buildings!) };
  return { ...into, ...covers, targetMode: "perDay", perDay: fieldNumber(a.perDay + b.perDay) };
}

/**
 * Цели с одним ресурсом сливаются в одну строку (S-15): остаётся строка keepKey (если она среди повторов),
 * иначе первая по порядку; значение — addTarget. Повторов нет → тот же массив.
 */
export function mergeDuplicateTargets<T extends TargetInput & { key: number }>(targets: readonly T[], outOf: (resource: string) => number, keepKey?: number): T[] {
  const groups = new Map<string, T[]>();
  for (const t of targets) groups.set(t.resource, [...(groups.get(t.resource) ?? []), t]);
  if ([...groups.values()].every((g) => g.length === 1)) return targets as T[];
  const out: T[] = [];
  for (const t of targets) {
    const g = groups.get(t.resource)!;
    const keep = g.find((x) => x.key === keepKey) ?? g[0]!;
    if (t !== keep) continue;
    let merged: T = keep;
    for (const x of g) if (x !== keep) merged = { ...(addTarget(merged, x, outOf(t.resource)) as T), key: keep.key };
    out.push(merged);
  }
  return out;
}

/**
 * Цель «N зданий» — здания на вывоз (S-14): внутренний спрос цепочки строится сверх них. Возвращает всего зданий ресурса
 * в расчёте, если их больше N (иначе undefined); только если узел посчитан тем же зданием, что показано у цели.
 */
export function totalBuilt(result: Pick<ChainResult, "nodes"> | null, resource: string, producerId: string, buildings: number): number | undefined {
  const node = result?.nodes[resource];
  return node && node.producerId === producerId && node.built > buildings ? node.built : undefined;
}

/** Цель, посчитанная для расчёта, с тем, как её ввели (для строки-перечня). */
export interface ResolvedTarget extends ChainTarget {
  mode: TargetMode;
  /** Зданий в режиме «зданий». */
  buildings: number | null;
}

export interface TargetLabel {
  resource: string;
  name: string;
  icon?: string;
  /** «43,20 т/день» или «2 здания». */
  text: string;
}

/** Строка-перечень над таблицей: «Сталь 43,20 т/день · Электродетали 2 здания» — в том виде, как цель введена. */
export function targetLabels(data: GameData, targets: readonly ResolvedTarget[], lang: Lang): TargetLabel[] {
  return targets.map((t) => ({
    resource: t.resource,
    name: resourceName(data, t.resource, lang),
    icon: data.resources[t.resource]?.icon,
    text: t.mode === "buildings" && t.buildings !== null ? formatBuildings(t.buildings, lang) : `${formatTons(t.perDay, lang)} ${perDayUnit(data, t.resource, lang)}`,
  }));
}

// ---------------------------------------------------------------------------
// Цели-техника (этап «Техника», шаг 4, этап 3; план 2.2.0, п. 4.1, 5)
// ---------------------------------------------------------------------------

/**
 * Строка цели-техники: id модели, количество (строка поля) и режим. period "buildings" — amount это число линий (целое ≥ 1) выбранного
 * вида, работающих на полную мощность; иначе — штук за месяц / год.
 */
export interface VehicleTargetInput {
  model: string;
  amount: string;
  period: VehicleTargetMode;
  /**
   * Режим «зданий» (итерация 3, п. 4): ряд завода — 1–5 моделей одного вида линии с весами (доля = вес / сумма). models[0].model = model.
   * Нет поля — одна модель (model) с долей 100 % (старые сохранения). В режимах «в месяц / в год» поля нет.
   */
  models?: FactoryModel[];
  /** Ordered batches. Absence preserves legacy workday shares. */
  queue?: FactoryBatch[];
}

/** Модель ряда завода: id и вес (доля мощности линии = вес / сумма весов ряда). */
export interface FactoryModel {
  model: string;
  weight: number;
}

/** Запись цели-техники в хранилище и в сохранённой цепочке: models пишется только в режиме «зданий». */
export const serializeVehicle = ({ model, amount, period, models, queue }: VehicleTargetInput): VehicleTargetInput => ({
  model,
  amount,
  period,
  ...(period === "buildings" && queue ? { queue: queue.map(({ model, count }) => ({ model, count })) } :
    period === "buildings" && models && models.length > 0 ? { models: models.map((m) => ({ model: m.model, weight: m.weight })) } : {}),
});

/** Ряд моделей строки: у «зданий» — models (или одна model с весом 1); в периодах — одна модель. */
export const factoryModelsOf = (v: Pick<VehicleTargetInput, "model" | "period" | "models" | "queue">): FactoryModel[] =>
  v.period === "buildings" && v.queue ? v.queue.map(({ model }) => ({ model, weight: 1 })) :
  v.period === "buildings" && v.models && v.models.length > 0 ? v.models : [{ model: v.model, weight: 1 }];

/** Новая цель-техника: один завод, в очереди одна машина. */
export const defaultVehicleTarget = (model: string): VehicleTargetInput => ({ model, amount: "1", period: "buildings", queue: [{ model, count: 1 }] });

const isPeriod = (v: unknown): v is VehicleTargetMode => v === "buildings" || v === "month" || v === "year";

/** Одна запись из хранилища; неверная (нет model, period не из двух, amount не строка и не число) — null. */
export function parseVehicleTarget(v: unknown): VehicleTargetInput | null {
  if (!isObj(v) || typeof v.model !== "string" || v.model === "" || !isPeriod(v.period)) return null;
  const amount = typeof v.amount === "string" ? v.amount : typeof v.amount === "number" && Number.isFinite(v.amount) ? String(v.amount) : null;
  if (amount === null) return null;
  if (v.period === "buildings" && v.queue !== undefined) {
    if (!Array.isArray(v.queue) || !v.queue.length || v.queue.length > MAX_FACTORY_QUEUE) return null;
    const queue: FactoryBatch[] = [];
    for (const b of v.queue) {
      if (!isObj(b) || typeof b.model !== "string" || !b.model || typeof b.count !== "number" || !Number.isSafeInteger(b.count) || b.count < 1) return null;
      queue.push({ model: b.model, count: b.count });
    }
    return { model: queue[0]!.model, amount, period: v.period, queue };
  }
  const models = v.period === "buildings" ? parseFactoryModels(v.models) : [];
  if (models.length === 0) return { model: v.model, amount, period: v.period };
  return { model: models[0]!.model, amount, period: v.period, models };
}

/** Ряд завода из хранилища: неверные записи (нет id, вес не число или ≤ 0) и повторы отбрасываются, больше MAX_FACTORY_MODELS — обрезаются. */
export function parseFactoryModels(v: unknown): FactoryModel[] {
  if (!Array.isArray(v)) return [];
  const out: FactoryModel[] = [];
  for (const m of v) {
    if (!isObj(m) || typeof m.model !== "string" || m.model === "" || typeof m.weight !== "number" || !(m.weight > 0) || !Number.isFinite(m.weight)) continue;
    if (out.some((x) => x.model === m.model)) continue;
    out.push({ model: m.model, weight: m.weight });
  }
  return out.slice(0, MAX_FACTORY_MODELS);
}

/** Поле vehicles: не список → []; неверные записи отбрасываются, больше MAX_VEHICLE_TARGETS — обрезаются. С каталогом не сверяется. */
export function parseVehicleTargets(v: unknown): VehicleTargetInput[] {
  if (!Array.isArray(v)) return [];
  return v.map(parseVehicleTarget).filter((x): x is VehicleTargetInput => x !== null).slice(0, MAX_VEHICLE_TARGETS);
}

/**
 * Количество из поля (запятая или точка): > 0 и конечное, иначе null (пусто, ≤ 0, не число — aria-invalid).
 * В режиме «зданий» (period передан) — только целое ≥ 1.
 */
export function vehicleAmount(t: Pick<VehicleTargetInput, "amount"> & { period?: VehicleTargetMode }): number | null {
  const a = parseAmount(t.amount);
  if (a === null) return null;
  return t.period === "buildings" && !(Number.isInteger(a) && a >= 1) ? null : a;
}

/**
 * Штук в сутки по строке; неверный ввод — null. В режиме «зданий» — N × pace (pace — темп одной линии модели, шт/сут;
 * null — не известен: модель «не считается» или каталог не загружен → 0, цель в расчёт не входит).
 */
export function vehiclePerDay(t: Pick<VehicleTargetInput, "amount" | "period">, pace: number | null = null): number | null {
  const a = vehicleAmount(t);
  if (a === null) return null;
  if (t.period === "buildings") return pace !== null && pace > 0 ? a * pace : 0;
  return unitsPerDay(a, t.period);
}

/** Сколько штук в сутки даёт строка, выраженное в её единицах: «зданий» — линий (шт/сут / pace), иначе штук за период. */
const perDayToAmount = (perDay: number, period: VehicleTargetMode, pace: number | null): number | null =>
  period === "buildings" ? (pace !== null && pace > 0 ? Math.ceil(perDay / pace - 1e-9) : null) : perDay / unitsPerDay(1, period);

/**
 * Одна строка на модель: строки с одной моделью сливаются в первую по порядку (её место и период), количество — сумма в шт/сут,
 * пересчитанная в период первой строки. Неверный ввод одной из строк ничего не добавляет; неверна первая — берётся значение другой
 * (в её период). Повторов нет → тот же массив. Режим «зданий»: линии суммируются; смесь с периодом переводится через pace(model)
 * (темп одной линии, шт/сут; нет — строка ничего не добавляет), линий — вверх до целого.
 */
export function mergeVehicleTargets<T extends VehicleTargetInput>(list: readonly T[], pace: (model: string) => number | null = () => null): T[] {
  const seen = new Map<string, number>();
  const out: T[] = [];
  for (const v of list) {
    // Завод с несколькими моделями (итерация 3, п. 4) ни во что не сливается и ничего не принимает: модель в нём — часть ряда.
    if (v.queue || (v.models?.length ?? 0) > 1) {
      out.push(v);
      continue;
    }
    const i = seen.get(v.model);
    if (i === undefined) {
      seen.set(v.model, out.length);
      out.push(v);
      continue;
    }
    const into = out[i]!;
    const p = pace(v.model);
    const add = vehiclePerDay(v, p);
    if (add === null) continue;
    const cur = vehiclePerDay(into, p) ?? 0;
    const total = perDayToAmount(cur + add, into.period, p);
    if (total !== null) out[i] = { ...into, amount: fieldNumber(total) };
  }
  return out.length === list.length ? (list as T[]) : out;
}

/**
 * Сверка с каталогом (после загрузки vehicles.json): модели нет → строка удаляется (её id — в unknown, предупреждение unknownVehicle);
 * модель «не считается» остаётся (пометка в строке, в расчёт не входит). Ничего не удалено → тот же массив.
 */
export function pruneUnknownVehicles<T extends VehicleTargetInput>(list: readonly T[], has: (model: string) => boolean): { list: T[]; unknown: string[] } {
  const unknown: string[] = [];
  let changed = false;
  const out: T[] = [];
  for (const v of list) {
    if (v.queue) {
      out.push(v); // Q-29: сохраняем недоступные позиции до восстановления модели.
      continue;
    }
    // Завод: неизвестные модели выпадают из ряда, строка остаётся, пока в ряду есть известные.
    const models = v.period === "buildings" && v.models ? v.models : undefined;
    const ids = models ? models.map((m) => m.model) : [v.model];
    const bad = ids.filter((m) => !has(m));
    if (bad.length === 0) {
      out.push(v);
      continue;
    }
    unknown.push(...bad);
    changed = true;
    if (!models) continue;
    const kept = models.filter((m) => has(m.model));
    if (kept.length > 0) out.push({ ...v, model: kept[0]!.model, models: kept });
  }
  return { list: changed ? out : (list as T[]), unknown };
}
