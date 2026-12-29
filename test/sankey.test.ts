// Модель вкладки «Схема» (ui/sankey.ts) и раскладка (ui/sankeyLayout.ts) на синтетических данных.
import { describe, expect, it } from "vitest";
import { calculateChain, DRINKING_WATER, type Building, type ChainInput, type ChainResult, type GameData } from "../src/core";
import { sankeyModel, type SankeyModel } from "../src/ui/sankey";
import { layoutSankey } from "../src/ui/sankeyLayout";

type Spec = {
  kind?: Building["kind"];
  typeToken?: string;
  /** По умолчанию 10. */
  workers?: number;
  /** На рабочего в день (у водозаборов — на здание). */
  out: Record<string, number>;
  in?: Record<string, number>;
  water?: Building["water"];
};

function building(id: string, s: Spec): Building {
  return {
    id,
    source: { kind: "vanilla", path: id },
    kind: s.kind ?? "factory",
    typeToken: s.typeToken ?? (s.kind === "mine" ? "TYPE_MINE_TEST" : s.kind === "waterTreatment" ? "TYPE_WATER_TREATMENT" : "TYPE_FACTORY"),
    obsolete: false,
    names: {},
    workers: s.workers ?? 10,
    production: Object.entries(s.out).map(([resource, perWorkerDay]) => ({ resource, perWorkerDay })),
    consumption: Object.entries(s.in ?? {}).map(([resource, perWorkerDay]) => ({ resource, perWorkerDay })),
    electricity: { processMW: 0, workerFactors: { living: 1 }, totalAccuracy: "exact" },
    ...(s.water ? { water: s.water } : {}),
  };
}

const RESOURCES: GameData["resources"] = {
  water: { id: "water", names: {}, unit: "m3" },
  [DRINKING_WATER]: { id: DRINKING_WATER, names: {}, unit: "m3" },
};

function game(specs: Record<string, Spec>): GameData {
  const buildings: Record<string, Building> = {};
  for (const [id, s] of Object.entries(specs)) buildings[id] = building(id, s);
  return { schemaVersion: 1, generatedAt: "2026-01-01", resources: RESOURCES, buildings };
}

const run = (data: GameData, targets: Record<string, number>, extra: Partial<ChainInput> = {}) =>
  calculateChain(data, { targets: Object.entries(targets).map(([resource, perDay]) => ({ resource, perDay })), year: 1960, quality: 1, recipe: {}, imports: [], ...extra });

const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
const ids = (m: SankeyModel) => m.nodes.map((n) => n.id).sort();
const linkOf = (m: SankeyModel, source: string, target: string, resource: string) =>
  m.links.find((l) => l.source === source && l.target === target && l.resource === resource);

/**
 * Инвариант баланса: у каждого показанного здания по каждому выпуску сумма исходящих лент (вместе с перенаправленными
 * замыкающими лентами цикла, origin) = produced, по каждому входу сумма входящих = вход в расчёте.
 * Скрытая вода: водяные ресурсы не проверяются.
 */
function expectBalance(m: SankeyModel, r: ChainResult, data: GameData) {
  const water = (res: string) => data.resources[res]?.unit === "m3";
  const shown = new Set(m.nodes.map((n) => n.id));
  let checked = 0;
  for (const [id, row] of Object.entries(r.buildings)) {
    const b = `b:${id}`;
    if (!shown.has(b)) continue;
    for (const p of row.produced) {
      if (!m.showWater && water(p.resource)) continue;
      const out = sum(m.links.filter((l) => l.resource === p.resource && (l.cycle ? l.origin === b : l.source === b)).map((l) => l.perDay));
      expect(out, `${id} → ${p.resource}`).toBeCloseTo(p.perDay, 6);
      checked++;
    }
    const inputs = new Map<string, number>();
    for (const n of Object.values(r.nodes)) {
      if (n.producerId !== id || n.built <= 0) continue;
      for (const e of n.inputs) inputs.set(e.resource, (inputs.get(e.resource) ?? 0) + e.perDay);
    }
    for (const [res, v] of inputs) {
      if (!m.showWater && water(res)) continue;
      const got = sum(m.links.filter((l) => l.target === b && l.resource === res).map((l) => l.perDay));
      expect(got, `${res} → ${id}`).toBeCloseTo(v, 6);
      checked++;
    }
  }
  expect(checked).toBeGreaterThan(0);
}

/** В графе лент нет циклов (иначе d3-sankey падает). */
function expectAcyclic(m: SankeyModel) {
  const out = new Map<string, string[]>();
  for (const l of m.links) out.set(l.source, [...(out.get(l.source) ?? []), l.target]);
  const state = new Map<string, number>();
  const visit = (id: string) => {
    state.set(id, 1);
    for (const t of out.get(id) ?? []) {
      expect(state.get(t), `цикл через ${id} → ${t}`).not.toBe(1);
      if (!state.has(t)) visit(t);
    }
    state.set(id, 2);
  };
  for (const n of m.nodes) if (!state.has(n.id)) visit(n.id);
}

/** Раскладка без NaN и Infinity. */
function expectLayoutFinite(m: SankeyModel) {
  const l = layoutSankey(m, 800);
  expect(l.nodes).toHaveLength(m.nodes.length);
  const nums = [l.width, l.height, ...l.nodes.flatMap((n) => [n.x0, n.x1, n.y0, n.y1, n.by0, n.by1]), ...l.links.map((x) => x.width)];
  for (const x of nums) expect(Number.isFinite(x)).toBe(true);
  for (const x of l.links) expect(x.path).not.toMatch(/NaN|Infinity/);
  return l;
}

// A ← B ← C: A 1 т (ест 1.5 B), B 1 т (ест 2.5 C), C — шахта 2 т (значения на здание, 10 рабочих).
describe("вывоз цели после внутреннего потребления", () => {
  const data = game({
    mill: { out: { steel: 4.3 } },
    a: { out: { a: 1 }, in: { steel: 0.1 } },
    b: { out: { b: 1 }, in: { steel: 0.05 } },
  });
  it.each([
    [43, true, 0, 41.5, 0], [43, false, 0, 43, 41.5],
    [1.5, true, 0, 0, 0], [1, true, 0, 0, 0],
    [43, true, 0.6, 42.1, 0], [1, true, 0.25, 0, 0],
  ] as const)("цель %s, покрытие %s, запас %s", (perDay, coversChain, stock, exported, surplus) => {
    const r = run(data, {}, { targets: [{ resource: "steel", perDay, coversChain },
      { resource: "a", perDay: 10 }, { resource: "b", perDay: 10 }],
      existing: { steel: stock }, exactLoad: perDay < 43 });
    for (const showWater of [true, false]) {
      const m = sankeyModel(r, data, { showWater });
      expectBalance(m, r, data);
      const n = m.nodes.find(n => n.id === "tgt:steel")!;
      expect(n.balance!.internal).toBeCloseTo(1.5);
      expect(n.balance!.surplus).toBeCloseTo(surplus);
      expect(sum(m.links.filter(l => l.source === "stk:steel").map(l => l.perDay))).toBeCloseTo(stock);
      const incoming = m.links.filter(l => l.target === n.id);
      expect(incoming.length).toBe(exported ? 1 : 0);
      expect(incoming[0]?.perDay ?? 0).toBeCloseTo(exported);
      const laid = layoutSankey(m, 800).nodes.find(x => x.id === n.id)!;
      expect(laid.inPerDay).toBeCloseTo(exported);
      expect(Number.isFinite(laid.by0)).toBe(true);
    }
  });
});

const LINEAR = game({
  "vanilla:a": { out: { A: 0.1 }, in: { B: 0.15 } },
  "vanilla:b": { out: { B: 0.1 }, in: { C: 0.25 } },
  "vanilla:c": { kind: "mine", out: { C: 0.2 } },
});

describe("линейная цепочка", () => {
  const r = run(LINEAR, { A: 2.5 });
  const m = sankeyModel(r, LINEAR, { showWater: false });

  it("узлы: здания, цель, излишки", () => {
    expect(ids(m)).toEqual(["b:vanilla:a", "b:vanilla:b", "b:vanilla:c", "sur:A", "sur:B", "sur:C", "tgt:A"]);
    expect(m.nodes.find((n) => n.id === "b:vanilla:b")).toMatchObject({ kind: "building", buildingId: "vanilla:b", built: 5 });
  });

  it("ленты: поставщик → потребитель, цель, излишки по зданиям", () => {
    expect(linkOf(m, "b:vanilla:c", "b:vanilla:b", "C")!.perDay).toBeCloseTo(12.5, 9);
    expect(linkOf(m, "b:vanilla:b", "b:vanilla:a", "B")!.perDay).toBeCloseTo(4.5, 9);
    expect(linkOf(m, "b:vanilla:a", "tgt:A", "A")!.perDay).toBeCloseTo(2.5, 9);
    expect(linkOf(m, "b:vanilla:a", "sur:A", "A")!.perDay).toBeCloseTo(0.5, 9);
    expect(linkOf(m, "b:vanilla:c", "sur:C", "C")!.perDay).toBeCloseTo(1.5, 9);
    expect(m.links.every((l) => l.layoutValue === l.perDay && l.unit === "t")).toBe(true);
  });

  it("баланс и раскладка", () => {
    expectBalance(m, r, LINEAR);
    const l = expectLayoutFinite(m);
    // Здания по глубине, цель — в последней колонке, излишки — на колонку правее своего здания.
    expect(l.columns).toBe(4);
    const layerOf = Object.fromEntries(l.nodes.map((n) => [n.id, n.layer]));
    expect(layerOf).toEqual({ "b:vanilla:c": 0, "b:vanilla:b": 1, "b:vanilla:a": 2, "tgt:A": 3, "sur:A": 3, "sur:B": 2, "sur:C": 1 });
    expect(l.nodes.filter((n) => n.last).map((n) => n.id).sort()).toEqual(["sur:A", "tgt:A"]);
  });
});

describe("excludeRaw", () => {
  it("вкл.: сырьё — источник raw, шахты нет", () => {
    const r = run(LINEAR, { A: 2.5 }, { excludeRaw: true });
    const m = sankeyModel(r, LINEAR, { showWater: false });
    expect(m.nodes.find((n) => n.id === "raw:C")).toMatchObject({ kind: "raw", resource: "C" });
    expect(m.nodes.some((n) => n.id === "b:vanilla:c")).toBe(false);
    expect(linkOf(m, "raw:C", "b:vanilla:b", "C")!.perDay).toBeCloseTo(12.5, 9);
    expectBalance(m, r, LINEAR);
    expectLayoutFinite(m);
  });

  it("выкл.: шахта строится", () => {
    const m = sankeyModel(run(LINEAR, { A: 2.5 }, { excludeRaw: false }), LINEAR, { showWater: false });
    expect(m.nodes.some((n) => n.kind === "raw")).toBe(false);
    expect(m.nodes.some((n) => n.id === "b:vanilla:c")).toBe(true);
  });
});

describe("побочный выход", () => {
  // B делает b (основной), но и a делает побочно X, и d побочно B: излишек B — от d, а не от b.
  const data = game({
    "vanilla:a": { out: { A: 0.1, X: 0.05 }, in: { B: 0.1 } },
    "vanilla:b": { out: { B: 0.1 } },
    "vanilla:d": { out: { D: 0.1, B: 0.02 } },
  });
  const r = run(data, { A: 2, D: 1 });
  const m = sankeyModel(r, data, { showWater: false });

  it("излишек побочного выхода — от своего здания", () => {
    expect(linkOf(m, "b:vanilla:a", "sur:X", "X")!.perDay).toBeCloseTo(1, 9);
    expect(linkOf(m, "b:vanilla:d", "sur:B", "B")!.perDay).toBeCloseTo(0.2, 9);
    // Основной B идёт потребителю ровно на спрос.
    expect(linkOf(m, "b:vanilla:b", "b:vanilla:a", "B")!.perDay).toBeCloseTo(2, 9);
    expect(linkOf(m, "b:vanilla:b", "sur:B", "B")).toBeUndefined();
    expectBalance(m, r, data);
  });

  it("одно здание на несколько ресурсов — один узел", () => {
    const r2 = run(data, { A: 2, X: 0.5 });
    const m2 = sankeyModel(r2, data, { showWater: false });
    expect(m2.nodes.filter((n) => n.buildingId === "vanilla:a")).toHaveLength(1);
    expect(linkOf(m2, "b:vanilla:a", "tgt:X", "X")!.perDay).toBeCloseTo(0.5, 9);
    expectBalance(m2, r2, data);
  });
});

describe("две цели с общим узлом", () => {
  const data = game({
    "vanilla:a": { out: { A: 0.1 }, in: { B: 0.1 } },
    "vanilla:d": { out: { D: 0.1 }, in: { B: 0.2 } },
    "vanilla:b": { out: { B: 0.3 } },
  });
  const r = run(data, { D: 1, A: 1 });
  const m = sankeyModel(r, data, { showWater: false });

  it("один узел поставщика, две ленты", () => {
    expect(m.nodes.filter((n) => n.buildingId === "vanilla:b")).toHaveLength(1);
    expect(linkOf(m, "b:vanilla:b", "b:vanilla:a", "B")!.perDay).toBeCloseTo(1, 9);
    expect(linkOf(m, "b:vanilla:b", "b:vanilla:d", "B")!.perDay).toBeCloseTo(2, 9);
    expectBalance(m, r, data);
  });

  it("цели в правой колонке — в порядке result.targets", () => {
    const l = expectLayoutFinite(m);
    const right = l.nodes.filter((n) => n.last).sort((a, b) => a.y0 - b.y0).map((n) => n.id);
    expect(right.filter((id) => id.startsWith("tgt:"))).toEqual(["tgt:D", "tgt:A"]);
  });
});

describe("импорт", () => {
  it("импортируемый ресурс — источник import", () => {
    const r = run(LINEAR, { A: 2.5 }, { imports: ["B"] });
    const m = sankeyModel(r, LINEAR, { showWater: false });
    expect(m.nodes.find((n) => n.id === "imp:B")).toMatchObject({ kind: "import", resource: "B" });
    expect(m.nodes.some((n) => n.buildingId === "vanilla:b" || n.buildingId === "vanilla:c")).toBe(false);
    expect(linkOf(m, "imp:B", "b:vanilla:a", "B")!.perDay).toBeCloseTo(4.5, 9);
    expectBalance(m, r, LINEAR);
  });

  it("ресурс без производителя — импорт", () => {
    const data = game({ "vanilla:a": { out: { A: 0.1 }, in: { Z: 0.1 } } });
    const m = sankeyModel(run(data, { A: 1 }), data, { showWater: false });
    expect(linkOf(m, "imp:Z", "b:vanilla:a", "Z")!.perDay).toBeCloseTo(1, 9);
  });
});

describe("цикл на уровне зданий", () => {
  // x делает A (основной) и B (побочный), ест C; y делает C из B. Здания: x → y → x.
  const data = game({
    "vanilla:x": { out: { A: 0.1, B: 0.1 }, in: { C: 0.05 } },
    "vanilla:y": { out: { C: 0.1 }, in: { B: 0.05 } },
  });
  const r = run(data, { A: 2 });
  const m = sankeyModel(r, data, { showWater: false });

  it("в итоговом графе нет циклов, замыкающая лента — от «↺ из цепочки»", () => {
    expectAcyclic(m);
    const cyc = m.links.filter((l) => l.cycle);
    expect(cyc.length).toBeGreaterThan(0);
    for (const l of cyc) {
      expect(l.source).toBe(`cyc:${l.resource}`);
      expect(l.origin).toMatch(/^b:/);
      expect(m.nodes.find((n) => n.id === l.source)).toMatchObject({ kind: "import", cycle: true });
    }
  });

  it("баланс с учётом перенаправленных лент; раскладка не падает", () => {
    expectBalance(m, r, data);
    expectLayoutFinite(m);
  });

  it("здание ест свой побочный выход (петля) — тоже разрывается", () => {
    const self = game({ "vanilla:x": { out: { A: 0.1, B: 0.1 }, in: { B: 0.05 } }, "vanilla:b": { out: { B: 0.1 } } });
    const rs = run(self, { A: 1 }, { recipe: { B: "vanilla:x" } });
    const ms = sankeyModel(rs, self, { showWater: false });
    expectAcyclic(ms);
    expectLayoutFinite(ms);
  });
});

describe("exactLoad", () => {
  const r = run(LINEAR, { A: 2.5 }, { exactLoad: true });
  const m = sankeyModel(r, LINEAR, { showWater: false });

  it("потоки — по загрузке, излишков основного ресурса нет", () => {
    // Спрос A 2.5 → B на входе 2.5 × 1.5 = 3.75 (а не 3 × 1.5 = 4.5), C — 3.75 × 2.5.
    expect(linkOf(m, "b:vanilla:b", "b:vanilla:a", "B")!.perDay).toBeCloseTo(3.75, 9);
    expect(linkOf(m, "b:vanilla:c", "b:vanilla:b", "C")!.perDay).toBeCloseTo(9.375, 9);
    expect(m.nodes.some((n) => n.kind === "surplus")).toBe(false);
    expect(m.nodes.find((n) => n.id === "b:vanilla:a")!.load).toBeCloseTo(2.5 / 3, 9);
    expectBalance(m, r, LINEAR);
  });

  it("ChainEdge.perDay совпадает с produced таблицы (buildings[id])", () => {
    const made = r.buildings["vanilla:b"]!.produced.find((p) => p.resource === "B")!.perDay;
    expect(made).toBeCloseTo(r.nodes.A!.inputs[0]!.perDay, 9);
  });
});

// Вода: A ест техническую воду; скважина; водоочистная (химикаты с химзавода); рабочим — очищенная вода.
const WATER: Record<string, Spec> = {
  "vanilla:a": { out: { A: 0.1 }, in: { water: 0.2 } },
  "vanilla:well": { kind: "mine", typeToken: "TYPE_MINE_WATER", workers: 2, out: { water: 50 } },
  "vanilla:wt": { kind: "waterTreatment", out: { water: 10 }, in: { usagewater: 1, chemicals: 0.01 }, water: { outMaxQuality: 0.99 } },
  "vanilla:chem": { out: { chemicals: 0.1 } },
};
const WATER_INPUT: Partial<ChainInput> = { water: { treat: true, quality: 0.9 } };

describe("вода скрыта", () => {
  const data = game(WATER);
  const r = run(data, { A: 1 }, WATER_INPUT);
  const m = sankeyModel(r, data, { showWater: false });

  it("водяные ленты и здания, работавшие только на воду, скрыты; счётчик", () => {
    expect(m.links.some((l) => l.unit === "m3")).toBe(false);
    // Химзавод остался бы ради излишка химикатов от округления — но лента в излишек тупик не держит.
    expect(ids(m)).toEqual(["b:vanilla:a", "tgt:A"]);
    const hidden = ["vanilla:well", "vanilla:wt", "vanilla:chem"].reduce((s, id) => s + (r.buildings[id]?.count ?? 0), 0);
    expect(hidden).toBeGreaterThan(2);
    expect(m.hiddenBuildings).toBe(hidden);
    expect(m.waterScale).toBe(1);
    expectBalance(m, r, data);
  });

  it("общий поставщик остаётся без ленты к очистной", () => {
    const shared = game({ ...WATER, "vanilla:a": { out: { A: 0.1 }, in: { water: 0.2, chemicals: 0.05 } } });
    const rs = run(shared, { A: 1 }, WATER_INPUT);
    const ms = sankeyModel(rs, shared, { showWater: false });
    expect(ms.nodes.some((n) => n.id === "b:vanilla:chem")).toBe(true);
    expect(ms.nodes.some((n) => n.id === "b:vanilla:wt")).toBe(false);
    expect(ms.links.filter((l) => l.source === "b:vanilla:chem").map((l) => l.target).sort()).toEqual(["b:vanilla:a", "sur:chemicals"]);
    expect(ms.hiddenBuildings).toBe((rs.buildings["vanilla:well"]?.count ?? 0) + (rs.buildings["vanilla:wt"]?.count ?? 0));
  });
});

describe("вода показана", () => {
  const data = game(WATER);
  const r = run(data, { A: 1 }, WATER_INPUT);
  const m = sankeyModel(r, data, { showWater: true });

  it("k = min(1, maxTon / maxWater), layoutValue водяных лент × k", () => {
    const tons = m.links.filter((l) => l.unit !== "m3").map((l) => l.perDay);
    const water = m.links.filter((l) => l.unit === "m3").map((l) => l.perDay);
    expect(water.length).toBeGreaterThan(0);
    const k = Math.min(1, Math.max(...tons) / Math.max(...water));
    expect(k).toBeLessThan(1);
    expect(m.waterScale).toBeCloseTo(k, 12);
    for (const l of m.links) expect(l.layoutValue).toBeCloseTo(l.unit === "m3" ? l.perDay * k : l.perDay, 12);
    // Ни одна водяная лента не шире самой широкой в тоннах.
    expect(Math.max(...m.links.filter((l) => l.unit === "m3").map((l) => l.layoutValue))).toBeCloseTo(Math.max(...tons), 9);
    expect(m.hiddenBuildings).toBe(0);
  });

  it("сток «Рабочим» — очищенная вода рабочим", () => {
    const w = m.links.filter((l) => l.target === "workers");
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ source: "b:vanilla:wt", resource: DRINKING_WATER });
    expect(w[0]!.perDay).toBeCloseTo(r.drinkingWater!.workersPerDay, 9);
    expect(m.nodes.find((n) => n.id === "workers")!.kind).toBe("workersWater");
    expect(m.nodes.some((n) => n.id === `sur:${DRINKING_WATER}`)).toBe(false);
    expectBalance(m, r, data);
    expectLayoutFinite(m);
  });

  it("без очистки стока «Рабочим» нет", () => {
    const m2 = sankeyModel(run(data, { A: 1 }), data, { showWater: true });
    expect(m2.nodes.some((n) => n.kind === "workersWater")).toBe(false);
  });
});

describe("цель в м³", () => {
  it("вода показывается принудительно", () => {
    const data = game(WATER);
    const r = run(data, { water: 100, A: 1 });
    const m = sankeyModel(r, data, { showWater: false });
    expect(m.waterForced).toBe(true);
    expect(m.showWater).toBe(true);
    expect(linkOf(m, "b:vanilla:well", "tgt:water", "water")!.perDay).toBeCloseTo(100, 9);
    expectBalance(m, r, data);
  });

  it("без целей в м³ — не принудительно", () => {
    const data = game(WATER);
    expect(sankeyModel(run(data, { A: 1 }), data, { showWater: false }).waterForced).toBe(false);
  });
});

describe("пустой результат", () => {
  it("нет узлов и лент, раскладка пустая", () => {
    const m = sankeyModel(run(LINEAR, { A: 0 }), LINEAR, { showWater: false });
    expect(m.nodes).toEqual([]);
    expect(m.links).toEqual([]);
    expect(layoutSankey(m, 600).nodes).toEqual([]);
  });
});
