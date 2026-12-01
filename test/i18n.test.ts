import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { fill } from "../src/i18n";
import { ru } from "../src/i18n/ru";

describe("i18n", () => {
  it("ключи en и ru совпадают", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(ru).sort());
  });
  it("нет пустых строк", () => {
    for (const d of [en, ru]) for (const [k, v] of Object.entries(d)) expect(v.trim(), k).not.toBe("");
  });
  it("плейсхолдеры совпадают", () => {
    const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const k of Object.keys(ru) as (keyof typeof ru)[]) expect(ph(en[k]), k).toEqual(ph(ru[k]));
  });
  it("fill", () => {
    expect(fill("сборка {build}, {date}", { build: "1", date: "x" })).toBe("сборка 1, x");
    expect(fill("{a} {b}", { a: 1 })).toBe("1 {b}");
  });
});
