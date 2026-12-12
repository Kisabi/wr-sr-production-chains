// Цель «покрывает нужды цепочки» (2.2.0, итерация 2): спрос узла = max(цель, внутренний спрос), а не их сумма.
import { describe, expect, it } from "vitest";
import { calculateChain, mergeTargets, type Building, type ChainInput, type ChainTarget, type GameData } from "../src/core";

function building(id: string, kind: Building["kind"], out: Record<string, number>, inp: Record<string, number> = {}): Building {
  return {
    id,
    source: { kind: "vanilla", path: id },
    kind,
    typeToken: kind === "mine" ? "TYPE_MINE_TEST" : "TYPE_FACTORY",
    obsolete: false,
    names: {},
    workers: 10,
    production: Object.entries(out).map(([resource, v]) => ({ resource, perWorkerDay: v / 10 })),
    consumption: Object.entries(inp).map(([resource, v]) => ({ resource, perWorkerDay: v / 10 })),
    electricity: { processMW: 1, workerFactors: { living: 1 }, totalAccuracy: "exact" },
  };
}

// A (1 т, ест 1.5 B) ← B (1 т, ест 2.5 C) ← C (шахта 2 т).
const LINEAR: GameData = {
  schemaVersion: 1,
  generatedAt: "2026-01-01",
  resources: {},
  buildings: {
    "vanilla:a": building("vanilla:a", "factory", { A: 1 }, { B: 1.5 }),
    "vanilla:b": building("vanilla:b", "factory", { B: 1 }, { C: 2.5 }),
    "vanilla:c": building("vanilla:c", "mine", { C: 2 }),
  },
};

const run = (targets: ChainTarget[], extra: Partial<ChainInput> = {}) =>
  calculateChain(LINEAR, { targets, year: 2053, quality: 1, recipe: {}, imports: [], ...extra });

describe("цель покрывает нужды цепочки", () => {
  // Цель A 2.5 → 3 завода A едят 4.5 B (внутренний спрос на B).
  const A = { resource: "A", perDay: 2.5 };

  it("выкл. (по умолчанию): цель + внутренний спрос; вкл.: max — грузовики берут из цели", () => {
    const off = run([A, { resource: "B", perDay: 5 }]);
    expect(off.nodes.B).toMatchObject({ demand: 9.5, built: 10 });
    const on = run([A, { resource: "B", perDay: 5, coversChain: true }]);
    expect(on.nodes.B).toMatchObject({ demand: 5, existing: 0, built: 5 });
    expect(on.targets[1]).toMatchObject({ resource: "B", perDay: 5, coversChain: true });
    expect(on.targets[1]!.chainNeed).toBeCloseTo(4.5, 10);
    // Остаток цели (0.5) — на вывоз, а не излишек: излишка нет.
    expect(on.surplus.find((s) => s.resource === "B")).toBeUndefined();
    // Без флажка поле не появляется.
    expect(off.targets[1]).toEqual({ resource: "B", perDay: 5, producerId: "vanilla:b", outPerBuilding: 1 });
  });

  it("внутренний спрос больше цели: строится по внутреннему, цель не складывается", () => {
    const on = run([A, { resource: "B", perDay: 2, coversChain: true }]);
    expect(on.nodes.B).toMatchObject({ demand: 4.5, built: 5 });
    expect(on.targets[1]!.chainNeed).toBeCloseTo(4.5, 10);
    expect(on.targets[1]!.chainNeed!).toBeGreaterThan(on.targets[1]!.perDay);
    // Выкл.: 6.5 → 7 зданий.
    expect(run([A, { resource: "B", perDay: 2 }]).nodes.B).toMatchObject({ demand: 6.5, built: 7 });
  });

  it("только цель (нет внутреннего спроса): флажок ничего не меняет", () => {
    const on = run([{ resource: "B", perDay: 3, coversChain: true }]);
    const off = run([{ resource: "B", perDay: 3 }]);
    expect(on.nodes).toEqual(off.nodes);
    expect(on.targets[0]!.chainNeed).toBe(0);
  });

  it("«Уже есть»: покрывает только внутренний спрос, итог = max(цель, внутренний − have)", () => {
    // Внутренний 4.5, запас 3 → have 3 (≤ внутреннего).
    const big = run([A, { resource: "B", perDay: 5, coversChain: true }], { existing: { B: 3 } });
    expect(big.nodes.B).toMatchObject({ existing: 3, demand: 8, built: 5 });
    expect(big.existing).toEqual([{ resource: "B", available: 3, used: 3 }]);
    // Цель 1 < внутренний − have = 1.5 → строится 1.5 (⌈⌉ = 2).
    const small = run([A, { resource: "B", perDay: 1, coversChain: true }], { existing: { B: 3 } });
    expect(small.nodes.B).toMatchObject({ existing: 3, built: 2 });
    expect(small.nodes.B!.demand - small.nodes.B!.existing).toBeCloseTo(1.5, 10);
    // Запас больше внутреннего спроса: have = внутренний (4.5), цель строится целиком.
    const huge = run([A, { resource: "B", perDay: 5, coversChain: true }], { existing: { B: 100 } });
    expect(huge.nodes.B).toMatchObject({ existing: 4.5, built: 5 });
    expect(huge.targets[1]!.chainNeed).toBeCloseTo(0, 10);
  });

  it("дерево: доли сходятся с узлом (сумма по веткам = спрос входа)", () => {
    for (const perDay of [5, 2]) {
      const r = run([A, { resource: "B", perDay, coversChain: true }]);
      const viaA = r.trees[0]!.inputs[0]!.inputs[0]!.perDay;
      const goal = r.trees[1]!.inputs[0]!.perDay;
      expect(viaA + goal).toBeCloseTo(r.nodes.C!.demand, 9);
    }
    const withHave = run([A, { resource: "B", perDay: 5, coversChain: true }], { existing: { B: 3 } });
    expect(withHave.trees[0]!.inputs[0]!.inputs[0]!.perDay + withHave.trees[1]!.inputs[0]!.perDay).toBeCloseTo(withHave.nodes.C!.demand, 9);
  });

  it("цели одного ресурса складываются, флажок — если он у любой", () => {
    expect(mergeTargets([{ resource: "B", perDay: 1 }, { resource: "B", perDay: 2, coversChain: true }])).toEqual([{ resource: "B", perDay: 3, coversChain: true }]);
    expect(mergeTargets([{ resource: "B", perDay: 1 }])).toEqual([{ resource: "B", perDay: 1 }]);
  });
});

// S-88 (Q11): две цели с «Покрывает нужды цепочки» лежат в ветках друг друга — порядок обхода целей влияет на результат.
describe("взаимозависимые цели «покрывает нужды» — предупреждение", () => {
  // X (1 т, ест 0.5 Y и 1 C) и Y (1 т, ест 0.5 X и 1 C); C — шахта.
  const LOOP: GameData = {
    ...LINEAR,
    buildings: {
      "vanilla:x": building("vanilla:x", "factory", { X: 1 }, { Y: 0.5, C: 1 }),
      "vanilla:y": building("vanilla:y", "factory", { Y: 1 }, { X: 0.5, C: 1 }),
      "vanilla:c": building("vanilla:c", "mine", { C: 2 }),
    },
  };
  const calc = (targets: ChainTarget[], data: GameData = LOOP) => calculateChain(data, { targets, year: 2053, quality: 1, recipe: {}, imports: [] });
  const cc = (r: ReturnType<typeof calc>) => r.warnings.filter((w) => w.code === "coversCycle");

  it("обе цели с флажком: одно предупреждение с парой ресурсов", () => {
    const r = calc([{ resource: "X", perDay: 5, coversChain: true }, { resource: "Y", perDay: 5, coversChain: true }]);
    expect(cc(r)).toMatchObject([{ code: "coversCycle", resource: "X", other: "Y" }]);
    expect(r.nodes.X!.warnings).toContain("coversCycle");
  });
  it("порядок целей действительно меняет результат — поэтому предупреждение нужно", () => {
    const xy = calc([{ resource: "X", perDay: 5, coversChain: true }, { resource: "Y", perDay: 5, coversChain: true }]);
    const yx = calc([{ resource: "Y", perDay: 5, coversChain: true }, { resource: "X", perDay: 5, coversChain: true }]);
    expect(cc(yx)).toMatchObject([{ resource: "Y", other: "X" }]);
    // Цикл рвётся у второй цели порядка: ввозится X при порядке X, Y и Y при порядке Y, X.
    expect(xy.imports).toEqual([{ resource: "X", reason: "cycle", perDay: 2.5 }]);
    expect(yx.imports).toEqual([{ resource: "Y", reason: "cycle", perDay: 2.5 }]);
  });
  it("флажок только у одной цели, независимые цели и цепочка без цикла — предупреждения нет", () => {
    expect(cc(calc([{ resource: "X", perDay: 5, coversChain: true }, { resource: "Y", perDay: 5 }]))).toEqual([]);
    expect(cc(calc([{ resource: "A", perDay: 2, coversChain: true }, { resource: "B", perDay: 5, coversChain: true }], LINEAR))).toEqual([]);
  });
});
