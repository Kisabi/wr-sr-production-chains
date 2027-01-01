// Форматирование чисел. ПРЕДВАРИТЕЛЬНЫЕ правила (M4), будут внесены в notes/SPEC.md:
// тонны, n, вода, МВт — 2 знака; МВт·ч — 1 знак; рабочие и количество зданий — целые;
// разделители по языку; ноль в колонках электричества — «—».
import { DAYS_PER_MONTH, DAYS_PER_YEAR } from "../core";
import { dicts, fill, type Lang } from "../i18n";

export const TABLE_ROUND_FROM = 5_000;
export const DASH = "—";

const LOCALE: Record<Lang, string> = { ru: "ru-RU", en: "en-US" };
const cache = new Map<string, Intl.NumberFormat>();

function nf(lang: Lang, digits: number): Intl.NumberFormat {
  const key = `${lang}:${digits}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(LOCALE[lang], { minimumFractionDigits: digits, maximumFractionDigits: digits });
    cache.set(key, f);
  }
  return f;
}

/** Без «-0»: значения, округляющиеся до нуля, печатаются как 0. */
export function formatNumber(v: number, digits: number, lang: Lang): string {
  const step = 10 ** -digits;
  return nf(lang, digits).format(Math.abs(v) < step / 2 ? 0 : v);
}

/** Храним читаемую полную запись для подсказок. Пороговую запись выбирает таблица. */
export function formatQuantity(v: number, digits: number, lang: Lang): string {
  return v !== 0 && Math.abs(v) < 10 ** -digits / 2 ? formatSignificant(v, 12, lang) : formatNumber(v, digits, lang);
}

export const formatTons = (v: number, lang: Lang) => formatQuantity(v, 2, lang);

/** Только для массы вне таблиц. Суточный период сохраняется при смене единицы. */
export function smallMassParts(v: number, lang: Lang, daily: boolean) {
  const size = Math.abs(v);
  if (!(size > 0 && size < 0.005)) return undefined;
  const t = dicts[lang];
  const grams = size < 0.001;
  const unit = grams ? (daily ? t.gramsPerDay : t.grams) : (daily ? t.kgPerDay : t.kg);
  return { value: formatSignificant(v * (grams ? 1e6 : 1e3), 4, lang), unit };
}

export function smallMass(v: number, lang: Lang, daily: boolean): string | undefined {
  const parts = smallMassParts(v, lang, daily);
  return parts && `${parts.value} ${parts.unit}`;
}
/**
 * Тонны, как в игре (замеры Multicar M21 и Ан-22, 2026-12-12): ≥ 10 т — целое (дробь отброшена: 69, 19 при 19,8); от 1 до 10 — один знак,
 * в том числе «,0»: «5,0», «2,5», «9,9»; < 1 — два знака: «0,90», «0,50»; если два знака дают «0,00» — до первой значащей цифры («0,004»).
 * Аргумент уже в округлении игры (cargoTons); здесь только запись.
 */
export function formatGameTons(v: number, lang: Lang): string {
  if (v >= 10 - 1e-9) return formatNumber(Math.floor(v + 1e-9), 0, lang);
  if (v >= 1 - 1e-9) {
    const r = Math.round(v * 10) / 10;
    return r >= 10 ? formatNumber(10, 0, lang) : formatNumber(r, 1, lang);
  }
  if (!(v > 0)) return formatNumber(0, 1, lang);
  const r2 = Math.round(v * 100) / 100;
  if (r2 >= 1) return formatNumber(1, 1, lang);
  // Два знака дали бы «0,00» — до первой значащей цифры («0,004»).
  if (r2 === 0) return formatSignificant(v, 1, lang);
  return formatNumber(r2, 2, lang);
}
/** Мусор, т/день. При малом потоке сохраняем число для состава и подсказок. */
export const formatWasteTons = (v: number, lang: Lang) => v > 0 ? formatTons(v, lang) : DASH;
/** Доля в составе: 0 < x < 0,05 % (округлилось бы в «0 %») → «< 0,1 %». */
export const formatWastePercent = formatNonzeroPercent;

export function formatNonzeroPercent(share: number, lang: Lang): string {
  if (share > 0 && share < 0.0005) return `< ${formatNumber(0.1, 1, lang)}${lang === "ru" ? " %" : "%"}`;
  return formatPercent(share, lang);
}
/** Тонны без хвостовых нулей: «375», «12,5» — компактная запись, когда полная не помещается в колонку. */
export const formatTonsCompact = (v: number, lang: Lang) => {
  const f = new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: 2 });
  return Math.abs(v) < 0.005 && v !== 0 ? formatTons(v, lang) : f.format(v);
};
export const formatWater = (v: number, lang: Lang) => formatQuantity(v, 2, lang);
/** Вода в колонках таблицы: только точный ноль → «—». */
export const formatWaterOrDash = (v: number, lang: Lang) => orDash(v, 2, lang);
export const formatInt = (v: number, lang: Lang) => formatNumber(v, 0, lang);
/** Доля 0–1 → «90 %» / «90%» (без дробной части, если она нулевая). */
export function formatPercent(share: number, lang: Lang): string {
  const pct = Math.round(share * 1000) / 10;
  const text = formatNumber(pct, Number.isInteger(pct) ? 0 : 1, lang);
  return lang === "ru" ? `${text} %` : `${text}%`;
}

/** Только точный ноль → «—». */
function orDash(v: number, digits: number, lang: Lang): string {
  return v === 0 ? DASH : formatQuantity(v, digits, lang);
}

const PLURAL_KEY = { one: "buildingsOne", few: "buildingsFew", many: "buildingsMany", other: "buildingsOther" } as const;
const LINES_KEY = { one: "linesOne", few: "linesFew", many: "linesMany", other: "linesOther" } as const;
const DUMPS_KEY = { one: "dumpsOne", few: "dumpsFew", many: "dumpsMany", other: "dumpsOther" } as const;
const MINES_KEY = { one: "minesOne", few: "minesFew", many: "minesMany", other: "minesOther" } as const;
const MINE_TYPES_KEY = { one: "mineTypesOne", few: "mineTypesFew", many: "mineTypesMany", other: "mineTypesOther" } as const;
const FACTORIES_KEY = { one: "factoriesOne", few: "factoriesFew", many: "factoriesMany", other: "factoriesOther" } as const;
const GOALS_KEY = { one: "goalsOne", few: "goalsFew", many: "goalsMany", other: "goalsOther" } as const;
type PluralKeys = typeof FACTORIES_KEY | typeof GOALS_KEY | typeof PLURAL_KEY | typeof LINES_KEY | typeof DUMPS_KEY | typeof MINES_KEY | typeof MINE_TYPES_KEY;

/** Число со словом в нужной форме: форма — по числу так, как оно напечатано (digits знаков), Intl.PluralRules. */
function formatCount(n: number, lang: Lang, keys: PluralKeys, digits: number): string {
  const rules = new Intl.PluralRules(LOCALE[lang], { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const cat = rules.select(Math.abs(n) < 10 ** -digits / 2 ? 0 : n);
  const key = cat === "one" || cat === "few" || cat === "many" ? keys[cat] : keys.other;
  return fill(dicts[lang][key], { n: formatNumber(n, digits, lang) });
}

/** «1 шахта», «3 шахты», «5 шахт» / «1 mine», «2 mines». */
export const formatMines = (n: number, lang: Lang): string => formatCount(n, lang, MINES_KEY, 0);

/** «1 тип», «2 типа», «5 типов» / «1 type», «2 types». */
export const formatMineTypes = (n: number, lang: Lang): string => formatCount(n, lang, MINE_TYPES_KEY, 0);

/** «1 свалка», «22 свалки», «5 свалок» / «1 dump», «22 dumps». */
export const formatDumps = (n: number, lang: Lang): string => formatCount(n, lang, DUMPS_KEY, 0);

export const formatFactories = (n: number, lang: Lang) => formatCount(n, lang, FACTORIES_KEY, 0);
export const formatGoals = (n: number, lang: Lang) => formatCount(n, lang, GOALS_KEY, 0);
/** «1 линия», «3 линии», «5 линий» / «1 line», «2 lines». */
export const formatLines = (n: number, lang: Lang): string => formatCount(n, lang, LINES_KEY, 0);

/** Штук в сутки: от 1 — 2 знака («1,02»), меньше — 2 значащие цифры («0,033», «0,0027»), чтобы малый темп не печатался нулём. */
export const formatUnitsPerDay = (v: number, lang: Lang): string => (v >= 1 || v <= 0 ? formatNumber(v, 2, lang) : formatSignificant(v, 2, lang));

/**
 * «1 здание», «3 здания», «5 зданий», «2,30 здания» / «1 building», «1.00 buildings».
 * Форма выбирается по числу так, как оно напечатано (digits знаков): Intl.PluralRules.
 */
export function formatBuildings(n: number, lang: Lang, digits = 0): string {
  return formatCount(n, lang, PLURAL_KEY, digits);
}

/** Число с digits значащими цифрами: масштаб воды на схеме «1 : 4,3», «1 : 120». */
export function formatSignificant(v: number, digits: number, lang: Lang): string {
  return new Intl.NumberFormat(LOCALE[lang], { maximumSignificantDigits: digits }).format(v);
}

export const formatMW = (v: number, lang: Lang) => orDash(v, 2, lang);
export const formatMWh = (v: number, lang: Lang) => orDash(v, 1, lang);

/** Дата и время по языку: «5 дек. 2026 г., 14:30» / «Dec 5, 2026, 2:30 PM». Неверная дата — строка как есть. */
export function formatDateTime(iso: string, lang: Lang): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  return new Intl.DateTimeFormat(LOCALE[lang], { dateStyle: "medium", timeStyle: "short" }).format(d);
}

/** Штук за период без хвостовых нулей: «30», «0,5», «2,47»; меньше 0,01 — 2 значащие цифры. */
export function formatVehicleAmount(v: number, lang: Lang): string {
  if (v > 0 && v < 0.01) return formatSignificant(v, 2, lang);
  return new Intl.NumberFormat(lang === "ru" ? "ru-RU" : "en-US", { maximumFractionDigits: 2 }).format(v);
}

/** Одинаковая точность в таблицах цикла и выпуска здания. */
export const formatVehicleDailyRate = (v: number, lang: Lang): string =>
  v > 0 && v < 1 ? formatSignificant(v, 2, lang) : formatVehicleAmount(v, lang);

/** Порог выбора периода темпа: значение периода ≥ 0,25 показывается в нём, иначе берётся следующий (сут → мес → год). */
export const PACE_MIN = 0.25;
/** Допуск сравнения с порогом: 0,25 шт/мес, пересчитанное в сутки и обратно, не должно проваливаться в «год» из-за округления double. */
const PACE_EPS = 1e-9;

/** Выбираем единицу после округления, по видимому числу. */
export function vehicleRateText(value: string, period: "day" | "month" | "year", lang: Lang): string {
  const d = dicts[lang];
  const one = /^1(?:\.0+)?$/.test(value);
  const unit = period === "day" ? (one ? d.vehUnitDayOne : d.vehUnitDay)
    : period === "month" ? (one ? d.vehUnitMonthOne : d.vehUnitMonth)
    : (one ? d.vehUnitYearOne : d.vehUnitYear);
  return value + " " + unit;
}

/**
 * Темп техники «v шт/сут» в читаемом периоде (SPEC, правило периода темпа): v ≥ 0,25 — «шт/сут»; иначе m = v × DAYS_PER_MONTH,
 * m ≥ 0,25 — «шт/мес»; иначе «шт/год». Число — formatVehicleAmount (до 2 знаков, малые — 2 значащие цифры).
 */
export function formatPace(perDay: number, lang: Lang): string {
  if (perDay >= PACE_MIN - PACE_EPS) return vehicleRateText(formatVehicleAmount(perDay, lang), "day", lang);
  const m = perDay * DAYS_PER_MONTH;
  if (m >= PACE_MIN - PACE_EPS) return vehicleRateText(formatVehicleAmount(m, lang), "month", lang);
  return vehicleRateText(formatVehicleAmount(perDay * DAYS_PER_YEAR, lang), "year", lang);
}
