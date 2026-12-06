import { describe, expect, it } from "vitest";
import { buildBuilding, buildingId, kindOf, type BuildingSource } from "../src/core/buildBuilding";
import { parseIni } from "../src/core/parseIni";

const vanilla = (name: string): BuildingSource => ({ kind: "vanilla", path: `media_soviet/buildings_types/${name}.ini` });
const build = (ini: string, source: BuildingSource = vanilla("test")) => buildBuilding(parseIni(ini), source);

// Синтетические фикстуры: только нужные токены, числа близки к игровым.
const FACTORY = `
$NAME 6355
$NAME_STR "Test factory"
$TYPE_FACTORY
$WORKERS_NEEDED 150
$PRODUCTION ecomponents 0.025
$PRODUCTION waste_toxic 0.002
$CONSUMPTION plastics 0.01
$CONSUMPTION steel 0.01
$CONSUMPTION eletric 0.5
$CONSUMPTION_PER_SECOND eletric 2.35
$CONSUMPTION_INCREASE_ACCORDING_YEAR 1960 85 1.7
$PRODUCTION_DECREASE_ACCORDING_YEAR 1960 120 0.3
$ELETRIC_CONSUMPTION_LIVING_WORKER_FACTOR 1.4
$ELETRIC_WITHOUT_WORKING_FACTOR 0.4
$ELETRIC_WITHOUT_LIGHTING_FACTOR 0.3
$STORAGE_IMPORT_SPECIAL RESOURCE_TRANSPORT_COVERED 15 plastics
$STORAGE_EXPORT RESOURCE_TRANSPORT_COVERED 20
$POLLUTION_MEDIUM
$COST_WORK 1000
end
`;

describe("buildBuilding: фабрика", () => {
  const b = build(FACTORY);

  it("основные поля", () => {
    expect(b.id).toBe("vanilla:test");
    expect(b.kind).toBe("factory");
    expect(b.typeToken).toBe("TYPE_FACTORY");
    expect(b.obsolete).toBe(false);
    expect(b.nameId).toBe(6355);
    expect(b.nameRaw).toBe("Test factory");
    expect(b.names).toEqual({});
    expect(b.workers).toBe(150);
  });

  it("два $PRODUCTION и $CONSUMPTION, eletric не попадает в потоки", () => {
    expect(b.production).toEqual([
      { resource: "ecomponents", perWorkerDay: 0.025 },
      { resource: "waste_toxic", perWorkerDay: 0.002 },
    ]);
    expect(b.consumption).toEqual([
      { resource: "plastics", perWorkerDay: 0.01 },
      { resource: "steel", perWorkerDay: 0.01 },
    ]);
    expect(b.electricity.processMW).toBe(2.35);
  });

  it("годовые токены", () => {
    expect(b.yearFactors).toEqual({
      production: { p1: 1960, p2: 120, min: 0.3 },
      consumption: { p1: 1960, p2: 85, cap: 1.7 },
    });
  });

  it("факторы рабочих, без погрузки → exact", () => {
    expect(b.electricity.workerFactors).toEqual({ living: 1.4, withoutWorking: 0.4, withoutLighting: 0.3 });
    expect(b.electricity.loading).toBeUndefined();
    expect(b.electricity.totalAccuracy).toBe("exact");
  });

  it("хранилища", () => {
    expect(b.storage).toEqual([
      { kind: "RESOURCE_TRANSPORT_COVERED", capacity: 15, resource: "plastics" },
      { kind: "RESOURCE_TRANSPORT_COVERED", capacity: 20 },
    ]);
  });

  it("ключи в порядке интерфейса Building", () => {
    expect(Object.keys(b)).toEqual([
      "id", "source", "kind", "typeToken", "obsolete", "nameId", "nameRaw", "names", "workers",
      "production", "consumption", "yearFactors", "electricity", "storage", "raw",
    ]);
    expect(Object.keys(b.yearFactors!)).toEqual(["production", "consumption"]);
  });

  it("неизвестные токены и $POLLUTION_* → raw; eletric-поток тоже в raw", () => {
    expect(b.raw).toEqual({ CONSUMPTION: [["eletric", 0.5]], POLLUTION_MEDIUM: [[]], COST_WORK: [[1000]] });
  });
});

describe("buildBuilding: прочее", () => {
  it("шахта", () => {
    const b = build(`$TYPE_MINE_COAL\n$WORKERS_NEEDED 60\n$PRODUCTION rawcoal 0.5\n$WORKING_VEHICLES_NEEDED 2`);
    expect(b.kind).toBe("mine");
    expect(b.typeToken).toBe("TYPE_MINE_COAL");
    expect(b.production).toEqual([{ resource: "rawcoal", perWorkerDay: 0.5 }]);
    expect(b.vehicles).toEqual({ workingNeeded: 2 });
    expect(b.yearFactors).toBeUndefined();
    expect(b.electricity.processMW).toBe(0);
  });

  it("токены погрузки → estimate", () => {
    const b = build(`$TYPE_FACTORY\n$VEHICLE_LOADING_FACTOR 0.2\n$ELETRIC_CONSUMPTION_UNLOADING_FIXED 0.2\n$VEHICLE_UNLOADINGLOADING_MAXVAGONS 6`);
    expect(b.electricity.totalAccuracy).toBe("estimate");
    expect(b.electricity.loading).toEqual({ loadingFactor: 0.2, unloadingFixedMW: 0.2, maxWagons: 6 });
  });

  it.each(["VEHICLE_LOADING_FACTOR", "VEHICLE_UNLOADING_FACTOR", "ELETRIC_CONSUMPTION_LOADING_FIXED", "ELETRIC_CONSUMPTION_UNLOADING_FIXED"])(
    "один $%s → estimate",
    (key) => expect(build(`$TYPE_FACTORY\n$${key} 1`).electricity.totalAccuracy).toBe("estimate"),
  );

  it("только MAXVAGONS → exact", () => {
    expect(build(`$TYPE_FACTORY\n$VEHICLE_UNLOADINGLOADING_MAXVAGONS 6`).electricity.totalAccuracy).toBe("exact");
  });

  it("vehicles в $PRODUCTION/$CONSUMPTION — не поток, в raw", () => {
    const b = build(`$TYPE_FACTORY\n$PRODUCTION nuclearfuel 0.0019\n$PRODUCTION vehicles 1.0\n$CONSUMPTION uf6 0.008\n$CONSUMPTION vehicles 1.0`);
    expect(b.production).toEqual([{ resource: "nuclearfuel", perWorkerDay: 0.0019 }]);
    expect(b.consumption).toEqual([{ resource: "uf6", perWorkerDay: 0.008 }]);
    expect(b.raw).toEqual({ PRODUCTION: [["vehicles", 1]], CONSUMPTION: [["vehicles", 1]] });
  });

  it("$OBSOLETE", () => {
    expect(build(`$TYPE_FACTORY\n$OBSOLETE`).obsolete).toBe(true);
  });

  it("living по умолчанию 1, raw нет", () => {
    const b = build(`$TYPE_FACTORY`);
    expect(b.electricity.workerFactors).toEqual({ living: 1 });
    expect(b.raw).toBeUndefined();
    expect(b.workers).toBe(0);
  });

  it("kind по типу", () => {
    expect(kindOf("TYPE_FACTORY")).toBe("factory");
    expect(kindOf("TYPE_MINE_WATER")).toBe("mine");
    expect(kindOf("TYPE_STORAGE")).toBe("storage");
    expect(kindOf("TYPE_CARGO_STATION")).toBe("station");
    expect(kindOf("TYPE_POWERPLANT")).toBe("other");
    expect(kindOf("")).toBe("other");
  });

  it("второй $TYPE_* → raw, тип по первому", () => {
    const b = build(`$TYPE_MONUMENT\n$TYPE_ATTRACTION`);
    expect(b.typeToken).toBe("TYPE_MONUMENT");
    expect(b.raw).toEqual({ TYPE_ATTRACTION: [[]] });
  });

  it("id по источнику", () => {
    expect(buildingId({ kind: "dlc", dlc: "dlc3", path: "media_soviet/dlc3/buildings/K100/building.ini" })).toBe("dlc3:K100");
    expect(buildingId({ kind: "workshop", path: "123/x/building.ini", workshopId: "123", folder: "x" })).toBe("workshop:123/x");
  });

  it("у мода $NAME игнорируется", () => {
    const b = build(`$TYPE_FACTORY\n$NAME 6355`, { kind: "workshop", path: "x/building.ini", workshopId: "1" });
    expect(b.nameId).toBeUndefined();
  });

  it("нечисловой аргумент известного токена → ошибка с номером строки", () => {
    expect(() => build(`$TYPE_FACTORY\n$WORKERS_NEEDED many`)).toThrow(/строка 2/);
  });
});
