import { describe, expect, it } from "vitest";
import { fCons, fProd } from "../src/core/yearFactors";
import { buildingFlows } from "../src/core/flows";
import type { GameData } from "../src/core/types";
import data from "../public/data/data.json";

describe("fCons: потребление электродеталей (1960, 85, cap 1.7)", () => {
  const f = { p1: 1960, p2: 85, cap: 1.7 };
  it.each([
    [1960, 1.0],
    [2000, 1 + 40 / 85], // ≈ 1.4706
    [2020, 1.7], // 1 + 60/85 = 1.706 → потолок
    [2053, 1.7],
    [1950, 1 - 10 / 85], // раньше p1 — без нижней границы (замер 2026-12-05)
  ])("y = %i → %f", (y, expected) => {
    expect(fCons(y, f)).toBeCloseTo(expected, 4);
  });

  it("y = 2000 ≈ 1.4706", () => expect(fCons(2000, f)).toBeCloseTo(1.4706, 4));
  it("потолок ограничивает весь множитель, а не добавку", () => expect(fCons(2100, f)).toBe(1.7));
});

describe("fProd", () => {
  it("электродетали (1960, 120, min 0.3), y = 2053 → 0.3", () => {
    expect(fProd(2053, { p1: 1960, p2: 120, min: 0.3 })).toBe(0.3);
  });
  it("раньше p1 → 1", () => expect(fProd(1950, { p1: 1960, p2: 120, min: 0.3 })).toBe(1));
  it("между p1 и полом — линейно", () => expect(fProd(2020, { p1: 1960, p2: 120, min: 0.3 })).toBeCloseTo(0.5, 10));
});

describe("ранний вариант (Early Start) считается от своего p1 = 1930", () => {
  const cons = { p1: 1930, p2: 85, cap: 2.0 };
  const prod = { p1: 1930, p2: 120, min: 0.2 };
  it("потребление", () => {
    expect(fCons(1930, cons)).toBe(1);
    expect(fCons(1920, cons)).toBeCloseTo(1 - 10 / 85, 10);
    expect(fCons(1960, cons)).toBeCloseTo(1 + 30 / 85, 10);
    expect(fCons(2053, cons)).toBe(2.0);
  });
  it("выпуск", () => {
    expect(fProd(1960, prod)).toBeCloseTo(0.75, 10);
    expect(fProd(2053, prod)).toBe(0.2);
  });
});

describe("нет токена → 1", () => {
  it("оба множителя", () => {
    expect(fProd(2053)).toBe(1);
    expect(fCons(2053)).toBe(1);
  });
});

// Замер 2026-12-05 (S-02): карточки меню строительства 23.02.1920 и панель завода 31.08.1960.
describe("заводы электроники: замер S-02", () => {
  const d = data as unknown as GameData;
  const cases = [
    { id: "dlc3:electronics_factory", year: 1920, fp: 1.0, fc: 0.9, out: 4.5, ins: [1.3, 1.3, 4.0] },
    { id: "vanilla:eletronic_factory", year: 1920, fp: 1.0, fc: 0.6, out: 4.5, ins: [0.9, 0.9, 1.4] },
    { id: "vanilla:eletronic_factory", year: 1960, fp: 1.0, fc: 1.0, out: 4.5, ins: [1.5, 1.5, 2.3] },
  ];
  it.each(cases)("$id, $year", ({ id, year, fp, fc, out, ins }) => {
    const b = d.buildings[id];
    expect(fProd(year, b.yearFactors?.production)).toBeCloseTo(fp, 10);
    expect(fCons(year, b.yearFactors?.consumption)).toBeCloseTo(fc, 10);
    const fl = buildingFlows(b, { year, quality: 1 });
    expect(fl.outputs.get("eletronics")).toBeCloseTo(out, 1);
    const got = [...fl.inputs.values()].sort((a, c) => a - c);
    [...ins].sort((a, c) => a - c).forEach((v, i) => expect(Math.abs(got[i] - v)).toBeLessThanOrEqual(0.05 + 1e-9));
  });
});
