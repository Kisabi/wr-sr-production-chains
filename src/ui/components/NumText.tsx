// --- Числа в таблицах (2.2c) ----------------------------------------------

/** Пусто или ноль: «—», «0», «0,00» — приглушены. */
export const EMPTY_NUM = /^(—|0([,.]0+)?)$/;

/**
 * Число в ячейке таблицы: «—» и нули приглушены, единица после числа («12,00 т», «23,3 %») — приглушена и мельче.
 * Общий вид для всех таблиц (класс `.dt`, app.css).
 */
export function NumText({ text }: { text: string }) {
  const v = text.trim();
  if (EMPTY_NUM.test(v)) return <span class="dim">{text}</span>;
  const m = /^(.*\d)(\s+)([^\d\s][^\d]*)$/.exec(v);
  if (m) return <>{m[1]}<span class="unit">{m[2]}{m[3]}</span></>;
  return <>{text}</>;
}
