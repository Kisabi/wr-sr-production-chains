import { describe, expect, it } from "vitest";
import { emptyChainResult, type ChainNode, type ChainResult, type GameData } from "../src/core";
import { buildingLevels } from "../src/ui/levels";

const node = (resource: string, producerId: string | null, inputs: string[] = [], extra: Partial<ChainNode> = {}): ChainNode => ({
  resource, demand: 1, producerId, outPerBuilding: 1, n: 1, built: 1, isImport: producerId === null, isRaw: false, isStock: false, existing: 0, load: 1, exactLoad: false,
  importPerDay: 0, inputs: inputs.map((r) => ({ resource: r, perDay: 1, cycle: false })), warnings: [], ...extra,
});

function result(nodes: ChainNode[], targets: string[]): ChainResult {
  const r = emptyChainResult();
  for (const n of nodes) {
    r.nodes[n.resource] = n;
    if (n.producerId) r.buildings[n.producerId] = { ...r.totals, count: 1, load: 1, produced: [], demand: [] };
  }
  r.targets = targets.map((t) => ({ resource: t, perDay: 1, producerId: r.nodes[t]!.producerId, outPerBuilding: 1 }));
  return r;
}

const data = (ids: string[], treatment: string[] = []) =>
  ({ buildings: Object.fromEntries(ids.map((id) => [id, { id, kind: treatment.includes(id) ? "waterTreatment" : "factory" }])) }) as unknown as GameData;
const lv = (l: ReturnType<typeof buildingLevels>) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, v.level]));

describe("buildingLevels", () => {
  it("уровень — длиннейший путь от цели; здание, кормящее две ветки, — на самом глубоком уровне", () => {
    // T ← A, B; A ← B; B ← C
    const r = result([node("t", "T", ["a", "b"]), node("a", "A", ["b"]), node("b", "B", ["c"]), node("c", "C")], ["t"]);
    expect(lv(buildingLevels(r, data(["T", "A", "B", "C"])))).toEqual({ T: 0, A: 1, B: 2, C: 3 });
  });

  it("две цели: общий поставщик — по самому длинному пути", () => {
    const r = result([node("x", "X", ["m"]), node("y", "Y", ["z"]), node("z", "Z", ["m"]), node("m", "M")], ["x", "y"]);
    expect(lv(buildingLevels(r, data(["X", "Y", "Z", "M"])))).toEqual({ X: 0, Y: 0, Z: 1, M: 2 });
  });

  it("водоочистная — на самом глубоком уровне основной цепочки, её поставщики ниже; помечена common", () => {
    const r = result([node("t", "T", ["a", "drinking_water"]), node("a", "A", ["b"]), node("b", "B"), node("drinking_water", "W", ["chem"]), node("chem", "C")], ["t"]);
    const l = buildingLevels(r, data(["T", "A", "B", "W", "C"], ["W"]));
    expect(lv(l)).toEqual({ T: 0, A: 1, B: 2, W: 2, C: 3 });
    expect(l.W!.common).toBe(true);
    expect(l.A!.common).toBe(false);
  });

  it("недостижимое от целей здание — на самом глубоком уровне", () => {
    const r = result([node("t", "T", ["a"]), node("a", "A"), node("q", "Q")], ["t"]);
    const l = buildingLevels(r, data(["T", "A", "Q"]));
    expect(lv(l)).toEqual({ T: 0, A: 1, Q: 1 });
    expect(l.Q!.common).toBe(true);
  });

  it("рёбра-циклы, импорт и сырьё не учитываются; цикл не зацикливает расчёт", () => {
    const r = result(
      [node("t", "T", ["a", "raw"]), node("a", "A", ["t"]), node("raw", "R", [], { isRaw: true })],
      ["t"],
    );
    r.nodes.a!.inputs[0]!.cycle = true;
    const l = buildingLevels(r, data(["T", "A", "R"]));
    expect(l.T!.level).toBe(0);
    expect(l.A!.level).toBe(1);
    // Настоящий цикл без пометки — число проходов ограничено.
    r.nodes.a!.inputs[0]!.cycle = false;
    expect(() => buildingLevels(r, data(["T", "A", "R"]))).not.toThrow();
  });
});
