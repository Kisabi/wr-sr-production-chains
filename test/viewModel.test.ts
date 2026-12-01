import { describe, expect, it } from "vitest";
import type { ChainBuildingTotals, ChainResult, GameData } from "../src/core";
import { DASH } from "../src/ui/format";
import { toViewModel } from "../src/ui/viewModel";

const totals = (p: Partial<ChainBuildingTotals>): ChainBuildingTotals => ({
  count: 0, workers: 0, waterPerDay: 0, processMW: 0, maxMW: 0, processMWhPerDay: 0, maxMWhPerDay: 0, accuracy: "exact", ...p,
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
    nodes: {},
    tree: null,
    buildings,
    totals: sum,
    imports: [{ resource: "iron", perDay: 12.345 }],
    surplus: [{ resource: "steel", perDay: 0.5 }, { resource: "coal", perDay: 105 }],
    warnings: [{ code: "cycle", resource: "steel", message: "x" }],
  };
}

describe("toViewModel", () => {
  it("строки зданий и итог", () => {
    const vm = toViewModel(result({ "vanilla:mill": mill }), data, "en");
    expect(vm.buildings).toHaveLength(1);
    expect(vm.buildings[0]).toMatchObject({
      id: "vanilla:mill", name: "Steel mill", count: "3", workers: "1,500", water: "30.00", processMW: "1.65",
      totalMW: { text: "2.40" }, totalMWh: { text: "144.0" }, estimate: false,
    });
    expect(vm.total).toMatchObject({ id: null, name: "Total", count: "3", workers: "1,500", totalMW: { text: "2.40" }, estimate: false });
    expect(vm.total.totalMW.title).toBeUndefined();
  });

  it("estimate: «≥» с подсказкой в строке здания и в итоге", () => {
    const vm = toViewModel(result({ "vanilla:mill": mill, "vanilla:mine": mine }), data, "ru");
    const [m, c] = vm.buildings;
    expect(m!.totalMW.text).toBe("2,40");
    expect(c!.name).toBe("Coal mine raw");
    expect(c!.processMW).toBe(DASH);
    expect(c!.totalMW.text).toBe("≥ 0,11");
    expect(c!.totalMWh.text).toBe("≥ 6,6");
    expect(c!.totalMW.title).toContain("погрузки");
    expect(vm.total.estimate).toBe(true);
    expect(vm.total.count).toBe("4");
    expect(vm.total.totalMW.text).toBe("≥ 2,51");
    expect(vm.total.totalMWh.text).toBe("≥ 150,6");
    expect(vm.total.totalMW.title).toContain("формула неизвестна");
    expect(vm.total.processMW).toBe("1,65");
  });

  it("estimate с нулём — «≥ 0», а не «—»", () => {
    const vm = toViewModel(result({ "vanilla:mine": totals({ count: 1, accuracy: "estimate" }) }), data, "en");
    expect(vm.buildings[0]!.totalMW.text).toBe("≥ 0.00");
    expect(vm.buildings[0]!.processMW).toBe(DASH);
  });

  it("импорт и излишки с названиями и запасными вариантами", () => {
    const vm = toViewModel(result({ "vanilla:mill": mill }), data, "ru");
    expect(vm.imports).toEqual([{ resource: "iron", name: "Iron", perDay: "12,35" }]);
    expect(vm.surplus).toEqual([
      { resource: "steel", name: "Сталь", perDay: "0,50" },
      { resource: "coal", name: "coal", perDay: "105,00" },
    ]);
  });

  it("предупреждения ядра — на языке интерфейса", () => {
    expect(toViewModel(result({}), data, "ru").warnings).toEqual([expect.stringMatching(/^Сталь: цикл/)]);
    expect(toViewModel(result({}), data, "en").warnings).toEqual([expect.stringMatching(/^Steel: cycle/)]);
  });

  it("узел-импорт без производителя и без предупреждений → «нет производителя»", () => {
    const r = result({});
    r.warnings = [];
    r.nodes.iron = {
      resource: "iron", demand: 5, producerId: null, outPerBuilding: 0, n: 0, built: 0,
      isImport: true, importPerDay: 5, inputs: [], warnings: [],
    };
    expect(toViewModel(r, data, "en").warnings).toEqual(["Iron: no producer, imported."]);
  });

  it("пустой результат", () => {
    const vm = toViewModel({ ...result({}), imports: [], surplus: [], warnings: [] }, data, "en");
    expect(vm.buildings).toEqual([]);
    expect(vm.total.count).toBe("0");
    expect(vm.total.totalMW.text).toBe(DASH);
  });
});
