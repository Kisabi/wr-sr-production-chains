import { describe, expect, it } from "vitest";
import { DAYS_PER_MONTH } from "../src/core";
import { DASH, formatBuildings, formatInt, formatMW, formatMWh, formatNumber, formatPace, formatTons, formatWater } from "../src/ui/format";

// Intl в ru ставит неразрывные пробелы (U+00A0 или U+202F) — сравниваем после замены на обычный.
const plain = (s: string) => s.replace(/[  ]/g, " ");

describe("format", () => {
  it("тонны и вода — 2 знака", () => {
    expect(formatTons(1.125, "en")).toBe("1.13");
    expect(formatTons(3, "en")).toBe("3.00");
    expect(formatWater(0.2, "en")).toBe("0.20");
  });
  it("МВт — 2 знака, МВт·ч — 1 знак", () => {
    expect(formatMW(0.555, "en")).toMatch(/^0\.5[56]$/);
    expect(formatMWh(901.84, "en")).toBe("901.8");
  });
  it("рабочие и количество — целые", () => {
    expect(formatInt(5055, "en")).toBe("5,055");
    expect(formatInt(9, "en")).toBe("9");
  });
  it("разделители ru / en", () => {
    expect(plain(formatTons(1234.5, "ru"))).toBe("1 234,50");
    expect(formatTons(1234.5, "en")).toBe("1,234.50");
    expect(plain(formatMWh(2538.7, "ru"))).toBe("2 538,7");
  });
  it("ноль в колонках электричества — «—»", () => {
    expect(formatMW(0, "ru")).toBe(DASH);
    expect(formatMWh(0, "en")).toBe(DASH);
    expect(formatMW(0.001, "en")).toBe(DASH); // округляется до 0.00
    expect(formatMWh(0.04, "en")).toBe(DASH);
  });
  it("ноль в остальных колонках — число, без «-0»", () => {
    expect(formatTons(0, "en")).toBe("0.00");
    expect(formatNumber(-0.001, 2, "en")).toBe("0.00");
    expect(formatInt(0, "ru")).toBe("0");
  });
});

describe("formatBuildings", () => {
  it("русские формы для целых", () => {
    const ru = (n: number) => formatBuildings(n, "ru");
    expect([1, 2, 4, 5, 11, 12, 21, 22, 25, 101, 111].map(ru)).toEqual([
      "1 здание", "2 здания", "4 здания", "5 зданий", "11 зданий", "12 зданий", "21 здание", "22 здания", "25 зданий", "101 здание", "111 зданий",
    ]);
  });
  it("дробные — «здания», в английском — buildings", () => {
    expect(formatBuildings(2.3, "ru", 2)).toBe("2,30 здания");
    expect(formatBuildings(1, "ru", 2)).toBe("1,00 здания");
    expect(formatBuildings(5, "ru", 2)).toBe("5,00 здания");
    expect(formatBuildings(1, "en")).toBe("1 building");
    expect(formatBuildings(3, "en")).toBe("3 buildings");
    expect(formatBuildings(1, "en", 2)).toBe("1.00 buildings");
    expect(formatBuildings(1000, "ru")).toBe("1 000 зданий");
  });
});

describe("formatPace: период темпа техники", () => {
  it("v ≥ 0,25 → шт/сут; граница включена", () => {
    expect(formatPace(0.25, "ru")).toBe("0,25 шт/сут");
    expect(formatPace(4.5, "ru")).toBe("4,5 шт/сут");
    expect(formatPace(12, "en")).toBe("12 units/day");
  });
  it("иначе месяц, если v × (365/12) ≥ 0,25", () => {
    expect(formatPace(0.2499, "ru")).toBe("7,6 шт/мес");
    expect(formatPace(0.25 / DAYS_PER_MONTH, "ru")).toBe("0,25 шт/мес");
    expect(formatPace(0.25 / DAYS_PER_MONTH, "en")).toBe("0.25 units/mo");
  });
  it("иначе год", () => {
    expect(formatPace(0.25 / DAYS_PER_MONTH - 1e-6, "ru")).toBe("3 шт/год");
    expect(formatPace(0.001, "ru")).toBe("0,37 шт/год");
    expect(formatPace(0.001, "en")).toBe("0.37 units/yr");
  });
});
