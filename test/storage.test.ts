import { describe, expect, it } from "vitest";
import { DEFAULT_EXACT_LOAD, DEFAULT_EXCLUDE_RAW, DEFAULT_SHOW_WATER, parseSaved } from "../src/ui/storage";
import { nextTheme } from "../src/ui/theme";

describe("parseSaved", () => {
  it("мусор и пустота → {}", () => {
    expect(parseSaved(null)).toEqual({});
    expect(parseSaved("{oops")).toEqual({});
    expect(parseSaved("42")).toEqual({});
  });
  it("корректные поля сохраняются, некорректные отбрасываются", () => {
    const s = parseSaved(JSON.stringify({
      lang: "en", theme: "dark", tab: "scheme", resource: "steel", perDay: "5", year: 1960,
      machines: { a: { vehicleId: "v", count: 2 }, b: { vehicleId: 1 } },
    }));
    expect(s).toMatchObject({ lang: "en", theme: "dark", tab: "scheme", resource: "steel", perDay: "5", machines: { a: { vehicleId: "v", count: 2 } } });
    expect(s.year).toBeUndefined();
    expect(s.machines).not.toHaveProperty("b");
    expect(parseSaved(JSON.stringify({ lang: "de", theme: "pink", tab: "x" }))).toMatchObject({ lang: undefined, theme: undefined, tab: undefined });
  });
  it("переключатели над таблицей: только boolean, нет → undefined (умолчания — вкл. и выкл.)", () => {
    expect(parseSaved(JSON.stringify({ excludeRaw: false, exactLoad: true }))).toMatchObject({ excludeRaw: false, exactLoad: true });
    expect(parseSaved(JSON.stringify({ excludeRaw: "no", exactLoad: 1 }))).toMatchObject({ excludeRaw: undefined, exactLoad: undefined });
    expect(DEFAULT_EXCLUDE_RAW).toBe(true);
    expect(DEFAULT_EXACT_LOAD).toBe(false);
  });
  it("схема: showWater только boolean, по умолчанию выкл.", () => {
    expect(parseSaved(JSON.stringify({ showWater: true })).showWater).toBe(true);
    expect(parseSaved(JSON.stringify({ showWater: "yes" })).showWater).toBeUndefined();
    expect(DEFAULT_SHOW_WATER).toBe(false);
  });
});

describe("nextTheme", () => {
  it("системная → светлая → тёмная → системная", () => {
    expect(nextTheme("system")).toBe("light");
    expect(nextTheme("light")).toBe("dark");
    expect(nextTheme("dark")).toBe("system");
  });
});
