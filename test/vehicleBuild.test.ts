import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildCatCatalog, buildSkillCatalog, buildVehicles, CAT_LINE, catsOf, groupOf, reasonsOf, SKILL_GROUPS, skillsOf, unitOf, VEHICLE_CATS, type SkillConfig } from "../src/core/vehicleBuild";
import { parseIni } from "../src/core/parseIni";
import { resolveGroup } from "../src/core/vehicleCost";
import { costModel, fixtureBuild, fixtureFiles, fixtureLocale, ignoredTokens } from "./vehicleFixtures";

const { vehicles, report } = fixtureBuild();
const byId = new Map(vehicles.map((v) => [v.id, v]));
const get = (id: string) => {
  const v = byId.get(id);
  expect(v, id).toBeDefined();
  return v!;
};

describe("buildVehicles: охват", () => {
  it("cwc в охвате (единицы cwc — как vanilla, источник сохранён для id)", () => {
    expect(get("cwc:ej460_head").src).toBe("cwc");
    expect(get("cwc:twin40").src).toBe("cwc");
    expect(vehicles.filter((v) => v.src === "cwc").length).toBeGreaterThanOrEqual(2);
  });

  it("ракеты dlc5 (ROCKET_* / SPACE_*), контейнеры и кабины в данные не попадают", () => {
    expect(byId.has("dlc5:rocket_proton_cargo_east")).toBe(false);
    expect(byId.has("dlc5:part_proton_block_d")).toBe(false); // CONTAINER dlc5
    expect(byId.has("vanilla:covered_10")).toBe(false); // CONTAINER
    expect(byId.has("vanilla:cargo_big")).toBe(false); // CABIN
    expect(vehicles.some((v) => ["CABIN", "CONTAINER"].includes(v.type))).toBe(false);
    expect(report.excluded.rocket).toBe(1);
    expect(report.excluded.cabinContainer).toBe(3);
  });

  it("$PURCHASE_EXCLUDE (части составов, covered_gz_66) — не отдельные записи", () => {
    expect(byId.has("vanilla:russian_set_er2_v")).toBe(false);
    expect(byId.has("dlc3:russian_steam_p36_tender")).toBe(false);
    expect(byId.has("vanilla:covered_gz_66")).toBe(false);
    expect(report.excluded.purchaseExclude).toBeGreaterThanOrEqual(3);
  });

  it("id — источник:папка в нижнем регистре; без повторов; отсортированы", () => {
    const ids = vehicles.map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual([...ids].sort());
    expect(byId.has("vanilla:open_t813_6x6tp")).toBe(true);
  });

  it("все ссылки составов найдены, неизвестных токенов нет", () => {
    expect(report.unresolved).toEqual([]);
    expect(report.unknownTokens).toEqual([]);
  });
});

describe("buildVehicles: составы", () => {
  it("ЭР2: голова, два $TRAINSET, $TRAINSET_REVERSE (голова повторена); ΣP 1200, ΣW 288, ΣC 416", () => {
    const v = get("vanilla:russian_set_er2");
    expect(v.units.map((u) => u.role)).toEqual(["head", "set", "set", "rev"]);
    expect(v.units.reduce((s, u) => s + u.P, 0)).toBe(1200);
    expect(v.units.reduce((s, u) => s + (u.W as number), 0)).toBe(288);
    expect(v.units.reduce((s, u) => s + u.C, 0)).toBe(416);
    expect(v.units.map((u) => u.from)).toEqual([1962, null, null, 1962]); // у вагонов-единиц $AVAILABLE нет
    expect(v.units.every((u) => u.pass)).toBe(true);
    expect(v.years).toEqual([1962, 1984]);
  });

  it("часть с префиксом DLC3_ находится в dlc3; единица без $MOVEMENT_EMPTY_WEIGHT — W: null", () => {
    const v = get("dlc3:russian_steam_p36");
    expect(v.units).toHaveLength(2);
    expect(v.units[0]!.W).toBe(133);
    expect(v.units[1]).toMatchObject({ role: "set", W: null });
  });

  it("cwc twin40: единица REVERSE без $AVAILABLE — from: null", () => {
    const v = get("cwc:twin40");
    expect(v.units.map((u) => [u.role, u.from])).toEqual([
      ["head", 1975],
      ["rev", null],
    ]);
  });

  it("Workshop: <ITEM_ID>/<папка> разрешает часть своего пакета; PURCHASE_EXCLUDE не выводит её отдельно", () => {
    const files = [
      {
        src: "workshop" as const,
        workshopId: "1234567890",
        folder: "MainSet",
        path: "1234567890/MainSet/script.ini",
        tokens: parseIni("$TYPE VEHICLETYPE_ROAD\n$MOVEMENT_EMPTY_WEIGHT 10\n$TRAINSET 1234567890/pArT\n"),
      },
      {
        src: "workshop" as const,
        workshopId: "1234567890",
        folder: "Part",
        path: "1234567890/Part/script.ini",
        tokens: parseIni("$TYPE VEHICLETYPE_RAIL_VAGON\n$PURCHASE_EXCLUDE\n$MOVEMENT_EMPTY_WEIGHT 20\n"),
      },
    ];
    const r = buildVehicles(files, { costModel, locale: fixtureLocale(), ignoredTokens });
    expect(r.vehicles).toHaveLength(1);
    expect(r.vehicles[0]).toMatchObject({ id: "workshop:1234567890/mainset", src: "workshop" });
    expect(r.vehicles[0]!.units.map((u) => [u.role, u.W])).toEqual([["head", 10], ["set", 20]]);
    expect(r.report.excluded.purchaseExclude).toBe(1);
    expect(r.report.unresolved).toEqual([]);
  });

  it("Workshop: ссылка на другой ITEM_ID остаётся неразрешённой", () => {
    const files = [{
      src: "workshop" as const,
      workshopId: "1234567890",
      folder: "MainSet",
      path: "1234567890/MainSet/script.ini",
      tokens: parseIni("$TYPE VEHICLETYPE_ROAD\n$MOVEMENT_EMPTY_WEIGHT 10\n$TRAINSET 9999999999/Part\n"),
    }];
    const r = buildVehicles(files, { costModel, locale: fixtureLocale(), ignoredTokens });
    expect(r.vehicles[0]!.reasons).toContain("unresolvedUnit");
    expect(r.report.unresolved).toEqual([{ model: "workshop:1234567890/mainset", ref: "9999999999/Part" }]);
  });
});

describe("buildVehicles: группы и статусы", () => {
  it("подтверждённые группы без открытых причин — ok", () => {
    for (const id of ["vanilla:personal_f125", "vanilla:russian_loco_chs2", "vanilla:tanker", "vanilla:tu154", "vanilla:mi8", "vanilla:russian_vagon_armen"]) {
      expect(get(id).status, id).toBe("ok");
      expect(get(id).reasons, id).toBeUndefined();
    }
    expect(get("vanilla:s64").group).toBe("air");
    expect(get("vanilla:russian_loco_chs2").traction).toBe("E");
  });

  it("дизель: группа railD, тяга D, ok (M-11 закрыт: сталь 0.006P + 0.85W)", () => {
    const v = get("vanilla:russian_loco_753");
    expect([v.group, v.traction, v.status, v.reasons]).toEqual(["railD", "D", "ok", undefined]);
  });

  it("паровоз: steam, тендер без массы — 15 т (M-07), ok; порог года ж/д точный (1945)", () => {
    expect(get("dlc3:russian_steam_p36")).toMatchObject({ group: "steam", traction: "S", status: "ok" });
    expect(get("dlc3:russian_steam_p36").reasons).toBeUndefined();
    expect(get("dlc3:br80").reasons).toBeUndefined();
  });

  it("метро с массой «32,5» хранится строкой как в ini; считается как atof (M-38) → ok", () => {
    const v = get("vanilla:russian_metro_717");
    expect(v.group).toBe("metro");
    expect(v.units.some((u) => u.W === "32,5")).toBe(true);
    expect(v.status).toBe("ok");
  });

  it("вид тяги: путевая на паровозе без звука (9P) — по $TRAINGROUP_LOCOMOTIVE_STEAM, ER1 — по единице состава, MUV 69 — по звуку", () => {
    expect(get("dlc3:russian_service_tbm_9p")).toMatchObject({ group: "track", traction: "S", status: "ok" });
    expect(get("vanilla:russian_set_er1")).toMatchObject({ group: "trainset", traction: "E", status: "ok" });
    expect(get("vanilla:russian_service_muv69")).toMatchObject({ group: "track", traction: "D", status: "ok" });
    expect(get("dlc3:russian_steam_mv_parni_vuz_m124")).toMatchObject({ group: "motorvagon", traction: "S" });
  });

  it("единицы RAIL_VAGON помечены wagon (HP); остальные — без поля", () => {
    const v = get("vanilla:russian_metro_astra");
    expect(v.units.map((u) => u.wagon === true)).toEqual([false, true, true, false]);
    expect(get("vanilla:personal_f125").units[0]).not.toHaveProperty("wagon");
  });

  it("реактивный самолёт ($PARTICLE_JETPOINT) — jet: true (карточка: кН); винтовой и вертолёт — без поля", () => {
    const by = (id: string) => vehicles.find((v) => v.id === id)!;
    expect(by("vanilla:b737_4").jet).toBe(true);
    expect(by("vanilla:il18").jet).toBeUndefined();
    expect(by("vanilla:mi8").jet).toBeUndefined();
  });

  it("трамвай, состав, пассажирское судно — считаются (ok); гужевой — нет формул", () => {
    expect(get("vanilla:russian_tram_102na")).toMatchObject({ group: "tram", status: "ok" });
    expect(get("vanilla:russian_set_er2")).toMatchObject({ group: "trainset", status: "ok" });
    expect(get("dlc3:h_bus1")).toMatchObject({ group: "horse", status: "unverified", reasons: ["noFormula"] });
    expect(get("vanilla:daneferry")).toMatchObject({ group: "shipPassenger" });
  });

  it("порог года (M-36): модель с единицей, чей год внутри интервала группы, — unverified: yearThreshold", () => {
    const withYear = vehicles.filter((v) => v.reasons?.includes("yearThreshold"));
    for (const v of withYear) expect(["road", "ship", "shipPassenger", "air"], v.id).toContain(v.group);
    // Ж/д — порог точный: причины нет ни у одного
    expect(vehicles.filter((v) => v.type.startsWith("RAIL") && v.reasons?.includes("yearThreshold"))).toEqual([]);
  });

  it("суда 1929 года (Cherkessiya, Abchazja) — ok: порог года судов (1929; 1953] по карточкам 2026-12-10 (S-80); Zvezda (1923) — ok", () => {
    for (const id of ["dlc3:cherkessia", "dlc3:abkhazia"]) {
      const v = vehicles.find((x) => x.id === id);
      expect(v, id).toMatchObject({ group: "ship", status: "ok", years: [1929, 1961] });
      expect(v!.reasons, id).toBeUndefined();
    }
    expect(vehicles.find((v) => v.id === "dlc3:kamikawa")).toMatchObject({ group: "ship", status: "ok", years: [1923, 1961] });
  });

  it("все модели: ok только у подтверждённых формул группы (с учётом вида тяги) и без причин", () => {
    for (const v of vehicles) {
      const g = resolveGroup(costModel, v.group, v.traction);
      expect(v.status === "ok", v.id).toBe(g?.status === "confirmed" && !v.reasons?.length);
    }
  });
});

describe("buildVehicles: имена и годы", () => {
  it("имена en / ru из локали; польское — только в отчёте, в записи его нет", () => {
    const v = get("vanilla:russian_set_er2");
    expect(v.names).toEqual({ en: fixtureLocale().en.get(5706), ru: fixtureLocale().ru.get(5706) });
    expect(JSON.stringify(v)).not.toContain(fixtureLocale().pl.get(5706)!);
    expect(report.plNames.get("vanilla:russian_set_er2")).toBe(fixtureLocale().pl.get(5706));
  });

  it("$AVAILABLE: «до» ≥ 3000 — null (выпускается всегда)", () => {
    const v = vehicles.find((x) => x.years && x.years[1] === null);
    expect(v).toBeDefined();
  });
});

describe("unitOf / groupOf / reasonsOf", () => {
  it("реактивные: первое число P, остальное — комментарий", () => {
    const t = parseIni("$MOVEMENT_POWER_KW 27900 93KN x 3 (x100 temp calc)\n$MOVEMENT_EMPTY_WEIGHT 50.7\n");
    expect(unitOf(t, "head")).toMatchObject({ P: 27900, W: 50.7, C: 0, from: null, pass: false });
  });
  it("нет P — 0, нет W — null", () => {
    expect(unitOf(parseIni("$TYPE VEHICLETYPE_ROAD\n"), "head")).toMatchObject({ P: 0, W: null });
  });
  it("приоритет групп: метро, трамвай, моторвагон, путевая, состав раньше вида тяги", () => {
    expect(groupOf("RAIL_LOCOMOTIVE", ["locomotive_steam", "motorvagon"], "S", undefined, false)).toBe("motorvagon");
    expect(groupOf("RAIL_LOCOMOTIVE", ["locomotive_steam", "trackbuilder"], "S", undefined, false)).toBe("track");
    expect(groupOf("RAIL_LOCOMOTIVE", ["locomotive"], null, undefined, false)).toBe("railUnknown");
    expect(groupOf("RAIL_VAGON", ["vagon"], null, undefined, false)).toBe("railWagon");
    expect(groupOf("ROAD", [], null, undefined, true)).toBe("horse");
  });
  it("тяга не определена → причина traction", () => {
    expect(reasonsOf("railUnknown", [unitOf(parseIni("$MOVEMENT_EMPTY_WEIGHT 1\n$AVAILABLE 1970 1980"), "head")], false, costModel)).toContain("traction");
    expect(reasonsOf("trainset", [unitOf(parseIni("$MOVEMENT_EMPTY_WEIGHT 1"), "head")], false, costModel, null)).toContain("traction");
  });
  it("неизвестный токен — строка отчёта, не ошибка", () => {
    const f = fixtureFiles().find((x) => x.folder === "personal_f125")!;
    const withUnknown = { ...f, tokens: [...f.tokens, { key: "SOME_NEW_TOKEN", args: [1], line: 99 }] };
    const r = buildVehicles([withUnknown], { costModel, locale: fixtureLocale(), ignoredTokens });
    expect(r.vehicles).toHaveLength(1);
    expect(r.report.unknownTokens).toEqual([{ key: "SOME_NEW_TOKEN", files: 1, example: f.path }]);
  });
});

describe("группы фильтра игры cats (итерация 6, п. 4; урезанные ini)", () => {
  const cats = (id: string) => get(id).cats;
  const tok = (s: string) => parseIni(s);
  it("троллейбус: ROAD + частица train_eletric — только «Троллейбус», не «Автобус»", () => expect(cats("vanilla:bust_ziu5")).toEqual(["trolleybus"]));
  it("троллейбус с $PARTICLE_MOVEMENT_JOINT train_eletric (ЗиУ-10, сочленённый) — тоже «Троллейбус», не «Автобус»", () => {
    const t = tok("$TYPE VEHICLETYPE_ROAD\n$RESOURCE_TRANSPORT_TYPE PASSANGER\n$PARTICLE_MOVEMENT_JOINT train_eletric -0.294 6.5 -3.0\n");
    expect(catsOf(t, "ROAD", "road", "PASSANGER")).toEqual(["trolleybus"]);
  });
  it("скорая: PASSANGER и $SKILL_AMBULANCE → «Скорая помощь», не «Автобус»", () => expect(cats("vanilla:z_ambulance_nysa")).toEqual(["ambulance"]));
  it("бетономешалка: груз CONCRETE → concreteMixer", () => expect(cats("vanilla:service_mixer_t138")).toEqual(["concreteMixer"]));
  it("вагон-цистерна: RAIL_VAGON без PASSANGER → wagonCargo", () => expect(cats("vanilla:russian_vagon_tank_15_871")).toEqual(["wagonCargo"]));
  it("авиация: HELICOPTER без PASSANGER → heliCargo; пассажирский самолёт → planePass", () => {
    expect(cats("vanilla:s64")).toEqual(["heliCargo"]);
    expect(cats("vanilla:c172")).toEqual(["planePass"]);
  });
  it("погрузчик: навык FORKLIFT; груз GENERAL группы не даёт", () => expect(cats("vanilla:forklift_h80")).toEqual(["forklift"]));
  it("навык и груз — обе группы: лесовоз и бортовой грузовик с $SKILL_WOODCARRING — woodCarrier + openHull", () => {
    expect(cats("vanilla:openwood_t815")).toEqual(["woodCarrier", "openHull"]);
    expect(cats("vanilla:open_zil_130")).toEqual(["woodCarrier", "openHull"]);
  });
  it("гужевые: «Гужевой транспорт» и группа по функции / грузу", () => expect(cats("dlc3:h_bus1")).toEqual(["horse", "bus"]));
  it("прочие: автобус, личный автомобиль, крытый грузовик; ж/д и суда — по группе формул", () => {
    expect(cats("dlc3:bus_zawrat")).toEqual(["bus"]);
    expect(cats("vanilla:personal_f125")).toEqual(["personalCar"]);
    expect(cats("dlc3:covered_skd706r")).toEqual(["coveredHull"]);
    expect(cats("vanilla:russian_set_er2")).toEqual(["trainset"]);
    expect(cats("vanilla:russian_loco_chs2")).toEqual(["locoE"]);
    expect(cats("dlc3:russian_steam_su")).toEqual(["steam"]);
    expect(cats("vanilla:russian_service_muv69")).toEqual(["trackBuilder"]);
    expect(cats("vanilla:container_ship")).toEqual(["shipCargo"]);
  });
  it("catsOf: краны — автокран с $PARTICLE_MOVEMENT, башенный без (временно, S-100); гужевой кран — автокран", () => {
    expect(catsOf(tok("$SKILL_CONSTRUCTION_CRANE 27\n$PARTICLE_MOVEMENT exhaust 0 0 0\n"), "ROAD", "road", undefined)).toEqual(["roadCrane"]);
    expect(catsOf(tok("$SKILL_CONSTRUCTION_CRANE 57\n"), "ROAD", "road", undefined)).toEqual(["towerCrane"]);
    expect(catsOf(tok("$SKILL_CONSTRUCTION_CRANE 9\n$HORSE 0.6 0 2.75 DLC3_h_single\n"), "ROAD", "horse", undefined)).toEqual(["horse", "roadCrane"]);
  });
  it("catsOf: GRAVEL → dumpTruck («Wywrotka»); $TRAINBOX → disassembled («Rozłożony zestaw», замер 2026-12-12); GRAVELMINING группы не даёт", () => {
    expect(catsOf(tok(""), "ROAD", "road", "GRAVEL")).toEqual(["dumpTruck"]);
    expect(catsOf(tok("$TRAINBOX 1 2 3\n"), "ROAD", "road", undefined)).toEqual(["disassembled"]);
    expect(catsOf(tok("$SKILL_GRAVELMINING 33\n$SKILL_CONSTRUCTION_GROUNDWORKS 33\n$SKILL_CONSTRUCTION_BULLDOZER 20\n"), "ROAD", "road", undefined)).toEqual(["excavator", "bulldozer"]);
    expect(catsOf(tok(""), "ROAD", "road", undefined)).toEqual([]);
  });
  it("навыки WASTE_CONTAINER_* и груз WASTE — одна группа «Мусоровоз»", () => {
    expect(catsOf(tok("$SKILL_WASTE_CONTAINER_BIG 1\n"), "ROAD", "road", "WASTE")).toEqual(["wasteTruck"]);
  });
  it("у каждой модели группы вида линии её группы формул (CAT_LINE)", () => {
    const kinds = { road: "vehicle", horse: "vehicle", air: "air", ship: "dock", shipPassenger: "dock" } as Record<string, string>;
    for (const v of vehicles) for (const c of v.cats) expect(CAT_LINE[c], v.id).toBe(kinds[v.group] ?? "rail");
  });
  it("каталог групп: все группы VEHICLE_CATS, названия — строки nameId из .btf; ошибки конфига — в отчёт", () => {
    const config = (JSON.parse(readFileSync("scripts/config/vehicle-cats.json", "utf8")) as { cats: Record<string, number> }).cats;
    expect(Object.keys(config).sort()).toEqual([...VEHICLE_CATS].sort());
    const locale = { en: new Map([[1910, "Bus"]]), ru: new Map([[1910, "Автобус"]]), pl: new Map<number, string>() };
    const r = buildCatCatalog(config, locale);
    expect(Object.keys(r.catalog)).toEqual([...VEHICLE_CATS]);
    expect(r.catalog.bus).toEqual({ names: { en: "Bus", ru: "Автобус" }, tab: "vehicle" });
    expect(r.errors).toContain("tram: строки 1911 нет в .btf");
    expect(buildCatCatalog({ ...config, ghost: 1 }, locale).errors).toContain("ghost: такой группы нет в VEHICLE_CATS");
  });
});

describe("навыки $SKILL_* (итерация 5, п. 7)", () => {
  const skillConfig = (JSON.parse(readFileSync("scripts/config/vehicle-skills.json", "utf8")) as { skills: Record<string, SkillConfig> }).skills;

  it("у модели — все навыки головы: токен и аргументы как есть, в порядке файла", () => {
    expect(skillsOf(parseIni("$SKILL_GRAVELMINING 33\n$SKILL_CONSTRUCTION_GROUNDWORKS 33\n$SKILL_CONSTRUCTION_RAIL_CRANE2 40 60 0.8"))).toEqual([
      { token: "SKILL_GRAVELMINING", args: [33] },
      { token: "SKILL_CONSTRUCTION_GROUNDWORKS", args: [33] },
      { token: "SKILL_CONSTRUCTION_RAIL_CRANE2", args: [40, 60, 0.8] },
    ]);
    const { vehicles } = fixtureBuild();
    expect(vehicles.find((v) => v.id === "vanilla:forklift_h80")!.skills).toEqual([{ token: "SKILL_FORKLIFT", args: [1] }]);
    expect(vehicles.find((v) => v.id === "vanilla:personal_f125")!.skills).toEqual([{ token: "SKILL_PERSONAL", args: [1] }]);
  });

  it("навык не из конфига: пишется у модели, в отчёте — неизвестный токен (не ошибка)", () => {
    const f = fixtureFiles().find((x) => x.folder === "personal_f125")!;
    const withNew = { ...f, tokens: [...f.tokens, { key: "SKILL_NEW_THING", args: [7], line: 99 }] };
    const r = buildVehicles([withNew], { costModel, locale: fixtureLocale(), ignoredTokens, skills: skillConfig });
    expect(r.vehicles[0]!.skills).toContainEqual({ token: "SKILL_NEW_THING", args: [7] });
    expect(r.report.unknownTokens.map((u) => u.key)).toEqual(["SKILL_NEW_THING"]);
    const cat = buildSkillCatalog(r.vehicles, skillConfig, fixtureLocale());
    expect(cat.catalog.SKILL_NEW_THING).toEqual({ valueArg: null });
    expect(cat.report.find((x) => x.token === "SKILL_NEW_THING")!.source).toBe("unknown");
  });

  it("каталог: название — строки nameId из локализации (en, ru); нет строки — без names (ключ i18n сайта)", () => {
    const locale = { en: new Map([[1914, "Sowing"]]), ru: new Map([[1914, "Трактор"]]), pl: new Map<number, string>() };
    const vehicles = [{ skills: [{ token: "SKILL_SEEDING", args: [28] }, { token: "SKILL_FORKLIFT", args: [1] }] }, { skills: [{ token: "SKILL_SEEDING", args: [19] }] }];
    const r = buildSkillCatalog(vehicles, skillConfig, locale);
    expect(r.catalog).toEqual({ SKILL_FORKLIFT: { valueArg: null, hidden: true }, SKILL_SEEDING: { names: { en: "Sowing", ru: "Трактор" }, valueArg: 0 } });
    expect(r.report).toEqual([
      { token: "SKILL_FORKLIFT", models: 1, source: "i18n", nameId: 2170 },
      { token: "SKILL_SEEDING", models: 2, source: "btf", nameId: 1914 },
    ]);
  });

  it("конфиг навыков покрывает навыки, дающие группу (SKILL_GROUPS); valueArg — null или номер аргумента", () => {
    for (const k of Object.keys(SKILL_GROUPS)) expect(skillConfig[k], k).toBeDefined();
    for (const [k, c] of Object.entries(skillConfig)) expect(c.valueArg === null || (Number.isInteger(c.valueArg) && c.valueArg >= 0), k).toBe(true);
  });
});

