import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildBuilding, isKnownToken, type BuildingSource } from "../src/core/buildBuilding";
import { parseIni } from "../src/core/parseIni";
import { buildWasteInfra } from "../src/core/wasteInfra";
import type { GameData, WasteInfraRole } from "../src/core/types";

const dir = new URL("./fixtures/wasteInfra/", import.meta.url);
const vanilla = (f: string): BuildingSource => ({ kind: "vanilla", path: `media_soviet/buildings_types/${f}.ini` });
const dlc3 = (f: string): BuildingSource => ({ kind: "dlc", dlc: "dlc3", path: `media_soviet/dlc3/buildings/${f}/building.ini` });
const infra = (file: string, role: WasteInfraRole, source: BuildingSource) =>
  buildWasteInfra(buildBuilding(parseIni(readFileSync(new URL(`${file}.ini`, dir), "utf8")), source), role);

describe("wasteInfra: сортировки и завод опасных отходов (числа ini = гайд)", () => {
  it("общая сортировка: 50 т/сут, 65 / 87 / 85 / 60 %, 0.03 МВт", () => {
    const { building: b, warnings } = infra("waste_generalseparation", "sorting", vanilla("waste_generalseparation"));
    expect(warnings).toEqual([]);
    expect(b).toMatchObject({ id: "vanilla:waste_generalseparation", workers: 50, input: "waste_mixed", throughputPerDay: 50, processMW: 0.03, wasteDisabled: true });
    expect(b.extraction).toEqual({ waste_gravel: 0.65, waste_steel: 0.87, waste_aluminium: 0.85, waste_plastic: 0.6 });
    expect(b.destruction).toBeUndefined();
    expect(b.dlc).toBeUndefined();
  });
  it("сортировка металлолома: 30 т/сут (вход `waste`), 98 %", () => {
    const { building: b } = infra("waste_steelseparation", "partialSorting", vanilla("waste_steelseparation"));
    expect(b).toMatchObject({ workers: 15, input: "waste", throughputPerDay: 30, extraction: { waste_steel: 0.98 }, processMW: 0.1 });
  });
  it("завод опасных отходов v2: 37.5 т/сут, химикаты 1.85 т, пластик 90 %, «10 %» = waste_toxic 0.1", () => {
    const { building: b, warnings } = infra("waste_treatment_plant_v2", "hazardousPlant", vanilla("waste_treatment_plant_v2"));
    expect(warnings).toEqual([]);
    expect(b).toMatchObject({ input: "waste_toxic", throughputPerDay: 37.5, processMW: 0.03 });
    expect(b.consumables).toEqual([{ resource: "chemicals", perDay: 1.85 }]);
    expect(b.extraction).toEqual({ waste_gravel: 0.65, waste_steel: 0.87, waste_aluminium: 0.85, waste_plastic: 0.9 });
    expect(b.destruction).toEqual({ waste_toxic: 0.1 });
    expect(b.ash).toBeUndefined(); // у v2 нет $WASTE_PRODUCTION_ASH (гипотеза C1: остаток → «прочие»)
  });
});

describe("wasteInfra: печи", () => {
  const share = { waste_bio: 0.7, fertiliser: 0.3, waste_burnable: 1, waste_plastic: 0.8, waste_toxic: 0.5, waste_other: 0.8 };
  it("большая: 58.75 т/сут, доли гайда, зола, без мусора работников", () => {
    const { building: b, warnings } = infra("incinerator_big", "incinerator", vanilla("incinerator_big"));
    expect(warnings).toEqual([]);
    expect(b).toMatchObject({ workers: 25, input: "waste", throughputPerDay: 58.75, ash: true, workersWasteDisabled: true });
    expect(b.destruction).toEqual(share);
    expect(b.wasteDisabled).toBeUndefined();
  });
  it("теплостанция: доли — первое число $WASTE_CONSUMPTION_RATIO, 37.5 т/сут", () => {
    const { building: b, warnings } = infra("incinerator_heat", "incinerator", vanilla("incinerator_heat"));
    expect(warnings).toEqual([]);
    expect(b).toMatchObject({ throughputPerDay: 37.5, ash: true });
    expect(b.calorificValue).toMatchObject({ waste_bio: 0.5, fertiliser: 0.2 });
    expect(b.destruction).toEqual(share);
  });
  it("dlc3: 10 работников, 20 т/сут, метка DLC", () => {
    const { building: b } = infra("dlc3_incinerator", "incinerator", dlc3("incinerator"));
    expect(b).toMatchObject({ id: "dlc3:incinerator", dlc: "dlc3", workers: 10, throughputPerDay: 20 });
  });
  it("печь без золы — предупреждение", () => {
    const { warnings } = infra("waste_generalseparation", "incinerator", vanilla("waste_generalseparation"));
    expect(warnings.some((w) => w.includes("$WASTE_CONSUMPTION"))).toBe(true);
    expect(warnings.some((w) => w.includes("$WASTE_PRODUCTION_ASH"))).toBe(true);
  });
});

describe("wasteInfra: свалка", () => {
  it("220 т, без входа и штата", () => {
    const { building: b, warnings } = infra("waste_storage_basic_big", "dump", vanilla("waste_storage_basic_big"));
    expect(warnings).toEqual([]);
    expect(b).toMatchObject({ id: "vanilla:waste_storage_basic_big", capacity: 220, workers: 0 });
    expect(b.input).toBeUndefined();
    expect(b.throughputPerDay).toBeUndefined();
  });
  it("не свалка — предупреждение", () => {
    expect(infra("waste_generalseparation", "dump", vanilla("x")).warnings.length).toBe(1);
  });
});

describe("wasteInfra: числа не из ini (waste-infra.json)", () => {
  const parse = (file: string, source: BuildingSource) => buildBuilding(parseIni(readFileSync(new URL(`${file}.ini`, dir), "utf8")), source);
  it("печь: токена электричества в ini нет — processMW 0, числа с карточки не берутся (S-119, решение 2026-12-16)", () => {
    const { building: b, warnings } = buildWasteInfra(parse("incinerator_big", vanilla("incinerator_big")), "incinerator");
    expect(warnings).toEqual([]);
    expect(b.processMW).toBe(0);
    expect(b).not.toHaveProperty("processMWFromCard");
  });
  it("в ini есть — processMW из ini (сортировка 0.03 МВт)", () => {
    expect(buildWasteInfra(parse("waste_generalseparation", vanilla("waste_generalseparation")), "sorting").building.processMW).toBe(0.03);
  });
  it("потеря золы — только у свалки", () => {
    expect(buildWasteInfra(parse("waste_storage_basic_big", vanilla("waste_storage_basic_big")), "dump", { ashLossPerDay: 0.25 }).building.ashLossPerDay).toBe(0.25);
    const bad = buildWasteInfra(parse("incinerator_big", vanilla("incinerator_big")), "incinerator", { ashLossPerDay: 0.25 });
    expect(bad.building.ashLossPerDay).toBeUndefined();
    expect(bad.warnings.length).toBe(1);
  });
});

describe("wasteInfra: токены пути известны сборке", () => {
  it.each(["WASTE_EXTRACTION", "WASTE_CONSUMPTION", "WASTE_CONSUMPTION_RATIO", "WASTE_PRODUCTION_ASH", "TREATMENT_CONSUMPTION", "WASTE_DISABLE", "WASTE_WORKERS_DISABLE"])("%s", (k) => {
    expect(isKnownToken(k)).toBe(true);
  });
});

describe("wasteInfra: data.json", () => {
  const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;
  const list = data.wasteInfra ?? [];
  const byId = Object.fromEntries(list.map((b) => [b.id, b]));
  it("14 зданий по ролям; v1 завода и бесплатной свалки нет", () => {
    expect(list.length).toBe(14);
    const roles = list.reduce<Record<string, number>>((m, b) => ((m[b.role] = (m[b.role] ?? 0) + 1), m), {});
    expect(roles).toEqual({ sorting: 1, partialSorting: 2, hazardousPlant: 1, incinerator: 5, dump: 5 });
    expect(byId["vanilla:waste_treatment_plant"]).toBeUndefined();
    expect(byId["vanilla:muddy_landfill"]).toBeUndefined();
  });
  it("числа игры", () => {
    expect(byId["vanilla:waste_generalseparation"]?.throughputPerDay).toBe(50);
    expect(byId["vanilla:waste_treatment_plant_v2"]?.throughputPerDay).toBe(37.5);
    expect(list.filter((b) => b.role === "incinerator").map((b) => [b.id, b.throughputPerDay]).sort()).toEqual([
      ["dlc3:incinerator", 20],
      ["vanilla:incinerator_big", 58.75],
      ["vanilla:incinerator_heat", 37.5],
      ["vanilla:incinerator_powerplant", 60],
      ["vanilla:incinerator_small", 30],
    ]);
    expect(list.filter((b) => b.role === "dump").map((b) => [b.id.replace("vanilla:waste_storage_", ""), b.capacity]).sort()).toEqual([
      ["basic_big", 220],
      ["basic_small", 72],
      ["crane_big", 360],
      ["crane_big_rail", 450],
      ["crane_small", 180],
    ]);
  });
  it("названия игры заполнены (en и ru)", () => {
    for (const b of list) expect(b.names.en && b.names.ru, b.id).toBeTruthy();
  });
  it("здания пути не в графе цепочек", () => {
    for (const b of list) expect(data.buildings[b.id], b.id).toBeUndefined();
  });
});
