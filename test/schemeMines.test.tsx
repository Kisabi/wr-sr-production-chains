// S-124: подпись узла схемы с шахтами нескольких типов — «N шахт, 2 типа», разбивка по типам в подсказке.
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, type Deposits, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { nodeLines } from "../src/ui/components/Scheme";
import { MineTypes, Scheme } from "../src/ui/components/Scheme";
import { formatMineTypes, formatMines } from "../src/ui/format";
import { buildingLabels } from "../src/ui/names";
import { sankeyModel } from "../src/ui/sankey";
import type { LabelNode } from "../src/ui/sankeyLayout";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const COAL = "vanilla:coal_mine";
const ES = "dlc3:mine_coal";
const both: Deposits = { [COAL]: { groups: [{ count: 2, quality: 1 }], rest: 0.5 }, [ES]: { groups: [{ count: 1, quality: 0.8 }] } };
const run = (deposits: Deposits, perDay: number) => calculateChain(data, { targets: [{ resource: "rawcoal", perDay }], year: 1970, quality: 0.6, recipe: {}, imports: [], deposits, producerMode: "fixed" });
const lines = (lang: "ru" | "en", n: LabelNode, expanded = false) => nodeLines({ t: dicts[lang], lang, data, labels: buildingLabels(data, lang), nameMode: "iconName", expanded }, n);
const laid = (n: object): LabelNode => ({ ...n, inPerDay: 0, outPerDay: 0 }) as LabelNode;

describe("модель схемы: шахты нескольких типов", () => {
  it("два типа: built — все шахты узла, mines — по типам", () => {
    const r = run(both, 6000);
    const node = sankeyModel(r, data, { showWater: false }).nodes.find((n) => n.kind === "building" && n.buildingId === r.nodes.rawcoal!.producerId)!;
    const total = r.nodes.rawcoal!.built;
    expect(total).toBeGreaterThan(3);
    expect(node.built).toBe(total);
    expect(node.mines!.reduce((s, m) => s + m.count, 0)).toBe(total);
    expect(node.mines!.map((m) => m.buildingId).sort()).toEqual([COAL, ES].sort());
  });

  it("один тип — как раньше: без mines, built — число зданий типа", () => {
    const r = run({ [COAL]: both[COAL]! }, 6000);
    const node = sankeyModel(r, data, { showWater: false }).nodes.find((n) => n.kind === "building")!;
    expect(node.mines).toBeUndefined();
    expect(node.built).toBe(r.buildings[COAL]!.count);
  });
});

describe("подпись и подсказка", () => {
  const r = run(both, 6000);
  const model = sankeyModel(r, data, { showWater: false });
  const node = laid(model.nodes.find((n) => n.kind === "building" && n.mines)!);
  const N = r.nodes.rawcoal!.built;

  it("«N шахт, 2 типа» / «N mines, 2 types»; с развёрнутой схемой — и загрузка", () => {
    expect(lines("ru", node).sub).toBe(`${formatMines(N, "ru")}, 2 типа`);
    expect(lines("en", node).sub).toBe(`${formatMines(N, "en")}, 2 types`);
    expect(lines("ru", { ...node, load: 0.5 }, true).sub).toContain(" · ");
    const one = laid({ id: "b:x", kind: "building", buildingId: COAL, built: 3, load: 1 });
    expect(lines("ru", one).sub).toBeUndefined();
  });

  it("формы числа: 1 шахта, 3 шахты, 5 шахт; 2 типа, 5 типов", () => {
    expect([1, 3, 5].map((n) => formatMines(n, "ru"))).toEqual(["1 шахта", "3 шахты", "5 шахт"]);
    expect([2, 5].map((n) => formatMineTypes(n, "ru"))).toEqual(["2 типа", "5 типов"]);
  });

  it("в подсказке узла — название и число шахт каждого типа", () => {
    const html = render(<MineTypes mines={node.mines!} labels={buildingLabels(data, "ru")} lang="ru" />);
    for (const m of node.mines!) expect(html).toContain(`${buildingLabels(data, "ru")[m.buildingId]!.short}: ${formatMines(m.count, "ru")}`);
  });

  it("на схеме — подпись узла и значок ×N", () => {
    const props = { t: dicts.ru, lang: "ru" as const, data, result: r, cards: {}, nameMode: "iconName" as const, showWater: false, onShowWater: () => {}, initialSize: { width: 1200, height: 600 } };
    const html = render(<Scheme {...props} />);
    expect(html).toContain("2 типа");
    expect(html).toContain(`×${N}`);
  });
});
