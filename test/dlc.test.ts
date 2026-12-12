// «Какие DLC есть» (S-79, 2.3.0, шаг 2): ядро (автовыбор, правило шахт, явный выбор с предупреждением, импорт без производителя,
// линия ES → vanilla, модель выключенного DLC), настройка (хранение, списки производителей), «Добавить шахту…», окно техники, предупреждения.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildingDlc,
  buildingOutput,
  calculateChain,
  dlcEnabled,
  rankCandidates,
  resolveVehicleTargets,
  takenInAuto,
  vehicleSrcDlc,
  type ChainInput,
  type DlcId,
  type GameData,
  type VehicleDemand,
} from "../src/core";
import { dicts } from "../src/i18n";
import { noProducerResources } from "../src/ui/targets";
import { depositsView } from "../src/ui/deposits";
import { emptySettings, parseSettings, producerChoices, setDlc, settingsChanged } from "../src/ui/settings";
import { toViewModel } from "../src/ui/viewModel";
import { CAT_ALL, filterPicker, pickerItems, type PickerFilter } from "../src/ui/vehiclePicker";
import type { VehiclesFile } from "../src/ui/vehiclesData";

const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;
const catalog = JSON.parse(readFileSync(new URL("../public/data/vehicles.json", import.meta.url), "utf8")) as VehiclesFile;
const ru = dicts.ru;

const ES: DlcId[] = ["dlc3"];
const SP: DlcId[] = ["dlc5"];
const NONE: DlcId[] = [];
const ALL: DlcId[] = ["dlc3", "dlc5"];

const input = (targets: ChainInput["targets"], patch: Partial<ChainInput> = {}): ChainInput => ({
  targets, year: 1960, quality: 1, recipe: {}, imports: [], ...patch,
});
const producerIds = (r: ReturnType<typeof calculateChain>) => Object.keys(r.buildings);

describe("правила DLC в ядре", () => {
  it("DLC здания: dlc3 / dlc5; vanilla, cwc и моды — без DLC (проверке не подлежат)", () => {
    expect(buildingDlc(data.buildings["dlc3:chemical_plant"]!)).toBe("dlc3");
    expect(buildingDlc(data.buildings["dlc5:refinery"]!)).toBe("dlc5");
    expect(buildingDlc(data.buildings["vanilla:chemical_plant"]!)).toBeUndefined();
    expect(buildingDlc(data.buildings["cwc:chemical_plant_big"]!)).toBeUndefined();
    expect(buildingDlc({ source: { kind: "workshop", path: "1/x/building.ini" } })).toBeUndefined();
    expect(vehicleSrcDlc("dlc3")).toBe("dlc3");
    expect(vehicleSrcDlc("dlc5")).toBe("dlc5");
    expect(vehicleSrcDlc("cwc")).toBeUndefined();
    expect(vehicleSrcDlc("vanilla")).toBeUndefined();
  });

  it("dlcEnabled: нет списка — всё включено; нет DLC — всегда включено", () => {
    expect(dlcEnabled("dlc3")).toBe(true);
    expect(dlcEnabled("dlc3", ES)).toBe(true);
    expect(dlcEnabled("dlc3", SP)).toBe(false);
    expect(dlcEnabled("dlc5", NONE)).toBe(false);
    expect(dlcEnabled(undefined, NONE)).toBe(true);
  });

  it("takenInAuto: здание выключенного DLC не берётся; без списка и с включённым — берётся", () => {
    const b = data.buildings["dlc3:chemical_plant"]!;
    expect(takenInAuto(b)).toBe(true);
    expect(takenInAuto(b, { dlcs: ALL })).toBe(true);
    expect(takenInAuto(b, { dlcs: SP })).toBe(false);
    expect(takenInAuto(data.buildings["vanilla:chemical_plant"]!, { dlcs: NONE })).toBe(true);
  });
});

describe("расчёт: по умолчанию (всё включено) результат тот же", () => {
  const cases: [string, ChainInput][] = [
    ["химикаты, меньше всего рабочих", input([{ resource: "chemicals", perDay: 20 }], { producerMode: "minWorkers" })],
    ["керосин, фиксированный", input([{ resource: "kerosene", perDay: 5 }], { producerMode: "fixed" })],
    ["уголь и еда", input([{ resource: "coal", perDay: 30 }, { resource: "food", perDay: 10 }], { producerMode: "minWorkers" })],
  ];
  for (const [name, i] of cases) {
    it(name, () => {
      const base = calculateChain(data, i);
      expect(calculateChain(data, { ...i, dlcs: ALL })).toEqual(base);
      expect(base.warnings.filter((w) => w.code === "dlcRequired")).toEqual([]);
    });
  }
});

describe("автовыбор и правило шахт не берут здания выключенных DLC", () => {
  const out = (resource: string) => (b: Parameters<typeof buildingOutput>[1]) => buildingOutput(data, b, resource, { year: 1960, quality: 1 });
  it("кандидаты автовыбора: ES-здание есть при ES и пропадает при выключенном ES", () => {
    const withEs = rankCandidates(data, "food", 20, out("food"), undefined, { dlcs: ALL }).map((c) => c.buildingId);
    const noEs = rankCandidates(data, "food", 20, out("food"), undefined, { dlcs: SP }).map((c) => c.buildingId);
    expect(withEs.some((id) => id.startsWith("dlc3:"))).toBe(true);
    expect(noEs.some((id) => id.startsWith("dlc3:"))).toBe(false);
    expect(noEs).toContain("vanilla:food_factory");
  });
  it("правило шахт: шахта ES не берётся по умолчанию и не попадает в кандидаты", () => {
    const noEs = rankCandidates(data, "rawcoal", 100, out("rawcoal"), undefined, { dlcs: SP });
    expect(noEs.map((c) => c.buildingId)).not.toContain("dlc3:mine_coal");
    expect(noEs[0]!.buildingId).toBe("vanilla:coal_mine");
  });
  it("цепочка при выключенном ES: ни одного здания dlc3, предупреждений нет", () => {
    const r = calculateChain(data, input([{ resource: "food", perDay: 30 }, { resource: "chemicals", perDay: 20 }, { resource: "rawcoal", perDay: 50 }], { producerMode: "minWorkers", dlcs: SP }));
    expect(producerIds(r).filter((id) => id.startsWith("dlc3:"))).toEqual([]);
    expect(r.warnings.filter((w) => w.code === "dlcRequired")).toEqual([]);
  });
  it("цепочка при выключенном SP: ни одного здания dlc5 (нефтепереработка — vanilla)", () => {
    const r = calculateChain(data, input([{ resource: "fuel", perDay: 20 }], { producerMode: "fixed", dlcs: ES }));
    expect(producerIds(r).filter((id) => id.startsWith("dlc5:"))).toEqual([]);
    expect(r.nodes.fuel!.producerId).toBe("vanilla:oil_rafinery_v2");
  });
});

describe("ресурс без производителя после выключения — в импорт (Q3)", () => {
  it("керосин и цель-ресурс: при выключенном SP импорт с причиной «нужен DLC» (S-113)", () => {
    for (const mode of ["fixed", "minWorkers"] as const) {
      const r = calculateChain(data, input([{ resource: "kerosene", perDay: 5 }], { producerMode: mode, dlcs: ES }));
      expect(r.nodes.kerosene).toMatchObject({ isImport: true, producerId: null, importReason: "dlc", importDlc: "dlc5" });
      expect(r.imports).toEqual([{ resource: "kerosene", perDay: 5, reason: "dlc", dlc: "dlc5" }]);
      expect(r.targets[0]!.producerId).toBeNull();
      expect(producerIds(r)).toEqual([]);
    }
  });
  it("внутренний вход: lox идёт в импорт, остальное строится", () => {
    // Цель — любая цепочка, где lox входит в состав; здесь проверяем сам ресурс как цель вместе с обычным.
    const r = calculateChain(data, input([{ resource: "lox", perDay: 2 }, { resource: "steel", perDay: 10 }], { dlcs: ES }));
    expect(r.nodes.lox!.importReason).toBe("dlc");
    expect(r.nodes.steel!.isImport).toBe(false);
  });
  it("цель с «Покрывает нужды цепочки» без производителя — тоже импорт, без падения", () => {
    const r = calculateChain(data, input([{ resource: "kerosene", perDay: 5, coversChain: true }], { dlcs: ES }));
    expect(r.nodes.kerosene!.isImport).toBe(true);
    expect(r.imports.map((x) => x.resource)).toEqual(["kerosene"]);
  });
  it("noProducerResources: при выключенном SP добавляются ресурсы только его зданий", () => {
    const base = noProducerResources(data);
    const off = noProducerResources(data, ES);
    for (const r of ["kerosene", "lox", "udmh", "n2o4"]) {
      expect(base.has(r)).toBe(false);
      expect(off.has(r)).toBe(true);
    }
    expect(off.has("steel")).toBe(false);
    expect(noProducerResources(data, ALL)).toEqual(base);
    // Явный выбор здания выключенного DLC остаётся в силе: режим «Импорт» по умолчанию ему не нужен.
    expect(noProducerResources(data, ES, { kerosene: "dlc5:refinery" }).has("kerosene")).toBe(false);
    expect(noProducerResources(data, ES, { kerosene: "dlc5:refinery" }).has("lox")).toBe(true);
  });
});

describe("явный выбор на здание выключенного DLC (Q2): считается как задано + предупреждение", () => {
  const dlcWarnings = (r: ReturnType<typeof calculateChain>) => r.warnings.filter((w) => w.code === "dlcRequired");
  it("recipe: числа те же, что при включённом DLC; предупреждение со зданием и DLC; здание не заменено", () => {
    const i = input([{ resource: "kerosene", perDay: 5 }], { recipe: { kerosene: "dlc5:refinery" } });
    const on = calculateChain(data, i);
    const off = calculateChain(data, { ...i, dlcs: ES });
    expect(off.nodes.kerosene!.producerId).toBe("dlc5:refinery");
    expect(off.nodes.kerosene!.isImport).toBe(false);
    expect({ ...off.nodes.kerosene!, warnings: [] }).toEqual({ ...on.nodes.kerosene!, warnings: [] });
    expect(off.buildings).toEqual(on.buildings);
    expect(off.totals).toEqual(on.totals);
    expect(off.imports).toEqual(on.imports);
    expect(dlcWarnings(off)).toMatchObject([{ code: "dlcRequired", resource: "kerosene", buildingId: "dlc5:refinery", dlc: "dlc5" }]);
    expect(off.nodes.kerosene!.warnings).toContain("dlcRequired");
    expect(dlcWarnings(on)).toEqual([]);
  });
  it("ES-завод по recipe при выключенном ES: остаётся (и в режиме «меньше всего рабочих»), одно предупреждение", () => {
    const r = calculateChain(data, input([{ resource: "chemicals", perDay: 20 }], { recipe: { chemicals: "dlc3:chemical_plant" }, producerMode: "minWorkers", dlcs: SP }));
    expect(r.nodes.chemicals!.producerId).toBe("dlc3:chemical_plant");
    expect(dlcWarnings(r).map((w) => w.buildingId)).toEqual(["dlc3:chemical_plant"]);
  });
  it("заданная залежь на шахте выключенного ES: шахта строится, предупреждение", () => {
    const r = calculateChain(data, input([{ resource: "rawcoal", perDay: 40 }], { deposits: { "dlc3:mine_coal": { groups: [{ count: 2, quality: 0.5 }] } }, dlcs: SP }));
    expect(r.nodes.rawcoal!.producerId).toBe("dlc3:mine_coal");
    expect(r.nodes.rawcoal!.deposits!.groups[0]!.count).toBe(2);
    expect(dlcWarnings(r).map((w) => w.buildingId)).toEqual(["dlc3:mine_coal"]);
  });
  it("не строящееся здание (ресурс «Уже есть» или импорт) предупреждения не даёт", () => {
    const r = calculateChain(data, input([{ resource: "kerosene", perDay: 5 }], { recipe: { kerosene: "dlc5:refinery" }, imports: ["kerosene"], dlcs: ES }));
    expect(dlcWarnings(r)).toEqual([]);
  });
});

describe("техника: линии и модели выключенного DLC (Q3б)", () => {
  const demand = (patch: Partial<VehicleDemand> = {}): VehicleDemand => ({ model: "test:truck", unitsPerDay: 1, line: "vehicle", workDays: 20, resources: { steel: 2 }, ...patch });
  it("линия, выбранная автовыбором: при выключенном ES — ванильная того же вида (оба режима)", () => {
    for (const mode of ["fixed", "minWorkers"] as const) {
      const r = calculateChain(data, input([], { vehicles: [demand()], producerMode: mode, dlcs: SP }));
      expect(r.nodes["line:vehicle"]!.producerId).toBe("vanilla:production_vehicle");
      expect(r.warnings.filter((w) => w.code === "dlcRequired")).toEqual([]);
    }
  });
  it("кандидаты автовыбора линии при выключенном ES — только ванильная", () => {
    const out = (b: Parameters<typeof buildingOutput>[1]) => buildingOutput(data, b, "line:vehicle", { year: 1960, quality: 1 });
    const c = rankCandidates(data, "line:vehicle", 20, out, undefined, { dlcs: SP }).map((x) => x.buildingId);
    expect(c).toEqual(["vanilla:production_vehicle"]);
    expect(rankCandidates(data, "line:vehicle", 20, out, undefined, { dlcs: ALL }).map((x) => x.buildingId)).toContain("dlc3:production_vehicle");
  });
  it("линия ES, выбранная явно: остаётся, предупреждение (Q2)", () => {
    const r = calculateChain(data, input([], { vehicles: [demand()], recipe: { "line:vehicle": "dlc3:production_vehicle" }, dlcs: SP }));
    expect(r.nodes["line:vehicle"]!.producerId).toBe("dlc3:production_vehicle");
    expect(r.warnings.filter((w) => w.code === "dlcRequired").map((w) => w.buildingId)).toEqual(["dlc3:production_vehicle"]);
  });
  it("модель выключенного DLC: цель остаётся и считается, предупреждение с моделью; числа те же", () => {
    const i = input([], { vehicles: [demand({ dlc: "dlc3" })] });
    const on = calculateChain(data, i);
    const off = calculateChain(data, { ...i, dlcs: SP });
    expect(off.vehicles).toEqual(on.vehicles);
    expect(off.totals).toEqual(on.totals);
    expect(off.warnings.filter((w) => w.code === "dlcRequired")).toMatchObject([{ resource: "line:vehicle", model: "test:truck", dlc: "dlc3" }]);
    expect(on.warnings.filter((w) => w.code === "dlcRequired")).toEqual([]);
  });
  it("resolveVehicleTargets переносит DLC модели из каталога (src)", () => {
    const m = catalog.vehicles.find((v) => v.src === "dlc3" && v.status === "ok")!;
    const v = catalog.vehicles.find((x) => x.src === "vanilla" && x.status === "ok")!;
    const { demands } = resolveVehicleTargets(catalog, [{ model: m.id, unitsPerDay: 1 }, { model: v.id, unitsPerDay: 1 }]);
    expect(demands.find((d) => d.model === m.id)!.dlc).toBe("dlc3");
    expect(demands.find((d) => d.model === v.id)!.dlc).toBeUndefined();
  });
});

describe("настройка: хранение", () => {
  it("по умолчанию оба DLC включены; старые сохранения (нет поля) читаются как «всё включено»", () => {
    expect(emptySettings().dlcs).toEqual(ALL);
    expect(parseSettings(null).dlcs).toEqual(ALL);
    expect(parseSettings(JSON.stringify({ producerMode: "fixed" })).dlcs).toEqual(ALL);
    expect(parseSettings(JSON.stringify({ dlcs: "no" })).dlcs).toEqual(ALL);
  });
  it("список читается: известные DLC, порядок как в DLC_IDS, лишнее отбрасывается", () => {
    expect(parseSettings(JSON.stringify({ dlcs: ["dlc5"] })).dlcs).toEqual(SP);
    expect(parseSettings(JSON.stringify({ dlcs: ["dlc5", "dlc3", "x"] })).dlcs).toEqual(ALL);
    expect(parseSettings(JSON.stringify({ dlcs: [] })).dlcs).toEqual(NONE);
  });
  it("setDlc, settingsChanged и круг JSON", () => {
    const s = setDlc(emptySettings(), "dlc3", false);
    expect(s.dlcs).toEqual(SP);
    expect(settingsChanged(s)).toBe(true);
    expect(settingsChanged(setDlc(s, "dlc3", true))).toBe(false);
    expect(parseSettings(JSON.stringify(s)).dlcs).toEqual(SP);
  });
});

describe("списки производителя: здания выключенных DLC скрыты, выбранное — серым", () => {
  const opts = { year: 1960, quality: 1 };
  const row = (s: ReturnType<typeof emptySettings>, resource: string) => producerChoices(data, s, opts, "ru", undefined, true).find((c) => c.resource === resource);
  it("«Настройки → Производители»: ES-завод скрыт при выключенном ES, есть при включённом", () => {
    const on = row(emptySettings(), "chemicals")!;
    expect(on.options.map((o) => o.id)).toContain("dlc3:chemical_plant");
    const off = row(setDlc(emptySettings(), "dlc3", false), "chemicals")!;
    expect(off.options.map((o) => o.id)).not.toContain("dlc3:chemical_plant");
    expect(off.options.every((o) => o.needsDlc === undefined)).toBe(true);
  });
  it("ресурс, у которого остались только здания выключенного DLC, строки не даёт; выбранное — остаётся серым с needsDlc", () => {
    const s = setDlc(emptySettings(), "dlc5", false);
    expect(row(s, "kerosene")).toBeUndefined();
    const picked = row({ ...s, recipe: { kerosene: "dlc5:refinery" } }, "kerosene")!;
    expect(picked.options.map((o) => [o.id, o.needsDlc])).toEqual([["dlc5:refinery", "dlc5"]]);
    expect(picked.selected).toBe("dlc5:refinery");
    const chem = row({ ...setDlc(emptySettings(), "dlc3", false), recipe: { chemicals: "dlc3:chemical_plant" } }, "chemicals")!;
    expect(chem.options.find((o) => o.id === "dlc3:chemical_plant")!.needsDlc).toBe("dlc3");
    expect(chem.options.filter((o) => o.needsDlc).length).toBe(1);
    expect(chem.selected).toBe("dlc3:chemical_plant");
  });
  it("умолчание фиксированного режима не берёт здание выключенного DLC", () => {
    const s = { ...setDlc(emptySettings(), "dlc3", false), producerMode: "fixed" as const };
    const c = row(s, "food")!;
    expect(c.options.find((o) => o.isDefault)!.id).not.toMatch(/^dlc3:/);
  });
});

describe("«Добавить шахту…»", () => {
  const view = (dlcs: DlcId[], input: Parameters<typeof depositsView>[1] = {}, chain: string[] = []) =>
    depositsView(data, input, chain, "50", {}, {}, "ru", dlcs);
  it("шахты выключенного ES скрыты из списка добавления, при включённом — есть", () => {
    expect(view(ALL).addOptions.map((o) => o.id)).toContain("dlc3:mine_coal");
    expect(view(SP).addOptions.map((o) => o.id)).not.toContain("dlc3:mine_coal");
    expect(view(SP).addOptions.map((o) => o.id)).toContain("vanilla:coal_mine");
  });
  it("уже заданная шахта выключенного ES остаётся строкой с needsDlc", () => {
    const input = { "dlc3:mine_coal": { groups: [{ count: "2", quality: "50" }], rest: "" } };
    const rows = view(SP, input).rows;
    expect(rows.map((r) => [r.id, r.needsDlc])).toEqual([["dlc3:mine_coal", "dlc3"]]);
    expect(view(ALL, input).rows[0]!.needsDlc).toBeUndefined();
  });
});

describe("окно выбора техники", () => {
  const items = pickerItems(catalog, ru, "ru");
  const f = (dlcs?: readonly DlcId[], tab: PickerFilter["tab"] = "vehicle"): PickerFilter => ({ tab, cat: CAT_ALL, query: "", year: null, sort: "name", lang: "ru", ...(dlcs ? { dlcs } : {}) });
  const total = (v: ReturnType<typeof filterPicker>) => Object.values(v.tabCounts).reduce((a, b) => a + b, 0);
  it("модели выключенных DLC не показываются: ни в списке, ни в числах вкладок, ни в группах «Вид»", () => {
    const all = filterPicker(items, f());
    expect(filterPicker(items, f(ALL))).toEqual(all);
    const noEs = filterPicker(items, f(SP));
    const es = items.filter((i) => i.dlc === "dlc3").length;
    const sp = items.filter((i) => i.dlc === "dlc5").length;
    expect(es).toBeGreaterThan(0);
    expect(total(all) - total(noEs)).toBe(es);
    expect(total(all) - total(filterPicker(items, f(ES)))).toBe(sp);
    expect(noEs.list.some((i) => i.dlc === "dlc3")).toBe(false);
    expect(all.list.some((i) => i.dlc === "dlc3")).toBe(true);
    for (const tab of ["rail", "air", "dock"] as const) expect(filterPicker(items, f(SP, tab)).list.some((i) => i.dlc === "dlc3")).toBe(false);
    const sumCats = (v: ReturnType<typeof filterPicker>) => v.cats.filter((c) => c.id !== CAT_ALL).reduce((s, c) => s + c.count, 0);
    expect(sumCats(noEs)).toBeLessThan(sumCats(all));
    expect(noEs.cats[0]!.count).toBe(noEs.tabCounts.vehicle);
  });
  it("поиск не возвращает скрытую модель", () => {
    const m = items.find((i) => i.dlc === "dlc3")!;
    const q = { ...f(undefined, m.tab), query: m.name };
    expect(filterPicker(items, q).list.some((i) => i.id === m.id)).toBe(true);
    expect(filterPicker(items, { ...q, dlcs: SP }).list.some((i) => i.id === m.id)).toBe(false);
  });
});

describe("предупреждения и показ", () => {
  it("здание: «Название: нужен DLC …» в общем списке предупреждений (ru и en)", () => {
    const r = calculateChain(data, input([{ resource: "kerosene", perDay: 5 }], { recipe: { kerosene: "dlc5:refinery" }, dlcs: ES }));
    const vm = toViewModel(r, data, "ru", { dlcs: ES });
    const item = vm.warningItems.find((w) => w.text.includes("нужен DLC"))!;
    expect(item.text).toContain("Space Program");
    expect(item.text).toContain(data.buildings["dlc5:refinery"]!.names.ru!.split(" · ")[0]);
    expect(item.resource).toBe("kerosene");
    const en = toViewModel(r, data, "en", { dlcs: ES });
    expect(en.warnings.some((w) => w.includes("requires DLC Space Program"))).toBe(true);
  });
  it("модель: предупреждение называет модель", () => {
    const d: VehicleDemand = { model: "test:truck", unitsPerDay: 1, line: "vehicle", workDays: 20, resources: { steel: 2 }, dlc: "dlc3" };
    const r = calculateChain(data, input([], { vehicles: [d], dlcs: SP }));
    const vm = toViewModel(r, data, "ru", { dlcs: SP, vehicles: [{ model: "test:truck", name: "Тестовый грузовик", period: "month" }] });
    expect(vm.warnings).toContain("Тестовый грузовик: нужен DLC Early Start, он выключен в настройках; расчёт — как выбрано.");
  });
  it("строки таблицы: производители без зданий выключенного DLC; выбранное остаётся с needsDlc", () => {
    const i = input([{ resource: "chemicals", perDay: 20 }], { producerMode: "fixed" });
    const picks = (dlcs: DlcId[] | undefined, recipe: Record<string, string> = {}) => {
      const r = calculateChain(data, { ...i, recipe, ...(dlcs ? { dlcs } : {}) });
      const vm = toViewModel(r, data, "ru", { overrides: recipe, ...(dlcs ? { dlcs } : {}) });
      return vm.buildings.find((b) => b.resource === "chemicals")!.producers!;
    };
    expect(picks(undefined).map((p) => p.id)).toContain("dlc3:chemical_plant");
    expect(picks(SP).map((p) => p.id)).not.toContain("dlc3:chemical_plant");
    const chosen = picks(SP, { chemicals: "dlc3:chemical_plant" });
    expect(chosen.find((p) => p.id === "dlc3:chemical_plant")!.needsDlc).toBe("dlc3");
    expect(chosen.filter((p) => p.needsDlc).length).toBe(1);
  });
  it("линия, у которой ES-вариант выключен: подсказка у строки", () => {
    const d: VehicleDemand = { model: "test:truck", unitsPerDay: 1, line: "vehicle", workDays: 20, resources: { steel: 2 } };
    const r = calculateChain(data, input([], { vehicles: [d], producerMode: "fixed", dlcs: SP }));
    const row = toViewModel(r, data, "ru", { dlcs: SP }).buildings.find((b) => b.id === "vanilla:production_vehicle")!;
    expect(row.auto).toBe(ru.autoDlcSkipped.replace("{dlc}", "Early Start"));
    const on = toViewModel(calculateChain(data, input([], { vehicles: [d], producerMode: "fixed" })), data, "ru", {}).buildings.find((b) => b.id === "vanilla:production_vehicle")!;
    expect(on.auto).toBeUndefined();
  });
});
