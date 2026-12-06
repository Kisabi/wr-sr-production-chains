// Автовыбор производителя «меньше всего рабочих» (ChainInput.producerMode = "minWorkers").
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculateChain, rankCandidates, type Building, type ChainInput, type GameData } from "../src/core";
import { chainRecipe, pruneOverrides, setOverride } from "../src/ui/targets";
import { setProducerMode, setRecipe, emptySettings, producerChoices, AUTO_PRODUCER } from "../src/ui/settings";
import { autoReason, toViewModel } from "../src/ui/viewModel";

const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;
const BIG = "vanilla:gravel_processing"; // 82.5 т, 15 рабочих
const SMALL = "vanilla:gravel_processing_small"; // 27.5 т, 5 рабочих

function run(resource: string, perDay: number, extra: Partial<ChainInput> = {}, g: GameData = data) {
  return calculateChain(g, { targets: [{ resource, perDay }], year: 1960, quality: 1, recipe: {}, imports: [], producerMode: "minWorkers", ...extra });
}

describe("автовыбор на реальных данных", () => {
  it("гравий 13.9 т для глинозёма → малый завод (5 рабочих против 15)", () => {
    const ranked = rankCandidates(data, "gravel", 13.9, (b) => (b.id === BIG ? 82.5 : b.id === SMALL ? 27.5 : 0));
    expect(ranked.map((c) => [c.buildingId, c.buildings, c.workers])).toEqual([[SMALL, 1, 5], [BIG, 1, 15]]);

    // Глинозём: гравий нужен химзаводу; спрос на гравий зависит от числа заводов, развилка та же.
    const r = run("alumina", 33.3, { recipe: { chemicals: "dlc3:chemical_plant" } });
    expect(r.nodes.gravel!.producerId).toBe(SMALL);
    expect(r.autoProducers.gravel!.candidates[0]).toMatchObject({ buildingId: SMALL, workers: 5 });
    expect(r.autoProducers.gravel!.candidates[1]).toMatchObject({ buildingId: BIG, workers: 15 });
    const g = run("gravel", 13.9);
    expect(g.nodes.gravel).toMatchObject({ producerId: SMALL, built: 1 });
    expect(g.totals.workers).toBeLessThan(calculateChain(data, { targets: [{ resource: "gravel", perDay: 13.9 }], year: 1960, quality: 1, recipe: {}, imports: [] }).totals.workers);
  });

  it("большой спрос: при равенстве рабочих — меньше зданий (82.5 т: 1 большой против 3 малых)", () => {
    const r = run("gravel", 82.5);
    expect(r.nodes.gravel).toMatchObject({ producerId: BIG, built: 1 });
    expect(r.autoProducers.gravel!.candidates.slice(0, 2).map((c) => [c.buildingId, c.workers, c.buildings])).toEqual([[BIG, 15, 1], [SMALL, 15, 3]]);
  });

  it("ручной выбор (настройки или строка таблицы) автовыбор не трогает", () => {
    const r = run("gravel", 13.9, { recipe: { gravel: BIG } });
    expect(r.nodes.gravel!.producerId).toBe(BIG);
    expect(r.autoProducers.gravel).toBeUndefined();
  });

  it("«фиксированный» (нет поля) — как раньше", () => {
    const r = run("gravel", 13.9, { producerMode: undefined });
    expect(r.nodes.gravel!.producerId).toBe(BIG);
    expect(r.autoProducers).toEqual({});
  });

  it("переработка отходов в кандидаты не попадает", () => {
    const ids = rankCandidates(data, "gravel", 13.9, () => 10).map((c) => c.buildingId);
    expect(ids).not.toContain("vanilla:waste_gravelrecycling");
    expect(ids).not.toContain("dlc3:waste_gravel");
  });
});

// Синтетика: X делают два завода; входы у них разные, сравниваются только рабочие самого здания.
function building(id: string, workers: number, out: Record<string, number>, inp: Record<string, number> = {}): Building {
  return {
    id, source: { kind: id.startsWith("vanilla") ? "vanilla" : "workshop", path: id }, kind: "factory", typeToken: "TYPE_FACTORY", obsolete: false, names: {}, workers,
    production: Object.entries(out).map(([resource, v]) => ({ resource, perWorkerDay: v / workers })),
    consumption: Object.entries(inp).map(([resource, v]) => ({ resource, perWorkerDay: v / workers })),
    electricity: { processMW: 1, workerFactors: { living: 1 }, totalAccuracy: "exact" },
  };
}
const G: GameData = {
  schemaVersion: 1, generatedAt: "2026-01-01", resources: {},
  buildings: {
    // Цель T ест X; X: «a» 10 рабочих, 10 т, вход Y (Y делают 100 рабочих); «b» 20 рабочих, 10 т, без входов.
    "vanilla:t": building("vanilla:t", 10, { T: 1 }, { X: 5 }),
    "vanilla:a": building("vanilla:a", 10, { X: 10 }, { Y: 1 }),
    "vanilla:b": building("vanilla:b", 20, { X: 10 }),
    "vanilla:y": building("vanilla:y", 100, { Y: 1 }),
    "mod:a2": building("mod:a2", 10, { X: 10 }, { Y: 1 }),
  },
};

describe("поверхностный водозабор (S-29)", () => {
  const SURFACE = "vanilla:water_to_water"; // 0 рабочих, 150 м³, нужен водоём
  const WELL70 = "vanilla:water_well_small"; // 0 рабочих, 70 м³

  it("в автовыборе его нет: выигрывает скважина на 70 м³", () => {
    const ranked = rankCandidates(data, "water", 100, (b) => b.production[0]!.perWorkerDay);
    expect(ranked.map((c) => c.buildingId)).not.toContain(SURFACE);
    expect(ranked[0]).toMatchObject({ buildingId: WELL70, workers: 0, buildings: 2 });
    expect(run("water", 100).nodes.water!.producerId).toBe(WELL70);
  });

  it("явный выбор пользователя работает", () => {
    expect(run("water", 100, { recipe: { water: SURFACE } }).nodes.water).toMatchObject({ producerId: SURFACE, built: 1 });
  });
});

describe("автовыбор: правила", () => {
  it("выбор локальный: входы кандидатов не сравниваются", () => {
    const r = run("T", 1, {}, G);
    expect(r.nodes.X!.producerId).toBe("vanilla:a");
    expect(r.nodes.Y).toBeDefined();
    // Вся цепочка тяжелее, чем с «b», — это известное ограничение.
    expect(r.totals.workers).toBeGreaterThan(run("T", 1, { recipe: { X: "vanilla:b" } }, G).totals.workers);
  });

  it("равенство рабочих, зданий и машин → vanilla, затем id", () => {
    // Здание мода — только с настройкой «Здания модов в автовыборе» (modsInAuto); по умолчанию его среди кандидатов нет.
    expect(run("T", 1, {}, G).autoProducers.X!.candidates.map((c) => c.buildingId)).toEqual(["vanilla:a", "vanilla:b"]);
    expect(run("T", 1, { modsInAuto: true }, G).autoProducers.X!.candidates.map((c) => c.buildingId)).toEqual(["vanilla:a", "mod:a2", "vanilla:b"]);
  });

  it("спрос берётся после выбора выше по цепочке", () => {
    // T делают два завода: «t» ест 5 X, «t2» (меньше рабочих) — 25 X. Спрос X — от выбранного t2: 25 т → 3 здания.
    const g: GameData = { ...G, buildings: { ...G.buildings, "vanilla:t2": building("vanilla:t2", 5, { T: 1 }, { X: 25 }) } };
    const r = run("T", 1, {}, g);
    expect(r.nodes.T!.producerId).toBe("vanilla:t2");
    expect(r.autoProducers.X!.demand).toBe(25);
    expect(r.nodes.X).toMatchObject({ demand: 25, built: 3 });
  });
});

describe("автовыбор в интерфейсе", () => {
  const opts = { year: 1960, quality: 1 };

  it("подсказка «авто»: рабочие против следующего кандидата", () => {
    const r = run("gravel", 13.9);
    expect(autoReason(r.autoProducers.gravel!, data, "ru")).toMatch(/работников 5 против 15/);
    const row = toViewModel(r, data, "ru").buildings.find((b) => b.id === SMALL)!;
    expect(row.auto).toMatch(/13,90/);
    const pinned = toViewModel(run("gravel", 13.9, { recipe: { gravel: BIG } }), data, "ru", { overrides: { gravel: BIG } });
    expect(pinned.buildings.find((b) => b.id === BIG)!.auto).toBeUndefined();
  });

  it("строка таблицы: в режиме «меньше всего рабочих» выбор закрепляется, даже совпав с фиксированным умолчанием", () => {
    expect(setOverride(data, {}, "gravel", BIG, {}, opts, "minWorkers")).toEqual({ gravel: BIG });
    expect(setOverride(data, {}, "gravel", BIG, {}, opts, "fixed")).toEqual({});
    expect(pruneOverrides(data, { gravel: BIG }, {}, opts, "minWorkers")).toEqual({ gravel: BIG });
    // Совпадает с записью в настройках → не нужна.
    expect(setOverride(data, {}, "gravel", SMALL, { gravel: SMALL }, opts, "minWorkers")).toEqual({});
  });

  it("цель «N зданий» закреплена за фиксированным умолчанием", () => {
    expect(chainRecipe(data, {}, {}, [{ resource: "gravel", targetMode: "buildings" }], opts, "minWorkers")).toEqual({ gravel: BIG });
    expect(chainRecipe(data, {}, {}, [{ resource: "gravel", targetMode: "perDay" }], opts, "minWorkers")).toEqual({});
    expect(chainRecipe(data, {}, {}, [{ resource: "gravel", targetMode: "buildings" }], opts, "fixed")).toEqual({});
    expect(chainRecipe(data, {}, { gravel: SMALL }, [{ resource: "gravel", targetMode: "buildings" }], opts, "minWorkers")).toEqual({ gravel: SMALL });
  });

  it("настройки: «Авто» в карточках, выбор здания закрепляет, «Авто» снимает", () => {
    const s = emptySettings();
    expect(s.producerMode).toBe("minWorkers");
    const gravel = producerChoices(data, s, opts, "ru").find((c) => c.resource === "gravel")!;
    expect(gravel).toMatchObject({ auto: true, selected: AUTO_PRODUCER });
    expect(gravel.options.some((o) => o.isDefault)).toBe(false);
    const pinned = setRecipe(data, s, "gravel", BIG, opts);
    expect(pinned.recipe).toEqual({ gravel: BIG });
    expect(setRecipe(data, pinned, "gravel", AUTO_PRODUCER, opts).recipe).toEqual({});
    // В «фиксированный»: запись, совпавшая с умолчанием, удаляется, остальные остаются.
    const both = setRecipe(data, pinned, "chemicals", "dlc3:chemical_plant", opts);
    expect(setProducerMode(data, both, "fixed", opts)).toMatchObject({ producerMode: "fixed", recipe: { chemicals: "dlc3:chemical_plant" } });
  });
});
