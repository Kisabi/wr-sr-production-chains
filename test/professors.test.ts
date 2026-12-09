// Работники с высшим образованием ($PROFESORS_NEEDED): часть полного штата — в людях да, в выпуске нет
// (SPEC, «Работники с высшим образованием»).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildBuilding,
  buildingFlows,
  buildingPower,
  calculateChain,
  decodeIni,
  outputWorkers,
  parseIni,
  sewageOf,
  staff,
  workersWaterPerDay,
  type Building,
  type GameData,
} from "../src/core";
import { staffText, toViewModel } from "../src/ui/viewModel";
import { buildingLabels } from "../src/ui/names";

const fixture = (name: string, id: string): Building => {
  const b = buildBuilding(parseIni(decodeIni(new Uint8Array(readFileSync(`test/fixtures/nuclear/${name}.ini`)))), {
    kind: "vanilla",
    path: `media_soviet/buildings_types/${name}.ini`,
  });
  expect(b.id).toBe(id);
  return b;
};

const processing = fixture("uranium_processing", "vanilla:uranium_processing");
const fuel = fixture("nuclear_fuel_plant", "vanilla:nuclear_fuel_plant");

const data: GameData = {
  schemaVersion: 1,
  generatedAt: "2026-12-06",
  resources: {
    yellowcake: { id: "yellowcake", names: { ru: "Оксид урана", en: "Yellowcake" }, unit: "t" },
    uranium: { id: "uranium", names: {}, unit: "t" },
  },
  buildings: { [processing.id]: { ...processing, names: { ru: "Завод очистки урановой руды", en: "Uranium processing plant" } } },
};

describe("$PROFESORS_NEEDED: чтение", () => {
  it("buildBuilding читает professors (реальные числа ini)", () => {
    expect(processing.workers).toBe(60);
    expect(processing.professors).toBe(15);
    expect(fuel.workers).toBe(50);
    expect(fuel.professors).toBe(70);
    expect(processing.raw?.PROFESORS_NEEDED).toBeUndefined();
  });
  it("нет токена — нет поля, люди = workers", () => {
    const b = buildBuilding(parseIni("$TYPE_FACTORY\n$WORKERS_NEEDED 10\n$PRODUCTION steel 1"), { kind: "vanilla", path: "x.ini" });
    expect("professors" in b).toBe(false);
    expect(staff(b)).toBe(10);
  });
});

describe("$PROFESORS_NEEDED: одно здание", () => {
  it("люди = workers + professors, множитель выпуска — только workers", () => {
    expect(staff(processing)).toBe(75);
    expect(outputWorkers(processing)).toBe(60);
    const f = buildingFlows(processing, { year: 1960, quality: 1 });
    expect(f.outputs.get("yellowcake")).toBeCloseTo(0.0285 * 60, 9);
    expect(f.inputs.get("uranium")).toBeCloseTo(0.6 * 60, 9);
  });
  it("вода работникам, сточные воды и базовая мощность — от всех людей", () => {
    expect(workersWaterPerDay(processing)).toBeCloseTo(75 * 0.02, 9);
    expect(sewageOf(processing, 1, 0).perDay).toBeCloseTo(1.5, 9);
    const p = buildingPower(processing);
    expect(p.baseMW).toBeCloseTo(75 * 0.0005, 9);
    // Пик по карточке игры 0.637 МВт = 0.6 + 75 × 0.0005 (без professors было бы 0.63).
    expect(p.maxMW).toBeCloseTo(0.6375, 9);
    expect(buildingPower(fuel).maxMW).toBeCloseTo(0.7 + 120 * 0.0005, 9);
  });
});

describe("$PROFESORS_NEEDED: цепочка", () => {
  const out = 0.0285 * 60;
  const r = calculateChain(data, { targets: [{ resource: "yellowcake", perDay: 2 * out }], year: 1960, quality: 1, recipe: {}, imports: [] });

  it("число зданий — по выпуску от workers; люди, вода, стоки, мощность — от workers + professors", () => {
    const row = r.buildings["vanilla:uranium_processing"]!;
    expect(row.count).toBe(2);
    expect(row.workers).toBe(150);
    expect(row.professors).toBe(30);
    expect(row.waterPerDay).toBeCloseTo(3, 9);
    expect(row.sewagePerDay).toBeCloseTo(3, 9);
    expect(row.maxMW).toBeCloseTo(2 * 0.6375, 9);
    expect(r.totals.workers).toBe(150);
    expect(r.totals.professors).toBe(30);
    expect(r.imports).toEqual([{ resource: "uranium", perDay: expect.closeTo(72, 9), reason: "noProducer" }]);
  });

  it("показ: «120 + 30» в строке, «Итого» — сумма и «из них с высшим образованием»", () => {
    const vm = toViewModel(r, data, "ru");
    const row = vm.buildings[0]!;
    expect(row.workers).toBe("120");
    expect(row.professors).toEqual({ text: "+ 30", title: "120 + 30 с высшим образованием" });
    expect(vm.total.workers).toBe("150");
    expect(vm.total.professors).toEqual({ text: "в т. ч. 30", title: "из них с высшим образованием 30" });
    const en = toViewModel(r, data, "en");
    expect(en.buildings[0]!.professors!.title).toBe("120 + 30 university-educated");
  });

  it("без людей с высшим образованием «из них» нет", () => {
    const plain: GameData = { ...data, buildings: { [processing.id]: { ...data.buildings[processing.id]!, professors: undefined } } };
    const vm = toViewModel(calculateChain(plain, { targets: [{ resource: "yellowcake", perDay: out }], year: 1960, quality: 1, recipe: {}, imports: [] }), plain, "ru");
    expect(vm.total.professors).toBeUndefined();
    expect(vm.buildings[0]!.professors).toBeUndefined();
  });

  it("карточка и списки: «60 + 15 с высшим образованием»; различитель « · N раб.» — полный штат", () => {
    expect(staffText(processing, "ru")).toBe("60 + 15 с высшим образованием");
    expect(staffText(processing, "en")).toBe("60 + 15 university-educated");
    const twin = { ...processing, id: "vanilla:twin", names: { ru: "Завод" } };
    const labels = buildingLabels({ buildings: { a: { ...twin, id: "a" }, b: { ...twin, id: "b", workers: 10, professors: undefined } } }, "ru");
    expect(labels.a!.name).toBe("Завод · 75 раб., в т. ч. 15 с высшим образованием");
    expect(labels.b!.name).toBe("Завод · 10 раб.");
  });
});
