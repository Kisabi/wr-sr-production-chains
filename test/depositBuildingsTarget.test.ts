// S-50, вариант (г): цель «N зданий» у ресурса — залежи ресурса не используются (журнал решений 2.5, план 2.5.0 §3.2).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculateChain, outputPerBuilding, withoutDepositGroups, type Deposits, type GameData } from "../src/core";
import { parseDepositArgs } from "../scripts/lib/chainArgs";
import { buildingTargetResources, depositsView } from "../src/ui/deposits";
import { addTarget } from "../src/ui/targets";

const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;

const COAL = "vanilla:coal_mine";
const BAUXITE = "vanilla:bauxite_mine";
const CAT = "vanilla:service_caterpilar_big";
const year = 1970;
const deposits: Deposits = { [COAL]: { groups: [{ count: 2, quality: 1 }], rest: 0.5 } };

describe("withoutDepositGroups", () => {
  it("убирает группы ресурса, «остальные» и их машина остаются", () => {
    const d: Deposits = { [BAUXITE]: { groups: [{ count: 1, quality: 0.8 }], rest: 0.4, restMachine: CAT }, [COAL]: { groups: [{ count: 1, quality: 1 }] } };
    const r = withoutDepositGroups(data, d, new Set(["rawbauxite"]));
    expect(r[BAUXITE]).toEqual({ groups: [], rest: 0.4, restMachine: CAT });
    expect(r[COAL]).toBe(d[COAL]);
  });
  it("без «остальных» тип удаляется; нет ресурса в наборе — тот же объект", () => {
    const d: Deposits = { [COAL]: { groups: [{ count: 1, quality: 1 }] } };
    expect(withoutDepositGroups(data, d, new Set(["rawcoal"]))).toEqual({});
    expect(withoutDepositGroups(data, d, new Set())).toBe(d);
    expect(withoutDepositGroups(data, d, new Set(["rawbauxite"]))).toBe(d);
  });
});

describe("buildingTargetResources", () => {
  it("только ресурсы, у которых все строки в зданиях (после слияния «зданий» + «т/день» → «т/день»)", () => {
    const set = buildingTargetResources([
      { resource: "a", targetMode: "buildings" },
      { resource: "b", targetMode: "buildings" },
      { resource: "b", targetMode: "perDay" },
      { resource: "c", targetMode: "perDay" },
      { resource: "d", targetMode: "buildings" },
      { resource: "d", targetMode: "buildings" },
    ]);
    expect([...set].sort()).toEqual(["a", "d"]);
  });
  it("совпадает с результатом слияния addTarget", () => {
    const t = (targetMode: "buildings" | "perDay") => ({ resource: "rawcoal", targetMode, perDay: "100", buildings: "2", key: 0 }) as Parameters<typeof addTarget>[0];
    expect(addTarget(t("buildings"), t("perDay"), 500).targetMode).toBe("perDay");
    expect(addTarget(t("buildings"), t("buildings"), 500).targetMode).toBe("buildings");
  });
});

describe("расчёт цепочки при цели «N зданий»", () => {
  const per = outputPerBuilding(data, COAL, "rawcoal", { year, quality: 0.5, deposits });
  const run = (perDay: number, d: Deposits) => calculateChain(data, { targets: [{ resource: "rawcoal", perDay }], year, quality: 0.5, recipe: {}, imports: [], deposits: d, producerMode: "fixed" });

  it("N шахт с богатством «остальных»: 3 здания → ровно 3 шахты, залежей в узле нет", () => {
    const used = withoutDepositGroups(data, deposits, new Set(["rawcoal"]));
    const r = run(3 * per, used);
    const n = r.nodes.rawcoal!;
    expect(per).toBeGreaterThan(0);
    expect(n.producerId).toBe(COAL);
    expect(n.built).toBe(3);
    expect(r.staffing.chain.required.total).toBe(3 * 220);
    expect(r.staffing.chain.required).toEqual(r.staffing.chain.places);
    expect(n.deposits?.groups ?? []).toHaveLength(0);
    expect(n.outPerBuilding).toBeCloseTo(per, 9);
    // С залежами тот же спрос построил бы только заданные шахты (3 × выпуск «остальной» меньше выпуска двух по 100 %).
    expect(run(3 * per, deposits).nodes.rawcoal!.built).toBe(2);
  });

  it("нет «остальных» — общее богатство", () => {
    const only: Deposits = { [COAL]: { groups: [{ count: 2, quality: 1 }] } };
    const used = withoutDepositGroups(data, only, new Set(["rawcoal"]));
    expect(used).toEqual({});
    const common = outputPerBuilding(data, COAL, "rawcoal", { year, quality: 0.5 });
    expect(run(2 * common, used).nodes.rawcoal!.built).toBe(2);
  });
});

describe("пометка на панели", () => {
  it("причина — цель задана числом зданий", () => {
    const input = { [COAL]: { groups: [{ count: "2", quality: "100" }], rest: "" } };
    const view = depositsView(data, input, [COAL], "60", {}, { [COAL]: "rawcoal" }, "ru", undefined, new Set([COAL]));
    expect(view.rows[0]!.unused).toContain("числом зданий");
    const en = depositsView(data, input, [COAL], "60", {}, { [COAL]: "rawcoal" }, "en", undefined, new Set([COAL]));
    expect(en.rows[0]!.unused).toContain("in buildings");
    const other = depositsView(data, input, [COAL], "60", {}, { [COAL]: "rawcoal" }, "ru");
    expect(other.rows[0]!.unused).toContain("выбрано другое здание");
  });
});

describe("CLI: rest:<id>=<%>@<машина>", () => {
  it("«остальные» с машиной; без «@» — как раньше", () => {
    expect(parseDepositArgs([`rest:${BAUXITE}=60@${CAT}`])).toEqual({ [BAUXITE]: { groups: [], rest: 60, restMachine: CAT } });
    expect(parseDepositArgs([`rest:${BAUXITE}=60`])).toEqual({ [BAUXITE]: { groups: [], rest: 60 } });
    for (const a of [`rest:${BAUXITE}=60@`, `rest:${BAUXITE}=60@a@b`, `rest:${BAUXITE}=@${CAT}`, `rest:${BAUXITE}=101@${CAT}`]) expect(typeof parseDepositArgs([a])).toBe("string");
  });
});
