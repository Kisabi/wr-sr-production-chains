// Колонки, упорядочивание и подсчёт пересечений схемы (ui/sankey.ts), размеры раскладки и подписей (ui/sankeyLayout.ts).
import { describe, expect, it } from "vitest";
import { countCrossings, orderColumns, rankPositions, schemeColumns, type SankeyLink, type SankeyModel, type SankeyNode } from "../src/ui/sankey";
import { labelLimits, layoutSankey, LABEL_GAP, LAST_LABEL_MAX, linkWeight, MIN_LINK_PX, MIN_SCHEME_HEIGHT, MIN_WIDTH_SHARE, NARROW_COLUMN, NODE_SIZES, NODE_WIDTH, WIDTH_EXPONENT } from "../src/ui/sankeyLayout";
import { fitText, textWidth } from "../src/ui/textWidth";

const layerMap = (cols: string[][]) => new Map(cols.flatMap((c, i) => c.map((id) => [id, i] as const)));

describe("countCrossings", () => {
  it("перевёрнутый порядок: каждая пара пересекается; прямой — ни одна", () => {
    const links = [{ source: "a", target: "z" }, { source: "b", target: "y" }, { source: "c", target: "x" }];
    const bad = [["a", "b", "c"], ["x", "y", "z"]];
    expect(countCrossings(links, layerMap(bad), rankPositions(bad))).toBe(3);
    const good = [["a", "b", "c"], ["z", "y", "x"]];
    expect(countCrossings(links, layerMap(good), rankPositions(good))).toBe(0);
  });

  it("ленты из одного узла не пересекаются у него", () => {
    const links = [{ source: "a", target: "x" }, { source: "a", target: "y" }];
    const cols = [["a"], ["y", "x"]];
    expect(countCrossings(links, layerMap(cols), rankPositions(cols))).toBe(0);
  });

  it("длинная лента считается во всех промежутках, через которые идёт (линейно)", () => {
    // a (0, верх) → t (2): на колонке 1 лента в 0,5; b → n (1, низ) → u (2).
    const links = [{ source: "a", target: "t" }, { source: "b", target: "n" }, { source: "n", target: "u" }];
    const bad = [["a", "b"], ["m", "n"], ["u", "t"]];
    // 0–1: a 0,25 → 0,5, b 0,75 → 0,75 — нет; 1–2: a 0,5 → 0,75, n 0,75 → 0,25 — пересечение.
    expect(countCrossings(links, layerMap(bad), rankPositions(bad))).toBe(1);
    const good = [["a", "b"], ["m", "n"], ["t", "u"]];
    expect(countCrossings(links, layerMap(good), rankPositions(good))).toBe(0);
  });
});

describe("orderColumns", () => {
  // Три колонки, порядок заведомо плохой: всё перепутано.
  const cols = [["a", "b", "c", "d"], ["p", "q", "r", "s"], ["w", "x", "y", "z"]];
  const links = [
    { source: "a", target: "s", weight: 3 }, { source: "b", target: "r", weight: 1 }, { source: "c", target: "q", weight: 2 },
    { source: "d", target: "p", weight: 1 }, { source: "s", target: "w", weight: 3 }, { source: "r", target: "y", weight: 1 },
    { source: "q", target: "z", weight: 2 }, { source: "p", target: "x", weight: 1 }, { source: "a", target: "z", weight: 1 },
  ];

  it("после упорядочивания пересечений меньше", () => {
    const res = orderColumns(cols, links);
    expect(res.before).toBe(countCrossings(links, layerMap(cols), rankPositions(cols)));
    expect(res.before).toBeGreaterThan(0);
    expect(res.after).toBeLessThan(res.before);
    expect(res.after).toBe(countCrossings(links, layerMap(res.columns), rankPositions(res.columns)));
    // Узлы не теряются и не переходят в другие колонки.
    res.columns.forEach((c, i) => expect([...c].sort()).toEqual([...cols[i]!].sort()));
  });

  it("закреплённые узлы сохраняют свой взаимный порядок", () => {
    const pin = new Map([["w", 0], ["x", 1], ["y", 2], ["z", 3]]);
    const res = orderColumns(cols, links, { pinned: (id) => pin.get(id) });
    expect(res.columns[2]).toEqual(["w", "x", "y", "z"]);
    expect(res.after).toBeLessThanOrEqual(res.before);
  });

  it("порядок уже без пересечений не меняется к худшему", () => {
    const good = [["a"], ["b", "c"]];
    const res = orderColumns(good, [{ source: "a", target: "b" }, { source: "a", target: "c" }]);
    expect(res.after).toBe(0);
  });
});

const node = (id: string, kind: SankeyNode["kind"], order?: number): SankeyNode => ({ id, kind, ...(order !== undefined ? { order } : {}) });
const link = (source: string, target: string, v = 1): SankeyLink => ({ source, target, resource: "r", perDay: v, unit: "t", layoutValue: v });
const model = (nodes: SankeyNode[], links: SankeyLink[]): SankeyModel => ({ nodes, links, showWater: false, waterForced: false, hiddenBuildings: 0, waterScale: 1 });

describe("schemeColumns", () => {
  // raw:x → b1 → b2 → b3 → tgt; raw:y → b3 (поздний потребитель); b1 → sur (излишек); imp:w → workers.
  const m = model(
    [node("raw:x", "raw"), node("raw:y", "raw"), node("b1", "building"), node("b2", "building"), node("b3", "building"), node("tgt", "target", 0),
      node("sur", "surplus"), node("imp:w", "import"), node("workers", "workersWater")],
    [link("raw:x", "b1"), link("b1", "b2"), link("b2", "b3"), link("raw:y", "b3"), link("b3", "tgt"), link("b1", "sur"), link("imp:w", "workers")],
  );
  const { layer, columns } = schemeColumns(m);

  it("здания по глубине, цель в последней колонке", () => {
    expect(columns).toBe(5);
    expect([layer.get("b1"), layer.get("b2"), layer.get("b3"), layer.get("tgt")]).toEqual([1, 2, 3, 4]);
  });

  it("источник — на колонку левее самого левого потребителя", () => {
    expect(layer.get("raw:x")).toBe(0);
    expect(layer.get("raw:y")).toBe(2);
  });

  it("излишек — правее своего здания; «Рабочим» без зданий — в последней колонке", () => {
    expect(layer.get("sur")).toBe(2);
    expect(layer.get("workers")).toBe(4);
    expect(layer.get("imp:w")).toBe(3);
  });
});

describe("layoutSankey: размеры", () => {
  // 5 колонок, в самой высокой — k узлов.
  const tall = (k: number) => {
    const nodes = [node("b0", "building"), node("t", "target", 0)];
    const links = [link("b0", "t", k)];
    for (let i = 0; i < k; i++) {
      nodes.push(node(`raw:${i}`, "raw"));
      links.push(link(`raw:${i}`, "b0", 1));
    }
    return model(nodes, links);
  };

  it("ширина = контейнер (≥ 900 px), все узлы внутри", () => {
    const l = layoutSankey(tall(3), 1280, 700);
    expect(l.width).toBe(1280);
    expect(l.height).toBe(700);
    for (const n of l.nodes) {
      expect(n.x0).toBeGreaterThanOrEqual(0);
      expect(n.x1).toBeLessThanOrEqual(l.width);
      expect(n.by0).toBeGreaterThanOrEqual(0);
      expect(n.by1).toBeLessThanOrEqual(l.height);
    }
    // Последняя колонка — у правого края, за ней место под подписи (без оценки — 120 px).
    expect(Math.max(...l.nodes.map((n) => n.x1))).toBeCloseTo(1280 - 8 - l.lastLabelMax - 2 * LABEL_GAP, 6);
  });

  it("узкий экран — не меньше 160 px на колонку", () => {
    const l = layoutSankey(tall(3), 375, 600);
    expect(l.spacing).toBeGreaterThanOrEqual(NARROW_COLUMN - 1e-6);
  });

  it("высота не меньше 480 px", () => {
    expect(layoutSankey(tall(2), 1280, 200).height).toBe(MIN_SCHEME_HEIGHT);
  });

  it("не помещается — уменьшенные блоки; не помещаются и они — схема выше окна", () => {
    expect(layoutSankey(tall(4), 1280, 600).sizes).toBe(NODE_SIZES.normal);
    const mid = layoutSankey(tall(9), 1280, 600);
    expect(mid.sizes).toBe(NODE_SIZES.compact);
    expect(mid.height).toBe(600);
    const big = layoutSankey(tall(30), 1280, 600);
    expect(big.sizes).toBe(NODE_SIZES.compact);
    expect(big.height).toBeGreaterThan(600);
    // Блоки соседей не перекрываются.
    const col = big.nodes.filter((n) => n.layer === 0).sort((a, b) => a.by0 - b.by0);
    for (let i = 1; i < col.length; i++) expect(col[i]!.by0).toBeGreaterThanOrEqual(col[i - 1]!.by1 - 1e-6);
  });

  it("лента через несколько колонок помечена long", () => {
    const m = model([node("raw:a", "raw"), node("b1", "building"), node("b2", "building"), node("t", "target", 0)], [link("raw:a", "b1"), link("b1", "b2"), link("b2", "t"), link("b1", "t")]);
    const l = layoutSankey(m, 1000, 600);
    expect(l.links.filter((x) => x.long).map((x) => `${x.source}>${x.target}`)).toEqual(["b1>t"]);
  });
});

describe("подписи последней колонки справа: место под них", () => {
  const m = model([node("raw:a", "raw"), node("b1", "building"), node("t", "target", 0)], [link("raw:a", "b1"), link("b1", "t")]);

  it("место — по самой широкой подписи последней колонки, колонки сжимаются", () => {
    const l = layoutSankey(m, 1000, 600, false, (n) => (n.kind === "target" ? 90 : 500));
    expect(l.lastLabelMax).toBe(90);
    const last = l.nodes.find((n) => n.id === "t")!;
    expect(last.x1 + LABEL_GAP + l.lastLabelMax).toBeLessThanOrEqual(l.width - 8 + 1e-6);
    expect(last.x1).toBeCloseTo(1000 - 8 - 90 - 2 * LABEL_GAP, 6);
  });

  it("не больше LAST_LABEL_MAX и четверти ширины", () => {
    expect(layoutSankey(m, 1000, 600, false, () => 900).lastLabelMax).toBe(LAST_LABEL_MAX);
    expect(layoutSankey(m, 600, 600, false, () => 900).lastLabelMax).toBe(150);
  });

  it("labelLimits: до следующей колонки минус 16 px, в последней — отведённое место", () => {
    const l = layoutSankey(m, 1000, 600, false, () => 80);
    const lim = labelLimits(l);
    expect(lim.get("raw:a")).toBeCloseTo(l.spacing - NODE_WIDTH - 2 * LABEL_GAP, 6);
    expect(lim.get("t")).toBe(80);
  });
});

describe("толщина лент сжата", () => {
  it("лента в 1000 раз больше — шире примерно в 10 раз (степень 0,33), тонкие не исчезают", () => {
    expect(WIDTH_EXPONENT).toBe(0.33);
    const m = model(
      [node("raw:a", "raw"), node("raw:b", "raw"), node("b1", "building"), node("t", "target", 0)],
      [link("raw:a", "b1", 1000), link("raw:b", "b1", 1), link("b1", "t", 1001)],
    );
    const l = layoutSankey(m, 1000, 600);
    const w = (s: string) => l.links.find((x) => x.source === s)!.width;
    expect(w("raw:a") / w("raw:b")).toBeGreaterThan(5);
    expect(w("raw:a") / w("raw:b")).toBeLessThan(11);
    for (const x of l.links) expect(x.width).toBeGreaterThanOrEqual(MIN_LINK_PX);
  });

  it("linkWeight: монотонна, ниже минимума от самой толстой ленты не опускается", () => {
    const max = 1000;
    const flows = [0, 0.001, 0.01, 0.1, 1, 10, 100, 1000];
    const ws = flows.map((f) => linkWeight(f, max));
    for (let i = 1; i < ws.length; i++) expect(ws[i]!).toBeGreaterThanOrEqual(ws[i - 1]!);
    const floor = MIN_WIDTH_SHARE * Math.pow(max, WIDTH_EXPONENT);
    expect(ws[0]).toBeCloseTo(floor, 9);
    for (const w of ws) expect(w).toBeGreaterThanOrEqual(floor - 1e-12);
    expect(ws[ws.length - 1]).toBeCloseTo(Math.pow(max, WIDTH_EXPONENT), 9);
  });
});

describe("textWidth / fitText", () => {
  it("помещается — без изменений, иначе многоточие и не шире предела", () => {
    expect(fitText("Сталь", 200, 12)).toBe("Сталь");
    const s = fitText("Малая станция водоподготовки", 100, 12);
    expect(s.endsWith("…")).toBe(true);
    expect(textWidth(s, 12)).toBeLessThanOrEqual(100);
    expect(fitText("Сталь", 0, 12)).toBe("");
  });
});
