import { describe, expect, test } from "vitest";
import { parseIni } from "../src/core";

describe("parseIni", () => {
  test("обычные токены", () => {
    expect(parseIni("$WORKERS_NEEDED 150")).toEqual([{ key: "WORKERS_NEEDED", args: [150], line: 1 }]);
    expect(parseIni("$PRODUCTION plastics 0.4")[0]).toMatchObject({ key: "PRODUCTION", args: ["plastics", 0.4] });
  });

  test("ключ в нижнем регистре и табы между аргументами", () => {
    expect(parseIni("$production\tplastics \t 0.4")).toEqual([
      { key: "PRODUCTION", args: ["plastics", 0.4], line: 1 },
    ]);
  });

  test("ведущие пробелы перед $", () => {
    expect(parseIni("   \t$WORKERS_NEEDED 5")[0].args).toEqual([5]);
  });

  test("//-комментарий в конце строки и строка-комментарий", () => {
    const t = parseIni("// header\n$WORKERS_NEEDED 150 // people\n   // $PRODUCTION a 1\n$X 1");
    expect(t).toEqual([
      { key: "WORKERS_NEEDED", args: [150], line: 2 },
      { key: "X", args: [1], line: 4 },
    ]);
  });

  test("строка на «-» не даёт токена", () => {
    expect(parseIni("-$PRODUCTION a 1\n  - $PRODUCTION b 2\n$CONSUMPTION c 3")).toEqual([
      { key: "CONSUMPTION", args: ["c", 3], line: 3 },
    ]);
  });

  test("прочий текст игнорируется", () => {
    expect(parseIni("hello world\n$A 1\nfoo")).toEqual([{ key: "A", args: [1], line: 2 }]);
  });

  test("отрицательные и дробные числа остаются числами", () => {
    expect(parseIni("$CONNECTION_POS -1.5 0 -12 3.25")[0].args).toEqual([-1.5, 0, -12, 3.25]);
  });

  test("«1,5» и «1e3» остаются строками", () => {
    expect(parseIni("$A 1,5 1e3 .5 +2 5.")[0].args).toEqual(["1,5", "1e3", ".5", "+2", "5."]);
  });

  test("многострочный $ITEM_DESC — один токен", () => {
    const text = [
      '$ITEM_DESC "First line // not a comment',
      "",
      "[b]bold[/b] and $PRODUCTION fake 1",
      'end of text"',
      "$WORKERS_NEEDED 10",
    ].join("\n");
    const t = parseIni(text);
    expect(t).toHaveLength(2);
    expect(t[0].key).toBe("ITEM_DESC");
    expect(t[0].args).toEqual([
      "First line // not a comment\n\n[b]bold[/b] and $PRODUCTION fake 1\nend of text",
    ]);
    expect(t[0].line).toBe(1);
    expect(t[1]).toEqual({ key: "WORKERS_NEEDED", args: [10], line: 5 });
  });

  test("число в кавычках остаётся строкой", () => {
    expect(parseIni('$A "150" 150')[0].args).toEqual(["150", 150]);
  });

  test("аргументы после закрывающей кавычки и комментарий после неё", () => {
    expect(parseIni('$A "x y" 3 // c')[0].args).toEqual(["x y", 3]);
  });

  test("«end» завершает файл", () => {
    expect(parseIni("$A 1\nend\n$B 2")).toEqual([{ key: "A", args: [1], line: 1 }]);
    expect(parseIni("$A 1\n  end  // done\n$B 2")).toHaveLength(1);
  });

  test("«$END» завершает файл", () => {
    expect(parseIni("$A 1\n$END\n$B 2")).toEqual([{ key: "A", args: [1], line: 1 }]);
    expect(parseIni("$A 1\n$end\n$B 2")).toHaveLength(1);
  });

  test("слово end внутри многострочной кавычки файл не завершает", () => {
    const t = parseIni('$ITEM_DESC "a\nend\n$END\nb"\n$B 2');
    expect(t).toEqual([
      { key: "ITEM_DESC", args: ["a\nend\n$END\nb"], line: 1 },
      { key: "B", args: [2], line: 5 },
    ]);
  });

  test("слово end как часть другой строки не завершает файл", () => {
    expect(parseIni("endless\n$A 1")).toHaveLength(1);
  });

  test("повторы ключей сохраняют порядок", () => {
    const t = parseIni("$PRODUCTION a 1\n$CONSUMPTION b 2\n$PRODUCTION c 3\n$CONSUMPTION d 4");
    expect(t.map((x) => [x.key, x.args[0]])).toEqual([
      ["PRODUCTION", "a"],
      ["CONSUMPTION", "b"],
      ["PRODUCTION", "c"],
      ["CONSUMPTION", "d"],
    ]);
  });

  test("игровая опечатка eletric", () => {
    expect(parseIni("$CONSUMPTION_PER_SECOND eletric 2.35")[0].args).toEqual(["eletric", 2.35]);
  });

  test("\\r\\n и BOM", () => {
    const t = parseIni("﻿$A 1\r\n\r\n$B 2\r\n");
    expect(t).toEqual([
      { key: "A", args: [1], line: 1 },
      { key: "B", args: [2], line: 3 },
    ]);
  });

  test("неизвестный ключ — обычный токен", () => {
    expect(parseIni("$TOTALLY_NEW_TOKEN foo 1")).toEqual([
      { key: "TOTALLY_NEW_TOKEN", args: ["foo", 1], line: 1 },
    ]);
  });

  test("строка из одного «$» токена не даёт", () => {
    expect(parseIni("$\n$ 5\n$A 1")).toEqual([{ key: "A", args: [1], line: 3 }]);
  });

  test("ключ без аргументов", () => {
    expect(parseIni("$TYPE_FACTORY")).toEqual([{ key: "TYPE_FACTORY", args: [], line: 1 }]);
  });

  test("незакрытая кавычка не падает: весь остаток файла — один аргумент", () => {
    // Выбранное поведение (SPEC молчит): текст до конца файла становится аргументом,
    // токены после открытой кавычки не разбираются.
    const t = parseIni('$A 1\n$ITEM_DESC "never closed\n$B 2\nend');
    expect(t).toEqual([
      { key: "A", args: [1], line: 1 },
      { key: "ITEM_DESC", args: ["never closed\n$B 2\nend"], line: 2 },
    ]);
  });

  test("пустой и мусорный ввод", () => {
    expect(parseIni("")).toEqual([]);
    expect(parseIni("\n\n  \t\n")).toEqual([]);
    expect(parseIni("// only\n// comments")).toEqual([]);
    expect(parseIni("\u0000￿ garbage \"\"\" $")).toEqual([]);
    expect(() => parseIni("$")).not.toThrow();
    expect(() => parseIni('$"')).not.toThrow();
  });

  test("номера строк, в том числе после многострочной кавычки", () => {
    const text = ["// c", "$A 1", "", '$D "l1', "l2", 'l3" 7', "-skip", "$B 2"].join("\n");
    expect(parseIni(text).map((t) => [t.key, t.line])).toEqual([
      ["A", 2],
      ["D", 4],
      ["B", 8],
    ]);
  });

  test("эталон SPEC: workshopconfig.ini — многострочный $ITEM_DESC, строки на «-», после end", () => {
    const fixture = [
      "// Workshop config",
      '$ITEM_NAME "Prefab panels mod"',
      '$ITEM_DESC "Produces prefab panels.',
      "",
      "[h1]Details[/h1]",
      "[list]",
      "[*] needs $WORKERS_NEEDED 999 // not a token",
      "[/list]",
      'Thanks!"',
      "-$ITEM_TAGS disabled",
      "--------",
      "$ITEM_VERSION 3",
      "end",
      "$AFTER_END 1",
      '$ITEM_DESC "also ignored"',
    ].join("\n");
    const t = parseIni(fixture);
    expect(t.map((x) => x.key)).toEqual(["ITEM_NAME", "ITEM_DESC", "ITEM_VERSION"]);
    expect(t.filter((x) => x.key === "ITEM_DESC")).toHaveLength(1);
    expect(t[1].args[0]).toBe(
      "Produces prefab panels.\n\n[h1]Details[/h1]\n[list]\n[*] needs $WORKERS_NEEDED 999 // not a token\n[/list]\nThanks!",
    );
    expect(t[2]).toEqual({ key: "ITEM_VERSION", args: [3], line: 12 });
  });
});
