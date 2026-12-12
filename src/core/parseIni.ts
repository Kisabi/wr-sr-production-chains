export type Token = { key: string; args: (string | number)[]; line: number };

const NUMBER_RE = /^-?\d+(\.\d+)?$/;

function toArg(raw: string): string | number {
  return NUMBER_RE.test(raw) ? Number(raw) : raw;
}

function isSpace(ch: string): boolean {
  return ch === " " || ch === "\t";
}

/**
 * Разбирает текст ini в плоский список токенов (SPEC, «Правила парсера ini»).
 * Не бросает исключений ни на каком входе.
 */
export function parseIni(text: string): Token[] {
  // Правило 1: \r\n → \n (одиночный \r тоже считаем переводом строки), BOM убираем.
  const src = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const n = src.length;
  const tokens: Token[] = [];

  let i = 0;
  let line = 1;

  while (i < n) {
    // Границы текущей строки.
    let eol = src.indexOf("\n", i);
    if (eol === -1) eol = n;

    // Пропускаем ведущие пробелы/табы.
    let p = i;
    while (p < eol && isSpace(src[p])) p++;

    if (src[p] !== "$") {
      // Правило 3: не-$ строки игнорируются. Исключение — отдельная строка «end» (правило 7).
      const c = src.indexOf("//", p);
      const body = src.slice(p, c !== -1 && c < eol ? c : eol).trim();
      if (body.toLowerCase() === "end") break;
      i = eol + 1;
      line++;
      continue;
    }

    // $-строка: сканируем посимвольно, потому что кавычка может перейти на следующие строки.
    const startLine = line;
    p++; // пропустить «$»

    let keyStart = p;
    while (p < n && src[p] !== "\n" && !isSpace(src[p]) && !(src[p] === "/" && src[p + 1] === "/")) p++;
    const key = src.slice(keyStart, p).toUpperCase();

    const args: (string | number)[] = [];

    while (p < n && src[p] !== "\n") {
      const ch = src[p];
      if (isSpace(ch)) {
        p++;
      } else if (ch === "/" && src[p + 1] === "/") {
        // Правило 2: комментарий до конца строки.
        const e = src.indexOf("\n", p);
        p = e === -1 ? n : e;
      } else if (ch === '"') {
        // Правило 5: строка в кавычках — один аргумент, может идти через несколько строк;
        // внутри неё комментарии и $ не действуют. Результат всегда строка (не число).
        // Нет закрывающей кавычки до конца файла: не ошибка, весь остаток файла
        // становится аргументом (поведение зафиксировано тестом).
        const close = src.indexOf('"', p + 1);
        const end = close === -1 ? n : close;
        const value = src.slice(p + 1, end);
        for (let k = 0; k < value.length; k++) if (value[k] === "\n") line++;
        args.push(value);
        p = close === -1 ? n : close + 1;
      } else {
        // Обычный аргумент: до пробела, таба, конца строки или «//».
        const s = p;
        while (p < n && src[p] !== "\n" && !isSpace(src[p]) && !(src[p] === "/" && src[p + 1] === "/")) p++;
        args.push(toArg(src.slice(s, p)));
      }
    }

    // Правило 7: $END завершает файл (сам токен не возвращается).
    if (key === "END") break;

    // Строка из одного «$» (пустой ключ) — мусор, токен не создаётся (notes/QUESTIONS.md, Q-06).
    if (key === "") {
      i = p + 1;
      line++;
      continue;
    }

    tokens.push({ key, args, line: startLine });

    // p стоит на \n (или n): переходим на следующую строку.
    i = p + 1;
    line++;
  }

  return tokens;
}
