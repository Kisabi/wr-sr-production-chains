// Разбор целей-техники (src/core/vehicleTarget.ts): период → шт/сут, каталог → спрос, ошибки, копия данных с расходом линий.
import { describe, expect, it } from "vitest";
import { vehicleCost } from "../src/core/vehicleCost";
import {
  DAYS_PER_MONTH,
  DAYS_PER_YEAR,
  lineConsumptionPerWorkDay,
  lineTargets,
  lineWorkDays,
  modelLineKind,
  modelLinePace,
  resolveVehicleTargets,
  unitsPerDay,
  withLineFlows,
  type VehicleCatalog,
  type VehicleDemand,
} from "../src/core/vehicleTarget";
import { chainCatalog, chainData, costModel } from "./vehicleFixtures";

const catalog = chainCatalog();
const data = chainData();

const F125 = "vanilla:personal_f125";
const T813 = "vanilla:open_t813_6x6tp";
const AN12 = "vanilla:an12";
const HORSE = "dlc3:h_ambulance";

describe("период → шт/сут", () => {
  it("месяц — 365/12 суток, год — 365", () => {
    expect(DAYS_PER_MONTH).toBe(365 / 12);
    expect(DAYS_PER_YEAR).toBe(365);
    expect(unitsPerDay(30, "month")).toBeCloseTo(0.98630137, 8);
  });
  it("12 шт/год = 1 шт/мес = 12/365 шт/сут", () => {
    expect(unitsPerDay(12, "year")).toBeCloseTo(12 / 365, 15);
    expect(unitsPerDay(1, "month")).toBeCloseTo(12 / 365, 15);
  });
  it("дробное количество (0.5 шт/мес)", () => {
    expect(unitsPerDay(0.5, "month")).toBeCloseTo(6 / 365, 15);
  });
});

describe("resolveVehicleTargets", () => {
  it("модель ok → спрос с сырыми числами vehicleCost (не карточка)", () => {
    const { demands, errors } = resolveVehicleTargets(catalog, [{ model: F125, unitsPerDay: 1 }]);
    expect(errors).toEqual([]);
    const v = catalog.vehicles.find((x) => x.id === F125)!;
    const cost = vehicleCost(v.units, v.group, costModel, v.traction);
    if (!cost.computed) throw new Error("F 125p должна считаться");
    expect(demands).toEqual([{ model: F125, unitsPerDay: 1, line: "vehicle", workDays: cost.workDays, resources: cost.resources }]);
    // Сырое число: 88.3 трудодня (карточка игры — 88).
    expect(demands[0]!.workDays).toBeCloseTo(88.3, 5);
  });

  it("авиация — линия air, есть алюминий и электроника", () => {
    const d = resolveVehicleTargets(catalog, [{ model: AN12, unitsPerDay: 1 }]).demands[0]!;
    expect(d.line).toBe("air");
    expect(d.resources.aluminium).toBeGreaterThan(0);
    expect(d.resources.eletronics).toBeGreaterThan(0);
  });

  it("неизвестная модель → unknown; гужевая → notComputed с кодом noFormula; в спрос они не попадают", () => {
    const { demands, errors } = resolveVehicleTargets(catalog, [
      { model: "vanilla:nope", unitsPerDay: 1 },
      { model: HORSE, unitsPerDay: 2 },
      { model: F125, unitsPerDay: 1 },
    ]);
    expect(errors).toEqual([
      { model: "vanilla:nope", reason: "unknown" },
      { model: HORSE, reason: "notComputed", codes: ["noFormula"] },
    ]);
    expect(demands.map((d) => d.model)).toEqual([F125]);
  });

  it("ошибка не даёт нулевого спроса и повторяется один раз на модель", () => {
    const { demands, errors } = resolveVehicleTargets(catalog, [
      { model: HORSE, unitsPerDay: 1 },
      { model: HORSE, unitsPerDay: 1 },
    ]);
    expect(demands).toEqual([]);
    expect(errors).toHaveLength(1);
  });

  it("одинаковые модели складываются; шт/сут ≤ 0 или не число — пропуск без ошибки", () => {
    const { demands, errors } = resolveVehicleTargets(catalog, [
      { model: F125, unitsPerDay: 1 },
      { model: T813, unitsPerDay: 0 },
      { model: F125, unitsPerDay: 0.5 },
      { model: T813, unitsPerDay: Number.NaN },
    ]);
    expect(errors).toEqual([]);
    expect(demands.map((d) => [d.model, d.unitsPerDay])).toEqual([[F125, 1.5]]);
  });

  it("модель unverified — notComputed с её причинами", () => {
    const cat: VehicleCatalog = { ...catalog, vehicles: catalog.vehicles.map((v) => (v.id === T813 ? { ...v, status: "unverified" as const, reasons: ["yearThreshold"] } : v)) };
    expect(resolveVehicleTargets(cat, [{ model: T813, unitsPerDay: 1 }]).errors).toEqual([{ model: T813, reason: "notComputed", codes: ["yearThreshold"] }]);
  });
});

describe("трудодни и расход линий", () => {
  const a: VehicleDemand = { model: "a", unitsPerDay: 2, line: "vehicle", workDays: 100, resources: { steel: 1, plastics: 0.5 } };
  const b: VehicleDemand = { model: "b", unitsPerDay: 1, line: "vehicle", workDays: 50, resources: { steel: 3 } };
  const c: VehicleDemand = { model: "c", unitsPerDay: 1, line: "air", workDays: 300, resources: { aluminium: 2 } };

  it("D_k = Σ шт/сут × трудодни; внутренние цели — в порядке видов линий", () => {
    expect([...lineWorkDays([c, a, b])]).toEqual([
      ["vehicle", 250],
      ["air", 300],
    ]);
    expect(lineTargets([c, a, b])).toEqual([
      { resource: "line:vehicle", perDay: 250 },
      { resource: "line:air", perDay: 300 },
    ]);
  });

  it("средний расход смеси на трудодень: Σ шт/сут × расход / D_k", () => {
    const m = lineConsumptionPerWorkDay([a, b, c], "vehicle");
    expect(m.get("steel")).toBeCloseTo((2 * 1 + 1 * 3) / 250, 15);
    expect(m.get("plastics")).toBeCloseTo(1 / 250, 15);
    expect(m.has("aluminium")).toBe(false);
  });

  it("withLineFlows: копия данных, расход — у всех линий вида (и у устаревшей), data не меняется", () => {
    const before = JSON.stringify(data);
    const d2 = withLineFlows(data, [a, b]);
    expect(JSON.stringify(data)).toBe(before);
    expect(d2).not.toBe(data);
    for (const id of ["vanilla:production_vehicle", "dlc3:production_vehicle"]) {
      expect(d2.buildings[id]!.consumption.map((f) => f.resource)).toEqual(["steel", "plastics"]);
    }
    expect(d2.buildings["vanilla:production_airplane"]!.consumption).toEqual([]);
    expect(d2.buildings["vanilla:steel_mill_v2"]).toBe(data.buildings["vanilla:steel_mill_v2"]);
  });

  it("withLineFlows без спроса — те же данные", () => {
    expect(withLineFlows(data, [])).toBe(data);
  });
});

describe("режим «зданий»: темп одной линии", () => {
  it("modelLinePace = штат линии / трудодни на штуку; вид линии по группе модели", () => {
    const v = catalog.vehicles.find((x) => x.id === F125)!;
    const cost = vehicleCost(v.units, v.group, catalog.costModel, v.traction);
    expect(cost.computed).toBe(true);
    if (!cost.computed) return;
    expect(modelLineKind(catalog, F125)).toBe("vehicle");
    expect(modelLinePace(catalog, F125, () => 400)).toBeCloseTo(400 / cost.workDays, 12);
    // N линий на полную мощность: N × темп (unitsPerDay = N × workers / workDays).
    expect(3 * modelLinePace(catalog, F125, () => 400)!).toBeCloseTo((3 * 400) / cost.workDays, 12);
  });
  it("нет штата линии, модели нет или «не считается» → null", () => {
    expect(modelLinePace(catalog, F125, () => undefined)).toBeNull();
    expect(modelLinePace(catalog, "nope", () => 400)).toBeNull();
    expect(modelLinePace(catalog, HORSE, () => 400)).toBeNull();
    expect(modelLineKind(catalog, "nope")).toBeNull();
  });
});
