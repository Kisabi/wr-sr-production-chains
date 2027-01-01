import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { calculateChain, emptyStaffing, type ChainBuildingTotals, type ChainInput, type ChainResult, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { DASH, formatWater } from "../src/ui/format";
import * as names from "../src/ui/names";
import { toViewModel } from "../src/ui/viewModel";

const totals = (p: Partial<ChainBuildingTotals>): ChainBuildingTotals => ({
  count: 0, workers: 0, professors: 0, waterPerDay: 0, techWaterPerDay: 0, sewagePerDay: 0, sewagePollution: null, processMW: 0, maxMW: 0, processMWhPerDay: 0, maxMWhPerDay: 0, accuracy: "exact", ...p,
});

const data = {
  schemaVersion: 1,
  generatedAt: "2026-12-01",
  resources: {
    steel: { id: "steel", names: { en: "Steel", ru: "Сталь" }, unit: "t" },
    iron: { id: "iron", names: { en: "Iron" }, unit: "t" },
    coal: { id: "coal", names: {}, unit: "t" },
  },
  buildings: {
    "vanilla:mill": { id: "vanilla:mill", names: { en: "Steel mill", ru: "Сталелитейный завод" } },
    "vanilla:mine": { id: "vanilla:mine", names: {}, nameRaw: "Coal mine raw" },
  },
} as unknown as GameData;

const mill = totals({ count: 3, workers: 1500, waterPerDay: 30, processMW: 1.65, maxMW: 2.4, processMWhPerDay: 99, maxMWhPerDay: 144 });
const mine = totals({ count: 1, workers: 220, waterPerDay: 4.4, maxMW: 0.11, maxMWhPerDay: 6.6, accuracy: "estimate" });

function result(buildings: Record<string, ChainBuildingTotals>): ChainResult {
  const sum = totals({});
  for (const b of Object.values(buildings)) {
    sum.count += b.count; sum.workers += b.workers; sum.waterPerDay += b.waterPerDay; sum.processMW += b.processMW;
    sum.maxMW += b.maxMW; sum.processMWhPerDay += b.processMWhPerDay; sum.maxMWhPerDay += b.maxMWhPerDay;
    if (b.accuracy === "estimate") sum.accuracy = "estimate";
  }
  return {
    staffing: emptyStaffing(),
    nodes: {},
    targets: [],
    trees: [],
    buildings: Object.fromEntries(Object.entries(buildings).map(([id, b]) => [id, { ...b, load: 1, produced: [], demand: [] }])),
    totals: sum,
    imports: [{ resource: "iron", perDay: 12.345, reason: "noProducer" }],
    existing: [],
    rawInputs: [],
    surplus: [{ resource: "steel", perDay: 0.5 }, { resource: "coal", perDay: 105 }],
    warnings: [{ code: "cycle", resource: "steel", message: "x" }],
    machines: {},
    drinkingWater: null,
    purifiedWater: { workersPerDay: 0, productionPerDay: 0, totalPerDay: 0 },
    autoProducers: {},
    skippedConsumption: [],
    waste: null,
    wastePath: null,
    utilities: null,
  };
}

describe("toViewModel", () => {
  it("строки зданий и итог", () => {
    const vm = toViewModel(result({ "vanilla:mill": mill }), data, "en");
    expect(vm.buildings).toHaveLength(1);
    expect(vm.buildings[0]).toMatchObject({
      id: "vanilla:mill", name: "Steel mill", count: "3", workers: "1,500", water: "30.00", processMW: "1.65",
      totalMW: { text: "2.40" }, totalMWh: { text: "144.0" },
    });
    expect(vm.total).toMatchObject({ id: null, name: "Total", count: "3", workers: "1,500", totalMW: { text: "≥ 2.40" } });
    // Итерация 3, п. 6: у итога МВт и МВт·ч — пояснение «расчётное минимальное потребление» (один ключ i18n с карточкой).
    expect(vm.total.totalMW.title).toBe(dicts.en.powerMinNote);
    expect(vm.total.totalMWh.title).toBe(dicts.en.powerMinNote);
  });

  it("итог электричества — всегда «≥»; строки зданий без «≥»", () => {
    const vm = toViewModel(result({ "vanilla:mill": mill, "vanilla:mine": mine }), data, "ru");
    const [m, c] = vm.buildings;
    expect(m!.totalMW.text).toBe("2,40");
    expect(c!.name).toBe("Coal mine raw");
    expect(c!.processMW).toBe(DASH);
    expect(c!.totalMW.text).toBe("0,11");
    expect(c!.totalMWh.text).toBe("6,6");
    expect(vm.total.count).toBe("4");
    expect(vm.total.totalMW.text).toBe("≥ 2,51");
    expect(vm.total.totalMWh.text).toBe("≥ 150,6");
    expect(vm.total.processMW).toBe("1,65");
  });

  it("итог с нулём — «≥ 0», а не «—»", () => {
    const vm = toViewModel(result({ "vanilla:mine": totals({ count: 1 }) }), data, "en");
    expect(vm.total.totalMW.text).toBe("≥ 0.00");
    expect(vm.buildings[0]!.processMW).toBe(DASH);
  });

  it("импорт и излишки с названиями и запасными вариантами", () => {
    const vm = toViewModel(result({ "vanilla:mill": mill }), data, "ru");
    expect(vm.imports).toMatchObject([{ resource: "iron", name: "Iron", perDay: "12,35", unit: "т/день", reason: "noProducer", reasonText: "Калькулятор пока не поддерживает производство этого ресурса." }]);
    expect(vm.surplus).toEqual([
      { resource: "steel", name: "Сталь", perDay: "0,50", unit: "т/день" },
      { resource: "coal", name: "coal", perDay: "105,00", unit: "т/день" },
    ]);
  });

  it("предупреждения ядра — на языке интерфейса", () => {
    expect(toViewModel(result({}), data, "ru").warnings).toEqual([expect.stringMatching(/^Сталь: цикл/)]);
    expect(toViewModel(result({}), data, "en").warnings).toEqual([expect.stringMatching(/^Steel: cycle/)]);
  });

  it("узел-импорт без производителя: предупреждения нет (режим по умолчанию «Импорт», 2.2c, итерация 3)", () => {
    const r = result({});
    r.warnings = [];
    r.nodes.iron = {
      resource: "iron", demand: 5, producerId: null, outPerBuilding: 0, n: 0, built: 0,
      isImport: true, importReason: "noProducer", isRaw: false, isStock: false, existing: 0, load: 0, exactLoad: false, importPerDay: 5, inputs: [], warnings: [],
    };
    expect(toViewModel(r, data, "en").warnings).toEqual([]);
    expect("warnNoProducer" in dicts.en).toBe(false);
  });

  it("пустой результат", () => {
    const vm = toViewModel({ ...result({}), imports: [], surplus: [], warnings: [] }, data, "en");
    expect(vm.buildings).toEqual([]);
    expect(vm.total.count).toBe("0");
    expect(vm.total.totalMW.text).toBe("≥ 0.00");
  });
});

describe("toViewModel: подписи и иконки", () => {
  const d = {
    ...data,
    resources: { ...data.resources, iron: { ...data.resources.iron!, icon: "icons/resources/iron.webp" } },
    buildings: {
      ...data.buildings,
      "dlc3:mill": { id: "dlc3:mill", names: { en: "Steel mill" }, workers: 10, source: { kind: "dlc", dlc: "dlc3", path: "" }, icon: "icons/buildings/dlc3-mill.webp" },
    },
  } as unknown as GameData;
  it("Early Start, id в title, иконки зданий, ресурсов и предупреждений", () => {
    const vm = toViewModel(result({ "dlc3:mill": mill }), d, "en");
    expect(vm.buildings[0]).toMatchObject({ name: "Steel mill", dlc: "dlc3", title: "dlc3:mill", icon: "icons/buildings/dlc3-mill.webp" });
    expect(vm.imports[0]!.icon).toBe("icons/resources/iron.webp");
    expect(vm.warningItems).toEqual([{ resource: "steel", name: "Steel", icon: undefined, text: vm.warnings[0] }]);
  });
});

// ---------------------------------------------------------------------------
// Таблица по реальным данным: вода, выпуск, «без излишков», переопределение производителя
// ---------------------------------------------------------------------------

const real = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;
const chain = (p: Partial<ChainInput>) =>
  calculateChain(real, { targets: [{ resource: "steel", perDay: 10 }], year: 1960, quality: 1, recipe: {}, imports: [], water: { treat: true, quality: 0.7 }, excludeRaw: true, ...p });
const rowOf = (vm: ReturnType<typeof toViewModel>, id: string) => vm.buildings.find((b) => b.id === id)!;

it("карточки и автовыбор используют один справочник на представление, язык меняется сразу", () => {
  const r = chain({ producerMode: "minWorkers", excludeRaw: false });
  const labels = vi.spyOn(names, "buildingLabels");
  try {
    for (const lang of ["ru", "en"] as const) {
      labels.mockClear();
      const vm = toViewModel(r, real, lang, { flow: { year: 1960, quality: 1 } });
      expect(labels).toHaveBeenCalledTimes(1);
      const id = r.nodes.steel!.producerId!;
      expect(rowOf(vm, id).card?.name).toBe(real.buildings[id]!.names[lang]);
      expect(vm.buildings.some(b => b.producers?.some(p => p.card))).toBe(true);
      expect(vm.buildings.some(b => b.auto)).toBe(true);
    }
  } finally {
    labels.mockRestore();
  }
});

describe("toViewModel: колонки воды", () => {
  it("питьевая — вода рабочим, техническая — вход water; ноль — «—»", () => {
    const r = chain({});
    const vm = toViewModel(r, real, "ru");
    const chem = rowOf(vm, "vanilla:chemical_plant");
    const b = r.buildings["vanilla:chemical_plant"]!;
    expect(b.techWaterPerDay).toBeGreaterThan(0);
    expect(chem.water).toBe(formatWater(b.waterPerDay, "ru"));
    expect(chem.techWater).toBe(formatWater(b.techWaterPerDay, "ru"));
    // У водоочистной water — объём очистки, а не потребление; у сталелитейного технической воды нет.
    expect(rowOf(vm, "vanilla:water_treatment_big").techWater).toBe(DASH);
    expect(rowOf(vm, "vanilla:steel_mill_v2").techWater).toBe(DASH);
    expect(vm.total.techWater).toBe(formatWater(r.totals.techWaterPerDay, "ru"));
    expect(r.totals.techWaterPerDay).toBeCloseTo(Object.values(r.buildings).reduce((s, x) => s + x.techWaterPerDay, 0), 9);
  });

  it("иконки заголовков: рабочие из игры, вода, стоки, электричество", () => {
    expect(toViewModel(chain({}), real, "en").icons).toEqual({
      workers: "icons/resources/workers.webp",
      drinking: real.resources.drinking_water!.icon,
      technical: real.resources.water!.icon,
      sewage: real.resources.sewage!.icon,
      power: real.resources.eletric!.icon,
    });
  });

  it("сырьё на входе — из rawInputs, по убыванию объёма, вода (м³) последней", () => {
    const r = chain({});
    expect(r.rawInputs.length).toBeGreaterThan(0);
    const rows = toViewModel(r, real, "ru").rawInputs.map((x) => x.resource);
    expect([...rows].sort()).toEqual(r.rawInputs.map((x) => x.resource).sort());
    const per = (id: string) => r.rawInputs.find((x) => x.resource === id)!.perDay;
    const m3 = rows.filter((id) => real.resources[id]?.unit === "m3");
    const tons = rows.filter((id) => real.resources[id]?.unit !== "m3");
    expect(rows).toEqual([...tons, ...m3]);
    for (let i = 1; i < tons.length; i++) expect(per(tons[i - 1]!)).toBeGreaterThanOrEqual(per(tons[i]!));
  });
});

describe("toViewModel: колонка «Выпуск»", () => {
  it("полоса учитывает только использованную часть выпуска", () => {
    const vm = toViewModel(chain({}), real, "ru");
    expect(vm.resources.find(r => r.resource === "steel")!.bar).toMatchObject({
      produced: 10, producedText: "10,00", surplus: 33,
    });
  });

  it("общая потребность и добыча по типам шахт разделены", () => {
    const result = chain({
      targets: [{ resource: "rawiron", perDay: 171625 }], quality: 0.6, exactLoad: true, excludeRaw: false,
      deposits: {
        "vanilla:iron_mine": { groups: [{ quality: 0.2, count: 1 }], rest: 0.6 },
        "dlc3:mine_iron": { groups: [{ quality: 0.6, count: 1 }] },
      },
    });
    const vm = toViewModel(result, real, "ru");
    for (const id of ["vanilla:iron_mine", "dlc3:mine_iron"]) {
      const item = rowOf(vm, id).output!.main[0]!;
      expect(item.dailyNote).toContain("для всех типов шахт");
      expect(item.daily?.map(([label]) => label)).toEqual(["Нужно добыть всего", "Добыча этих шахт", "Максимальная добыча"]);
      expect(item.daily![0]![1]).not.toBe(item.daily![1]![1]);
    }
  });

  it("обычный режим: т/день по produced, без загрузки", () => {
    const vm = toViewModel(chain({}), real, "ru");
    expect(rowOf(vm, "vanilla:steel_mill_v2").output).toEqual({
      main: [{ resource: "steel", name: "Сталь", icon: real.resources.steel!.icon, text: "43,00 т",
        daily: [["Нужно произвести", "10,00 т/день"], ["Выпуск", "43,00 т/день"], ["Излишек", "33,00 т/день"]] }],
      side: [],
    });
  });

  it("без излишков: «10,00 из 43,00 т» и загрузка «23,3 %»", () => {
    const vm = toViewModel(chain({ exactLoad: true }), real, "ru");
    const o = rowOf(vm, "vanilla:steel_mill_v2").output!;
    expect(o.main[0]!.text).toBe("10,00 из 43,00 т");
    expect(o.load).toBe("23,3 %");
    expect(toViewModel(chain({ exactLoad: true }), real, "en").buildings.find((b) => b.id === "vanilla:steel_mill_v2")!.output)
      .toMatchObject({ main: [{ text: "10.00 of 43.00 t" }], load: "23.3%" });
  });

  it("побочные выходы — отдельным списком; вода в м³", () => {
    const r = chain({ targets: [{ resource: "fuel", perDay: 10 }], exactLoad: true });
    const o = rowOf(toViewModel(r, real, "ru"), "vanilla:oil_rafinery_v2").output!;
    expect(o.main.map((m) => m.resource)).toEqual(["fuel"]);
    expect(o.side).toEqual([expect.objectContaining({ resource: "bitumen", text: "6,00 т" })]);
    const plant = rowOf(toViewModel(chain({}), real, "ru"), "vanilla:water_treatment_big").output!;
    expect(plant.main[0]!.text).toMatch(/ м³$/);
  });

  it("у строки «Итого» выпуска нет", () => {
    expect(toViewModel(chain({}), real, "ru").total.output).toBeUndefined();
  });
});

describe("toViewModel: смена производителя в таблице", () => {
  it("варианты — видимые производители ресурса строки, с рабочими, по названию", () => {
    const vm = toViewModel(chain({}), real, "ru");
    const mill = rowOf(vm, "vanilla:steel_mill_v2");
    expect(mill.resource).toBe("steel");
    expect(mill.overridden).toBe(false);
    expect(mill.producers!.map((p) => p.id).sort()).toEqual(["vanilla:steel_mill_v2", "vanilla:waste_steelrecycling"]);
    expect(mill.producers!.find((p) => p.id === "vanilla:steel_mill_v2")!.workers).toBe(String(real.buildings["vanilla:steel_mill_v2"]!.workers));
    // По названию, переработка отходов — в конце.
    const normal = mill.producers!.filter((p) => !p.recycling).map((p) => p.name);
    expect(normal).toEqual([...normal].sort((a, b) => a.localeCompare(b, "ru")));
    const flags = mill.producers!.map((p) => p.recycling);
    expect(flags).toEqual([...flags].sort((a, b) => Number(a) - Number(b)));
  });

  it("переопределение: здание сменилось, строка помечена, есть что сбрасывать", () => {
    const overrides = { iron: "dlc3:iron_processing" };
    const vm = toViewModel(chain({ recipe: overrides }), real, "ru", { overrides });
    expect(vm.buildings.some((b) => b.id === "vanilla:iron_processing")).toBe(false);
    const row = rowOf(vm, "dlc3:iron_processing");
    expect(row).toMatchObject({ resource: "iron", overridden: true, dlc: "dlc3" });
    expect(rowOf(vm, "vanilla:steel_mill_v2").overridden).toBe(false);
  });

  it("карьер «Без рабочих»: вместо рабочих — техника одного здания (S-21); с рабочими — рабочие", () => {
    const BIG = "vanilla:gravel_mine_big";
    const E10011 = "vanilla:service_exvacator_e10011";
    const r = chain({ targets: [{ resource: "rawgravel", perDay: 100 }], recipe: { rawgravel: BIG } });
    const pickOf = (machines?: Record<string, { vehicleId: string; count: number; noWorkers: boolean }>) =>
      rowOf(toViewModel(r, real, "ru", { flow: { year: 1960, quality: 1, ...(machines ? { machines } : {}) } }), BIG).producers!.find((p) => p.id === BIG)!;
    const def = pickOf();
    expect(def.machines).toMatchObject({ count: 3 });
    expect(def.machines!.name.length).toBeGreaterThan(0);
    expect(def.machines!.icon).toMatch(/^icons\/vehicles\//);
    expect(pickOf({ [BIG]: { vehicleId: E10011, count: 2, noWorkers: true } }).machines!.count).toBe(2);
    expect(pickOf({ [BIG]: { vehicleId: E10011, count: 2, noWorkers: false } }).machines).toBeUndefined();
  });

  it("у здания с одним производителем выбора нет", () => {
    const vm = toViewModel(chain({ targets: [{ resource: "boards", perDay: 10 }] }), real, "ru");
    expect(rowOf(vm, "vanilla:sawmill").producers).toBeUndefined();
  });
});

describe("toViewModel: «≥» только в итоге (S-46)", () => {
  const vm = toViewModel(chain({ targets: [{ resource: "boards", perDay: 50 }], excludeRaw: false }), real, "ru");

  it("«Итого» и сводка (те же ячейки vm.total) — «≥»", () => {
    expect(vm.total.totalMW.text).toMatch(/^≥ \d/);
    expect(vm.total.totalMWh.text).toMatch(/^≥ \d/);
  });

  it("строки зданий — без «≥» и без подсказки", () => {
    for (const b of vm.buildings) {
      expect(b.totalMW.text).not.toMatch(/≥/);
      expect(b.totalMW.title).toBeUndefined();
    }
  });
});

describe("toViewModel: названия и переработка отходов", () => {
  it("название без « · N раб.» и в таблице, и в списке производителя (рабочие рядом)", () => {
    const vm = toViewModel(chain({ targets: [{ resource: "gravel", perDay: 50 }], excludeRaw: false }), real, "ru");
    const quarry = rowOf(vm, "vanilla:gravel_mine_big");
    expect(quarry.name).not.toContain("·");
    const proc = rowOf(vm, "vanilla:gravel_processing");
    expect(proc.name).not.toContain("·");
    expect(proc.producers!.every((p) => !p.name.includes("·"))).toBe(true);
  });

  it("переработка помечена recycling в списке производителя и в строке таблицы", () => {
    const vm = toViewModel(chain({}), real, "ru");
    const picks = rowOf(vm, "vanilla:steel_mill_v2").producers!;
    expect(picks.find((p) => p.id === "vanilla:waste_steelrecycling")!.recycling).toBe(true);
    expect(picks.find((p) => p.id === "vanilla:steel_mill_v2")!.recycling).toBe(false);
    expect(rowOf(vm, "vanilla:steel_mill_v2").recycling).toBeUndefined();
    const overrides = { steel: "vanilla:waste_steelrecycling" };
    const vm2 = toViewModel(chain({ recipe: overrides }), real, "ru", { overrides });
    expect(rowOf(vm2, "vanilla:waste_steelrecycling").recycling).toBe(true);
  });
});
