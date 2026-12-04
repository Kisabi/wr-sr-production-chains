import { describe, expect, it } from "vitest";
import { parseChainArgs, parseTargetArg } from "../scripts/lib/chainArgs";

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
      args: { targets: [{ resource: "steel", mode: "buildings", value: 2 }, { resource: "ecomponents", mode: "buildings", value: 1 }], year: 2053, quality: 100 },
    });
    expect(parseChainArgs(["steel:10", "2053", "80"])).toMatchObject({ ok: true, args: { year: 2053, quality: 80 } });
  });
  it("старый формат «<res> <т/день> [год] [качество]» работает", () => {
    expect(parseChainArgs(["steel", "43.2", "1970", "90"])).toEqual({
      ok: true,
      args: { targets: [{ resource: "steel", mode: "perDay", value: 43.2 }], year: 1970, quality: 90 },
    });
    expect(parseChainArgs(["steel", "5"])).toMatchObject({ ok: true, args: { year: 1960, quality: 100 } });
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
