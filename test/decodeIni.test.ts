import { describe, expect, test } from "vitest";
import { decodeIni } from "../src/core";

const utf8 = (s: string) => new TextEncoder().encode(s);

describe("decodeIni", () => {
  test("валидный UTF-8 с кириллицей и польскими буквами", () => {
    const s = "$NAME_EN Фабрика Żółć łśćńź";
    expect(decodeIni(utf8(s))).toBe(s);
  });

  test("windows-1250 читается как польский текст", () => {
    // «łaść»: ł=0xB3 a=0x61 ś=0x9C ć=0xE6
    expect(decodeIni(new Uint8Array([0xb3, 0x61, 0x9c, 0xe6]))).toBe("łaść");
  });

  test("windows-1250 внутри ASCII-контекста", () => {
    const bytes = new Uint8Array([...utf8("$NAME "), 0xb3, 0x9c, ...utf8(" 1")]);
    expect(decodeIni(bytes)).toBe("$NAME łś 1");
  });

  test("BOM убирается (UTF-8)", () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8("$A 1")]);
    expect(decodeIni(bytes)).toBe("$A 1");
  });

  test("BOM убирается (windows-1250)", () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, 0xb3]);
    expect(decodeIni(bytes)).toBe("ł");
  });

  test("пустой ввод", () => {
    expect(decodeIni(new Uint8Array())).toBe("");
  });
});
