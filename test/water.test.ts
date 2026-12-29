// Вода — два ресурса: техническая вода (water) и очищенная (drinking_water), стоки (sewage).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildBuilding,
  buildingFlows,
  buildingPower,
  calculateChain,
  DRINKING_WATER,
  parseIni,
  producersOf,
  sewageOf,
  sewagePollution,
  treatmentCapacity,
  type Building,
  type ChainInput,
  type GameData,
} from "../src/core";
import { parseSettings, settingsChanged, waterOptions } from "../src/ui/settings";
import { toViewModel } from "../src/ui/viewModel";

const realData = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;

type Spec = {
  kind?: Building["kind"];
  typeToken?: string;
  workers: number;
  out: Record<string, number>; // на рабочего в день
  in?: Record<string, number>;
  water?: Building["water"];
};

function building(id: string, s: Spec): Building {
  return {
    id,
    source: { kind: "vanilla", path: id },
    kind: s.kind ?? "factory",
    typeToken: s.typeToken ?? (s.kind === "mine" ? "TYPE_MINE_WATER" : s.kind === "waterTreatment" ? "TYPE_WATER_TREATMENT" : "TYPE_FACTORY"),
    obsolete: false,
    names: {},
    workers: s.workers,
    production: Object.entries(s.out).map(([resource, perWorkerDay]) => ({ resource, perWorkerDay })),
    consumption: Object.entries(s.in ?? {}).map(([resource, perWorkerDay]) => ({ resource, perWorkerDay })),
    electricity: { processMW: 0, workerFactors: { living: 1 }, totalAccuracy: "exact" },
    ...(s.water ? { water: s.water } : {}),
  };
}

function game(specs: Record<string, Spec>): GameData {
  const buildings: Record<string, Building> = {};
  for (const [id, s] of Object.entries(specs)) buildings[id] = building(id, s);
  return { schemaVersion: 1, generatedAt: "2026-01-01", resources: {}, buildings };
}

const run = (data: GameData, resource: string, perDay: number, extra: Partial<ChainInput> = {}) =>
  calculateChain(data, { targets: [{ resource, perDay }], year: 1960, quality: 1, recipe: {}, imports: [], ...extra });

// A: 100 раб. × 0,1 воды (требование 0,95); скважина 10 раб. × 100 м³; станция 10 раб. × 1 м³ очистки + 0,01 химии.
const BASE: Record<string, Spec> = {
  "vanilla:a": { workers: 100, out: { A: 0.01 }, in: { water: 0.1 }, water: { requiredQuality: 0.95 } },
  "vanilla:well": { kind: "mine", workers: 10, out: { water: 100 } },
  "vanilla:wt": { kind: "waterTreatment", workers: 10, out: { water: 1 }, in: { usagewater: 0.1, chemicals: 0.01 }, water: { outMaxQuality: 0.99 } },
};

describe("buildBuilding: водные токены", () => {
  it("требование качества, выход очистной, стоки, без воды", () => {
    const b = buildBuilding(
      parseIni(
        "$TYPE_FACTORY\n$CONSUMPTION_WATER_REQUIRED_QUALITY 0.97\n$WATER_NOT_PRODUCE_SEWAGE_FROM_PRODUCTION\n$WATERSEWAGE_DISABLE\n$PRODUCTION food 1\nend",
      ),
      { kind: "vanilla", path: "x.ini" },
    );
    expect(b.water).toEqual({ requiredQuality: 0.97, noSewageFromProduction: true, disabled: true });
    expect(b.raw).toBeUndefined();
  });

  it("$TYPE_WATER_TREATMENT → kind waterTreatment, $OUTWATER_MAX_QUALITY", () => {
    const b = buildBuilding(parseIni("$TYPE_WATER_TREATMENT\n$WORKERS_NEEDED 10\n$PRODUCTION water 30\n$OUTWATER_MAX_QUALITY 0.99\nend"), {
      kind: "vanilla",
      path: "wt.ini",
    });
    expect(b.kind).toBe("waterTreatment");
    expect(b.water).toEqual({ outMaxQuality: 0.99 });
  });

  it("без водных токенов поля water нет", () => {
    expect(buildBuilding(parseIni("$TYPE_FACTORY\n$PRODUCTION food 1\nend"), { kind: "vanilla", path: "y.ini" }).water).toBeUndefined();
  });
});

describe("водоочистная в потоках", () => {
  it("выпуск drinking_water = объём очистки; на входе столько же воды и химия, usagewater не учитывается", () => {
    const f = buildingFlows(building("vanilla:wt", BASE["vanilla:wt"]!), { year: 1960, quality: 0.5 });
    expect([...f.outputs]).toEqual([[DRINKING_WATER, 10]]);
    expect([...f.inputs].map(([r, v]) => [r, +v.toFixed(9)])).toEqual([
      ["water", 10],
      ["chemicals", 0.1],
    ]);
  });

  it("производитель drinking_water — только водоочистная; воды она не производит", () => {
    const data = game(BASE);
    expect(producersOf(data, DRINKING_WATER).map((b) => b.id)).toEqual(["vanilla:wt"]);
    expect(producersOf(data, "water").map((b) => b.id)).toEqual(["vanilla:well"]);
  });

  it("реальные данные: большая станция 10 × 30 = 300 м³, химия 0,47 т", () => {
    const f = buildingFlows(realData.buildings["vanilla:water_treatment_big"]!, { year: 1960, quality: 1 });
    expect(f.outputs.get(DRINKING_WATER)).toBeCloseTo(300, 9);
    expect(f.inputs.get("water")).toBeCloseTo(300, 9);
    expect(f.inputs.get("chemicals")).toBeCloseTo(0.47, 9);
    expect(f.inputs.has("usagewater")).toBe(false);
  });
});

describe("очистка выключена (как раньше)", () => {
  it("без input.water: ни очищенной воды, ни предупреждений о качестве", () => {
    const r = run(game(BASE), "A", 1);
    expect(r.nodes[DRINKING_WATER]).toBeUndefined();
    expect(r.drinkingWater).toBeNull();
    expect(r.warnings).toEqual([]);
    expect(r.nodes.water!.demand).toBeCloseTo(10, 9);
  });

  it("treat false, скважины 90 % < 95 %: предупреждение lowWaterQuality, вода идёт напрямую", () => {
    const r = run(game(BASE), "A", 1, { water: { treat: false, quality: 0.9 } });
    expect(r.nodes[DRINKING_WATER]).toBeUndefined();
    expect(r.warnings).toEqual([
      expect.objectContaining({ code: "lowWaterQuality", resource: "water", buildingId: "vanilla:a", requiredQuality: 0.95, wellQuality: 0.9 }),
    ]);
    expect(r.totals.waterPerDay).toBeCloseTo(2.2, 9); // 100 + 10 рабочих × 0,02
  });

  it("качество скважин не ниже требования — предупреждения нет", () => {
    expect(run(game(BASE), "A", 1, { water: { treat: false, quality: 0.95 } }).warnings).toEqual([]);
  });
});

describe("очистка включена", () => {
  it("техническая вода с требованием выше скважин идёт через станцию", () => {
    const r = run(game(BASE), "A", 1, { water: { treat: true, quality: 0.9 } });
    expect(r.nodes.A!.inputs.map((e) => e.resource)).toEqual([DRINKING_WATER]);
    expect(r.drinkingWater!.technicalPerDay).toBeCloseTo(10, 9);
    expect(r.warnings).toEqual([]);
  });

  it("при качестве не ниже требования техническая вода идёт напрямую", () => {
    const r = run(game(BASE), "A", 1, { water: { treat: true, quality: 0.95 } });
    expect(r.nodes.A!.inputs.map((e) => e.resource)).toEqual(["water"]);
    expect(r.drinkingWater!.technicalPerDay).toBe(0);
  });

  it("итерация: скважины пьют воду, число станций растёт до стабильного; рабочие станций пьют свою", () => {
    // A 495 раб. без технической воды: 9,9 м³ рабочим. Шаг 2: 1 станция и скважина (+0,2) → 10,1 > 10 (F = 10);
    // шаг 3: 2 станции, их вода (0,4) в спрос не идёт → без изменений.
    const data = game({ ...BASE, "vanilla:a": { workers: 495, out: { A: 0.01 } } });
    const r = run(data, "A", 1, { water: { treat: true, quality: 0.9 } });
    expect(r.drinkingWater).toMatchObject({ iterations: 3, technicalPerDay: 0 });
    expect(r.drinkingWater!.workersPerDay).toBeCloseTo(10.1, 9);
    expect(r.nodes[DRINKING_WATER]).toMatchObject({ built: 2, producerId: "vanilla:wt" });
    expect(r.nodes[DRINKING_WATER]!.demand).toBeCloseTo(10.1, 9);
    expect(r.totals.waterPerDay).toBeCloseTo(10.5, 9);
    expect(r.warnings).toEqual([]);
  });

  it("нет водоочистной: очищенная вода ввозится", () => {
    const { "vanilla:wt": _, ...noWt } = BASE;
    const r = run(game(noWt), "A", 1, { water: { treat: true, quality: 0.9 } });
    // Скважина не нужна (вся вода — очищенная), поэтому вода рабочим только у A: 10 + 2.
    expect(r.imports.find((i) => i.resource === DRINKING_WATER)?.perDay).toBeCloseTo(10 + 2, 9);
  });
});

describe("стоки (оценка)", () => {
  it("вода рабочим + техническая вода; станция свой вход в стоки не отдаёт", () => {
    const r = run(game(BASE), "A", 1, { water: { treat: true, quality: 0.9 } });
    // A: 2 рабочим + 10 технической; станция: 2 × 0,2 рабочим; скважина 0,2.
    expect(r.buildings["vanilla:a"]!.sewagePerDay).toBeCloseTo(12, 9);
    expect(r.buildings["vanilla:wt"]!.sewagePerDay).toBeCloseTo(0.4, 9);
    expect(r.totals.sewagePerDay).toBeCloseTo(12.6, 9);
  });

  it("$WATER_NOT_PRODUCE_SEWAGE_FROM_PRODUCTION: техническая вода в стоки не идёт", () => {
    const data = game({ ...BASE, "vanilla:a": { ...BASE["vanilla:a"]!, water: { noSewageFromProduction: true } } });
    expect(run(data, "A", 1).buildings["vanilla:a"]!.sewagePerDay).toBeCloseTo(2, 9);
  });

  it("$WATERSEWAGE_DISABLE: ни воды рабочим, ни стоков", () => {
    const b = building("vanilla:q", { kind: "mine", typeToken: "TYPE_MINE_GRAVEL", workers: 100, out: { gravel: 1 }, water: { disabled: true } });
    expect(buildingPower(b).waterPerDay).toBe(0);
    expect(run(game({ "vanilla:q": { kind: "mine", typeToken: "TYPE_MINE_GRAVEL", workers: 100, out: { gravel: 1 }, water: { disabled: true } } }), "gravel", 1).totals)
      .toMatchObject({ waterPerDay: 0, sewagePerDay: 0 });
  });
});

describe("реальные данные: пищевой завод 50 т, 1960", () => {
  const base = { targets: [{ resource: "food", perDay: 50 }], year: 1960, quality: 1, recipe: {}, imports: [] };

  it("очистка: 3 завода × 170 × 0,05 = 25,5 м³ на доочистку, одна большая станция", () => {
    const r = calculateChain(realData, { ...base, water: { treat: true, quality: 0.9 } });
    expect(r.drinkingWater!.technicalPerDay).toBeCloseTo(25.5, 9);
    expect(r.buildings["vanilla:water_treatment_big"]!.count).toBe(1);
    // Рабочие станции (10 × 0,02) пьют свою воду.
    expect(r.drinkingWater!.workersPerDay).toBeCloseTo(r.totals.waterPerDay - 0.2 + (r.wastePath!.processing.workers + 20) * 0.02, 9);
    expect(r.warnings.some((w) => w.code === "lowWaterQuality")).toBe(false);
  });

  it("без очистки: предупреждение о пищевом заводе (97 % > 90 %)", () => {
    const r = calculateChain(realData, { ...base, water: { treat: false, quality: 0.9 } });
    expect(r.warnings.filter((w) => w.code === "lowWaterQuality").map((w) => w.buildingId)).toEqual(["vanilla:food_factory"]);
    expect(r.buildings["vanilla:water_treatment_big"]).toBeUndefined();
  });

  it("гравийный карьер ($WATERSEWAGE_DISABLE): вода рабочим 0", () => {
    expect(buildingPower(realData.buildings["vanilla:gravel_mine_big"]!).waterPerDay).toBe(0);
  });
});

describe("настройки воды", () => {
  it("умолчание: качество скважин 90 %; старые settings.v1 без воды", () => {
    expect(parseSettings(null).water).toEqual({ quality: 90 });
    expect(parseSettings(JSON.stringify({ machines: {}, recipe: {} })).water).toEqual({ quality: 90 });
  });

  it("каждое поле отдельно, неверное → умолчание", () => {
    // Старое «очищать воду» (treat) не мигрирует: качество читается, treat игнорируется.
    expect(parseSettings(JSON.stringify({ water: { treat: false, quality: 75 } })).water).toEqual({ quality: 75 });
    expect(parseSettings(JSON.stringify({ water: { treat: "no", quality: 140 } })).water).toEqual({ quality: 90 });
  });

  it("settingsChanged и waterOptions", () => {
    const s = parseSettings(null);
    expect(settingsChanged(s)).toBe(false);
    expect(settingsChanged({ ...s, water: { quality: 80 } })).toBe(true);
    // Станции всегда в цепочке; переключатель «Исключить потребление ресурсов очистки» — только химикаты (S-35).
    expect(waterOptions({ quality: 85 }, false)).toEqual({ treat: true, quality: 0.85, skipTreatmentConsumables: false });
    expect(waterOptions({ quality: 85 }, true)).toEqual({ treat: true, quality: 0.85, skipTreatmentConsumables: true });
  });
});

describe("вьюмодель: блок «Вода» и предупреждение", () => {
  const base = { targets: [{ resource: "food", perDay: 50 }], year: 1960, quality: 1, recipe: {}, imports: [] };

  it("очистка включена: вода рабочим, на доочистку, стоки", () => {
    const vm = toViewModel(calculateChain(realData, { ...base, water: { treat: true, quality: 0.9 } }), realData, "ru");
    expect(vm.water.items.map((i) => i.resource)).toEqual([DRINKING_WATER, DRINKING_WATER, DRINKING_WATER, "sewage"]);
    expect(vm.water.lines[1]).toBe("Вода более высокого качества для производства: 25,50 м³/сут.");
    expect(vm.water.lines[2]).toBe("Станция водоподготовки: качество воды 90 % → 99 %; одна станция очищает 300,00 м³/сут. (предел потока)");
    expect(vm.water.lines[3]).toMatch(/^Сточные воды: [\d\s,]+ м³\/сут., загрязненность стоков \d+(,\d)? %$/);
    expect(vm.total.sewagePollution).toMatch(/%$/);
    expect(vm.total.sewage).toMatch(/^\d/);
  });

  // Без очистки (treat = false) — только ядро и CLI-тесты: на сайте станции всегда в цепочке (S-35).
  it("очистка выключена (ядро): предупреждение с названием здания и процентами", () => {
    const vm = toViewModel(calculateChain(realData, { ...base, water: { treat: false, quality: 0.9 } }), realData, "ru");
    expect(vm.warnings).toContain("Пищевой завод: нужна вода качества 97 %, у скважин 90 %.");
    expect(vm.water.items.map((i) => i.resource)).toEqual(["water", "sewage"]);
  });
});

describe("водоочистная по гайду (Steam 2973142931 + замер)", () => {
  const small = realData.buildings["vanilla:water_treatment_small"]!;

  it("малая станция при максимуме: 120 м³, Pmax 13, химикаты 0,25 т; Pmax / Cmax = 52 м³/т", () => {
    const cap = treatmentCapacity(small, 0.99 - 13 / 120);
    expect(cap.maxFlow).toBeCloseTo(120, 9);
    expect(cap.maxPollution).toBeCloseTo(13, 9);
    expect(cap.maxChemicals).toBeCloseTo(0.25, 9);
    expect(cap.maxPollution / cap.maxChemicals).toBeCloseTo(52, 9);
    expect(cap.flow).toBeCloseTo(120, 9);
    expect(cap.flow * cap.chemicalsPerM3).toBeCloseTo(0.25, 9);
  });

  it("Qin 0,90: F = 120 (предел потока); Qin 0,78: F ≈ 61,9 (предел загрязнений)", () => {
    expect(treatmentCapacity(small, 0.9)).toMatchObject({ flow: 120, limitedBy: "flow" });
    const low = treatmentCapacity(small, 0.78);
    expect(low.flow).toBeCloseTo(13 / 0.21, 9);
    expect(low.flow).toBeCloseTo(61.9, 1);
    expect(low.limitedBy).toBe("pollution");
  });

  it("38,61 м³/день при Qin 0,93 → химикаты 0,04455 т/день (формула гайда)", () => {
    const chem = 38.61 * treatmentCapacity(small, 0.93).chemicalsPerM3;
    // 38,61 × 0,06 × 0,25 / 13 = 0,04455. Прежнее «0,0463» — ошибка расчёта в чате, не замер игры (S-13 закрыт).
    expect(Math.abs(chem / 0.04455 - 1)).toBeLessThan(0.01);
  });

  it("в цепочке: вход воды = D, химикаты = D × ΔQ × Cmax / Pmax, процесс по загрузке, рабочие от ⌈n⌉", () => {
    const data = game(BASE);
    data.buildings["vanilla:wt"]!.electricity.processMW = 0.1;
    const r = run(data, "A", 1, { water: { treat: true, quality: 0.9 } });
    // Спрос: 10 технической воды A + вода рабочим A (2) и скважины (0,2) = 12,2; F = min(10, 1 / 0,09) = 10.
    const dw = r.nodes[DRINKING_WATER]!;
    expect(dw.demand).toBeCloseTo(12.2, 9);
    expect(dw.n).toBeCloseTo(1.22, 9);
    expect(dw.built).toBe(2);
    expect(dw.inputs.map((e) => [e.resource, +e.perDay.toFixed(9)])).toEqual([
      ["water", 12.2],
      ["chemicals", +(12.2 * 0.09 * 0.1 / 1).toFixed(9)],
    ]);
    const wt = r.buildings["vanilla:wt"]!;
    expect(wt.workers).toBe(20);
    expect(wt.processMW).toBeCloseTo(1.22 * 0.1, 9);
    expect(wt.maxMW).toBeCloseTo(1.22 * 0.1 + 20 * 0.0005, 9);
    expect(wt.maxMWhPerDay).toBeCloseTo(wt.maxMW * 60, 9);
    // Запас мощности станции (2 × 10 − 12,2) — не излишек.
    expect(r.surplus.find((x) => x.resource === DRINKING_WATER)).toBeUndefined();
    expect(r.drinkingWater!.workersPerDay).toBeCloseTo(2.2, 9);
    expect(r.drinkingWater!.plant).toEqual({ buildingId: "vanilla:wt", wellQuality: 0.9, outQuality: 0.99, deltaQ: 0.99 - 0.9, flowPerPlant: 10, limitedBy: "flow" });
  });

  it("Qin ≥ 0,99: станций 0, предупреждение treatmentNotNeeded, вода рабочим только в м³", () => {
    for (const quality of [0.99, 1]) {
      const r = run(game(BASE), "A", 1, { water: { treat: true, quality } });
      expect(r.buildings["vanilla:wt"]).toBeUndefined();
      expect(r.nodes[DRINKING_WATER]).toBeUndefined();
      expect(r.drinkingWater).toBeNull();
      expect(r.warnings).toEqual([expect.objectContaining({ code: "treatmentNotNeeded", wellQuality: quality, outQuality: 0.99 })]);
      expect(r.nodes.A!.inputs.map((e) => e.resource)).toEqual(["water"]);
    }
    const vm = toViewModel(calculateChain(realData, { targets: [{ resource: "food", perDay: 50 }], year: 1960, quality: 1, recipe: {}, imports: [], water: { treat: true, quality: 1 } }), realData, "ru");
    expect(vm.warnings).toContain("Качество воды скважин 100 % не ниже, чем после очистки (99 %): очистка не нужна, станции водоподготовки не строятся.");
  });
});

describe("загрязнённость стоков (по гайду)", () => {
  it("смесь двух потоков даёт средневзвешенное значение", () => {
    // 100 рабочих: 2 м³ при 52 %; техническая вода 10 м³ при 78 %.
    const b = building("vanilla:c", { workers: 100, out: { C: 1 }, in: { water: 0.1 }, water: { sewagePollution: 0.78 } });
    const s = sewageOf(b, 1, 10);
    expect(s.perDay).toBeCloseTo(12, 9);
    expect(sewagePollution(s)).toBeCloseTo((2 * 0.52 + 10 * 0.78) / 12, 9);
  });

  it("в цепочке: итог — средняя по объёму всех зданий; нет токена — техническая вода в среднюю не входит", () => {
    const data = game({ ...BASE, "vanilla:a": { ...BASE["vanilla:a"]!, water: { sewagePollution: 0.78 } } });
    const r = run(data, "A", 1);
    // A: 2 м³ × 52 % + 10 × 78 %; скважина: 0,2 × 52 %.
    expect(r.totals.sewagePerDay).toBeCloseTo(12.2, 9);
    expect(r.totals.sewagePollution).toBeCloseTo((2.2 * 0.52 + 10 * 0.78) / 12.2, 9);
    const noToken = run(game(BASE), "A", 1);
    expect(noToken.totals.sewagePerDay).toBeCloseTo(12.2, 9);
    expect(noToken.totals.sewagePollution).toBeCloseTo(0.52, 9);
  });

  it("$PRODUCTION_SEWAGE_POLLUTION читается из ini; реальные данные: химзавод 0,78", () => {
    const b = buildBuilding(parseIni("$TYPE_FACTORY\n$PRODUCTION_SEWAGE_POLLUTION 0.65\n$PRODUCTION food 1\nend"), { kind: "vanilla", path: "z.ini" });
    expect(b.water).toEqual({ sewagePollution: 0.65 });
    expect(realData.buildings["vanilla:chemical_plant"]!.water?.sewagePollution).toBe(0.78);
  });
});

describe("имя sewage", () => {
  it("в data.json совпадает с scripts/config/pseudo-resources.json (ручная правка не разойдётся со сборкой)", () => {
    const cfg = JSON.parse(readFileSync(new URL("../scripts/config/pseudo-resources.json", import.meta.url), "utf8")) as Record<string, { names: Record<string, string>; unit: string }>;
    expect(realData.resources.sewage!.names).toEqual(cfg.sewage!.names);
    expect(realData.resources.sewage!.unit).toBe(cfg.sewage!.unit);
  });
});
