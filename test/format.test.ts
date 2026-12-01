import { describe, expect, it } from "vitest";
import { DASH, formatInt, formatMW, formatMWh, formatNumber, formatTons, formatWater } from "../src/ui/format";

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
