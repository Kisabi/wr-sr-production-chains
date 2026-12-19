// Раздел «Настройки»: вода, техника карьеров и производитель по умолчанию. Хранение — localStorage (settings.v1).
import {
  autoOf,
  buildingDlc,
  DLC_IDS,
  dlcEnabled,
  buildingFlows,
  DEFAULT_WELL_QUALITY,
  buildingOutput,
  defaultProducer,
  producersOf,
  resolveMachines,
  usesMachines,
  vehiclesFor,
  isWorkshopBuilding,
  outputWorkers,
  workshopItemId,
  type Building,
  type DlcId,
  type GameData,
  type MachineChoice,
  type ProducerMode,
  type WaterOptions,
} from "../core";
import { dicts, fill, type Lang } from "../i18n";
import { choiceStatus, isPendingMiningVehicle, isPendingMod } from "./mods/pending";
import type { StoredMod } from "./mods/store";
import { buildingLabels, type Dlc, isSelectable, resourceName, vehicleName } from "./names";
import { formatInt, formatTons } from "./format";
import { buildingCard, machineOptions, pickSide, staffText, type BuildingCard, type CardFlowOptions, type MachineRow, type PickSide } from "./viewModel";

export const SETTINGS_KEY = "wrsr-chains:settings.v1";

export interface Settings {
  /** Техника по id здания (только здания с vehicles.miningSkill); нет записи → по умолчанию. */
  machines: Record<string, MachineChoice>;
  /** Производитель: ресурс → id здания; нет записи → defaultProducer. */
  recipe: Record<string, string>;
  /** Вода: качество скважин, % (0–100). Станции очистки всегда в цепочке; их химикаты — переключатель «Не учитывать химикаты коммуникаций» над таблицей. */
  water: WaterSettings;
  /** Вид таблицы зданий. */
  table: TableSettings;
  /** Выбор здания для ресурса без записи в recipe: фиксированный (defaultProducer) или «меньше всего рабочих». */
  producerMode: ProducerMode;
  /** «Здания модов в автовыборе»: по умолчанию выкл. — здания модов берутся только явным выбором (ChainInput.modsInAuto). */
  modsInAuto: boolean;
  /** «Гужевые здания в автовыборе»: по умолчанию выкл. — гужевые здания берутся только явным выбором (ChainInput.horseInAuto). */
  horseInAuto: boolean;
  /**
   * «Какие DLC есть» (S-79): включённые DLC; по умолчанию оба. Здания и модели выключенных DLC скрыты из списков и не берутся автовыбором
   * (ChainInput.dlcs); явный выбор на них остаётся с предупреждением. Глобальная настройка: сохранённые цепочки её не хранят.
   */
  dlcs: DlcId[];
}

export const PRODUCER_MODES: readonly ProducerMode[] = ["fixed", "minWorkers"];
export const DEFAULT_PRODUCER_MODE: ProducerMode = "minWorkers";
/** Значение радиокнопки «Авто» в карточках производителя (режим «меньше всего рабочих»). */
export const AUTO_PRODUCER = "auto";

/** Название здания в таблице: иконка и название или только иконка (название — в title и aria-label). */
export type BuildingNameMode = "iconName" | "icon";
export const BUILDING_NAME_MODES: readonly BuildingNameMode[] = ["iconName", "icon"];

export interface TableSettings {
  buildingName: BuildingNameMode;
  /** Таблица «Здания»: «Подробно» (все колонки, шапка в два уровня); false — «Кратко» (по умолчанию). */
  detail: boolean;
}

export const defaultTable = (): TableSettings => ({ buildingName: "iconName", detail: false });

export interface WaterSettings {
  /** Качество воды скважин, % (0–100). */
  quality: number;
}

export const defaultWater = (): WaterSettings => ({ quality: Math.round(DEFAULT_WELL_QUALITY * 100) });
export const DEFAULT_MODS_IN_AUTO = false;
export const DEFAULT_HORSE_IN_AUTO = false;
/** Все DLC включены (старые сохранения читаются так же). */
export const defaultDlcs = (): DlcId[] => [...DLC_IDS];
export const emptySettings = (): Settings => ({
  machines: {}, recipe: {}, water: defaultWater(), table: defaultTable(), producerMode: DEFAULT_PRODUCER_MODE, modsInAuto: DEFAULT_MODS_IN_AUTO, horseInAuto: DEFAULT_HORSE_IN_AUTO, dlcs: defaultDlcs(),
});

/** Включить или выключить DLC; порядок списка — как в DLC_IDS. */
export const setDlc = (s: Settings, dlc: DlcId, on: boolean): Settings => ({ ...s, dlcs: DLC_IDS.filter((d) => (d === dlc ? on : s.dlcs.includes(d))) });

export const isWaterQuality = (v: number): boolean => Number.isFinite(v) && v >= 0 && v <= 100;

/**
 * Настройки воды + переключатель «Не учитывать химикаты коммуникаций» → вход ядра (качество 0–1).
 * Водоочистные на сайте всегда в цепочке (treat); переключатель только убирает их химикаты из спроса.
 */
export const waterOptions = (w: WaterSettings, excludeTreatmentChemicals: boolean): WaterOptions => ({
  treat: true,
  quality: w.quality / 100,
  skipTreatmentConsumables: excludeTreatmentChemicals,
});

/** Отличаются ли настройки от умолчаний (есть что сбрасывать). */
export function settingsChanged(s: Settings): boolean {
  const d = defaultWater();
  return (
    Object.keys(s.machines).length > 0 ||
    Object.keys(s.recipe).length > 0 ||
    s.water.quality !== d.quality ||
    s.table.buildingName !== defaultTable().buildingName ||
    s.table.detail !== defaultTable().detail ||
    s.producerMode !== DEFAULT_PRODUCER_MODE ||
    s.modsInAuto !== DEFAULT_MODS_IN_AUTO ||
    s.horseInAuto !== DEFAULT_HORSE_IN_AUTO ||
    DLC_IDS.some((d) => !s.dlcs.includes(d))
  );
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isChoice = (v: unknown): v is MachineChoice =>
  isObj(v) && typeof v.vehicleId === "string" && typeof v.count === "number" && (v.slots === undefined || (Array.isArray(v.slots) && v.slots.every((x) => typeof x === "string")));

/** Разбор JSON: неверная структура отбрасывается. Чистая функция, данные игры не проверяет. */
export function parseSettings(raw: string | null): Settings {
  let s: unknown;
  try {
    s = raw ? JSON.parse(raw) : null;
  } catch {
    return emptySettings();
  }
  if (!isObj(s)) return emptySettings();
  const machines = isObj(s.machines) ? Object.fromEntries(Object.entries(s.machines).filter(([, c]) => isChoice(c))) : {};
  const recipe = isObj(s.recipe) ? Object.fromEntries(Object.entries(s.recipe).filter(([, id]) => typeof id === "string")) : {};
  // Вода: каждое поле отдельно, неверное → умолчание (старые settings.v1 воды не знают).
  const water = defaultWater();
  if (isObj(s.water)) {
    if (typeof s.water.quality === "number" && isWaterQuality(s.water.quality)) water.quality = s.water.quality;
  }
  // Таблица: неизвестный режим → умолчание (старые settings.v1 таблицы не знают).
  const table = defaultTable();
  if (isObj(s.table) && BUILDING_NAME_MODES.includes(s.table.buildingName as BuildingNameMode)) table.buildingName = s.table.buildingName as BuildingNameMode;
  if (isObj(s.table) && s.table.detail === true) table.detail = true;
  // Режим выбора здания: нет поля или неизвестное значение (старые settings.v1) → «меньше всего рабочих».
  const producerMode = PRODUCER_MODES.includes(s.producerMode as ProducerMode) ? (s.producerMode as ProducerMode) : DEFAULT_PRODUCER_MODE;
  // Здания модов в автовыборе: нет поля или не boolean (старые settings.v1) → выкл.
  const modsInAuto = typeof s.modsInAuto === "boolean" ? s.modsInAuto : DEFAULT_MODS_IN_AUTO;
  // Гужевые здания в автовыборе: нет поля или не boolean (старые settings.v1) → выкл.
  const horseInAuto = typeof s.horseInAuto === "boolean" ? s.horseInAuto : DEFAULT_HORSE_IN_AUTO;
  // DLC: нет поля (старые settings.v1) или не список → все включены; в списке остаются только известные DLC.
  const dlcs = Array.isArray(s.dlcs) ? DLC_IDS.filter((d) => (s.dlcs as unknown[]).includes(d)) : defaultDlcs();
  return { machines: machines as Record<string, MachineChoice>, recipe: recipe as Record<string, string>, water, table, producerMode, modsInAuto, horseInAuto, dlcs };
}

/**
 * Сверка с данными игры: молча отбрасываются здания и машины, которых нет (или которые стали
 * obsolete/hidden), производители, которые больше не делают ресурс, и техника без нужного навыка.
 * Здания и машины модов, которых нет в данных (мод не загружен или выключен), — «в ожидании» (mods/pending.ts).
 */
export function sanitizeSettings(data: GameData, s: Settings): Settings {
  const machines: Record<string, MachineChoice> = {};
  for (const [id, c] of Object.entries(s.machines)) {
    if (isPendingMod(data, id)) {
      machines[id] = c; // мод не загружен — выбор «в ожидании»
      continue;
    }
    const b = data.buildings[id];
    if (!b || !isSelectable(b) || !usesMachines(b)) continue;
    const known = vehiclesFor(data, b);
    if (Array.isArray(c.slots)) machines[id] = { ...c, slots: c.slots.map((v) => (known.some((k) => k.id === v) || isPendingMiningVehicle(data, v) ? v : "")) };
    else if (known.some((v) => v.id === c.vehicleId) || isPendingMiningVehicle(data, c.vehicleId)) machines[id] = c;
  }
  const recipe: Record<string, string> = {};
  for (const [r, id] of Object.entries(s.recipe)) {
    if (choiceStatus(data, id, (x) => producersOf(data, r).some((b) => b.id === x)) !== "drop") recipe[r] = id;
  }
  return { ...s, machines, recipe };
}

export function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(SETTINGS_KEY));
  } catch {
    return emptySettings();
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // localStorage недоступен — работаем без запоминания
  }
}

/** Фиксированное умолчание для ресурса при opts (как defaultProducer в расчёте). */
function fixedDefault(data: GameData, s: Settings, resource: string, opts?: { year: number; quality: number }): string | undefined {
  const outputOf = opts ? (b: Building) => buildingOutput(data, b, resource, { ...opts, machines: s.machines }) : undefined;
  return defaultProducer(producersOf(data, resource), resource, outputOf, autoOf(s))?.id;
}

/**
 * Выбор производителя. «Фиксированный»: совпадает с умолчанием → запись удаляется (умолчание из новых данных подхватится само).
 * «Меньше всего рабочих»: AUTO_PRODUCER удаляет запись, любое здание записывается (закрепляется), даже совпавшее с фиксированным умолчанием.
 * opts — год и качество, при которых умолчание пропускает здания с выпуском ≤ 0 (как в расчёте).
 */
export function setRecipe(
  data: GameData,
  s: Settings,
  resource: string,
  buildingId: string,
  opts?: { year: number; quality: number },
): Settings {
  const recipe = { ...s.recipe };
  const drop = s.producerMode === "minWorkers" ? buildingId === AUTO_PRODUCER : fixedDefault(data, s, resource, opts) === buildingId;
  if (drop) delete recipe[resource];
  else recipe[resource] = buildingId;
  return { ...s, recipe };
}

/**
 * Смена режима. В «фиксированный» записи, совпавшие с умолчанием, удаляются (в «авто» они значили «закрепить»);
 * в «меньше всего рабочих» записи остаются закреплёнными.
 */
export function setProducerMode(data: GameData, s: Settings, mode: ProducerMode, opts?: { year: number; quality: number }): Settings {
  if (mode === s.producerMode) return s;
  const next = { ...s, producerMode: mode };
  if (mode !== "fixed") return next;
  const recipe = Object.fromEntries(Object.entries(s.recipe).filter(([r, id]) => fixedDefault(data, s, r, opts) !== id));
  return { ...next, recipe };
}

// ---------------------------------------------------------------------------
// Техника карьеров: все видимые здания с vehicles.miningSkill
// ---------------------------------------------------------------------------

export function machineSettingsRows(data: GameData, machines: Record<string, MachineChoice>, lang: Lang, mods: readonly StoredMod[] = []): MachineRow[] {
  const labels = buildingLabels(data, lang);
  return Object.values(data.buildings)
    .filter((b) => isSelectable(b) && usesMachines(b))
    .map((b) => ({ b, l: labels[b.id]! }))
    .sort((x, y) => x.l.name.localeCompare(y.l.name, lang))
    .flatMap(({ b, l }) => {
      const m = resolveMachines(data, b.id, machines[b.id]);
      const options = machineOptions(data, b, lang);
      if (!m || options.length === 0) return [];
      const row: MachineRow = {
        buildingId: b.id, buildingName: l.short, dlc: l.dlc, horse: l.horse, title: l.title, icon: b.icon, workers: formatInt(outputWorkers(b), lang),
        slots: m.slots, noWorkers: m.noWorkers, max: m.max, options,
      };
      const selectedChoice = machines[b.id];
      const selected = Array.isArray(selectedChoice?.slots) ? selectedChoice.slots! : (selectedChoice && selectedChoice.count > 0 ? [selectedChoice.vehicleId] : []);
      const pending = [...new Set(selected.filter((vehicleId) => vehicleId && isPendingMiningVehicle(data, vehicleId)))];
      if (pending.length > 0) {
        const names = pending.map((vehicleId) => {
          const itemId = workshopItemId(vehicleId)!;
          const mod = mods.find((x) => x.itemId === itemId);
          const vehicle = mod?.miningVehicles?.find((x) => x.id === vehicleId);
          const slash = vehicleId.indexOf("/");
          const folder = slash >= 0 ? vehicleId.slice(slash + 1) : vehicleId;
          const rawName = vehicle?.nameRaw?.trim();
          const fallbackName = `${mod?.itemName || itemId} · ${folder}`;
          const modelName = rawName && rawName !== fallbackName ? rawName : folder;
          return mod ? `${modelName} · ${mod.itemName || itemId} (${itemId})` : `${folder} (${itemId})`;
        });
        row.warning = fill(dicts[lang].machineModPending, { models: names.join(", ") });
      }
      return [row];
    });
}

// ---------------------------------------------------------------------------
// Производитель по умолчанию
// ---------------------------------------------------------------------------

export interface FlowChip {
  resource: string;
  name: string;
  icon?: string;
  /** т/день одного здания, отформатировано. */
  perDay: string;
}

export interface ProducerOption {
  id: string;
  name: string;
  dlc?: Dlc;
  horse?: boolean;
  /** Переработка отходов: значок «♻». */
  recycling: boolean;
  /** id здания — подсказка. */
  title: string;
  icon?: string;
  /** Люди одного здания: «400» или «400 + 250 с высшим образованием». */
  workers: string;
  inputs: FlowChip[];
  outputs: FlowChip[];
  isDefault: boolean;
  /** Здание мода: в конце блока, с меткой «мод». */
  mod: boolean;
  /** Здание выключенного DLC, но выбрано: остаётся в списке серым с меткой «Нужен DLC …» (выбор не теряется). */
  needsDlc?: DlcId;
  /** Строка «Мод: <ITEM_NAME> (<ITEM_ID>)». */
  modLine?: string;
  /** Карточка здания (общая, как в выборе шахты): по раскрытию строки и рядом со списком. */
  card?: BuildingCard;
  /** Справа в пункте списка: работники и выпуск ресурса одним зданием в день. */
  side?: PickSide;
}

export interface ProducerChoice {
  resource: string;
  name: string;
  icon?: string;
  /** Выбранное здание: recipe; без записи — умолчание («фиксированный») или AUTO_PRODUCER («меньше всего рабочих»). */
  selected: string;
  /** Режим «меньше всего рабочих»: первой идёт карточка «Авто». */
  auto: boolean;
  options: ProducerOption[];
  /** Выбор на здании мода, которого нет в данных («в ожидании»): пометка; нет — нет поля. */
  pending?: string;
  /** Выбор не по умолчанию: есть запись recipe на видимом производителе (метка «изменено»). */
  changed: boolean;
  /** Один производитель: выбора нет, строка только для просмотра (фильтр «Все ресурсы»). */
  single: boolean;
}

/** Фильтр списка производителей: «Есть выбор» (по умолчанию) или «Все ресурсы». */
export type ProducerFilter = "choice" | "all";
export const PRODUCER_FILTERS: readonly ProducerFilter[] = ["choice", "all"];

/**
 * Поиск и фильтр строк «Производителей»: «Есть выбор» скрывает ресурсы с одним производителем (кроме строк «в ожидании»);
 * запрос ищется в названии и id ресурса и в названиях и id зданий, без учёта регистра.
 */
export function filterProducerChoices(list: ProducerChoice[], query: string, filter: ProducerFilter): ProducerChoice[] {
  const q = query.trim().toLocaleLowerCase();
  const has = (x: string) => x.toLocaleLowerCase().includes(q);
  return list.filter(
    (c) =>
      (filter === "all" || !c.single || c.pending !== undefined) &&
      (q === "" || has(c.name) || has(c.resource) || c.options.some((o) => has(o.name) || has(o.id))),
  );
}

/**
 * Ресурсы, у которых больше одного видимого производителя, по названию; all — и ресурсы с одним производителем (single, только просмотр).
 * Потоки и карточки — на одно здание при заданном годе, качестве, технике и воде из настроек (как в расчёте).
 */
export function producerChoices(
  data: GameData,
  s: Settings,
  opts: { year: number; quality: number },
  lang: Lang,
  /** Название здания мода «в ожидании» (из хранилища модов); нет — id. */
  pendingName: (id: string) => string = (id) => id,
  all = false,
): ProducerChoice[] {
  const t = dicts[lang];
  const labels = buildingLabels(data, lang);
  const chip = (resource: string, v: number): FlowChip => ({
    resource, name: resourceName(data, resource, lang), icon: data.resources[resource]?.icon, perDay: formatTons(v, lang),
  });
  const flow: CardFlowOptions = { ...opts, machines: s.machines, wellQuality: s.water.quality / 100 };
  const out: ProducerChoice[] = [];
  for (const resource of Object.keys(data.resources)) {
    // Трудодни линий (line:*) — строки «Трудодни: <линия>» с выбором vanilla / ES (S-75, этап 5); у сухого дока выбора нет —
    // строка только в «Все ресурсы». Это список производителей, не выбор ресурса: isLineResource здесь не фильтрует.
    // Здания выключенных DLC скрыты; выбранное остаётся (серым, с меткой «Нужен DLC …»).
    const wanted = s.recipe[resource];
    const producers = producersOf(data, resource).filter((b) => dlcEnabled(buildingDlc(b), s.dlcs) || b.id === wanted);
    // Выбор «в ожидании» держит строку, даже если производитель теперь один: снять выбор можно только здесь.
    const pendingId = wanted !== undefined && isPendingMod(data, wanted) ? wanted : undefined;
    if (producers.length === 0 || (producers.length < 2 && !all && !pendingId)) continue;
    const def = defaultProducer(producers, resource, (b) => buildingOutput(data, b, resource, { ...opts, machines: s.machines }), autoOf(s))?.id;
    const auto = s.producerMode === "minWorkers";
    const selected = producers.some((b) => b.id === s.recipe[resource]) ? s.recipe[resource]! : auto ? AUTO_PRODUCER : (def ?? producers[0]!.id);
    const options = producers.map((b): ProducerOption => {
      const m = resolveMachines(data, b.id, s.machines[b.id]);
      const f = buildingFlows(b, { ...opts, machineSkill: m?.skillTotal ?? 0 });
      const l = labels[b.id]!;
      return {
        id: b.id, name: l.short, dlc: l.dlc, horse: l.horse, recycling: b.recycling === true, title: l.title, icon: b.icon, workers: staffText(b, lang),
        inputs: [...f.inputs].map(([r, v]) => chip(r, v)),
        outputs: [...f.outputs].map(([r, v]) => chip(r, v)),
        isDefault: !auto && b.id === def,
        mod: isWorkshopBuilding(b),
        ...(!dlcEnabled(buildingDlc(b), s.dlcs) ? { needsDlc: buildingDlc(b)! } : {}),
        ...(b.source.kind === "workshop" ? { modLine: fill(t.cardMod, { name: b.source.itemName ?? "", id: b.source.workshopId ?? "" }) } : {}),
        card: buildingCard(data, b.id, undefined, flow, lang),
        side: pickSide(data, b.id, resource, flow, lang),
      };
    });
    // Умолчание первым, дальше по названию; переработка отходов, затем здания модов — в конце.
    options.sort((x, y) => Number(y.isDefault) - Number(x.isDefault) || Number(x.mod) - Number(y.mod) || Number(x.recycling) - Number(y.recycling) || x.name.localeCompare(y.name, lang));
    const used = selected === AUTO_PRODUCER ? (options.length === 1 ? options[0]!.name : undefined) : options.find((o) => o.id === selected)?.name;
    const pending = pendingId
      ? fill(t.pendingChoice, { building: pendingName(pendingId), id: workshopItemId(pendingId) ?? pendingId, producer: used ?? t.autoBadge })
      : undefined;
    const changed = producers.some((b) => b.id === s.recipe[resource]);
    // У трудодней линии своей иконки нет — иконка линии по умолчанию (vanilla первой).
    // Строка линии — это здание линии (название без «Трудодни:»), значок — здание; значок рабочих игры — только у самого ресурса (итерация 3, п. 2).
    const icon = data.resources[resource]?.unit === "workday" && def ? (data.buildings[def]?.icon ?? data.resources[resource]?.icon) : data.resources[resource]?.icon;
    out.push({ resource, name: resourceName(data, resource, lang), icon, selected, auto, options, changed, single: producers.length < 2, ...(pending ? { pending } : {}) });
  }
  return out.sort((x, y) => x.name.localeCompare(y.name, lang));
}
