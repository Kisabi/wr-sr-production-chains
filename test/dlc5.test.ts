// DLC «Space Program» (dlc5): фикстуры — урезанные ini четырёх зданий (lox, n2o4, НПЗ, НДМГ), разбор, выпуск, вода и стоки, профессора, имена и метка.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildBuilding,
  buildingFlows,
  buildingPower,
  calculateChain,
  decodeIni,
  isKnownToken,
  outputWorkers,
  parseIni,
  sewageOf,
  staff,
  workersWaterPerDay,
  type Building,
  type GameData,
} from "../src/core";
import { dicts } from "../src/i18n";
import { buildingLabels, dlcName, labelOf, resourceName } from "../src/ui/names";

const DIR = "test/fixtures/dlc5";
const parse = (name: string) => parseIni(decodeIni(new Uint8Array(readFileSync(`${DIR}/${name}.ini`))));
const fixture = (name: string): Building => buildBuilding(parse(name), { kind: "dlc", dlc: "dlc5", path: `media_soviet/dlc5/buildings/${name}/building.ini` });

const lox = fixture("lox_plant");
const n2o4 = fixture("n2o4_plant");
const refinery = fixture("refinery");
const udmh = fixture("udmh_plant");
const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;
const opts = { year: 1960, quality: 1 };

describe("dlc5: разбор", () => {
  it("id dlc5:<папка>, тип, работники, потоки", () => {
    expect([lox.id, n2o4.id, refinery.id, udmh.id]).toEqual(["dlc5:lox_plant", "dlc5:n2o4_plant", "dlc5:refinery", "dlc5:udmh_plant"]);
    for (const b of [lox, n2o4, refinery, udmh]) expect([b.kind, b.source.dlc]).toEqual(["factory", "dlc5"]);
    expect(lox.production).toEqual([{ resource: "lox", perWorkerDay: 0.05 }]);
    expect(n2o4.consumption.map((f) => f.resource)).toEqual(["chemicals", "water"]);
    expect(refinery.production.map((f) => f.resource)).toEqual(["fuel", "bitumen", "kerosene"]);
    expect(udmh.consumption.map((f) => f.resource)).toEqual(["chemicals", "fuel"]);
  });
  it("новые токены — неизвестные (строка в отчёте сборки), а не ошибка", () => {
    const keys = [...lox.raw ? Object.keys(lox.raw) : [], ...Object.keys(n2o4.raw ?? {})];
    expect(keys).toEqual(expect.arrayContaining(["ANIMATION_RENDER_DISTANCE", "LOCKED_UNTIL_SUCCESS_MISSION"]));
    for (const k of ["SUBTYPE_ROCKET_ASSEMBLY", "SUBTYPE_ROCKET_PARTS", "ROCKET_TESTING_POSITION", "ANIMATION_RENDER_DISTANCE"]) expect(isKnownToken(k)).toBe(false);
    // С 2.5.0 (S-56 закрыт) $LOCKED_UNTIL_SUCCESS_MISSION — известный токен; в фикстуре n2o4_plant он остался от прежней сборки игры, в текущих ini заводов его нет.
    expect(isKnownToken("LOCKED_UNTIL_SUCCESS_MISSION")).toBe(true);
  });
});

describe("dlc5: выпуск", () => {
  it("норма × $WORKERS_NEEDED", () => {
    expect(buildingFlows(lox, opts).outputs.get("lox")).toBeCloseTo(0.05 * 30, 9);
    const f = buildingFlows(n2o4, opts);
    expect(f.outputs.get("n2o4")).toBeCloseTo(0.027 * 250, 9);
    expect(f.inputs.get("chemicals")).toBeCloseTo(0.013 * 250, 9);
    expect(f.inputs.get("water")).toBeCloseTo(0.17 * 250, 9);
    const g = buildingFlows(refinery, opts);
    expect(g.outputs.get("kerosene")).toBeCloseTo(0.15 * 400, 9);
    expect(g.outputs.get("fuel")).toBeCloseTo(0.18 * 400, 9);
    expect(buildingFlows(udmh, opts).outputs.get("udmh")).toBeCloseTo(0.015 * 250, 9);
  });
});

describe("dlc5: вода и стоки n2o4_plant", () => {
  it("качество технической воды 0.67, загрязнённость 0.78 — токены воды разобраны", () => {
    expect(n2o4.water).toEqual({ requiredQuality: 0.67, sewagePollution: 0.78 });
  });
  it("вода работникам 0.02 × люди; стоки = работники + техническая вода", () => {
    expect(workersWaterPerDay(n2o4)).toBeCloseTo(250 * 0.02, 9);
    const tech = 0.17 * 250;
    const s = sewageOf(n2o4, 1, tech);
    expect(s.perDay).toBeCloseTo(250 * 0.02 + tech, 9);
  });
  it("цепочка: стоки и питьевая вода растут вместе с n2o4", () => {
    const r = calculateChain(data, { targets: [{ resource: "n2o4", perDay: 6.75 }], ...opts, recipe: {}, imports: [] });
    expect(r.nodes.n2o4!.producerId).toBe("dlc5:n2o4_plant");
    expect(r.buildings["dlc5:n2o4_plant"]!.count).toBe(1);
    expect(r.totals.sewagePerDay).toBeGreaterThan(5);
    expect(r.buildings["dlc5:n2o4_plant"]!.workers).toBe(250);
  });
});

describe("dlc5: профессора (refinery)", () => {
  it("400 работников + 50 с высшим образованием: выпуск по 400, люди 450", () => {
    expect([outputWorkers(refinery), staff(refinery), refinery.professors]).toEqual([400, 450, 50]);
    expect(workersWaterPerDay(refinery)).toBeCloseTo(450 * 0.02, 9);
    expect(buildingPower(refinery).baseMW).toBeCloseTo(450 * 0.0005, 9);
  });
});

describe("dlc5: udmh_plant без $CONSUMPTION_PER_SECOND eletric", () => {
  it("процесс 0 МВт (не угадываем); мощность — только база от людей", () => {
    expect(udmh.electricity.processMW).toBe(0);
    expect(buildingPower(udmh).maxMW).toBeCloseTo(250 * 0.0005, 9);
  });
  it("замер карточки 2026-12-06: процесса нет, итог = база 0.125 МВт", () => {
    const p = buildingPower(udmh);
    expect(p.maxMW).toBeCloseTo(0.125, 9);
    expect(p.maxMW - udmh.electricity.processMW).toBeCloseTo(p.baseMW, 9);
  });
});

describe("dlc5: замер карточки n2o4_plant (2026-12-06)", () => {
  it("процесс 0.9 МВт, вода 42.5 м³/день, химикаты 3.25 т/день, вода рабочим 5.00 м³/день", () => {
    expect(n2o4.electricity.processMW).toBeCloseTo(0.9, 9);
    const f = buildingFlows(n2o4, opts);
    expect(f.inputs.get("water")).toBeCloseTo(42.5, 9);
    expect(f.inputs.get("chemicals")).toBeCloseTo(3.25, 9);
    expect(workersWaterPerDay(n2o4)).toBeCloseTo(5.0, 9);
  });
});

describe("dlc5: имена и метка", () => {
  it("метка источника: «Space Program» в обоих языках; cwc — без метки, dlc3 — Early Start", () => {
    expect(labelOf(lox.source)).toBe("dlc5");
    expect(dlcName(dicts.ru, "dlc5")).toBe("Space Program");
    expect(dlcName(dicts.en, "dlc5")).toBe("Space Program");
    expect(dlcName(dicts.ru, "dlc3")).toBe("Early Start");
    expect(labelOf({ kind: "dlc", dlc: "cwc", path: "x" })).toBeUndefined();
  });
  it("dlc5:refinery — то же имя, что у vanilla НПЗ: различаются меткой, число работников — только при совпадении у одного источника", () => {
    const l = buildingLabels(data, "ru");
    const v = l["vanilla:oil_rafinery_v2"]!;
    const d = l["dlc5:refinery"]!;
    expect(d.short).toBe(v.short);
    expect(d.dlc).toBe("dlc5");
    expect(v.dlc).toBeUndefined();
    expect(d.name).toBe(d.short);
    const twin = buildingLabels({ buildings: { "dlc5:a": { ...refinery, id: "dlc5:a", names: { ru: "НПЗ" } }, "dlc5:b": { ...refinery, id: "dlc5:b", names: { ru: "НПЗ" }, workers: 100, professors: undefined } } }, "ru");
    expect(twin["dlc5:a"]!.name).toBe("НПЗ · 450 раб., в т. ч. 50 с высшим образованием");
    expect(twin["dlc5:b"]!.name).toBe("НПЗ · 100 раб.");
  });
  it("названия ресурсов dlc5 из .btf; kerosene — «Kerosene» (в игре опечатка)", () => {
    expect(resourceName(data, "kerosene", "en")).toBe("Kerosene");
    expect(resourceName(data, "kerosene", "ru")).toBe("Керосин");
    expect(resourceName(data, "udmh", "ru")).toBe("НДМГ");
    expect(resourceName(data, "n2o4", "en")).toBe("N2O4");
    expect(resourceName(data, "lox", "ru")).toBe("Жидкий кислород");
  });
  it("в data.json — ровно четыре здания dlc5 с метками и иконками", () => {
    const ids = Object.keys(data.buildings).filter((id) => id.startsWith("dlc5:")).sort();
    expect(ids).toEqual(["dlc5:lox_plant", "dlc5:n2o4_plant", "dlc5:refinery", "dlc5:udmh_plant"]);
    for (const id of ids) expect(data.buildings[id]!.icon).toMatch(/^icons\/buildings\/dlc5-/);
    for (const r of ["lox", "kerosene", "udmh", "n2o4"]) expect(data.resources[r]!.icon).toBeTruthy();
  });
});

describe("dlc5: S-56 и S-55 — тесты-сторожа", () => {
  const vehicles = JSON.parse(readFileSync(new URL("../public/data/vehicles.json", import.meta.url), "utf8")) as { lines: { id: string }[] };

  it("$LOCKED_UNTIL_SUCCESS_MISSION — известный токен; зданий с ним в data.json нет (S-56 закрыт: в песочнице всё доступно)", () => {
    expect(isKnownToken("LOCKED_UNTIL_SUCCESS_MISSION")).toBe(true);
    const locked = Object.values(data.buildings).filter((b) => b.raw && "LOCKED_UNTIL_SUCCESS_MISSION" in b.raw).map((b) => b.id);
    expect(locked).toEqual([]);
  });

  it("ракетные цеха dlc5 (ROCKET_*, в т. ч. production_train и production_vehicle dlc5) не входят ни в data.json, ни в линии vehicles.json (S-55)", () => {
    expect(Object.keys(data.buildings).filter((id) => id.startsWith("dlc5:production_"))).toEqual([]);
    expect(vehicles.lines.map((l) => l.id).filter((id) => id.startsWith("dlc5:"))).toEqual([]);
  });
});
