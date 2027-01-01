import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculateChain, type ChainInput, type GameData } from "../src/core";
import { sankeyModel, withoutSurplus } from "../src/ui/sankey";
import { toViewModel } from "../src/ui/viewModel";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const classic = "vanilla:oil_rafinery_v2", space = "dlc5:refinery";
const target = (resource: string, perDay: number) => ({ resource, perDay });
const fuel = target("fuel", 25), bitumen = target("bitumen", 10);
const run = (targets: ChainInput["targets"], extra: Partial<ChainInput> = {}) =>
  calculateChain(data, { targets, recipe: {}, year: 1960, quality: 1, exactLoad: true, imports: [], ...extra });

describe("A6а · S-129 и S-16 — совместный выпуск НПЗ", () => {
  it.each([classic, "vanilla:oil_rafinery"])("%s — совместный заказ расходует столько же, сколько ведущий выход", id => {
    const recipe = { fuel: id, bitumen: id };
    const opts = { recipe, water: { treat: true, quality: 0.9, skipTreatmentConsumables: false } };
    const single = run([fuel], opts);
    for (const targets of [[fuel, bitumen], [bitumen, fuel]]) {
      const r = run(targets, opts);
      expect(r.buildings[id]).toMatchObject({ count: 1, workers: 100, load: 0.2, jointRefinery: true,
        produced: [fuel, target("bitumen", 15)], demand: [fuel, bitumen] });
      expect(r.surplus.find(x => x.resource === "bitumen")?.perDay).toBeCloseTo(5);
      expect(r.nodes.oil.demand).toBeCloseTo(single.nodes.oil.demand, 10); // Химикаты служб тоже требуют нефти.
      expect(r.trees.reduce((sum, tree) => sum + tree.inputs[0]!.perDay, 0)).toBeCloseTo(50);
      for (const k of ["totals", "staffing", "waterServices", "waste", "wastePath", "utilities"] as const)
        expect(r[k]).toEqual(single[k]);
      const model = sankeyModel(r, data, { showWater: true });
      const oil = model.links.filter(l => l.target === "b:" + id && l.resource === "oil");
      expect(oil).toHaveLength(1);
      expect(oil[0]!.perDay).toBeCloseTo(50);
      expect(model.links.find(l => l.target === "tgt:bitumen")?.perDay).toBeCloseTo(15);
      expect(withoutSurplus(model).links.filter(l => l.source === "b:" + id).map(l => l.perDay).sort()).toEqual([15, 25]);
      for (const lang of ["ru", "en"] as const) {
        const row = toViewModel(r, data, lang).buildings.find(b => b.id === id)!;
        expect(row.output!.main.map(x => x.resource)).toEqual(["fuel", "bitumen"]);
        expect(row.output!.side).toEqual([]);
        expect(row.output!.load).toContain("20");
      }
    }
  });

  it("битум определяет загрузку, полная мощность любого выхода имеет приоритет", () => {
    const targets = [target("fuel", 10), target("bitumen", 30)];
    const r = run(targets);
    expect(r.buildings[classic]).toMatchObject({ count: 1, load: 0.4, workers: 200 });
    expect(r.surplus).toContainEqual(target("fuel", 40));
    for (const key of ["fuel", "bitumen"]) {
      const full = run(targets, { exactLoadOverrides: { [key]: false } });
      expect(full.nodes.fuel.exactLoad || full.nodes.bitumen.exactLoad).toBe(false);
      expect(full.nodes.oil.demand).toBe(250);
      expect(full.buildings[classic]).toMatchObject({ count: 1, workers: 500, produced: [target("fuel", 125), target("bitumen", 75)] });
    }
  });

  it("два и три здания требуют три установки, даже если цели переставлены", () => {
    const a = target("fuel", 250), b = target("bitumen", 225);
    for (const targets of [[a, b], [b, a]]) {
      const r = run(targets);
      expect(r.nodes.fuel.built).toBe(3);
      expect(r.nodes.bitumen.built).toBe(3);
      expect(r.nodes.oil.demand).toBe(750);
      expect(r.buildings[classic].workers).toBe(1500);
      expect(r.surplus).toContainEqual(target("fuel", 125));
    }
  });

  it("три выхода Space Program — автовыбор, закрепление и выключенное DLC", () => {
    const targets = [target("fuel", 18), bitumen, target("kerosene", 15)];
    const recipe = { fuel: space, bitumen: space, kerosene: space };
    for (const r of [run(targets, { recipe }), run(targets, { producerMode: "minWorkers" }), run(targets, { recipe, dlcs: [] })]) {
      expect(r.buildings[space]).toMatchObject({ load: 0.25, count: 1, workers: 113, professors: 13, produced: targets });
      expect(r.nodes.oil.demand).toBeCloseTo(57);
      expect(r.surplus).toEqual([]);
    }
    expect(run(targets, { recipe, dlcs: [] }).warnings.filter(w => w.code === "dlcRequired")).toHaveLength(1);
    const off = run(targets, { dlcs: [] });
    expect(off.nodes.kerosene.isImport).toBe(true);
    expect(off.buildings[space]).toBeUndefined();
    expect(off.buildings[classic].count).toBe(1);
  });

  it("автовыбор не меняет закреплённый рецепт, смешанные цели используют максимум", () => {
    const mixed = run([target("fuel", 250), target("bitumen", 187.5)], { recipe: { fuel: classic } });
    expect(mixed.buildings[classic]).toMatchObject({ count: 3, workers: 1250 });
    expect(mixed.nodes.oil.demand).toBeCloseTo(625);
    const auto = run([target("fuel", 100), bitumen], { producerMode: "minWorkers" });
    expect(auto.nodes.fuel.producerId).toBe(classic);
    expect(auto.nodes.bitumen.producerId).toBe(space);
    expect(auto.nodes.oil.demand).toBeCloseTo(257);
    const pinned = run([target("fuel", 100), bitumen], { producerMode: "minWorkers", recipe: { bitumen: classic } });
    expect(pinned.buildings[classic].count).toBe(1);
    expect(pinned.nodes.oil.demand).toBeCloseTo(200);
  });

  it("A1 — при нулевом вывозе остаётся только избыток совместного выпуска", () => {
    const udmh = target("udmh", 10);
    const goal = { ...target("fuel", 8), coversChain: true };
    for (const targets of [[goal, udmh, bitumen], [bitumen, udmh, goal]]) {
      const r = run(targets, { imports: ["chemicals"] });
      const m = sankeyModel(r, data, { showWater: false });
      const sink = m.nodes.find(n => n.id === "tgt:fuel")!;
      expect(sink.surplusOnly).toBe(true);
      expect(sink.balance?.internal).toBeCloseTo(8);
      expect(sink.balance?.surplus).toBeCloseTo(125 * 10 / 75 - 8);
      expect(m.links.filter(l => l.target === sink.id)).toHaveLength(1);
      expect(withoutSurplus(m).links.some(l => l.target === sink.id)).toBe(true);
      expect(m.nodes.some(n => n.id === "sur:fuel")).toBe(false);
    }
  });

  it("разные назначения сохраняются даже при достаточном побочном выпуске", () => {
    const r = run([fuel, bitumen], { recipe: { fuel: classic, bitumen: space } });
    expect(r.buildings[classic].workers).toBe(100);
    expect(r.buildings[space].workers).toBe(113);
    expect(r.nodes.oil.demand).toBeCloseTo(107);
    expect(r.surplus).toEqual(expect.arrayContaining([target("bitumen", 15), target("fuel", 18), target("kerosene", 15)]));
    const links = sankeyModel(r, data, { showWater: false }).links;
    expect(links.filter(l => l.target === "tgt:bitumen").map(l => l.source).sort()).toEqual(["b:" + space, "b:" + classic].sort());
    expect(links.some(l => l.target === "sur:bitumen")).toBe(false);
  });

  it("внутренний спрос, вывоз и запасы учитываются до выбора общей мощности", () => {
    const udmh = target("udmh", 10); // 8 т топлива
    const opts = { imports: ["chemicals"], existing: { fuel: 3 } };
    const r = run([bitumen, udmh, fuel], opts);
    expect(r.nodes.oil.demand).toBeCloseTo(60);
    expect(r.nodes.fuel.existing).toBe(3);
    const cover = run([{ ...fuel, coversChain: true }, udmh, bitumen], opts);
    expect(cover.nodes.oil.demand).toBeCloseTo(50);
    const graph = sankeyModel(cover, data, { showWater: false });
    expect(graph.links.find(l => l.target === "tgt:fuel")?.perDay).toBeCloseTo(20);
    expect(graph.links.find(l => l.source === "stk:fuel")?.perDay).toBeCloseTo(3);
    for (const patch of [{ existing: { fuel: 8 } }, { imports: ["chemicals", "fuel"] }]) {
      const separate = run([udmh, bitumen], { imports: ["chemicals"], ...patch });
      expect(separate.buildings[classic].demand).toEqual([bitumen]);
      expect(separate.surplus.find(x => x.resource === "fuel")?.perDay).toBeCloseTo(125 * 10 / 75);
    }
  });
});
