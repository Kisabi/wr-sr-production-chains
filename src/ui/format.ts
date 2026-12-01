// Форматирование чисел. ПРЕДВАРИТЕЛЬНЫЕ правила (M4), будут внесены в SPEC.md:
// тонны, n, вода, МВт — 2 знака; МВт·ч — 1 знак; рабочие и количество зданий — целые;
// разделители по языку; ноль в колонках электричества — «—».
import type { Lang } from "../i18n";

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
export const formatWater = (v: number, lang: Lang) => formatNumber(v, 2, lang);
export const formatInt = (v: number, lang: Lang) => formatNumber(v, 0, lang);

/** Ноль (после округления) → «—». */
function orDash(v: number, digits: number, lang: Lang): string {
  return Math.abs(v) < 10 ** -digits / 2 ? DASH : formatNumber(v, digits, lang);
}

export const formatMW = (v: number, lang: Lang) => orDash(v, 2, lang);
export const formatMWh = (v: number, lang: Lang) => orDash(v, 1, lang);
