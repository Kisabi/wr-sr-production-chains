import { readFixedStock, type FixedStock } from "./fixedStock";
import { isDepositMachine as isMachineId, type DepositMachine } from "../core";
// Состояние интерфейса в localStorage. Любая ошибка доступа — работаем без запоминания.
import type { MachineChoice } from "../core";
import { isLang, type Lang } from "../i18n";
import { isTheme, type Theme } from "./theme";
import { parseUtilityOptions, type UtilityOptions } from "./utilityOptions";
import { parseWasteOptions, type WasteOptions } from "./wasteOptions";
import { isPickerSort, isSortDir, type PickerSort, type SortDir } from "./vehicleSort";

export const STORAGE_KEY = "wrsr-chains:v1";

/**
 * Вкладки результата (2.2c); прежняя «table» читается как «buildings». «utilities» — «Коммуникации» (2.4.0, шаг 6б; до этого
 * вкладка «Утилизация» с id «disposal», он читается как «utilities»).
 */
export type Tab = "scheme" | "buildings" | "resources" | "waste" | "utilities";
export const TABS: readonly Tab[] = ["scheme", "buildings", "resources", "waste", "utilities"];
export const isTab = (v: unknown): v is Tab => TABS.includes(v as Tab);

/** Раздел вкладки «Коммуникации»: электричество, вода и стоки, мусор (прежняя «Утилизация»). Запоминается как настройка вида. */
export type UtilitiesSection = "power" | "water" | "waste";
export const UTILITIES_SECTIONS: readonly UtilitiesSection[] = ["power", "water", "waste"];
export const isUtilitiesSection = (v: unknown): v is UtilitiesSection => UTILITIES_SECTIONS.includes(v as UtilitiesSection);

export type TargetMode = "buildings" | "perDay";
export const isTargetMode = (v: unknown): v is TargetMode => v === "buildings" || v === "perDay";

/** Расход в карточке модели (окно выбора техники): на штуку или за сутки одной линии. */
export type VehicleCostView = "unit" | "day";
export const isVehicleCostView = (v: unknown): v is VehicleCostView => v === "unit" || v === "day";

export interface Saved {
  lang?: Lang;
  theme?: Theme;
  tab?: Tab;
  /** Одна цель (до targets.v1): читается только для переноса в список целей, см. ui/targets.ts. */
  resource?: string;
  /** Режим цели (до targets.v1): «зданий» или «т/день». */
  targetMode?: TargetMode;
  perDay?: string;
  /** Цель в режиме «зданий» (до targets.v1). */
  buildings?: string;
  year?: string;
  quality?: string;
  /** Таблица: исключить сырьё (нет поля → вкл.). */
  excludeRaw?: boolean;
  /** Таблица: без излишков (нет поля → выкл.). */
  exactLoad?: boolean;
  /**
   * Не учитывать химикаты коммуникаций — химикаты водоочистных (нет поля → вкл.). Прежнее поле
   * excludeWaterTreatment (станции целиком вне цепочки) не читается: смысл другой.
   */
  excludeTreatmentChemicals?: boolean;
  /** Путь переработки мусора: печь, свалка, первичная сортировка (нет поля → по умолчанию; вкладка «Мусор»). */
  wastePath?: WasteOptions;
  /** Сводка «Что подключить»: электростанция, очистные, скважина (нет поля → по умолчанию). */
  utilities?: UtilityOptions;
  /** Схема: показать воду (нет поля → выкл.). */
  showWater?: boolean;
  /** Вкладка «Схема»: панель ввода свёрнута в узкую полосу (нет поля → да); false — закреплена рядом, как на «Таблице». */
  schemePanelCollapsed?: boolean;
  /** Список предупреждений под сводкой раскрыт (нет поля → свёрнут). Прежнее поле wastePanelOpen не читается: панели нет. */
  warningsOpen?: boolean;
  /** Сводка «Что подключить» раскрыта (нет поля → раскрыта). */
  /** Раздел вкладки «Коммуникации» (нет поля → «Электричество»). */
  utilitiesSection?: UtilitiesSection;
  /** Техника по id здания (до settings.v1): читается только для переноса в настройки. */
  machines?: Record<string, MachineChoice>;
  /**
   * Залежи по шахтам: id здания → группы «шахт × богатство, %» и богатство остальных, %. Нет поля → {}.
   * id, которых нет в data.json, хранятся (моды, этап 4 v2), но не показываются и в расчёт не идут.
   */
  deposits?: SavedDeposits;
  /** Текущая цепочка — id загруженного или последнего сохранённого снимка (wrsr-chains:saved.v1); нет — «Без названия». */
  currentChainId?: string;
  fixedStock?: FixedStock;
  /** Карточка модели в окне выбора техники: расход «на штуку» / «в сутки» (нет поля → на штуку). */
  vehCostView?: VehicleCostView;
  /** Сортировка окна выбора техники: поле и направление (нет полей → по названию, по возрастанию). */
  vehSort?: PickerSort;
  vehSortDir?: SortDir;
}

/** Одна залежь в хранилище: count — целое ≥ 1, quality — %, 0–100. */
export interface SavedDepositGroup {
  count: number;
  quality: number;
  /** Модель машины группы (S-51); нет — «как в Настройках». Неизвестный id хранится, расчёт предупреждает. */
  noWorkers?: boolean;
  machine?: DepositMachine;
}

/** Залежи одного типа шахты в хранилище; rest — богатство остальных шахт, % (нет — общее поле). */
export interface SavedBuildingDeposits {
  groups: SavedDepositGroup[];
  rest?: number;
  /** Модель машины «остальных» шахт; нет — «как в Настройках». */
  restNoWorkers?: boolean;
  restMachine?: DepositMachine;
}

export type SavedDeposits = Record<string, SavedBuildingDeposits>;

const isPct = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100;

/**
 * Залежи из хранилища: группы с нецелым или < 1 count и с богатством вне 0–100 отбрасываются, rest вне 0–100 — тоже;
 * тип без групп и без rest удаляется. id зданий с данными игры не сверяются.
 */
export function parseSavedDeposits(v: unknown): SavedDeposits {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return {};
  const out: SavedDeposits = {};
  for (const [id, d] of Object.entries(v as Record<string, unknown>)) {
    if (typeof d !== "object" || d === null || Array.isArray(d)) continue;
    const o = d as Record<string, unknown>;
    const groups = (Array.isArray(o.groups) ? o.groups : [])
      .filter((g): g is SavedDepositGroup => typeof g === "object" && g !== null && Number.isInteger((g as SavedDepositGroup).count) && (g as SavedDepositGroup).count >= 1 && isPct((g as SavedDepositGroup).quality))
      .map((g) => ({ count: g.count, quality: g.quality, ...(typeof g.noWorkers === "boolean" ? { noWorkers: g.noWorkers } : {}), ...(isMachineId(g.machine) ? { machine: g.machine } : {}) }));
    const rest = isPct(o.rest) ? o.rest : undefined;
    if (groups.length === 0 && rest === undefined && typeof o.restNoWorkers !== "boolean" && !isMachineId(o.restMachine)) continue;
    out[id] = { groups, ...(rest === undefined ? {} : { rest }), ...(typeof o.restNoWorkers === "boolean" ? { restNoWorkers: o.restNoWorkers } : {}), ...(isMachineId(o.restMachine) ? { restMachine: o.restMachine } : {}) };
  }
  return out;
}

const isChoice = (v: unknown): v is MachineChoice =>
  typeof v === "object" && v !== null && typeof (v as MachineChoice).vehicleId === "string" && typeof (v as MachineChoice).count === "number";

const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
const bool = (v: unknown): boolean | undefined => (typeof v === "boolean" ? v : undefined);

/** Год и богатство залежей по умолчанию (строки поля ввода, богатство в %). */
export const DEFAULT_YEAR = "1960";
export const DEFAULT_QUALITY = "60";
/** Переключатели над таблицей по умолчанию. */
export const DEFAULT_EXCLUDE_RAW = true;
export const DEFAULT_EXACT_LOAD = false;
export const DEFAULT_EXCLUDE_TREATMENT_CHEMICALS = true;
/** Схема: вода по умолчанию скрыта. */
export const DEFAULT_SHOW_WATER = false;
/** Вкладка «Схема»: панель ввода по умолчанию свёрнута — схема на всю ширину (M6.3). */
export const DEFAULT_SCHEME_PANEL_COLLAPSED = true;

/** Разбор сохранённого: некорректные поля отбрасываются. Чистая функция. */
export function parseSaved(raw: string | null): Saved {
  let s: unknown;
  try {
    s = raw ? JSON.parse(raw) : null;
  } catch {
    return {};
  }
  if (typeof s !== "object" || s === null) return {};
  const o = s as Record<string, unknown>;
  const machines =
    typeof o.machines === "object" && o.machines !== null
      ? (Object.fromEntries(Object.entries(o.machines).filter(([, c]) => isChoice(c))) as Record<string, MachineChoice>)
      : undefined;
  return {
    lang: isLang(o.lang) ? o.lang : undefined,
    theme: isTheme(o.theme) ? o.theme : undefined,
    tab: o.tab === "table" ? "buildings" : o.tab === "disposal" ? "utilities" : isTab(o.tab) ? o.tab : undefined,
    resource: str(o.resource),
    targetMode: isTargetMode(o.targetMode) ? o.targetMode : undefined,
    perDay: str(o.perDay),
    buildings: str(o.buildings),
    year: str(o.year),
    quality: str(o.quality),
    excludeRaw: bool(o.excludeRaw),
    exactLoad: bool(o.exactLoad),
    excludeTreatmentChemicals: bool(o.excludeTreatmentChemicals),
    wastePath: parseWasteOptions(o.wastePath)?.options,
    utilities: parseUtilityOptions(o.utilities)?.options,
    showWater: bool(o.showWater),
    schemePanelCollapsed: bool(o.schemePanelCollapsed),
    warningsOpen: bool(o.warningsOpen),
    utilitiesSection: isUtilitiesSection(o.utilitiesSection) ? o.utilitiesSection : undefined,
    machines,
    deposits: parseSavedDeposits(o.deposits),
    fixedStock: readFixedStock(o.fixedStock),
    currentChainId: typeof o.currentChainId === "string" && o.currentChainId !== "" ? o.currentChainId : undefined,
    vehCostView: isVehicleCostView(o.vehCostView) ? o.vehCostView : undefined,
    vehSort: isPickerSort(o.vehSort) ? o.vehSort : undefined,
    vehSortDir: isSortDir(o.vehSortDir) ? o.vehSortDir : undefined,
  };
}

export function loadSaved(): Saved {
  try {
    return parseSaved(localStorage.getItem(STORAGE_KEY));
  } catch {
    return {};
  }
}

export function save(s: Saved): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // localStorage недоступен — работаем без запоминания
  }
}
