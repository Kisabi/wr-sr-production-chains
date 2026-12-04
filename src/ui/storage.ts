// Состояние интерфейса в localStorage. Любая ошибка доступа — работаем без запоминания.
import type { MachineChoice } from "../core";
import { isLang, type Lang } from "../i18n";
import { isTheme, type Theme } from "./theme";

export const STORAGE_KEY = "wrsr-chains:v1";

export type Tab = "scheme" | "table";
export const isTab = (v: unknown): v is Tab => v === "scheme" || v === "table";

export type TargetMode = "buildings" | "perDay";
export const isTargetMode = (v: unknown): v is TargetMode => v === "buildings" || v === "perDay";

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
   * Исключить потребление ресурсов очистки — химикаты водоочистных (нет поля → вкл.). Прежнее поле
   * excludeWaterTreatment (станции целиком вне цепочки) не читается: смысл другой.
   */
  excludeTreatmentChemicals?: boolean;
  /** Схема: показать воду (нет поля → выкл.). */
  showWater?: boolean;
  /** Вкладка «Схема»: панель ввода свёрнута в узкую полосу (нет поля → да); false — закреплена рядом, как на «Таблице». */
  schemePanelCollapsed?: boolean;
  /** Техника по id здания (до settings.v1): читается только для переноса в настройки. */
  machines?: Record<string, MachineChoice>;
}

const isChoice = (v: unknown): v is MachineChoice =>
  typeof v === "object" && v !== null && typeof (v as MachineChoice).vehicleId === "string" && typeof (v as MachineChoice).count === "number";

const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
const bool = (v: unknown): boolean | undefined => (typeof v === "boolean" ? v : undefined);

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
    tab: isTab(o.tab) ? o.tab : undefined,
    resource: str(o.resource),
    targetMode: isTargetMode(o.targetMode) ? o.targetMode : undefined,
    perDay: str(o.perDay),
    buildings: str(o.buildings),
    year: str(o.year),
    quality: str(o.quality),
    excludeRaw: bool(o.excludeRaw),
    exactLoad: bool(o.exactLoad),
    excludeTreatmentChemicals: bool(o.excludeTreatmentChemicals),
    showWater: bool(o.showWater),
    schemePanelCollapsed: bool(o.schemePanelCollapsed),
    machines,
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
