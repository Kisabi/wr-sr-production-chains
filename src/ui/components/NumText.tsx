import { Tip } from "./HoverCard";
import { formatInt, TABLE_ROUND_FROM } from "../format";

// --- Числа в таблицах (2.2c) ----------------------------------------------

/** Пусто или ноль: «—», «0», «0,00» — приглушены. */
export const EMPTY_NUM = /^(—|0([,.]0+)?)$/;

/**
 * Число в ячейке таблицы: «—» и нули приглушены, единица после числа («12,00 т», «23,3 %») — приглушена и мельче.
 * Общий вид для всех таблиц (класс `.dt`, app.css).
 */
export function NumText({ text, hasTip = false, digits = 2 }: { text: string; hasTip?: boolean; digits?: number }) {
  const short = compactTableText(text, digits);
  if (!hasTip && short !== text) return <Tip text={text} label={text}><NumberBody text={short} /></Tip>;
  return <NumberBody text={short} />;
}

/** У малой нижней границы сохраняем две значащие цифры без округления вверх. */
export function compactPowerBound(text: string): string {
  return text.replace(/^(≥\s*0[.,]0+[1-9]\d)\d+/, "$1");
}

// Табличные значения уже локализованы. Различаем 12,345.67 и 12 345,67,
// сохраняя знаки сравнения, единицы и исходную точность подсказки.
export function compactTableText(text: string, digits = 2): string {
  // «≥» уже задаёт границу, второй знак сравнения не нужен.
  const small = compactPowerBound(text).replace(/(?<![\d.,])([-−]?)0([.,])(\d+)\b/g, (value, sign: string, decimal: string, fraction: string, offset: number) => {
    const n = Number("0." + fraction);
    if (!n || n >= 10 ** -digits / 2 || /[≥<>]\s*$/.test(text.slice(0, offset))) return value;
    const limit = "0" + decimal + "0".repeat(digits - 1) + "1";
    return sign ? `> −${limit}` : `< ${limit}`;
  });
  return small.replace(/(?:\d{1,3}(?:[\s,]\d{3})+|\d+)([.,])(\d+)\b/g, (value, decimal: string, fraction: string) => {
    if (decimal === "," && /^\d{1,3}(,\d{3})+$/.test(value)) return value;
    const whole = value.slice(0, -fraction.length - 1).replace(/[\s,]/g, "");
    if (Number(whole) < TABLE_ROUND_FROM) return value;
    return formatInt(Number(whole + "." + fraction), decimal === "," ? "ru" : "en");
  });
}

export function NumberBody({ text }: { text: string }) {
  const v = text.trim();
  if (EMPTY_NUM.test(v)) return <span class="dim">{text}</span>;
  const m = /^(.*\d)(\s+)([^\d\s][^\d]*)$/.exec(v);
  if (m) return <>{m[1]}<span class="unit">{m[2]}{m[3]}</span></>;
  return <>{text}</>;
}
