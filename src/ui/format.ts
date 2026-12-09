// Форматирование чисел. ПРЕДВАРИТЕЛЬНЫЕ правила (M4), будут внесены в SPEC.md:
// тонны, n, вода, МВт — 2 знака; МВт·ч — 1 знак; рабочие и количество зданий — целые;
// разделители по языку; ноль в колонках электричества — «—».
import { dicts, fill, type Lang } from "../i18n";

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

export const formatTons = (v: number, lang: Lang) => formatNumber(v, 2, lang);
/** Мусор, т/день: ноль → «—»; 0 < x < 0,005 (округлилось бы в «0,00») → «< 0,01». */
export const formatWasteTons = (v: number, lang: Lang) => (!(v > 0) ? DASH : v < 0.005 ? `< ${formatNumber(0.01, 2, lang)}` : formatTons(v, lang));
/** Доля в составе: 0 < x < 0,05 % (округлилось бы в «0 %») → «< 0,1 %». */
export function formatWastePercent(share: number, lang: Lang): string {
  if (share > 0 && share < 0.0005) return `< ${formatNumber(0.1, 1, lang)}${lang === "ru" ? " %" : "%"}`;
  return formatPercent(share, lang);
}
/** Тонны без хвостовых нулей: «375», «12,5» — компактная запись, когда полная не помещается в колонку. */
export const formatTonsCompact = (v: number, lang: Lang) => {
  const f = new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: 2 });
  return f.format(Math.abs(v) < 0.005 ? 0 : v);
};
export const formatWater = (v: number, lang: Lang) => formatNumber(v, 2, lang);
/** Вода в колонках таблицы: ноль (после округления) → «—». */
export const formatWaterOrDash = (v: number, lang: Lang) => orDash(v, 2, lang);
export const formatInt = (v: number, lang: Lang) => formatNumber(v, 0, lang);
/** Доля 0–1 → «90 %» / «90%» (без дробной части, если она нулевая). */
export function formatPercent(share: number, lang: Lang): string {
  const pct = Math.round(share * 1000) / 10;
  const text = formatNumber(pct, Number.isInteger(pct) ? 0 : 1, lang);
  return lang === "ru" ? `${text} %` : `${text}%`;
}

/** Ноль (после округления) → «—». */
function orDash(v: number, digits: number, lang: Lang): string {
  return Math.abs(v) < 10 ** -digits / 2 ? DASH : formatNumber(v, digits, lang);
}

const PLURAL_KEY = { one: "buildingsOne", few: "buildingsFew", many: "buildingsMany", other: "buildingsOther" } as const;

/**
 * «1 здание», «3 здания», «5 зданий», «2,30 здания» / «1 building», «1.00 buildings».
 * Форма выбирается по числу так, как оно напечатано (digits знаков): Intl.PluralRules.
 */
export function formatBuildings(n: number, lang: Lang, digits = 0): string {
  const rules = new Intl.PluralRules(LOCALE[lang], { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const cat = rules.select(Math.abs(n) < 10 ** -digits / 2 ? 0 : n);
  const key = cat === "one" || cat === "few" || cat === "many" ? PLURAL_KEY[cat] : PLURAL_KEY.other;
  return fill(dicts[lang][key], { n: formatNumber(n, digits, lang) });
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
