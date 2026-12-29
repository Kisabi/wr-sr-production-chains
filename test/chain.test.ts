import { describe, expect, it } from "vitest";
import { calculateChain, emptyChainResult, producersOf, type ChainInput } from "../src/core/chain";
import type { Building, GameData } from "../src/core/types";

// Все здания — 10 рабочих без годовых токенов: perWorkerDay × 10 = т/день на здание.
type Spec = {
  kind?: Building["kind"];
  out: Record<string, number>; // т/день на здание
  in?: Record<string, number>;
  obsolete?: boolean;
  estimate?: boolean;
};

function building(id: string, s: Spec): Building {
  const [src] = id.split(":");
  return {
    id,
    source: src === "vanilla" ? { kind: "vanilla", path: id } : src === "dlc3" ? { kind: "dlc", dlc: "dlc3", path: id } : { kind: "workshop", path: id },
    kind: s.kind ?? "factory",
    typeToken: s.kind === "mine" ? "TYPE_MINE_TEST" : "TYPE_FACTORY",
    obsolete: s.obsolete ?? false,
    names: {},
    workers: 10,
    production: Object.entries(s.out).map(([resource, v]) => ({ resource, perWorkerDay: v / 10 })),
    consumption: Object.entries(s.in ?? {}).map(([resource, v]) => ({ resource, perWorkerDay: v / 10 })),
    electricity: {
      processMW: 1,
      workerFactors: { living: 1 },
      totalAccuracy: s.estimate ? "estimate" : "exact",
      ...(s.estimate ? { loading: { loadingFactor: 1 } } : {}),
    },
  };
}

function game(specs: Record<string, Spec>): GameData {
  const buildings: Record<string, Building> = {};
  for (const [id, s] of Object.entries(specs)) buildings[id] = building(id, s);
  return { schemaVersion: 1, generatedAt: "2026-01-01", resources: {}, buildings };
}

function run(data: GameData, resource: string, perDay: number, extra: Partial<ChainInput> = {}) {
  return calculateChain(data, { targets: [{ resource, perDay }], year: 2053, quality: 1, recipe: {}, imports: [], ...extra });
}

const surplusOf = (r: ReturnType<typeof run>, res: string) => r.surplus.find((s) => s.resource === res)?.perDay;
const importOf = (r: ReturnType<typeof run>, res: string) => r.imports.find((s) => s.resource === res)?.perDay;

// A ← B ← C: A 1 т (ест 1.5 B), B 1 т (ест 2.5 C), C — шахта 2 т.
const LINEAR = game({
  "vanilla:a": { out: { A: 1 }, in: { B: 1.5 } },
  "vanilla:b": { out: { B: 1 }, in: { C: 2.5 } },
  "vanilla:c": { kind: "mine", out: { C: 2 } },
});

describe("линейная цепочка A ← B ← C", () => {
  const r = run(LINEAR, "A", 2.5);

  it("⌈n⌉ на каждом уровне", () => {
    expect(r.nodes.A).toMatchObject({ demand: 2.5, n: 2.5, built: 3, producerId: "vanilla:a" });
    expect(r.nodes.B).toMatchObject({ demand: 4.5, n: 4.5, built: 5 });
    expect(r.nodes.C!.demand).toBeCloseTo(12.5, 10);
    expect(r.nodes.C!.n).toBeCloseTo(6.25, 10);
    expect(r.nodes.C!.built).toBe(7);
  });

  it("излишки на каждом уровне", () => {
    expect(surplusOf(r, "A")).toBeCloseTo(0.5, 10);
    expect(surplusOf(r, "B")).toBeCloseTo(0.5, 10);
    expect(surplusOf(r, "C")).toBeCloseTo(1.5, 10);
  });

  it("здания и итоги", () => {
    expect(r.buildings["vanilla:a"]!.count).toBe(3);
    expect(r.buildings["vanilla:b"]!.count).toBe(5);
    expect(r.buildings["vanilla:c"]!.count).toBe(7);
    expect(r.totals.count).toBe(15);
    expect(r.totals.workers).toBe(150);
    expect(r.totals.waterPerDay).toBeCloseTo(3, 10);
    expect(r.totals.processMW).toBe(15);
    expect(r.totals.maxMW).toBeCloseTo(15 + 150 * 0.0005, 10);
    expect(r.totals.maxMWhPerDay).toBeCloseTo((15 + 150 * 0.0005) * 60, 10);
    expect(r.totals.accuracy).toBe("exact");
    expect(r.imports).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  it("дерево ссылается на узлы", () => {
    expect(r.trees[0]!.resource).toBe("A");
    expect(r.trees[0]!.perDay).toBe(2.5);
    expect(r.trees[0]!.inputs[0]!.resource).toBe("B");
    expect(r.trees[0]!.inputs[0]!.perDay).toBeCloseTo(4.5, 10);
    expect(r.trees[0]!.inputs[0]!.inputs[0]!.resource).toBe("C");
    expect(r.trees[0]!.inputs[0]!.inputs[0]!.inputs).toEqual([]);
  });

  it("результат сериализуется в JSON без потерь", () => {
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });

  it("целое n не округляется лишний раз", () => {
    const r2 = run(LINEAR, "A", 2);
    expect(r2.nodes.A!.built).toBe(2);
    expect(r2.nodes.B!.built).toBe(3);
    expect(surplusOf(r2, "A")).toBeUndefined();
  });
});

describe("агрегация спроса", () => {
  // T ест X и Y; X ест 0.3 S, Y ест 0.4 S.
  const data = game({
    "vanilla:t": { out: { T: 1 }, in: { X: 1, Y: 1 } },
    "vanilla:x": { out: { X: 1 }, in: { S: 0.3 } },
    "vanilla:y": { out: { Y: 1 }, in: { S: 0.4 } },
    "vanilla:s": { out: { S: 1 } },
  });
  const r = run(data, "T", 1);

  it("два потребителя 0.3 и 0.4 завода → построен 1 завод S, не 2", () => {
    expect(r.nodes.S!.demand).toBeCloseTo(0.7, 10);
    expect(r.nodes.S!.n).toBeCloseTo(0.7, 10);
    expect(r.nodes.S!.built).toBe(1);
    expect(r.buildings["vanilla:s"]!.count).toBe(1);
    expect(surplusOf(r, "S")).toBeCloseTo(0.3, 10);
  });

  it("в дереве S встречается в двух ветках со своими долями", () => {
    const [x, y] = r.trees[0]!.inputs;
    expect(x!.inputs[0]).toMatchObject({ resource: "S" });
    expect(x!.inputs[0]!.perDay).toBeCloseTo(0.3, 10);
    expect(y!.inputs[0]!.perDay).toBeCloseTo(0.4, 10);
  });
});

describe("побочный выход", () => {
  // Q ест 1 P и 0.5 W; завод P даёт ещё 0.5 W; у W свой завод.
  const data = game({
    "vanilla:q": { out: { Q: 1 }, in: { P: 1, W: 0.5 } },
    "vanilla:p": { out: { P: 1, W: 0.5 } },
    "vanilla:w": { out: { W: 1 } },
  });
  const r = run(data, "Q", 1);

  it("producersOf включает здание, где ресурс побочный", () => {
    expect(producersOf(data, "W").map((b) => b.id)).toEqual(["vanilla:p", "vanilla:w"]);
  });

  it("по умолчанию предпочитается здание, где ресурс — первая строка production", () => {
    expect(r.nodes.W!.producerId).toBe("vanilla:w");
    expect(run(data, "Q", 1, { recipe: { W: "vanilla:p" } }).nodes.W!.producerId).toBe("vanilla:p");
  });

  it("если первой строкой ресурс нигде не идёт — выбор среди всех", () => {
    const only = game({ "vanilla:p": { out: { P: 1, W: 0.5 } } });
    expect(run(only, "W", 1).nodes.W!.producerId).toBe("vanilla:p");
  });

  it("идёт в излишки и спрос не покрывает", () => {
    expect(r.nodes.W!.built).toBe(1);
    expect(r.buildings["vanilla:w"]!.count).toBe(1);
    // 0.5 от завода W сверх спроса + 0.5 побочного от завода P.
    expect(surplusOf(r, "W")).toBeCloseTo(1.0, 10);
    expect(surplusOf(r, "P")).toBeUndefined();
  });
});

describe("цикл", () => {
  // A ест B, B ест A.
  const data = game({
    "vanilla:a": { out: { A: 1 }, in: { B: 1 } },
    "vanilla:b": { out: { B: 1 }, in: { A: 0.5 } },
  });
  const r = run(data, "A", 1);

  it("замыкающий поток → импорт + предупреждение, без бесконечной рекурсии", () => {
    expect(r.nodes.A!.built).toBe(1);
    expect(r.nodes.B!.built).toBe(1);
    expect(importOf(r, "A")).toBeCloseTo(0.5, 10);
    expect(r.nodes.A!.importPerDay).toBeCloseTo(0.5, 10);
    expect(r.nodes.A!.demand).toBe(1); // цикловая часть в спрос не входит
    expect(r.warnings).toEqual([expect.objectContaining({ code: "cycle", resource: "A" })]);
    const back = r.trees[0]!.inputs[0]!.inputs[0]!;
    expect(back).toMatchObject({ resource: "A", cycle: true, isImport: true, inputs: [] });
  });

  it("здание, потребляющее свой же выпуск", () => {
    const self = game({ "vanilla:s": { out: { S: 1 }, in: { S: 0.2 } } });
    const rs = run(self, "S", 1);
    expect(rs.nodes.S!.built).toBe(1);
    expect(importOf(rs, "S")).toBeCloseTo(0.2, 10);
    expect(rs.warnings[0]!.code).toBe("cycle");
  });
});

describe("импорт", () => {
  it("ресурс в imports не раскрывается", () => {
    const r = run(LINEAR, "A", 2.5, { imports: ["B"] });
    expect(r.nodes.B).toMatchObject({ isImport: true, producerId: null, built: 0, demand: 4.5, importPerDay: 4.5 });
    expect(r.nodes.C).toBeUndefined();
    expect(r.imports).toEqual([{ resource: "B", perDay: 4.5, reason: "user" }]);
    expect(r.buildings["vanilla:b"]).toBeUndefined();
    expect(r.trees[0]!.inputs[0]).toMatchObject({ resource: "B", isImport: true, inputs: [] });
  });

  it("ресурс без производителя — лист-импорт без предупреждения", () => {
    const data = game({ "vanilla:a": { out: { A: 1 }, in: { ore: 2 } } });
    const r = run(data, "A", 1);
    expect(r.imports).toEqual([{ resource: "ore", perDay: 2, reason: "noProducer" }]);
    expect(r.warnings).toEqual([]);
  });

  it("производитель с нулевым выпуском — импорт с предупреждением", () => {
    const data = game({ "vanilla:a": { out: { A: 1 }, in: { Z: 1 } }, "vanilla:z": { kind: "mine", out: { Z: 1 } } });
    const r = run(data, "A", 1, { quality: 0 });
    expect(r.nodes.Z).toMatchObject({ isImport: true, producerId: null });
    expect(r.warnings).toEqual([expect.objectContaining({ code: "zeroExtraction", resource: "Z" })]);
    expect(importOf(r, "Z")).toBe(1);
  });
});

describe("несколько производителей", () => {
  const data = game({
    "dlc3:m1": { out: { M: 2 } },
    "vanilla:m0": { out: { M: 1 }, obsolete: true },
    "vanilla:m2": { out: { M: 1 } },
  });

  it("producersOf отсортирован по id, obsolete — по флагу", () => {
    expect(producersOf(data, "M").map((b) => b.id)).toEqual(["dlc3:m1", "vanilla:m2"]);
    expect(producersOf(data, "M", { includeObsolete: true }).map((b) => b.id)).toEqual(["dlc3:m1", "vanilla:m0", "vanilla:m2"]);
  });

  it("повторные проходы переиспользуют списки только в пределах расчёта и различают obsolete", () => {
    const d = game({
      "vanilla:old": { out: { M: 100 }, obsolete: true },
      "vanilla:a": { out: { M: 1 } },
      "vanilla:b": { out: { M: 10 } },
    });
    let scans = 0;
    d.buildings = new Proxy(d.buildings, {
      ownKeys(target) { scans++; return Reflect.ownKeys(target); },
    });
    const auto = () => run(d, "M", 20, { producerMode: "minWorkers" }).nodes.M!.producerId;
    expect(auto()).toBe("vanilla:b");
    // Повторный проход после смены производителя не сканирует каталог заново.
    expect(scans).toBeLessThanOrEqual(2);
    delete d.buildings["vanilla:b"];
    expect(auto()).toBe("vanilla:a");
    expect(run(d, "M", 20, { recipe: { M: "vanilla:old" } }).nodes.M!.producerId).toBe("vanilla:old");
  });

  it("по умолчанию — первое vanilla без obsolete", () => {
    expect(run(data, "M", 1).nodes.M!.producerId).toBe("vanilla:m2");
  });

  it("выбор по recipe", () => {
    const r = run(data, "M", 3, { recipe: { M: "dlc3:m1" } });
    expect(r.nodes.M).toMatchObject({ producerId: "dlc3:m1", built: 2 });
    expect(run(data, "M", 1, { recipe: { M: "vanilla:m0" } }).nodes.M!.producerId).toBe("vanilla:m0");
  });

  it("recipe с чужим зданием → предупреждение и выбор по умолчанию", () => {
    const r = run(data, "M", 1, { recipe: { M: "vanilla:nope" } });
    expect(r.nodes.M!.producerId).toBe("vanilla:m2");
    expect(r.warnings[0]!.code).toBe("unknownRecipe");
  });

  it("без vanilla — первое без obsolete, иначе первое", () => {
    const d2 = game({ "dlc3:b": { out: { M: 1 } }, "dlc3:a": { out: { M: 1 }, obsolete: true } });
    expect(run(d2, "M", 1).nodes.M!.producerId).toBe("dlc3:b");
    const d3 = game({ "vanilla:b": { out: { M: 1 }, obsolete: true }, "vanilla:a": { out: { M: 1 }, obsolete: true } });
    expect(run(d3, "M", 1).nodes.M!.producerId).toBe("vanilla:a");
  });

  it("storage/station/other не производители", () => {
    const d4 = game({ "vanilla:st": { kind: "storage", out: { M: 1 } } });
    expect(producersOf(d4, "M")).toEqual([]);
  });
});

describe("качество месторождения q", () => {
  const data = game({
    "vanilla:f": { out: { F: 1 }, in: { R: 1 } },
    "vanilla:mine": { kind: "mine", out: { R: 2 }, in: { fuel: 0.4 } },
  });
  const r = run(data, "F", 2, { quality: 0.5 });

  it("влияет на выпуск шахты", () => {
    expect(r.nodes.R!.outPerBuilding).toBe(1);
    expect(r.nodes.R!.built).toBe(2);
  });
  it("q обрезается до 0–1", () => {
    expect(run(data, "F", 2, { quality: 3 }).nodes.R!.outPerBuilding).toBe(2);
    expect(run(data, "F", 2, { quality: -1 }).nodes.R).toMatchObject({ isImport: true });
    expect(run(data, "F", 2, { quality: NaN }).nodes.R).toMatchObject({ isImport: true });
  });
  it("не влияет на фабрику", () => {
    expect(r.nodes.F!.outPerBuilding).toBe(1);
    expect(r.nodes.F!.built).toBe(2);
  });
  it("не влияет на потребление", () => {
    expect(r.nodes.F!.inputs[0]!.perDay).toBe(2);
    expect(importOf(r, "fuel")).toBeCloseTo(0.8, 10);
  });
});

describe("accuracy итога", () => {
  it("наследуется от estimate-здания", () => {
    const data = game({
      "vanilla:a": { out: { A: 1 }, in: { B: 1 } },
      "vanilla:b": { out: { B: 1 }, estimate: true },
    });
    const r = run(data, "A", 1);
    expect(r.buildings["vanilla:a"]!.accuracy).toBe("exact");
    expect(r.buildings["vanilla:b"]!.accuracy).toBe("estimate");
    expect(r.totals.accuracy).toBe("estimate");
  });
});

describe("цены", () => {
  it("valuePerDay есть только при переданных ценах", () => {
    const without = run(LINEAR, "A", 2.5);
    expect(without.surplus.every((s) => !("valuePerDay" in s))).toBe(true);

    const withPrices = run(LINEAR, "A", 2.5, { prices: { A: 100, C: 10 } });
    expect(withPrices.surplus.find((s) => s.resource === "A")!.valuePerDay).toBeCloseTo(50, 10);
    expect(withPrices.surplus.find((s) => s.resource === "C")!.valuePerDay).toBeCloseTo(15, 10);
    expect("valuePerDay" in withPrices.surplus.find((s) => s.resource === "B")!).toBe(false);
  });
});

describe("пустой результат", () => {
  it("perDay = 0", () => expect(run(LINEAR, "A", 0)).toEqual(emptyChainResult()));
  it("perDay < 0", () => expect(run(LINEAR, "A", -1)).toEqual(emptyChainResult()));
});

describe("несколько целей", () => {
  const multi = (data: GameData, targets: ChainInput["targets"], extra: Partial<ChainInput> = {}) =>
    calculateChain(data, { targets, year: 2053, quality: 1, recipe: {}, imports: [], ...extra });

  // X ест 0.3 S, Y ест 0.4 S: две цели с общим полуфабрикатом S.
  const SHARED = game({
    "vanilla:x": { out: { X: 1 }, in: { S: 0.3 } },
    "vanilla:y": { out: { Y: 1 }, in: { S: 0.4 } },
    "vanilla:s": { out: { S: 1 } },
  });

  it("общий полуфабрикат: спрос складывается, округление одно (0.3 + 0.4 завода → 1, не 2)", () => {
    const r = multi(SHARED, [{ resource: "X", perDay: 1 }, { resource: "Y", perDay: 1 }]);
    expect(r.nodes.S!.demand).toBeCloseTo(0.7, 10);
    expect(r.nodes.S!.built).toBe(1);
    expect(r.buildings["vanilla:s"]!.count).toBe(1);
    expect(r.totals.count).toBe(3);
    expect(surplusOf(r, "S")).toBeCloseTo(0.3, 10);
  });

  it("trees — по дереву на цель, в порядке целей; targets — для показа", () => {
    const r = multi(SHARED, [{ resource: "Y", perDay: 1 }, { resource: "X", perDay: 1 }]);
    expect(r.trees.map((t) => t.resource)).toEqual(["Y", "X"]);
    expect(r.trees[0]!.inputs[0]!.perDay).toBeCloseTo(0.4, 10);
    expect(r.trees[1]!.inputs[0]!.perDay).toBeCloseTo(0.3, 10);
    expect(r.targets).toEqual([
      { resource: "Y", perDay: 1, producerId: "vanilla:y", outPerBuilding: 1 },
      { resource: "X", perDay: 1, producerId: "vanilla:x", outPerBuilding: 1 },
    ]);
  });

  it("цель, которая вход другой цели: один узел, спрос = цель + внутренний, одно округление", () => {
    // A ← B ← C (LINEAR): цель A 2.5 → 3 завода A едят 4.5 B; цель B 0.5. Вместе 5.0 → 5 заводов B
    // (по отдельности было бы ⌈4.5⌉ + ⌈0.5⌉ = 6).
    const r = multi(LINEAR, [{ resource: "A", perDay: 2.5 }, { resource: "B", perDay: 0.5 }]);
    expect(Object.keys(r.nodes).sort()).toEqual(["A", "B", "C"]);
    expect(r.nodes.B!.demand).toBeCloseTo(5, 10);
    expect(r.nodes.B!.built).toBe(5);
    expect(r.buildings["vanilla:b"]!.count).toBe(5);
    // Излишек цели B = ⌈n⌉ × out − (цель + внутренний спрос) = 0.
    expect(surplusOf(r, "B")).toBeUndefined();
    // Дерево B — доля цели в общем спросе узла.
    expect(r.trees[1]).toMatchObject({ resource: "B", perDay: 0.5, producerId: "vanilla:b" });
    expect(r.trees[1]!.inputs[0]!.perDay).toBeCloseTo((5 * 2.5 * 0.5) / 5, 10);
  });

  it("излишек цели учитывает и цель, и внутренний спрос", () => {
    const r = multi(LINEAR, [{ resource: "A", perDay: 2 }, { resource: "B", perDay: 0.4 }]);
    expect(r.nodes.B!.demand).toBeCloseTo(3.4, 10);
    expect(r.nodes.B!.built).toBe(4);
    expect(surplusOf(r, "B")).toBeCloseTo(0.6, 10);
  });

  it("две строки с одним ресурсом → сумма (одна цель, одно дерево)", () => {
    const r = multi(LINEAR, [{ resource: "A", perDay: 1 }, { resource: "A", perDay: 1.5 }]);
    const single = run(LINEAR, "A", 2.5);
    expect(r.targets).toEqual([{ resource: "A", perDay: 2.5, producerId: "vanilla:a", outPerBuilding: 1 }]);
    expect(r.trees).toHaveLength(1);
    expect(r.nodes).toEqual(single.nodes);
    expect(r.totals).toEqual(single.totals);
  });

  it("цели с perDay ≤ 0 игнорируются", () => {
    const r = multi(LINEAR, [{ resource: "A", perDay: 0 }, { resource: "B", perDay: 1 }, { resource: "C", perDay: -2 }]);
    expect(r.targets.map((t) => t.resource)).toEqual(["B"]);
    expect(r.nodes.A).toBeUndefined();
  });

  it("все цели ≤ 0 или список пуст → пустой результат", () => {
    expect(multi(LINEAR, [{ resource: "A", perDay: 0 }, { resource: "B", perDay: -1 }, { resource: "C", perDay: NaN }])).toEqual(emptyChainResult());
    expect(multi(LINEAR, [])).toEqual(emptyChainResult());
  });

  it("цикл определяется по пути от каждого корня", () => {
    // P ест Q, Q ест P: цели P и Q — граф один, замыкающий поток идёт в импорт один раз.
    const data = game({
      "vanilla:p": { out: { P: 1 }, in: { Q: 0.5 } },
      "vanilla:q": { out: { Q: 1 }, in: { P: 0.5 } },
    });
    const r = multi(data, [{ resource: "P", perDay: 1 }, { resource: "Q", perDay: 1 }]);
    expect(r.warnings.filter((w) => w.code === "cycle")).toHaveLength(1);
    expect(r.trees).toHaveLength(2);
    expect(r.trees[1]!.resource).toBe("Q");
  });
});
