import { describe, expect, it } from "vitest";
import { parseChainArgs, parseDepositArgs, parseTargetArg } from "../scripts/lib/chainArgs";

describe("parseTargetArg", () => {
  it("суффикс b — зданий, без суффикса — т/день", () => {
    expect(parseTargetArg("steel:2b")).toEqual({ resource: "steel", mode: "buildings", value: 2 });
    expect(parseTargetArg("steel:43.2")).toEqual({ resource: "steel", mode: "perDay", value: 43.2 });
  });
  it("ошибки: нет ресурса или значения, дробные/нулевые здания, т/день ≤ 0", () => {
    for (const a of [":2b", "steel:", "steel:b", "steel:1.5b", "steel:0b", "steel:0", "steel:-1", "steel:x"]) {
      expect(typeof parseTargetArg(a), a).toBe("string");
    }
  });
});

describe("parseChainArgs", () => {
  it("несколько целей, год и качество", () => {
    expect(parseChainArgs(["steel:2b", "ecomponents:1b", "2053"])).toEqual({
      ok: true,
      args: { targets: [{ resource: "steel", mode: "buildings", value: 2 }, { resource: "ecomponents", mode: "buildings", value: 1 }], year: 2053, quality: 60, deposits: {}, existing: {}, imports: [] },
    });
    expect(parseChainArgs(["steel:10", "2053", "80"])).toMatchObject({ ok: true, args: { year: 2053, quality: 80 } });
  });
  it("старый формат «<res> <т/день> [год] [качество]» работает", () => {
    expect(parseChainArgs(["steel", "43.2", "1970", "90"])).toEqual({
      ok: true,
      args: { targets: [{ resource: "steel", mode: "perDay", value: 43.2 }], year: 1970, quality: 90, deposits: {}, existing: {}, imports: [] },
    });
    expect(parseChainArgs(["steel", "5"])).toMatchObject({ ok: true, args: { year: 1960, quality: 60 } });
  });
  it("ошибки", () => {
    expect(parseChainArgs([])).toMatchObject({ ok: false });
    expect(parseChainArgs(["steel"])).toMatchObject({ ok: false });
    expect(parseChainArgs(["steel", "0"])).toMatchObject({ ok: false });
    expect(parseChainArgs(["steel:2b", "1960.5"])).toMatchObject({ ok: false });
    expect(parseChainArgs(["steel:2b", "1960", "101"])).toMatchObject({ ok: false });
    expect(parseChainArgs(["steel:2b", "1960", "50", "extra"])).toMatchObject({ ok: false });
    expect(parseChainArgs(Array.from({ length: 11 }, (_, i) => `r${i}:1b`))).toMatchObject({ ok: false });
  });
});

describe("залежи: dep: и rest:", () => {
  it("группы и остальные в любом месте строки; id здания с «:»", () => {
    expect(parseChainArgs(["dep:vanilla:bauxite_mine=2x80,1x40", "rawbauxite:100", "rest:vanilla:bauxite_mine=60", "1960", "50"])).toEqual({
      ok: true,
      args: {
        targets: [{ resource: "rawbauxite", mode: "perDay", value: 100 }], year: 1960, quality: 50,
        deposits: { "vanilla:bauxite_mine": { groups: [{ count: 2, quality: 80 }, { count: 1, quality: 40 }], rest: 60 } }, existing: {}, imports: [],
      },
    });
  });
  it("только rest; повтор dep: добавляет группы; «%» после числа допустим", () => {
    expect(parseDepositArgs(["rest:vanilla:coal_mine=30"])).toEqual({ "vanilla:coal_mine": { groups: [], rest: 30 } });
    expect(parseDepositArgs(["dep:a=1x50", "dep:a=2x70.5%"])).toEqual({ a: { groups: [{ count: 1, quality: 50 }, { count: 2, quality: 70.5 }] } });
  });
  it("ошибки: нет «=», дробные или нулевые шахты, богатство вне 0–100", () => {
    for (const a of ["dep:a", "dep:=1x50", "dep:a=", "dep:a=0x50", "dep:a=1.5x50", "dep:a=1x101", "dep:a=1x-5", "dep:a=x50", "rest:a=101", "rest:a=-1", "rest:a=x"]) {
      expect(typeof parseDepositArgs([a]), a).toBe("string");
      expect(parseChainArgs(["steel:1b", a]), a).toMatchObject({ ok: false });
    }
  });
});
