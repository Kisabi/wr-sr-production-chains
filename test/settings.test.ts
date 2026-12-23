// M5b.2: выпуск одного здания, группы ресурсов, настройки, цель «зданий | т/день».
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculateChain, isLineResource, outputPerBuilding, producersOf, selectedProducer, type GameData } from "../src/core";
import { pickerGroups, resourceGroups } from "../src/ui/resourceGroups";
import { emptySettings, machineSettingsRows, parseSettings, producerChoices, sanitizeSettings, setRecipe, settingsChanged } from "../src/ui/settings";
import { parseSaved } from "../src/ui/storage";
import { perDayFieldValue, resolveTarget } from "../src/ui/target";

const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;

const BIG = "vanilla:gravel_mine_big";
/** Вода по умолчанию: очистка включена, скважины 90 %. */
const W = { quality: 90 };
/** Таблица по умолчанию: иконка и название. */
const T = { buildingName: "iconName" as const, detail: false };
const E10011 = "vanilla:service_exvacator_e10011";
const CAT330B = "vanilla:service_caterpilar_big";

describe("outputPerBuilding", () => {
  it("совпадает с outPerBuilding расчёта цепочки", () => {
    for (const [r, b] of [["ecomponents", "vanilla:eletronic_components_factory"], ["ecomponents", "dlc3:electronic_components_factory"], ["steel", "vanilla:steel_mill_v2"]] as const) {
      for (const year of [1930, 1960, 1990]) {
        const chain = calculateChain(data, { targets: [{ resource: r, perDay: 1 }], year, quality: 1, recipe: { [r]: b }, imports: [] });
        expect(outputPerBuilding(data, b, r, { year, quality: 1 })).toBeCloseTo(chain.nodes[r]!.outPerBuilding, 9);
      }
    }
  });

  it("учитывает год: 150 × 0,025 × fProd(1960) у электродеталей", () => {
    expect(outputPerBuilding(data, "vanilla:eletronic_components_factory", "ecomponents", { year: 1960, quality: 1 })).toBeCloseTo(150 * 0.025, 9);
  });

  it("качество и техника: большой карьер q 1, 3 × Э7.2, с рабочими → (100 + 111) × 3,5", () => {
    const machines = { [BIG]: { vehicleId: CAT330B, count: 3, noWorkers: false } };
    expect(outputPerBuilding(data, BIG, "rawgravel", { year: 1960, quality: 1, machines })).toBeCloseTo(211 * 3.5, 6);
    expect(outputPerBuilding(data, BIG, "rawgravel", { year: 1960, quality: 0.5, machines })).toBeCloseTo(211 * 3.5 * 0.5, 6);
    // Без выбора — по умолчанию: все слоты Э-10011Д (33), без рабочих.
    expect(outputPerBuilding(data, BIG, "rawgravel", { year: 1960, quality: 1 })).toBeCloseTo(99 * 3.5, 6);
  });

  it("неизвестное здание или чужой ресурс → 0", () => {
    expect(outputPerBuilding(data, "vanilla:nope", "steel", { year: 1960, quality: 1 })).toBe(0);
    expect(outputPerBuilding(data, BIG, "steel", { year: 1960, quality: 1 })).toBe(0);
  });

  it("selectedProducer: recipe главнее, неизвестный id → умолчание", () => {
    expect(selectedProducer(data, "chemicals")?.id).toBe("vanilla:chemical_plant");
    expect(selectedProducer(data, "chemicals", { chemicals: "dlc3:chemical_plant" })?.id).toBe("dlc3:chemical_plant");
    expect(selectedProducer(data, "chemicals", { chemicals: "vanilla:nope" })?.id).toBe("vanilla:chemical_plant");
    expect(selectedProducer(data, "nothing")).toBeUndefined();
  });
});

describe("resourceGroups", () => {
  const g = resourceGroups(data);
  it("темы выбора сохраняют каждый доступный ресурс ровно один раз", () => {
    const groups = pickerGroups(data);
    expect(groups.flatMap(g => g.ids).sort()).toEqual(Object.values(g).flat().sort());
    expect(groups.find(g => g.key === "groupIndustry")?.ids).toContain("steel");
  });
  const all = [...g.raw, ...g.intermediate, ...g.product];

  it("только ресурсы с производителем, без повторов", () => {
    expect(new Set(all).size).toBe(all.length);
    for (const r of all) expect(producersOf(data, r).length, r).toBeGreaterThan(0);
    // Трудодни линий (line:*) — производитель есть (линия), но в сетке выбора цели их нет.
    const withProducer = Object.keys(data.resources).filter((r) => !isLineResource(r) && producersOf(data, r).length > 0);
    expect(all.sort()).toEqual(withProducer.sort());
  });

  it("сырьё, полуфабрикаты, продукция", () => {
    expect(g.raw).toEqual(expect.arrayContaining(["rawgravel", "rawcoal", "rawiron", "oil", "wood"]));
    expect(g.intermediate).toEqual(expect.arrayContaining(["steel", "chemicals", "gravel", "ecomponents"]));
    expect(g.product).toEqual(expect.arrayContaining(["eletronics", "food", "clothes", "alcohol"]));
    expect(g.raw).not.toContain("steel");
    expect(g.product).not.toContain("steel");
  });

  it("на урезанных данных", () => {
    const flow = (resource: string) => [{ resource, perWorkerDay: 1 }];
    const b = (id: string, kind: "mine" | "factory", production: string, consumption: string[] = []) => ({
      id, kind, obsolete: false, workers: 1, source: { kind: "vanilla", path: "" }, names: {}, typeToken: "", electricity: {},
      production: flow(production), consumption: consumption.flatMap(flow),
    });
    const d = {
      resources: Object.fromEntries(["ore", "metal", "tool", "orphan"].map((id) => [id, { id, names: {}, unit: "t" }])),
      buildings: { m: b("m", "mine", "ore"), f: b("f", "factory", "metal", ["ore"]), g: b("g", "factory", "tool", ["metal"]) },
    } as unknown as GameData;
    expect(pickerGroups(d)).toEqual([{ key: "groupOther", ids: ["ore", "metal", "tool"] }]);
    expect(resourceGroups(d)).toEqual({ raw: ["ore"], intermediate: ["metal"], product: ["tool"] });
  });
});

describe("настройки", () => {
  it("parseSettings: мусор → пусто, неверные записи отбрасываются", () => {
    expect(parseSettings(null)).toEqual({ machines: {}, recipe: {}, water: W, table: T, producerMode: "minWorkers", modsInAuto: false, horseInAuto: false, dlcs: ["dlc3", "dlc5"] });
    expect(parseSettings("{oops")).toEqual({ machines: {}, recipe: {}, water: W, table: T, producerMode: "minWorkers", modsInAuto: false, horseInAuto: false, dlcs: ["dlc3", "dlc5"] });
    expect(parseSettings(JSON.stringify({ machines: { a: { vehicleId: "v", count: 1 }, b: 5 }, recipe: { x: "y", z: 1 } }))).toEqual({
      machines: { a: { vehicleId: "v", count: 1 } },
      recipe: { x: "y" },
      water: W,
      table: T,
      producerMode: "minWorkers",
      modsInAuto: false, horseInAuto: false, dlcs: ["dlc3", "dlc5"],
    });
    expect(parseSettings(JSON.stringify({ modsInAuto: true })).modsInAuto).toBe(true);
    expect(parseSettings(JSON.stringify({ modsInAuto: "yes" })).modsInAuto).toBe(false);
  });

  it("parseSettings: режим выбора здания — нет поля или мусор → «меньше всего рабочих»", () => {
    expect(parseSettings(JSON.stringify({ producerMode: "fixed" })).producerMode).toBe("fixed");
    expect(parseSettings(JSON.stringify({ producerMode: "best" })).producerMode).toBe("minWorkers");
    expect(parseSettings(JSON.stringify({})).producerMode).toBe("minWorkers");
    expect(settingsChanged({ ...emptySettings(), producerMode: "fixed" })).toBe(true);
  });

  it("parseSettings: вид таблицы — неизвестный режим → «иконка и название»", () => {
    expect(parseSettings(JSON.stringify({ table: { buildingName: "icon" } })).table).toEqual({ buildingName: "icon", detail: false });
    expect(parseSettings(JSON.stringify({ table: { buildingName: "huge" } })).table).toEqual(T);
    expect(parseSettings(JSON.stringify({ table: 5 })).table).toEqual(T);
    expect(settingsChanged({ ...emptySettings(), table: { buildingName: "icon", detail: false } })).toBe(true);
    expect(settingsChanged(emptySettings())).toBe(false);
  });

  it("sanitizeSettings: неизвестные здания и машины молча отбрасываются", () => {
    const s = sanitizeSettings(data, {
      machines: { [BIG]: { vehicleId: CAT330B, count: 2 }, "vanilla:gone": { vehicleId: CAT330B, count: 1 }, "vanilla:gravelmine": { vehicleId: "vanilla:gone", count: 1 } },
      recipe: { chemicals: "dlc3:chemical_plant", steel: "vanilla:gone", gravel: "vanilla:steel_mill_v2" },
      water: W,
      table: T,
      producerMode: "fixed",
      modsInAuto: false, horseInAuto: false, dlcs: ["dlc3", "dlc5"],
    });
    expect(s).toEqual({ machines: { [BIG]: { vehicleId: CAT330B, count: 2 } }, recipe: { chemicals: "dlc3:chemical_plant" }, water: W, table: T, producerMode: "fixed", modsInAuto: false, horseInAuto: false, dlcs: ["dlc3", "dlc5"] });
  });

  it("setRecipe: выбор умолчания удаляет запись", () => {
    const s1 = setRecipe(data, { machines: {}, recipe: {}, water: W, table: T, producerMode: "fixed", modsInAuto: false, horseInAuto: false, dlcs: ["dlc3", "dlc5"] }, "chemicals", "dlc3:chemical_plant");
    expect(s1.recipe).toEqual({ chemicals: "dlc3:chemical_plant" });
    expect(setRecipe(data, s1, "chemicals", "vanilla:chemical_plant").recipe).toEqual({});
  });

  it("выбранный производитель меняет расчёт", () => {
    const base = { targets: [{ resource: "chemicals", perDay: 100 }], year: 1960, quality: 1, imports: [] };
    const a = calculateChain(data, { ...base, recipe: {} });
    const b = calculateChain(data, { ...base, recipe: setRecipe(data, { machines: {}, recipe: {}, water: W, table: T, producerMode: "fixed", modsInAuto: false, horseInAuto: false, dlcs: ["dlc3", "dlc5"] }, "chemicals", "dlc3:chemical_plant").recipe });
    expect(a.nodes.chemicals!.producerId).toBe("vanilla:chemical_plant");
    expect(b.nodes.chemicals!.producerId).toBe("dlc3:chemical_plant");
    expect(b.totals.workers).not.toBe(a.totals.workers);
  });

  it("producerChoices: ресурсы с > 1 производителем, умолчание первым, потоки на одно здание", () => {
    const list = producerChoices(data, { machines: {}, recipe: {}, water: W, table: T, producerMode: "fixed", modsInAuto: false, horseInAuto: false, dlcs: ["dlc3", "dlc5"] }, { year: 1960, quality: 1 }, "ru");
    const ids = list.map((c) => c.resource);
    expect(ids).toContain("chemicals");
    expect(ids).toContain("gravel");
    expect(ids).not.toContain("eletric");
    for (const c of list) expect(c.options.length, c.resource).toBeGreaterThan(1);

    const chem = list.find((c) => c.resource === "chemicals")!;
    expect(chem.selected).toBe("vanilla:chemical_plant");
    expect(chem.options[0]).toMatchObject({ id: "vanilla:chemical_plant", isDefault: true, workers: "60" });
    // Одинаковые входы/выходы, разные рабочие: оба варианта есть.
    const dlc = chem.options.find((o) => o.id === "dlc3:chemical_plant")!;
    expect(dlc).toMatchObject({ workers: "200", dlc: "dlc3" });
    expect(dlc.outputs).toEqual([expect.objectContaining({ resource: "chemicals", perDay: "2,70" })]);
    expect(dlc.inputs.map((f) => f.resource)).toEqual(["gravel", "wood", "plants", "oil", "water"]);

    // cwc: химзавод на 700 рабочих выбирается в списке производителей; без метки DLC.
    const big = chem.options.find((o) => o.id === "cwc:chemical_plant_big")!;
    expect(big).toMatchObject({ workers: "700" });
    expect(big.dlc).toBeUndefined();

    const gravel = list.find((c) => c.resource === "gravel")!;
    // Название без « · N раб.»: варианты различаются названием, Early Start и рабочими рядом.
    const names = gravel.options.map((o) => `${o.name}${o.dlc === "dlc3" ? " ES" : ""} ${o.workers}`);
    expect(new Set(names).size).toBe(names.length);

    const picked = producerChoices(data, { machines: {}, recipe: { chemicals: "dlc3:chemical_plant" }, water: W, table: T, producerMode: "fixed", modsInAuto: false, horseInAuto: false, dlcs: ["dlc3", "dlc5"] }, { year: 1960, quality: 1 }, "ru");
    expect(picked.find((c) => c.resource === "chemicals")!.selected).toBe("dlc3:chemical_plant");
  });

  it("machineSettingsRows: все карьеры, по умолчанию Э-10011Д во все слоты", () => {
    const rows = machineSettingsRows(data, {}, "ru");
    expect(rows.map((r) => r.buildingId).sort()).toEqual(["vanilla:bauxite_mine", BIG, "vanilla:gravelmine"].sort());
    for (const r of rows) expect(r.slots).toEqual(Array(r.max).fill(E10011));
    const changed = machineSettingsRows(data, { [BIG]: { vehicleId: CAT330B, count: 1 } }, "ru");
    expect(changed.find((r) => r.buildingId === BIG)!.slots).toEqual([CAT330B, "", ""]);
    // По слотам: своя модель в каждом, пустой слот остаётся пустым.
    const mixed = machineSettingsRows(data, { [BIG]: { vehicleId: CAT330B, count: 2, slots: [CAT330B, "", E10011] } }, "ru");
    expect(mixed.find((r) => r.buildingId === BIG)!.slots).toEqual([CAT330B, "", E10011]);
  });

  it("слоты: сохраняются, неизвестная машина в слоте очищается, неверный формат отбрасывается", () => {
    const ok = parseSettings(JSON.stringify({ machines: { [BIG]: { vehicleId: CAT330B, count: 1, slots: [CAT330B, "", ""] } } }));
    expect(ok.machines[BIG]!.slots).toEqual([CAT330B, "", ""]);
    expect(parseSettings(JSON.stringify({ machines: { [BIG]: { vehicleId: CAT330B, count: 1, slots: [1] } } })).machines[BIG]).toBeUndefined();
    const clean = sanitizeSettings(data, ok);
    expect(clean.machines[BIG]!.slots).toEqual([CAT330B, "", ""]);
    const bad = sanitizeSettings(data, { ...ok, machines: { [BIG]: { vehicleId: "", count: 0, slots: ["vanilla:nope", E10011, ""] } } });
    expect(bad.machines[BIG]!.slots).toEqual(["", E10011, ""]);
  });

  it("machineSettingsRows: «Без рабочих» по умолчанию включено, выбор сохраняется", () => {
    for (const r of machineSettingsRows(data, {}, "ru")) expect(r.noWorkers).toBe(true);
    const off = machineSettingsRows(data, { [BIG]: { vehicleId: E10011, count: 3, noWorkers: false } }, "ru");
    expect(off.find((r) => r.buildingId === BIG)!.noWorkers).toBe(false);
    expect(parseSettings(JSON.stringify({ machines: { [BIG]: { vehicleId: E10011, count: 3, noWorkers: false } } })).machines[BIG]!.noWorkers).toBe(false);
  });
  it("т/день: > 0, зданий = perDay / выпуск", () => {
    expect(resolveTarget("perDay", "33.12", 14.4)).toEqual({ perDay: 33.12, buildings: 2.3 });
    expect(resolveTarget("perDay", "10", 0)).toEqual({ perDay: 10, buildings: null });
    expect(resolveTarget("perDay", "0", 14.4).perDay).toBeNull();
  });
  it("значение поля при смене ресурса — выпуск одного здания", () => {
    expect(perDayFieldValue(43.2)).toBe("43.2");
    expect(perDayFieldValue(3.756)).toBe("3.76");
    expect(perDayFieldValue(0.0012345)).toBe("0.00123");
    expect(perDayFieldValue(0)).toBe("1");
  });
  it("режим и значение сохраняются", () => {
    expect(parseSaved(JSON.stringify({ targetMode: "perDay", buildings: "4" }))).toMatchObject({ targetMode: "perDay", buildings: "4" });
    expect(parseSaved(JSON.stringify({ targetMode: "tons" })).targetMode).toBeUndefined();
  });
});
