import { describe, expect, it } from "vitest";
import { fCons, fProd } from "../src/core/yearFactors";

describe("fCons: потребление электродеталей (1960, 85, cap 1.7)", () => {
  const f = { p1: 1960, p2: 85, cap: 1.7 };
  it.each([
    [1960, 1.0],
    [2000, 1 + 40 / 85], // ≈ 1.4706
    [2020, 1.7], // 1 + 60/85 = 1.706 → потолок
    [2053, 1.7],
    [1950, 1.0], // раньше p1 → 1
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
    expect(fCons(1920, cons)).toBe(1);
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
