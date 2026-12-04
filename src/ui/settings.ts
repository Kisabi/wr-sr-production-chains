// Раздел «Настройки»: вода, техника карьеров и производитель по умолчанию. Хранение — localStorage (settings.v1).
import {
  buildingFlows,
  DEFAULT_WELL_QUALITY,
  buildingOutput,
  defaultProducer,
  producersOf,
  resolveMachines,
  usesMachines,
  vehiclesFor,
  type Building,
  type GameData,
  type MachineChoice,
  type ProducerMode,
  type WaterOptions,
} from "../core";
import type { Lang } from "../i18n";
import { formatTons } from "./format";
import { buildingLabels, type Dlc, isSelectable, resourceName, vehicleName } from "./names";
import { machineGroups, machineOptions, type MachineRow } from "./viewModel";

export const SETTINGS_KEY = "wrsr-chains:settings.v1";

export interface Settings {
  /** Техника по id здания (только здания с vehicles.miningSkill); нет записи → по умолчанию. */
  machines: Record<string, MachineChoice>;
  /** Производитель: ресурс → id здания; нет записи → defaultProducer. */
  recipe: Record<string, string>;
  /** Вода: качество скважин, % (0–100). Станции очистки всегда в цепочке; их химикаты — переключатель «Исключить потребление ресурсов очистки» над таблицей. */
  water: WaterSettings;
  /** Вид таблицы зданий. */
  table: TableSettings;
  /** Выбор здания для ресурса без записи в recipe: фиксированный (defaultProducer) или «меньше всего рабочих». */
  producerMode: ProducerMode;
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
}

export const defaultTable = (): TableSettings => ({ buildingName: "iconName" });

export interface WaterSettings {
  /** Качество воды скважин, % (0–100). */
  quality: number;
}

export const defaultWater = (): WaterSettings => ({ quality: Math.round(DEFAULT_WELL_QUALITY * 100) });
export const emptySettings = (): Settings => ({ machines: {}, recipe: {}, water: defaultWater(), table: defaultTable(), producerMode: DEFAULT_PRODUCER_MODE });

export const isWaterQuality = (v: number): boolean => Number.isFinite(v) && v >= 0 && v <= 100;

/**
 * Настройки воды + переключатель «Исключить потребление ресурсов очистки» → вход ядра (качество 0–1).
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
    s.producerMode !== DEFAULT_PRODUCER_MODE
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
  // Режим выбора здания: нет поля или неизвестное значение (старые settings.v1) → «меньше всего рабочих».
  const producerMode = PRODUCER_MODES.includes(s.producerMode as ProducerMode) ? (s.producerMode as ProducerMode) : DEFAULT_PRODUCER_MODE;
  return { machines: machines as Record<string, MachineChoice>, recipe: recipe as Record<string, string>, water, table, producerMode };
}

/**
 * Сверка с данными игры: молча отбрасываются здания и машины, которых нет (или которые стали
 * obsolete/hidden), производители, которые больше не делают ресурс, и техника без нужного навыка.
 */
export function sanitizeSettings(data: GameData, s: Settings): Settings {
  const machines: Record<string, MachineChoice> = {};
  for (const [id, c] of Object.entries(s.machines)) {
    const b = data.buildings[id];
    if (!b || !isSelectable(b) || !usesMachines(b)) continue;
    const known = vehiclesFor(data, b);
    if (Array.isArray(c.slots)) machines[id] = { ...c, slots: c.slots.map((v) => (known.some((k) => k.id === v) ? v : "")) };
    else if (known.some((v) => v.id === c.vehicleId)) machines[id] = c;
  }
  const recipe: Record<string, string> = {};
  for (const [r, id] of Object.entries(s.recipe)) {
    if (producersOf(data, r).some((b) => b.id === id)) recipe[r] = id;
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
  return defaultProducer(producersOf(data, resource), resource, outputOf)?.id;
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

export function machineSettingsRows(data: GameData, machines: Record<string, MachineChoice>, lang: Lang): MachineRow[] {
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
        buildingId: b.id, buildingName: l.name, dlc: l.dlc, title: l.title, icon: b.icon,
        slots: m.slots, noWorkers: m.noWorkers, max: m.max, options,
      };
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
  /** Переработка отходов: значок «♻». */
  recycling: boolean;
  /** id здания — подсказка. */
  title: string;
  icon?: string;
  workers: number;
  inputs: FlowChip[];
  outputs: FlowChip[];
  isDefault: boolean;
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
}

/**
 * Ресурсы, у которых больше одного видимого производителя, по названию. Потоки — на одно здание
 * при заданном годе, качестве и технике из настроек (как в расчёте).
 */
export function producerChoices(
  data: GameData,
  s: Settings,
  opts: { year: number; quality: number },
  lang: Lang,
): ProducerChoice[] {
  const labels = buildingLabels(data, lang);
  const chip = (resource: string, v: number): FlowChip => ({
    resource, name: resourceName(data, resource, lang), icon: data.resources[resource]?.icon, perDay: formatTons(v, lang),
  });
  const out: ProducerChoice[] = [];
  for (const resource of Object.keys(data.resources)) {
    const producers = producersOf(data, resource);
    if (producers.length < 2) continue;
    const def = defaultProducer(producers, resource, (b) => buildingOutput(data, b, resource, { ...opts, machines: s.machines }))?.id;
    const auto = s.producerMode === "minWorkers";
    const selected = producers.some((b) => b.id === s.recipe[resource]) ? s.recipe[resource]! : auto ? AUTO_PRODUCER : (def ?? producers[0]!.id);
    const options = producers.map((b): ProducerOption => {
      const m = resolveMachines(data, b.id, s.machines[b.id]);
      const f = buildingFlows(b, { ...opts, machineSkill: m?.skillTotal ?? 0 });
      const l = labels[b.id]!;
      return {
        id: b.id, name: l.short, dlc: l.dlc, recycling: b.recycling === true, title: l.title, icon: b.icon, workers: b.workers,
        inputs: [...f.inputs].map(([r, v]) => chip(r, v)),
        outputs: [...f.outputs].map(([r, v]) => chip(r, v)),
        isDefault: !auto && b.id === def,
      };
    });
    // Умолчание первым, дальше по названию; переработка отходов — в конце.
    options.sort((x, y) => Number(y.isDefault) - Number(x.isDefault) || Number(x.recycling) - Number(y.recycling) || x.name.localeCompare(y.name, lang));
    out.push({ resource, name: resourceName(data, resource, lang), icon: data.resources[resource]?.icon, selected, auto, options });
  }
  return out.sort((x, y) => x.name.localeCompare(y.name, lang));
}
