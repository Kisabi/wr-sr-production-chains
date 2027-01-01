// Режим ресурса «Уже есть» (ChainInput.existing) и «Импорт» (ChainInput.imports): ядро, схема, таблица, хранение, консоль.
// Основание: notes/reports/archive/2.0.0/recon-v3.md п. 2, notes/reports/archive/2.1.0/recon-v3b.md п. 1; SPEC, «Режим ресурса в цепочке».
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculateChain, DRINKING_WATER, type Building, type ChainInput, type GameData } from "../src/core";
import { parseChainArgs, parseModeArgs } from "../scripts/lib/chainArgs";
import { buildChainInput } from "../src/ui/chainInput";
import { sankeyModel } from "../src/ui/sankey";
import { emptySettings } from "../src/ui/settings";
import {
  applySnapshot,
  checkState,
  chainStateOf,
  isChainModified,
  makeSnapshot,
  normalizeState,
  parseSnapshot,
  warningText,
  type ChainSnapshotState,
} from "../src/ui/savedChains";
import { modesToInput, parseAmount, parseChain, pruneModes, serializeChain, setMode, type ResourceModes } from "../src/ui/targets";
import { toViewModel } from "../src/ui/viewModel";

// ---------------------------------------------------------------------------
// Синтетические данные: все здания — 10 рабочих, т/день на здание = число в out.
// ---------------------------------------------------------------------------

type Spec = { kind?: Building["kind"]; out: Record<string, number>; in?: Record<string, number> };

function building(id: string, s: Spec): Building {
  return {
    id,
    source: { kind: "vanilla", path: id },
    kind: s.kind ?? "factory",
    typeToken: s.kind === "mine" ? "TYPE_MINE_TEST" : "TYPE_FACTORY",
    obsolete: false,
    names: {},
    workers: 10,
    production: Object.entries(s.out).map(([resource, v]) => ({ resource, perWorkerDay: v / 10 })),
    consumption: Object.entries(s.in ?? {}).map(([resource, v]) => ({ resource, perWorkerDay: v / 10 })),
    electricity: { processMW: 1, workerFactors: { living: 1 }, totalAccuracy: "exact" },
  };
}

const game = (specs: Record<string, Spec>): GameData => ({
  schemaVersion: 1,
  generatedAt: "2026-01-01",
  resources: {},
  buildings: Object.fromEntries(Object.entries(specs).map(([id, s]) => [id, building(id, s)])),
});

const run = (data: GameData, targets: [string, number][], extra: Partial<ChainInput> = {}) =>
  calculateChain(data, { targets: targets.map(([resource, perDay]) => ({ resource, perDay })), year: 2053, quality: 1, recipe: {}, imports: [], ...extra });

// A ← B ← C: A 1 т (ест 1.5 B), B 1 т (ест 2.5 C), C — шахта 2 т.
const LINEAR = game({
  "vanilla:a": { out: { A: 1 }, in: { B: 1.5 } },
  "vanilla:b": { out: { B: 1 }, in: { C: 2.5 } },
  "vanilla:c": { kind: "mine", out: { C: 2 } },
});

const surplusOf = (r: ReturnType<typeof run>, res: string) => r.surplus.find((s) => s.resource === res)?.perDay;

describe("«Уже есть»: частично", () => {
  const base = run(LINEAR, [["A", 2.5]]);
  const r = run(LINEAR, [["A", 2.5]], { existing: { B: 2 } });

  it("have = min(спрос, N), здания и входы — от net", () => {
    expect(base.nodes.B).toMatchObject({ demand: 4.5, built: 5 });
    expect(r.nodes.B).toMatchObject({ demand: 4.5, existing: 2, built: 3, isStock: false });
    expect(r.nodes.B!.n).toBeCloseTo(2.5, 10);
    // Вход C — от ⌈n⌉ = 3 зданий B (не exactLoad): 3 × 2.5.
    expect(r.nodes.C!.demand).toBeCloseTo(7.5, 10);
    expect(r.buildings["vanilla:b"]!.count).toBe(3);
    expect(r.buildings["vanilla:b"]!.demand).toEqual([{ resource: "B", perDay: expect.closeTo(2.5, 10) }]);
  });

  it("result.existing: в наличии и использовано; запас — не излишек", () => {
    expect(r.existing).toEqual([{ resource: "B", available: 2, used: 2 }]);
    expect(surplusOf(r, "B")).toBeCloseTo(0.5, 10); // ⌈2.5⌉ − 2.5 от округления, а не запас
  });

  it("exactLoad считается от n, как раньше", () => {
    const e = run(LINEAR, [["A", 2.5]], { existing: { B: 2 }, exactLoad: true });
    // A по загрузке: B = 2.5 × 1.5 = 3.75, net = 3.75 − 2 = 1.75, C = 1.75 × 2.5.
    expect(e.nodes.C!.demand).toBeCloseTo(1.75 * 2.5, 10);
    expect(surplusOf(e, "B")).toBeUndefined();
  });

  it("неверное число (0, −1, NaN) — как нет записи", () => {
    for (const v of [0, -1, NaN]) expect(run(LINEAR, [["A", 2.5]], { existing: { B: v } }).nodes.B).toMatchObject({ existing: 0, built: 5 });
  });

  it("дерево: потоки сходятся (доли веток = производство net)", () => {
    const tree = r.trees[0]!;
    const b = tree.inputs[0]!;
    expect(b.resource).toBe("B");
    // Спрос A на B — 4.5, из них 2 из запаса; производство B — 2.5; C получает ⌈3⌉ × 2.5 от зданий B.
    expect(b.perDay).toBeCloseTo(4.5, 10);
    expect(b.inputs[0]!.perDay).toBeCloseTo(7.5, 10);
  });
});

describe("«Уже есть»: весь спрос", () => {
  const r = run(LINEAR, [["A", 2.5]], { existing: { B: "all" } });

  it("ресурс не строится, ветка под ним не раскрывается", () => {
    expect(r.nodes.B).toMatchObject({ isStock: true, built: 0, existing: 4.5, producerId: null, isImport: false });
    expect(r.nodes.C).toBeUndefined();
    expect(r.buildings["vanilla:b"]).toBeUndefined();
    expect(r.buildings["vanilla:c"]).toBeUndefined();
    expect(r.imports).toEqual([]);
    expect(r.existing).toEqual([{ resource: "B", available: 4.5, used: 4.5 }]);
    expect(r.warnings).toEqual([]);
  });

  it("запас больше спроса: использовано = спрос, available = N, излишка нет", () => {
    const big = run(LINEAR, [["A", 2.5]], { existing: { B: 10 } });
    expect(big.existing).toEqual([{ resource: "B", available: 10, used: 4.5 }]);
    expect(big.nodes.B).toMatchObject({ isStock: true, built: 0 });
    expect(big.nodes.C).toBeUndefined();
    expect(surplusOf(big, "B")).toBeUndefined();
  });

  it("весь спрос + сырьё внутри ветки: ветка исчезает целиком (включая предупреждения об узлах без спроса)", () => {
    expect(r.totals.count).toBe(3); // только здания A
  });
});

describe("«Уже есть» у сырья", () => {
  it("excludeRaw вкл.: rawInputs уменьшается на запас; весь спрос — сырья нет", () => {
    const part = run(LINEAR, [["A", 2.5]], { excludeRaw: true, existing: { C: 5 } });
    expect(part.nodes.C).toMatchObject({ isRaw: true, existing: 5 });
    expect(part.rawInputs).toEqual([{ resource: "C", perDay: expect.closeTo(7.5, 10) }]);
    expect(part.existing).toEqual([{ resource: "C", available: 5, used: 5 }]);
    const all = run(LINEAR, [["A", 2.5]], { excludeRaw: true, existing: { C: "all" } });
    expect(all.rawInputs).toEqual([]);
    expect(all.existing).toEqual([{ resource: "C", available: expect.closeTo(12.5, 10), used: expect.closeTo(12.5, 10) }]);
  });

  it("excludeRaw выкл.: шахта строится от net", () => {
    const r = run(LINEAR, [["A", 2.5]], { excludeRaw: false, existing: { C: 5 } });
    expect(r.nodes.C!.n).toBeCloseTo((12.5 - 5) / 2, 10);
    expect(r.nodes.C!.built).toBe(4);
    const all = run(LINEAR, [["A", 2.5]], { excludeRaw: false, existing: { C: "all" } });
    expect(all.buildings["vanilla:c"]).toBeUndefined();
    expect(all.totals.count).toBe(3 + 5);
  });
});

describe("«Уже есть» и цель", () => {
  it("режим к цели не применяется: цель строится целиком, запас покрывает только внутренний спрос", () => {
    // B — цель 1 т и вход A (4.5 т). Запас 100: покрывает 4.5, цель строится.
    const r = run(LINEAR, [["A", 2.5], ["B", 1]], { existing: { B: 100 } });
    expect(r.nodes.B).toMatchObject({ demand: 5.5, existing: 4.5, built: 1, isStock: false });
    expect(r.existing).toEqual([{ resource: "B", available: 100, used: 4.5 }]);
    // Только цель: запас не используется вовсе.
    const only = run(LINEAR, [["B", 3]], { existing: { B: 100 } });
    expect(only.nodes.B).toMatchObject({ existing: 0, built: 3 });
    expect(only.existing).toEqual([]);
    const all = run(LINEAR, [["B", 3]], { existing: { B: "all" } });
    expect(all.nodes.B).toMatchObject({ existing: 0, built: 3, isStock: false });
  });

  it("дерево цели: ветка-цель берёт производство целиком, остальные — свою долю", () => {
    const r = run(LINEAR, [["A", 2.5], ["B", 1]], { existing: { B: 2 } });
    // B: спрос 5.5, запас 2 → net 3.5, ⌈3.5⌉ = 4 здания; C получает 4 × 2.5 = 10.
    expect(r.nodes.C!.demand).toBeCloseTo(10, 10);
    const [ta, tb] = r.trees;
    const viaA = ta!.inputs[0]!.inputs[0]!.perDay;
    const goal = tb!.inputs[0]!.perDay;
    expect(viaA + goal).toBeCloseTo(10, 9);
    expect(goal).toBeCloseTo((1 / 3.5) * 10, 9);
  });
});

describe("«Уже есть» и «Импорт»", () => {
  it("импорт сильнее: existing игнорируется", () => {
    const r = run(LINEAR, [["A", 2.5]], { imports: ["B"], existing: { B: 2 } });
    expect(r.nodes.B).toMatchObject({ isImport: true, existing: 0, importPerDay: 4.5 });
    expect(r.existing).toEqual([]);
    expect(r.imports).toEqual([{ resource: "B", perDay: 4.5, reason: "user" }]);
  });

  it("recipe импортируемого ресурса не теряется: вернули «Строить» — снова действует", () => {
    const data = game({
      "vanilla:a": { out: { A: 1 }, in: { B: 1.5 } },
      "vanilla:b": { out: { B: 1 } },
      "vanilla:b2": { out: { B: 3 } },
    });
    const recipe = { B: "vanilla:b2" };
    const imported = run(data, [["A", 2]], { recipe, imports: ["B"] });
    expect(imported.nodes.B).toMatchObject({ isImport: true, producerId: null });
    expect(imported.warnings).toEqual([]);
    const built = run(data, [["A", 2]], { recipe, imports: [] });
    expect(built.nodes.B!.producerId).toBe("vanilla:b2");
  });

  it("причины импорта: выбран / нет производителя / цикл / залежи", () => {
    const data = game({
      "vanilla:a": { out: { A: 1 }, in: { ore: 2, B: 1 } },
      "vanilla:b": { out: { B: 1 }, in: { A: 0.5 } },
    });
    const r = run(data, [["A", 1]], { imports: [] });
    const reasons = Object.fromEntries(r.imports.map((i) => [i.resource, i.reason]));
    expect(reasons).toEqual({ ore: "noProducer", A: "cycle" });
    const u = run(LINEAR, [["A", 2.5]], { imports: ["B"] });
    expect(u.imports.map((i) => i.reason)).toEqual(["user"]);
  });

  it("«Уже есть» у ресурса без производителя: остаток — импорт «нет производителя»", () => {
    const data = game({ "vanilla:a": { out: { A: 1 }, in: { ore: 2 } } });
    const r = run(data, [["A", 1]], { existing: { ore: 0.5 } });
    expect(r.existing).toEqual([{ resource: "ore", available: 0.5, used: 0.5 }]);
    expect(r.imports).toEqual([{ resource: "ore", perDay: 1.5, reason: "noProducer" }]);
  });
});

describe("схема: потоки сходятся", () => {
  const sum = (m: ReturnType<typeof sankeyModel>, pick: (l: ReturnType<typeof sankeyModel>["links"][number]) => boolean) =>
    m.links.filter(pick).reduce((s, l) => s + l.perDay, 0);

  it("узел «Уже есть»: исход = использовано; здание: выпуск = потребители + излишек", () => {
    const r = run(LINEAR, [["A", 2.5]], { existing: { B: 2 } });
    const m = sankeyModel(r, LINEAR, { showWater: true });
    const stock = m.nodes.find((n) => n.id === "stk:B");
    expect(stock?.kind).toBe("stock");
    expect(sum(m, (l) => l.source === "stk:B")).toBeCloseTo(2, 9);
    // B производят 3 здания × 1 т: 2.5 идёт зданиям A, 0.5 — в излишек.
    expect(sum(m, (l) => l.source === "b:vanilla:b")).toBeCloseTo(3, 9);
    expect(sum(m, (l) => l.target === "b:vanilla:a" && l.resource === "B")).toBeCloseTo(4.5, 9);
  });

  it("весь спрос: ленты только от узла «Уже есть», зданий B и C нет", () => {
    const r = run(LINEAR, [["A", 2.5]], { existing: { B: "all" } });
    const m = sankeyModel(r, LINEAR, { showWater: true });
    expect(sum(m, (l) => l.source === "stk:B")).toBeCloseTo(4.5, 9);
    expect(m.nodes.some((n) => n.id === "b:vanilla:b" || n.id === "b:vanilla:c")).toBe(false);
  });

  it("запас + цель: цель целиком от здания, остальное — запас и здание", () => {
    const r = run(LINEAR, [["A", 2.5], ["B", 1]], { existing: { B: 2 } });
    const m = sankeyModel(r, LINEAR, { showWater: true });
    expect(sum(m, (l) => l.source === "stk:B")).toBeCloseTo(2, 9);
    expect(sum(m, (l) => l.target === "tgt:B")).toBeCloseTo(1.5, 9);
    expect(sum(m, (l) => l.source === "b:vanilla:b")).toBeCloseTo(4, 9); // ⌈3.5⌉ зданий
  });
});

// ---------------------------------------------------------------------------
// Реальные данные: глинозём, химикаты, питьевая вода, залежи.
// ---------------------------------------------------------------------------

const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;
const ALUMINA = 6 * 33.3; // 6 заводов vanilla:alumina_plant

function chain(modes: ResourceModes = {}, extra: Partial<Parameters<typeof buildChainInput>[0]> = {}) {
  const input = buildChainInput({
    targets: [{ resource: "alumina", perDay: ALUMINA }],
    year: 1960,
    quality: 0.6,
    settings: emptySettings(),
    recipe: { alumina: "vanilla:alumina_plant" },
    modes,
    ...extra,
  });
  return { input, result: calculateChain(data, input) };
}
const nodeIn = (r: ReturnType<typeof chain>["result"], id: string) => r.nodes[id]!;

describe("реальная цепочка глинозёма", () => {
  const base = chain();

  it("боксит (промежуточный): частично и весь спрос", () => {
    const part = chain({ bauxite: { mode: "existing", amount: "100", all: false } });
    expect(nodeIn(part.result, "bauxite").existing).toBeCloseTo(100, 9);
    expect(part.result.existing).toEqual([{ resource: "bauxite", available: 100, used: 100 }]);
    expect(part.result.totals.workers).toBeLessThan(base.result.totals.workers);
    expect(nodeIn(part.result, "bauxite").n).toBeCloseTo((nodeIn(base.result, "bauxite").demand - 100) / nodeIn(base.result, "bauxite").outPerBuilding, 9);
    const all = chain({ bauxite: { mode: "existing", amount: "", all: true } });
    expect(all.result.nodes.bauxite).toMatchObject({ isStock: true, built: 0 });
    expect(all.result.buildings["vanilla:bauxite_processing"]).toBeUndefined();
    expect(all.result.rawInputs.some((x) => x.resource === "rawbauxite")).toBe(false);
  });

  it("химикаты: автовыбор — по net, при весь спрос выбора нет", () => {
    const d = nodeIn(base.result, "chemicals").demand;
    const part = chain({ chemicals: { mode: "existing", amount: String(d - 5), all: false } });
    expect(part.result.autoProducers.chemicals?.demand ?? 5).toBeCloseTo(5, 9);
    const all = chain({ chemicals: { mode: "existing", amount: "", all: true } });
    expect(all.result.autoProducers.chemicals).toBeUndefined();
    expect(all.result.buildings["vanilla:chemical_plant"]).toBeUndefined();
    expect(all.result.buildings["dlc3:chemical_plant"]).toBeUndefined();
  });

  it("сырьё при «Исключить сырьё» вкл./выкл.", () => {
    const raw = chain({ rawbauxite: { mode: "existing", amount: "300", all: false } });
    expect(raw.result.rawInputs.find((x) => x.resource === "rawbauxite")!.perDay).toBeCloseTo(nodeIn(base.result, "rawbauxite").demand - 300, 9);
    const off = chain({ rawbauxite: { mode: "existing", amount: "300", all: false } }, { excludeRaw: false });
    const free = chain({}, { excludeRaw: false });
    expect(off.result.buildings["vanilla:bauxite_mine"]!.count).toBeLessThan(free.result.buildings["vanilla:bauxite_mine"]!.count);
  });

  it("питьевая вода: «весь спрос» — станций нет, вода работникам из запаса", () => {
    const wi = chain({ [DRINKING_WATER]: { mode: "existing", amount: "", all: true } });
    expect(wi.result.nodes[DRINKING_WATER]).toMatchObject({ isStock: true, built: 0 });
    expect(wi.result.drinkingWater!.plant).toBeNull();
    expect(Object.keys(wi.result.buildings).some((id) => id.includes("water_treatment"))).toBe(false);
    expect(wi.result.existing.find((e) => e.resource === DRINKING_WATER)!.used).toBeGreaterThan(0);
    const part = chain({ [DRINKING_WATER]: { mode: "existing", amount: "10", all: false } });
    expect(part.result.existing).toContainEqual({ resource: DRINKING_WATER, available: 10, used: 10 });
  });

  it("залежи: заданные шахты остаются построенными при «весь спрос»", () => {
    const deposits = { "vanilla:bauxite_mine": { groups: [{ count: 2, quality: 0.8 }] } };
    const all = chain({ rawbauxite: { mode: "existing", amount: "", all: true } }, { excludeRaw: false, deposits });
    const n = nodeIn(all.result, "rawbauxite");
    expect(n.built).toBe(2);
    expect(n.deposits!.extra.count).toBe(0);
    expect(n.existing).toBeCloseTo(n.demand, 9);
    // Запас частично: дефицит считается от net — дополнительных шахт меньше, чем без запаса.
    const free = chain({}, { excludeRaw: false, deposits });
    const part = chain({ rawbauxite: { mode: "existing", amount: "200", all: false } }, { excludeRaw: false, deposits });
    expect(nodeIn(part.result, "rawbauxite").deposits!.extra.count).toBeLessThanOrEqual(nodeIn(free.result, "rawbauxite").deposits!.extra.count);
  });

  it("«Без излишков» по ресурсу вместе с «Уже есть»", () => {
    const e = chain({ bauxite: { mode: "existing", amount: "100", all: false } }, { exactLoad: true });
    expect(nodeIn(e.result, "bauxite").exactLoad).toBe(true);
    expect(e.result.surplus.find((s) => s.resource === "bauxite")).toBeUndefined();
  });

  it("импорт пользователя и «нет производителя»: разные причины, без ложного предупреждения", () => {
    const r = chain({ bauxite: { mode: "import" } });
    const reasons = Object.fromEntries(r.result.imports.map((i) => [i.resource, i.reason]));
    expect(reasons.bauxite).toBe("user");
    expect(reasons.plants).toBe("noProducer");
    const vm = toViewModel(r.result, data, "ru");
    const text = vm.warnings.join("\n");
    expect(text).not.toContain("Бокситы");
    expect(vm.imports.find((x) => x.resource === "bauxite")!.reasonText).toBe("Выбрано игроком");
    expect(vm.imports.find((x) => x.resource === "plants")!.reasonText).toBe("Калькулятор пока не поддерживает производство этого ресурса.");
    // 2.2c, итерация 3: «нет производителя» — не предупреждение (режим по умолчанию «Импорт»), а справка в «Ресурсах».
    expect(vm.warningItems.some((w) => w.resource === "plants")).toBe(false);
    expect(vm.resources.find((x) => x.resource === "plants")!.importReason).toBe("Калькулятор пока не поддерживает производство этого ресурса.");
  });

  it("таблица: «Уже есть» (в наличии / использовано) и «Всё»", () => {
    const modes: ResourceModes = { bauxite: { mode: "existing", amount: "100", all: false }, chemicals: { mode: "existing", amount: "", all: true } };
    const r = chain(modes);
    const vm = toViewModel(r.result, data, "ru", { modes });
    const bauxite = vm.existing.find((x) => x.resource === "bauxite")!;
    expect(bauxite.text).toMatch(/в наличии 100/);
    expect(bauxite.all).toBe(false);
    const chem = vm.existing.find((x) => x.resource === "chemicals")!;
    expect(chem.all).toBe(true);
    expect(chem.text).toMatch(/^использовано/);
    expect(vm.goals).toEqual(["alumina"]);
    expect(vm.units.bauxite).toBe("т/день");
  });
});

// ---------------------------------------------------------------------------
// Хранение: targets.v2, снимок, «изменено», консоль.
// ---------------------------------------------------------------------------

describe("хранение режимов", () => {
  const modes: ResourceModes = { bauxite: { mode: "existing", amount: "100", all: false }, chemicals: { mode: "existing", amount: "5", all: true }, plants: { mode: "import" } };
  const targets = [{ resource: "alumina", targetMode: "perDay" as const, perDay: "10", buildings: "1" }];

  it("targets.v2: круг запись → чтение; режимы и recipe хранятся рядом (recipe при «Импорт» не стирается)", () => {
    const raw = serializeChain(targets.map((t, key) => ({ ...t, key })), { bauxite: "vanilla:bauxite_processing" }, {}, modes);
    expect(parseChain(raw)).toMatchObject({ recipe: { bauxite: "vanilla:bauxite_processing" }, modes });
    // Ключ тот же, старый ключ без поля читается молча.
    expect(parseChain(JSON.stringify({ targets, recipe: {}, exactLoad: {} })).modes).toEqual({});
    // Неверные записи отбрасываются; число из файла приводится к строке.
    const bad = parseChain(JSON.stringify({ targets, modes: { a: { mode: "wat" }, b: 5, c: { mode: "existing", amount: 7 }, d: { mode: "import" } } }));
    expect(bad.modes).toEqual({ c: { mode: "existing", amount: "7", all: false }, d: { mode: "import" } });
  });

  it("пустые записи («Уже есть» без числа и без «весь спрос») чистятся при сохранении", () => {
    const raw = serializeChain(targets.map((t, key) => ({ ...t, key })), {}, {}, { a: { mode: "existing", amount: "", all: false }, b: { mode: "existing", amount: "0", all: false }, c: { mode: "existing", amount: "3,5", all: false } });
    expect(parseChain(raw).modes).toEqual({ c: { mode: "existing", amount: "3,5", all: false } });
    expect(pruneModes({ a: { mode: "import" } })).toEqual({ a: { mode: "import" } });
  });

  it("modesToInput: Импорт → imports; число (запятая) → N; «весь спрос» → all; неверное — нет записи", () => {
    expect(modesToInput({ ...modes, x: { mode: "existing", amount: "abc", all: false }, y: { mode: "existing", amount: "2,5", all: false } })).toEqual({
      imports: ["plants"],
      existing: { bauxite: 100, chemicals: "all", y: 2.5 },
    });
    expect(parseAmount(" 1,5 ")).toBe(1.5);
    expect(parseAmount("-1")).toBeNull();
  });

  it("setMode: «Строить» убирает запись, другие не трогает", () => {
    expect(setMode(modes, "bauxite", null)).toEqual({ chemicals: modes.chemicals, plants: modes.plants });
    expect(setMode({}, "a", { mode: "import" })).toEqual({ a: { mode: "import" } });
  });

  const state = (patch: Partial<ChainSnapshotState> = {}): ChainSnapshotState => ({
    ...chainStateOf({}, { targets, recipe: {}, exactLoad: {}, modes }),
    ...patch,
  });

  it("снимок: круг сохранить → загрузить", () => {
    const snap = makeSnapshot(state(), "x", { now: new Date("2026-12-07T00:00:00Z"), newId: () => "id" });
    expect(snap.version).toBe(4);
    const back = parseSnapshot(JSON.parse(JSON.stringify(snap)), { now: new Date(), newId: () => "n" });
    expect(back.ok && back.value.state.modeByResource).toEqual(modes);
    expect(back.ok && back.warnings).toEqual([]);
    const { targetsV2 } = applySnapshot({}, snap);
    expect(parseChain(targetsV2).modes).toEqual(modes);
  });

  it("старый снимок без поля читается молча", () => {
    const old = JSON.parse(JSON.stringify(makeSnapshot(state(), "x", { now: new Date(), newId: () => "id" }))) as { state: Record<string, unknown> };
    delete old.state.modeByResource;
    const r = normalizeState(old.state);
    expect(r.state.modeByResource).toEqual({});
    expect(r.warnings).toEqual([]);
  });

  it("неверное поле — предупреждение; неизвестный ресурс — предупреждение по образцу unknownExactResource", () => {
    const s = JSON.parse(JSON.stringify(makeSnapshot(state(), "x", { now: new Date(), newId: () => "id" }))) as { state: Record<string, unknown> };
    s.state.modeByResource = { ok: { mode: "import" }, broken: 5 };
    expect(normalizeState(s.state).warnings).toContainEqual({ kind: "badField", field: "modeByResource" });
    const checked = checkState(data, state({ modeByResource: { bauxite: { mode: "import" }, nonexistent: { mode: "import" } } }));
    expect(checked.state.modeByResource).toEqual({ bauxite: { mode: "import" } });
    const w = checked.warnings.find((x) => x.kind === "unknownModeResource")!;
    expect(w).toEqual({ kind: "unknownModeResource", resource: "nonexistent" });
    expect(warningText(w, data, "ru")).toContain("nonexistent");
    expect(warningText({ kind: "badField", field: "modeByResource" }, data, "en")).toContain("Resource modes");
  });

  it("«изменено» учитывает режимы; пустые записи не делают цепочку изменённой", () => {
    const a = state({ modeByResource: {} });
    expect(isChainModified(state({ modeByResource: { bauxite: { mode: "import" } } }), a)).toBe(true);
    expect(isChainModified(state({ modeByResource: { bauxite: { mode: "existing", amount: "", all: false } } }), a)).toBe(false);
    expect(isChainModified(state({ modeByResource: { bauxite: { mode: "existing", amount: "5", all: false } } }), state({ modeByResource: { bauxite: { mode: "existing", amount: "6", all: false } } }))).toBe(true);
  });
});

describe("консоль: have: и import:", () => {
  it("разбор и ошибки", () => {
    expect(parseModeArgs(["have:bauxite=50", "have:chemicals=all", "import:plants"])).toEqual({ existing: { bauxite: 50, chemicals: "all" }, imports: ["plants"] });
    for (const a of [["have:x"], ["have:x="], ["have:=1"], ["have:x=0"], ["have:x=-2"], ["have:x=abc"], ["import:"], ["have:x=1", "import:x"]]) {
      expect(typeof parseModeArgs(a), a.join(" ")).toBe("string");
    }
  });

  it("в любом месте строки; не мешает целям", () => {
    const r = parseChainArgs(["have:bauxite=50", "alumina:6b", "import:plants", "1970"]);
    expect(r).toMatchObject({ ok: true, args: { year: 1970, existing: { bauxite: 50 }, imports: ["plants"], targets: [{ resource: "alumina", mode: "buildings", value: 6 }] } });
    expect(parseChainArgs(["alumina:6b", "have:x"])).toMatchObject({ ok: false });
  });
});
