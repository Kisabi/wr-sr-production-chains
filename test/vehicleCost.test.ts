import { describe, expect, it } from "vitest";
import { atof, cardOf, resolveGroup, roundCard, vehicleCost, yearUncertain, type CostModel, type CostUnit } from "../src/core/vehicleCost";
import { cards, costModel, fixtureBuild } from "./vehicleFixtures";

/**
 * Эталоны: 74 модели, 480 чисел карточек игры (замеры автора 2026-12-07, 2026-12-09 и 2026-12-10 — суда Zvezda, Cherkessiya, Abchazja; notes/reports/archive/2.2.0/vehicles-formula.md,
 * notes/reports/archive/2.2.0/measurements-2026-12-09-vehicles.md; числа игры, не расчёт). «—» на карточке записано как 0 (строки нет).
 * Расходится одно число — МК E512; остальные совпадают после округления карточки. Подгонки нет:
 * коэффициенты — scripts/config/vehicle-cost.json, единицы — из урезанных script.ini через сборку.
 */
const KNOWN_MISMATCH = ["vanilla:combine_e512 mcomponents"];
const TOTAL = 480;

const { vehicles } = fixtureBuild();
const byId = new Map(vehicles.map((v) => [v.id, v]));

describe("vehicleCost: числа карточек игры", () => {
  const mismatches: string[] = [];
  let total = 0;
  for (const [id, fx] of Object.entries(cards)) {
    const v = byId.get(id);
    it(`${id} (${fx.pl}): группа сборки совпадает с группой замера`, () => {
      expect(v, id).toBeDefined();
      expect(v!.group).toBe(fx.costGroup);
    });
    const cost = v ? cardOf(vehicleCost(v.units, v.group, costModel, v.traction)) : undefined;
    for (const [res, game] of Object.entries(fx.card)) {
      total++;
      let mine: number | undefined;
      if (cost?.computed) mine = res === "workDays" ? cost.workDays : (cost.resources as Record<string, number>)[res];
      if (mine !== game) mismatches.push(`${id} ${res}`);
    }
  }

  it(`${TOTAL} значений: расходится ровно одно известное (МК E512)`, () => {
    expect(total).toBe(TOTAL);
    expect(mismatches.sort()).toEqual([...KNOWN_MISMATCH].sort());
    expect(total - mismatches.length).toBe(TOTAL - 1);
  });

  it("расхождение — то самое число: E512 МК 0.84 при игре 0.8", () => {
    const e = cardOf(vehicleCost(byId.get("vanilla:combine_e512")!.units, "road", costModel));
    expect(e.computed && e.resources.mcomponents).toBe(0.84);
  });

  it("ЭР2 перестал быть расхождением: пластик 5.8 (правило года, M-36)", () => {
    const v = byId.get("vanilla:russian_set_er2")!;
    const c = cardOf(vehicleCost(v.units, v.group, costModel, v.traction));
    expect(c.computed && c.resources.plastics).toBe(5.8);
  });
});

describe("vehicleCost: «не считается» — не ноль", () => {
  const unit: CostUnit = { P: 100, W: 10, C: 0, from: 1970, pass: false };
  it("группа без формулы или неизвестная; вид тяги не определён", () => {
    expect(vehicleCost([unit], "horse", costModel)).toEqual({ computed: false, reason: "noFormula" });
    expect(vehicleCost([unit], "нет такой", costModel)).toEqual({ computed: false, reason: "noFormula" });
    expect(vehicleCost([unit], "trainset", costModel, null)).toEqual({ computed: false, reason: "noFormula" });
  });
  it("нет массы у единицы без подстановки (M-07) и масса не число", () => {
    const noDefault: CostModel = { ...costModel, defaultUnitWeight: { value: null, status: "unknown" } };
    expect(vehicleCost([unit, { ...unit, W: null }], "steam", noDefault)).toEqual({ computed: false, reason: "noWeight" });
    expect(vehicleCost([{ ...unit, W: "abc" }], "railE", costModel)).toEqual({ computed: false, reason: "badWeight" });
    const noAtof: CostModel = { ...costModel, weightAtof: { enabled: false, status: "unknown" } };
    expect(vehicleCost([{ ...unit, W: "32,5" }], "railE", noAtof)).toEqual({ computed: false, reason: "badWeight" });
  });
  it("единица без массы — 15 т (M-07)", () => {
    const r = vehicleCost([{ ...unit, W: null, from: null }], "railE", costModel);
    expect(r.computed && r.workDays).toBeCloseTo(0.25 * 100 + 45 * 15, 3);
  });
});

describe("vehicleCost: правила", () => {
  it("atof: «32,5» → 32 (M-38); число и мусор", () => {
    expect(atof("32,5")).toBe(32);
    expect(atof("32.5")).toBe(32.5);
    expect(atof(" 7")).toBe(7);
    expect(atof("abc")).toBeNaN();
    const r = vehicleCost([{ P: 0, W: "32,5", C: 0, from: null, pass: false }], "railE", costModel);
    expect(r.computed && r.workDays).toBeCloseTo(45 * 32, 3);
  });

  it("HP: мощность единиц RAIL_VAGON не входит в расход, масса входит", () => {
    const loco: CostUnit = { P: 100, W: 10, C: 0, from: null, pass: false };
    const wagon: CostUnit = { P: 200, W: 20, C: 0, from: null, pass: false, wagon: true };
    const r = vehicleCost([loco, wagon], "railE", costModel);
    expect(r.computed && r.workDays).toBeCloseTo(0.25 * 100 + 45 * 30, 3);
    const off: CostModel = { ...costModel, wagonPower: { excluded: false, status: "hypothesis" } };
    const r2 = vehicleCost([loco, wagon], "railE", off);
    expect(r2.computed && r2.workDays).toBeCloseTo(0.25 * 300 + 45 * 30, 3);
  });

  it("авиация: алюминий и электроника есть, у остальных групп нет", () => {
    const u: CostUnit = { P: 1120, W: 7.2, C: 22, from: 1960, pass: true };
    const air = vehicleCost([u], "air", costModel);
    const road = vehicleCost([u], "road", costModel);
    expect(air.computed && Object.keys(air.resources).sort()).toEqual(["aluminium", "ecomponents", "eletronics", "fabric", "mcomponents", "plastics", "steel"]);
    expect(road.computed && "aluminium" in road.resources).toBe(false);
  });

  it("ткань — сумма по единицам: пассажирская C × k, иначе константа; у судов пассажирских — C × k", () => {
    const r = vehicleCost(
      [
        { P: 0, W: 1, C: 100, from: null, pass: true },
        { P: 0, W: 1, C: 0, from: null, pass: false },
      ],
      "road",
      costModel,
    );
    expect(r.computed && r.resources.fabric).toBeCloseTo(100 * 0.0035 + 0.005, 6);
    const ship = vehicleCost([{ P: 60, W: 50, C: 120, from: 1927, pass: true }], "shipPassenger", costModel);
    expect(ship.computed && roundCard(ship.resources.fabric!)).toBe(0.42);
    const cargo = vehicleCost([{ P: 60, W: 50, C: 120, from: 1927, pass: false }], "ship", costModel);
    expect(cargo.computed && cargo.resources.fabric).toBeCloseTo(0.002, 6);
  });

  it("float32 на границе: коэффициент float32 — 0.0035 × 110 → 0.39 (Tatra T3), × 50 → 0.18 (Zawrat), 0.75 × 3.4 → 2.6 (An-2)", () => {
    const t3 = vehicleCost([{ P: 160, W: 16, C: 110, from: 1962, pass: true }], "railE", costModel);
    expect(t3.computed && roundCard(t3.resources.fabric!)).toBe(0.39);
    const an2 = vehicleCost([{ P: 750, W: 3.4, C: 12, from: 1947, pass: true }], "air", costModel);
    expect(an2.computed && roundCard(an2.resources.aluminium!)).toBe(2.6);
  });

  it("правило года (M-36): пластик и электроника — только единицы с from ≥ Y0; без $AVAILABLE вклада нет", () => {
    const units: CostUnit[] = [
      { P: 0, W: 100, C: 0, from: 1944, pass: false },
      { P: 0, W: 50, C: 0, from: 1945, pass: false },
      { P: 0, W: 10, C: 0, from: null, pass: false },
    ];
    const on = vehicleCost(units, "railWagon", costModel);
    expect(on.computed && on.resources.plastics).toBeCloseTo(0.04 * 50, 6);
    expect(on.computed && on.resources.steel).toBeCloseTo(0.85 * 160, 3); // сталь — по всем единицам
    const off = vehicleCost(units, "railWagon", { ...costModel, yearRule: { ...costModel.yearRule, from: null } });
    expect(off.computed && off.resources.plastics).toBeCloseTo(0.04 * 160, 6);
  });

  it("порог года: ж/д определён точно (1945); у остальных групп — интервал, единица с from внутри — под вопросом", () => {
    const u = (from: number | null): CostUnit => ({ P: 1, W: 1, C: 0, from, pass: false });
    expect(yearUncertain([u(1944)], "railE", costModel)).toBe(false);
    expect(yearUncertain([u(1944)], "tram", costModel)).toBe(false); // tram → railE
    expect(yearUncertain([u(1943)], "road", costModel)).toBe(true);
    expect(yearUncertain([u(1942)], "road", costModel)).toBe(false);
    expect(yearUncertain([u(1945)], "road", costModel)).toBe(false);
    expect(yearUncertain([u(1950)], "air", costModel)).toBe(false);
    expect(yearUncertain([u(1940)], "air", costModel)).toBe(true);
    expect(yearUncertain([u(1950)], "ship", costModel)).toBe(true);
    // суда: Y0 ∈ (1929; 1953] (2026-12-10, S-80) — 1929 и 1953 известны, 1930 и 1952 — нет
    expect(yearUncertain([u(1929)], "ship", costModel)).toBe(false);
    expect(yearUncertain([u(1930)], "ship", costModel)).toBe(true);
    expect(yearUncertain([u(1952)], "ship", costModel)).toBe(true);
    expect(yearUncertain([u(1953)], "ship", costModel)).toBe(false);
    expect(yearUncertain([u(null)], "ship", costModel)).toBe(false);
  });
});

describe("resolveGroup: группы по виду тяги", () => {
  it("tram / metro — формулы railE; motorvagon, trainset, track — по тяге; без тяги — нет формул", () => {
    expect(resolveGroup(costModel, "tram")?.steel).toEqual(costModel.groups.railE!.steel);
    expect(resolveGroup(costModel, "metro")?.steel).toEqual(costModel.groups.railE!.steel);
    expect(resolveGroup(costModel, "trainset", "D")?.steel).toEqual(costModel.groups.railD!.steel);
    expect(resolveGroup(costModel, "track", "S")?.steel).toEqual(costModel.groups.steam!.steel);
    expect(resolveGroup(costModel, "motorvagon", "E")?.steel).toEqual(costModel.groups.railE!.steel);
    expect(resolveGroup(costModel, "trainset", null)).toBeNull();
    expect(resolveGroup(costModel, "horse")).toBeNull();
    expect(resolveGroup(costModel, "railUnknown")).toBeNull();
  });
  it("shipPassenger — формулы судна, ткань своя", () => {
    const g = resolveGroup(costModel, "shipPassenger")!;
    expect(g.steel).toEqual(costModel.groups.ship!.steel);
    expect(g.fabric).toEqual({ perSeat: 0.0035, flat: 0.002 });
    expect(g.y0Range).toEqual(costModel.groups.ship!.y0Range);
  });
});

describe("roundCard: округление карточки", () => {
  it("< 10 — две значащие цифры с округлением", () => {
    expect(roundCard(0.042)).toBe(0.042);
    expect(roundCard(0.0424)).toBe(0.042);
    expect(roundCard(1.049)).toBe(1);
    expect(roundCard(1.06)).toBe(1.1);
    expect(roundCard(9.84)).toBe(9.8);
  });
  it("≥ 10 — вниз до целого", () => {
    expect(roundCard(10.99)).toBe(10);
    expect(roundCard(4498.9)).toBe(4498);
  });
  it("float32 на границе: 0.01 × 23.5 → 0.23, а не 0.24", () => {
    expect(roundCard(0.01 * 23.5)).toBe(0.23);
  });
  it("0 и отрицательные — 0", () => {
    expect(roundCard(0)).toBe(0);
    expect(roundCard(-1)).toBe(0);
  });
});
