// Ширина текста подписей схемы. В браузере — реальные метрики: один общий невидимый <canvas> (measureText, семейство шрифта —
// из CSS <body>), результат кэшируется по шрифту и строке. Без DOM (тесты, SSR) — оценка по таблице ширин символов
// (Segoe UI / Roboto, в em, с запасом 3–5 %, чтобы подпись не вылезала за свою границу).

const NARROW = new Set([..."iljtfrI.,:;'|!·()[] ‘’"]);
const WIDE_LATIN = new Set([..."mwMW"]);
const WIDE_CYR = new Set([..."шщжмыюШЩЖМЫЮ"]);
const NARROW_CYR = new Set([..."гзсту"]);

function charEm(ch: string): number {
  if (ch === " ") return 0.28;
  if (NARROW.has(ch)) return 0.3;
  if (WIDE_LATIN.has(ch) || WIDE_CYR.has(ch)) return 0.82;
  if (NARROW_CYR.has(ch)) return 0.5;
  if (ch === "…" || ch === "♻" || ch === "↺" || ch === "→" || ch === "³") return ch === "³" ? 0.4 : 1;
  if (/[0-9]/.test(ch)) return 0.58;
  if (/[A-ZА-ЯЁ]/.test(ch)) return 0.7;
  if (/[a-zа-яё]/.test(ch)) return 0.57;
  return 0.62;
}

/** Оценка ширины строки без DOM, px, для шрифта size px (полужирный — шире на 8 %). */
export function estimateTextWidth(s: string, size: number, bold = false): number {
  let em = 0;
  for (const ch of s) em += charEm(ch);
  return em * size * (bold ? 1.08 : 1);
}

/** Контекст общего canvas: undefined — ещё не создан, null — DOM нет или canvas не работает. */
let ctx: CanvasRenderingContext2D | null | undefined;
let family = "";
const cache = new Map<string, number>();

function canvas(): CanvasRenderingContext2D | null {
  if (ctx !== undefined) return ctx;
  ctx = null;
  if (typeof document === "undefined" || typeof getComputedStyle === "undefined") return ctx;
  try {
    ctx = document.createElement("canvas").getContext("2d");
    family = getComputedStyle(document.body ?? document.documentElement).fontFamily || "system-ui, sans-serif";
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Ширина строки, px, для шрифта size px: measureText в браузере, иначе estimateTextWidth. */
export function textWidth(s: string, size: number, bold = false): number {
  if (s === "") return 0;
  const c = canvas();
  if (!c) return estimateTextWidth(s, size, bold);
  const font = `${bold ? "700 " : ""}${size}px ${family}`;
  const key = `${font}\u0000${s}`;
  let w = cache.get(key);
  if (w === undefined) {
    c.font = font;
    w = c.measureText(s).width;
    cache.set(key, w);
  }
  return w;
}

/** Строка, укороченная многоточием до ширины max px; помещается — без изменений. */
export function fitText(s: string, max: number, size: number, bold = false): string {
  if (textWidth(s, size, bold) <= max) return s;
  const chars = [...s];
  let lo = 0;
  let hi = chars.length;
  // Наибольшая длина n, при которой «первые n символов + …» помещаются.
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (textWidth(`${chars.slice(0, mid).join("").trimEnd()}…`, size, bold) <= max) lo = mid;
    else hi = mid - 1;
  }
  return lo === 0 ? (textWidth("…", size, bold) <= max ? "…" : "") : `${chars.slice(0, lo).join("").trimEnd()}…`;
}

export interface Wrapped {
  lines: string[];
  /** Часть текста не поместилась (многоточие). */
  truncated: boolean;
}

/**
 * Перенос по словам в не больше maxLines строк шириной max px. Слово, не помещающееся в строку целиком, переносится после
 * дефиса («Ликеро-» / «водочный»), если его начало помещается. Слово, не помещающееся в пустую строку и без подходящего
 * дефиса, укорачивается многоточием (по символам не переносится). Последняя строка получает весь остаток — с многоточием,
 * если он длиннее.
 */
export function wrapText(s: string, max: number, size: number, bold = false, maxLines = 2): Wrapped {
  const fits = (t: string) => textWidth(t, size, bold) <= max;
  let rest = s.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let truncated = false;
  while (rest.length > 0 && lines.length < maxLines) {
    const full = rest.join(" ");
    if (fits(full)) {
      lines.push(full);
      rest = [];
      break;
    }
    if (lines.length === maxLines - 1) {
      const cut = fitText(full, max, size, bold);
      if (cut) lines.push(cut);
      truncated = true;
      rest = [];
      break;
    }
    // Сколько слов помещается целиком.
    let n = 0;
    while (n < rest.length && fits(rest.slice(0, n + 1).join(" "))) n++;
    const head = rest.slice(0, n).join(" ");
    const word = rest[n]!;
    // Начало следующего слова до дефиса.
    const parts = word.split(/(?<=-)(?=.)/);
    let k = 0;
    while (k < parts.length - 1 && fits([head, parts.slice(0, k + 1).join("")].filter(Boolean).join(" "))) k++;
    if (k > 0) {
      lines.push([head, parts.slice(0, k).join("")].filter(Boolean).join(" "));
      rest = [parts.slice(k).join(""), ...rest.slice(n + 1)];
    } else if (n === 0) {
      const cut = fitText(word, max, size, bold);
      if (cut) lines.push(cut);
      truncated = true;
      rest = rest.slice(1);
    } else {
      lines.push(head);
      rest = rest.slice(n);
    }
  }
  return { lines, truncated: truncated || rest.length > 0 };
}
