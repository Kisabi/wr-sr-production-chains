// Замеры автора 2026-12-12 (группа C плана 2.3.0): эталоны test/fixtures/measurements-2026-12-12.json против настоящих vehicles.json и data.json.
// Расход, мощность, навыки, группы фильтра, флаги карточки, тип груза WASTE, м³ у воды и стоков.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { GameData } from "../src/core";
import { cardOf as costCard, vehicleCost } from "../src/core/vehicleCost";
import { dicts } from "../src/i18n";
import { buildingLabels, resourceName } from "../src/ui/names";
import { vehicleCard, type VehicleCardLookup } from "../src/ui/vehicleCard";
import type { VehiclesFile } from "../src/ui/vehiclesData";

type Fx = {
  power: { id: string; unit: "kW" | "kN"; value: number }[];
  takeoff: { id: string; m: number }[];
  cost: { id: string; workDays: number; t: Record<string, number> }[];
  skills: { id: string; rows: { token: string; value?: string }[] }[];
  skillNames: { token: string; btf: number; pl: string; en: string }[];
  groups: { towerCrane: { count: number; rub: number; usd: number }; locoE: number; locoD: number; disassembled: string[]; steamIncludes: string[]; multi: { id: string; cats: string[] }[]; namesEn: Record<string, string> };
  horses: { yes: string[]; no: string[] };
  loadVehicles: { id: string; t: number }[];
  waste: { types: string[]; cargoTypeEn: string };
  volume: { id: string; m3: number; cargoTypeEn: string; resource: string };
};
const fx = JSON.parse(readFileSync("test/fixtures/measurements-2026-12-12.json", "utf8")) as Fx;
const catalog = JSON.parse(readFileSync("public/data/vehicles.json", "utf8")) as VehiclesFile;
const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const ru = dicts.ru;
const en = dicts.en;
const labels = buildingLabels(data, "ru");
const lookup: VehicleCardLookup = {
  resource: (id) => ({ name: resourceName(data, id, "ru") }),
  building: (id) => ({ name: labels[id]?.short ?? id }),
};
const model = (id: string) => catalog.vehicles.find((v) => v.id === id)!;
const card = (id: string, t = ru) => vehicleCard(model(id), catalog, lookup, t, t === ru ? "ru" : "en");

describe("C1: Ан-22 / Ил-76 / контейнеровоз (S-85)", () => {
  for (const p of fx.power) {
    it(`${p.id}: «Moc silnika» ${p.value} ${p.unit}`, () => {
      const m = model(p.id);
      expect(m.jet === true, "реактивный — только Ил-76").toBe(p.unit === "kN");
      const total = m.units.reduce((s, u) => s + u.P, 0);
      expect(p.unit === "kN" ? Math.floor(total / 100) : total).toBe(p.value);
      expect(card(p.id).power).toContain(p.unit === "kN" ? ru.unitKN : ru.unitKW);
    });
  }

  it("реактивные — 7 моделей без винтов ($PROPELER_STATIC); Ан-22 в списке нет", () => {
    expect(catalog.vehicles.filter((v) => v.jet).map((v) => v.id)).toEqual(["vanilla:b737", "vanilla:b737_4", "vanilla:il76", "vanilla:tu104", "vanilla:tu144", "vanilla:tu154", "vanilla:yak42"]);
  });

  for (const c of fx.cost) {
    it(`${c.id}: расход по формулам группы совпадает с карточкой игры (${c.workDays} трудодней)`, () => {
      const m = model(c.id);
      const cost = vehicleCost(m.units, m.group, catalog.costModel, m.traction);
      expect(cost.computed).toBe(true);
      const r = costCard(cost);
      expect(r.computed && r.workDays).toBe(c.workDays);
      expect(r.computed && r.resources).toEqual(c.t);
    });
  }

  it("разбег — $TAKEOFF_DISTANCE головы; размаха и габаритов судов в script.ini нет", () => {
    for (const t of fx.takeoff) {
      expect(model(t.id).takeoff).toBe(t.m);
      expect(card(t.id).tiles.find((x) => x.id === "takeoff")?.value.replace(/\s/g, "")).toBe(`${t.m}${ru.unitM}`);
    }
    expect(catalog.vehicles.filter((v) => v.takeoff).length).toBe(27); // самолёты; вертолётов и судов с токеном нет
  });
});

describe("C2: навыки (S-98, S-99)", () => {
  for (const s of fx.skills) {
    it(`${s.id}: ${s.rows.length === 0 ? "блока навыков нет" : s.rows.map((r) => `${r.token}${r.value ? ` ${r.value}` : ""}`).join(", ")}`, () => {
      const c = card(s.id);
      expect((c.skills ?? []).map((x) => ({ token: x.token, ...(x.value ? { value: x.value } : {}) }))).toEqual(s.rows.map((r) => ({ token: r.token, ...(r.value ? { value: r.value } : {}) })));
    });
  }

  it("названия навыков — строки игры (№ .btf), общее «Dźwig» для автокрана и башенного крана", () => {
    for (const n of fx.skillNames) {
      expect(catalog.skills?.[n.token]?.names?.en, n.token).toBe(n.en);
    }
    expect(catalog.skills?.SKILL_CONSTRUCTION_CRANE?.names?.ru).toBe("Автокран");
  });

  it("у скорых мест нет — игра берёт число мест от автобуса, а везёт одного человека", () => {
    for (const id of ["dlc3:_ambulance_amo15", "vanilla:z_ambulance_r977"]) {
      const c = card(id);
      expect(c.tiles.some((x) => x.id === "seats"), id).toBe(false);
      expect(c.capacity, id).toBeUndefined();
    }
    expect(card("vanilla:bus_ikr_260").tiles.some((x) => x.id === "seats")).toBe(true);
  });
});

describe("C3 / C4: группы фильтра (S-100, S-101, S-102)", () => {
  const catsOf = (id: string) => model(id).cats;
  it("башенные краны — 11 (9 в рублях, 2 в долларах); электровозов 22, тепловозов 28", () => {
    const tc = catalog.vehicles.filter((v) => v.cats.includes("towerCrane"));
    expect(tc.length).toBe(fx.groups.towerCrane.count);
    expect(tc.length).toBe(fx.groups.towerCrane.rub + fx.groups.towerCrane.usd);
    expect(catalog.vehicles.filter((v) => v.cats.includes("locoE")).length).toBe(fx.groups.locoE);
    expect(catalog.vehicles.filter((v) => v.cats.includes("locoD")).length).toBe(fx.groups.locoD);
  });

  it("модели с $TRAINBOX — «Rozłożony zestaw» (№ 3070) на дорожной вкладке", () => {
    expect(catalog.vehicles.filter((v) => v.cats.includes("disassembled")).map((v) => v.id)).toEqual(fx.groups.disassembled);
    expect(catalog.cats?.disassembled?.tab).toBe("vehicle");
    for (const id of fx.groups.disassembled) expect(catsOf(id)).toEqual(["disassembled"]);
  });

  it("«Parowóz» видит паровую автомотрису и паровые путевые машины; они и в своей группе", () => {
    for (const id of fx.groups.steamIncludes) expect(catsOf(id), id).toContain("steam");
    expect(catsOf("dlc3:russian_steam_mv_parni_vuz_m124")).toEqual(["steam", "motorWagon"]);
  });

  it("несколько групп у одной модели остаются", () => {
    for (const m of fx.groups.multi) expect(catsOf(m.id), m.id).toEqual(expect.arrayContaining(m.cats));
  });

  it("названия групп en — строки игры", () => {
    for (const [id, name] of Object.entries(fx.groups.namesEn)) expect(catalog.cats?.[id]?.names.en, id).toBe(name);
  });
});

describe("C6: «Может перевозить лошадей» (S-107) и «Может перевозить технику»", () => {
  it("лошади — у типа груза LIVESTOCK, у открытого Fi 626 нет", () => {
    for (const id of fx.horses.yes) expect(card(id).features?.map((f) => f.id), id).toContain("horses");
    for (const id of fx.horses.no) expect((card(id).features ?? []).some((f) => f.id === "horses"), id).toBe(false);
    expect(card("dlc3:livestock_fi626", en).features?.[0]?.label).toBe("Can load horses");
  });

  it("«Możliwość załadunku maszyny o wadze» — число равно вместимости; у LIVESTOCK ($CARGOVEHICLE_VISUALIZATION — лошади) строки нет", () => {
    for (const l of fx.loadVehicles) {
      expect(model(l.id).units.reduce((s, u) => s + u.C, 0)).toBe(l.t);
      expect(card(l.id).features?.some((f) => f.id === "loadVehicles"), l.id).toBe(true);
    }
    expect(catalog.vehicles.filter((v) => v.transport === "LIVESTOCK").some((v) => v.loadVehicles)).toBe(false);
  });
});

describe("C5 / C7: груз (S-83, S-95…S-97, S-108)", () => {
  it("WASTE: «Тип груза» — «No cargo/passengers» у мусоровозов и у вагона без навыка; под ней все 8 видов отходов", () => {
    for (const id of fx.waste.types) {
      const c = card(id, en);
      expect(c.cargoType, id).toBe(fx.waste.cargoTypeEn);
      expect(c.cargo?.kind === "resources" && c.cargo.items.length, id).toBe(8);
    }
  });

  it("вода и стоки — в м³ (V3S sewage truck: 3,5 м³, «Sewage tank»)", () => {
    const c = card(fx.volume.id, en);
    expect(c.cargoType).toBe(fx.volume.cargoTypeEn);
    expect(c.cargo?.kind === "resources" && c.cargo.items.map((i) => i.id)).toEqual([fx.volume.resource]);
    expect(c.cargo?.kind === "resources" && c.cargo.items[0]!.tons).toBe("3.5 m³");
    expect(c.cargo?.kind === "resources" && c.cargo.capacity).toBe("3.5 m³");
    expect(card("vanilla:oil_v3s_water", en).cargoType).toBe("Water tank");
  });

  it("контейнеровоз: блока груза и плитки вместимости нет — только «Может перевозить технику»", () => {
    const c = card("vanilla:container_ship");
    expect(c.cargo).toBeUndefined();
    expect(c.tiles.some((x) => x.id === "capacity")).toBe(false);
    expect(c.features?.find((f) => f.id === "loadVehicles")?.value).toContain("17");
  });
});
