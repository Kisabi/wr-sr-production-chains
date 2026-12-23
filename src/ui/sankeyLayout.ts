// Раскладка схемы: d3-sankey считает только вертикальные позиции узлов и лент; колонки и порядок в колонках — свои
// (schemeColumns, orderColumns в ui/sankey.ts); отрисовка — components/Scheme.tsx.
import { sankey, sankeyLinkHorizontal, type SankeyGraph } from "d3-sankey";
import { countCrossings, orderColumns, schemeColumns, type SankeyLink, type SankeyModel, type SankeyNode } from "./sankey";

/** Ширина блока узла, px. */
export const NODE_WIDTH = 40;
/** Размеры узла: обычные и уменьшенные (если обычные не помещаются по высоте). padding ≥ minHeight + 12: блоки тонких соседей не перекрываются, подписи (2 строки, ≈ 34 px) тоже. */
export interface NodeSizes {
  /** Минимальная видимая высота блока. */
  minHeight: number;
  icon: number;
  /** Зазор между полосами узлов в колонке. */
  padding: number;
}
export const NODE_SIZES: { normal: NodeSizes; compact: NodeSizes } = {
  normal: { minHeight: 40, icon: 32, padding: 52 },
  compact: { minHeight: 28, icon: 24, padding: 38 },
};
/** Окно уже — горизонтальная прокрутка и не меньше NARROW_COLUMN px на колонку (та же граница, что у раскладки страницы в app.css). */
export const NARROW_WIDTH = 900;
export const NARROW_COLUMN = 160;
/** Высота схемы не меньше, px. */
export const MIN_SCHEME_HEIGHT = 480;
/** Полоса на узел самой высокой колонки, не меньше, px (сверх padding): иначе ленты слишком тонкие. */
const MIN_BAND = 20;
/** Поле SVG слева и справа. */
const MARGIN_X = 8;
/** Половина высоты подписи из двух строк (12 + 11 px, межстрочный 1,3em) с запасом. */
export const LABEL_HALF_HEIGHT = 17;
/** Отступ подписи от блока и от следующей колонки, px (сумма — 16 px из «расстояние до колонки минус 16»). */
export const LABEL_GAP = 8;
/** Место справа под подписи последней колонки: не больше LAST_LABEL_MAX px и четверти ширины; без оценки — LAST_LABEL_DEFAULT. */
export const LAST_LABEL_MAX = 200;
const LAST_LABEL_DEFAULT = 120;
/**
 * Толщина ленты (одно место для обеих схем): ∝ поток^WIDTH_EXPONENT, но не тоньше MIN_WIDTH_SHARE от самой толстой ленты
 * и не тоньше MIN_LINK_PX на экране. Степень 1 — пропорционально; меньше — широкие уже, тонкие шире.
 */
export const WIDTH_EXPONENT = 0.33;
/** Самая тонкая лента — не меньше этой доли толщины самой толстой (в сжатой шкале). */
export const MIN_WIDTH_SHARE = 0.04;
/** Лента на экране не тоньше, px. */
export const MIN_LINK_PX = 2;

/** Вес ленты для раскладки: поток^степень с нижней границей от самой толстой ленты (maxPerDay — наибольший поток схемы). */
export function linkWeight(perDay: number, maxPerDay: number): number {
  const w = Math.pow(Math.max(0, perDay), WIDTH_EXPONENT);
  return Math.max(w, MIN_WIDTH_SHARE * Math.pow(Math.max(0, maxPerDay), WIDTH_EXPONENT));
}
/** Барицентрических проходов. */
const ORDER_PASSES = 10;

export interface LaidNode extends SankeyNode {
  x0: number;
  x1: number;
  /** Полоса узла (сумма лент). */
  y0: number;
  y1: number;
  /** Видимый блок: полоса, но не ниже minHeight, по центру полосы. */
  by0: number;
  by1: number;
  layer: number;
  /** Колонка — последняя: подпись слева от узла. */
  last: boolean;
  /** Сумма входящих и исходящих лент (настоящие числа). */
  inPerDay: number;
  outPerDay: number;
}

export interface LaidLink extends SankeyLink {
  index: number;
  /** Путь sankeyLinkHorizontal. */
  path: string;
  /** Ширина ленты, px (не меньше MIN_LINK_PX). */
  width: number;
  /** Лента идёт через несколько колонок: рисуется первой и бледнее. */
  long: boolean;
}

export interface SankeyLayout {
  width: number;
  height: number;
  columns: number;
  /** Расстояние между левыми краями соседних колонок, px. */
  spacing: number;
  /** Наибольшая ширина подписи последней колонки (место справа минус 2 × LABEL_GAP), px. */
  lastLabelMax: number;
  sizes: NodeSizes;
  nodes: LaidNode[];
  links: LaidLink[];
  /** Пересечения лент (countCrossings по центрам узлов) — для отчёта и тестов. */
  crossings: number;
}

/** Проход между блоками с запасом на обе половины штриха SVG. */
function routeLongLink(columns: LaidNode[][], source: LaidNode, target: LaidNode,
  start: number, end: number, width: number, height: number): { path: string; requiredHeight: number } {
  let requiredHeight = height;
  const radius = width / 2 + 1;
  let x = source.x1;
  let y = start;
  let path = `M${x},${y}`;
  const curve = (toX: number, toY: number) => {
    const mid = (x + toX) / 2;
    path += `C${mid},${y} ${mid},${toY} ${toX},${toY}`;
    x = toX;
    y = toY;
  };
  for (let layer = source.layer + 1; layer < target.layer; layer++) {
    const blocks = columns[layer]!;
    if (!blocks.length) continue;
    const ideal = y + (end - y) / (target.layer - layer + 1);
    let best: number | undefined;
    let top = radius;
    for (let i = 0; i <= blocks.length; i++) {
      const bottom = (blocks[i]?.by0 ?? height) - radius;
      if (bottom >= top) {
        const candidate = Math.max(top, Math.min(ideal, bottom));
        if (best === undefined || Math.abs(candidate - ideal) < Math.abs(best - ideal)) best = candidate;
      }
      if (blocks[i]) top = blocks[i]!.by1 + radius;
    }
    // Если ни один зазор не вмещает ленту, расширяем SVG только снизу.
    if (best === undefined) {
      best = top;
      requiredHeight = Math.max(requiredHeight, Math.ceil(top + radius));
    }
    const block = blocks[0]!;
    curve(block.x0 - radius, best);
    x = block.x1 + radius;
    path += "H" + x;
  }
  curve(target.x0, end);
  return { path, requiredHeight };
}

/** Узел до раскладки: модель и суммы лент — всё, что нужно для текста подписи. */
export type LabelNode = SankeyNode & { inPerDay: number; outPerDay: number };
type DNode = LabelNode;
type DLink = SankeyLink & { value: number };

const marginY = (s: NodeSizes) => Math.max(s.minHeight / 2 + 4, LABEL_HALF_HEIGHT + 2);
/** Высота, при которой колонка из k узлов помещается с размерами s. */
const neededHeight = (k: number, s: NodeSizes) => 2 * marginY(s) + (k - 1) * s.padding + k * MIN_BAND;

/**
 * Раскладка под окно: ширина = контейнер (narrow — не меньше NARROW_COLUMN на колонку), справа — место под подписи
 * последней колонки (по самой широкой из них, lastLabelWidth; не больше LAST_LABEL_MAX и четверти ширины), высота = доступная
 * (не меньше MIN_SCHEME_HEIGHT). Не помещается по высоте — уменьшенные блоки; не помещаются и они — схема выше окна.
 * Порядок в колонках: первая раскладка d3-sankey, барицентрические проходы (orderColumns), финальная раскладка
 * с nodeSort по найденному порядку и iterations(32).
 */
export function layoutSankey(
  model: SankeyModel,
  containerWidth: number,
  availableHeight = MIN_SCHEME_HEIGHT,
  narrow = containerWidth < NARROW_WIDTH,
  lastLabelWidth?: (n: LabelNode) => number,
): SankeyLayout {
  const { layer, columns } = schemeColumns(model);
  const container = Math.max(0, Math.round(containerWidth) || 0);
  const inSum = new Map<string, number>();
  const outSum = new Map<string, number>();
  for (const l of model.links) {
    outSum.set(l.source, (outSum.get(l.source) ?? 0) + l.perDay);
    inSum.set(l.target, (inSum.get(l.target) ?? 0) + l.perDay);
  }
  const labelNodes = model.nodes.map((n): LabelNode => ({ ...n, inPerDay: inSum.get(n.id) ?? 0, outPerDay: outSum.get(n.id) ?? 0 }));
  const lastNatural = lastLabelWidth
    ? Math.max(0, ...labelNodes.filter((n) => layer.get(n.id) === columns - 1).map(lastLabelWidth))
    : LAST_LABEL_DEFAULT;
  const lastLabelMax = Math.ceil(Math.min(lastNatural, LAST_LABEL_MAX, narrow ? LAST_LABEL_MAX : container / 4));
  const rightRoom = lastLabelMax + 2 * LABEL_GAP;
  const width = narrow ? Math.max(container, columns * NARROW_COLUMN + rightRoom) : container;
  const perColumn = new Array<number>(columns).fill(0);
  for (const n of model.nodes) perColumn[layer.get(n.id) ?? 0]! += 1;
  const k = Math.max(1, ...perColumn);
  const avail = Math.max(MIN_SCHEME_HEIGHT, Math.round(availableHeight) || 0);
  const sizes = neededHeight(k, NODE_SIZES.normal) <= avail ? NODE_SIZES.normal : NODE_SIZES.compact;
  const height = Math.max(avail, Math.ceil(neededHeight(k, sizes)));
  const spacing = columns > 1 ? (width - 2 * MARGIN_X - NODE_WIDTH - rightRoom) / (columns - 1) : 0;
  const empty = { width, height, columns, spacing, lastLabelMax, sizes, nodes: [], links: [], crossings: 0 };
  if (model.links.length === 0) return empty;

  // Толщина — по степени потока: d3-sankey получает уже сжатое значение (узел — max(входы, выходы) сжатых лент).
  const maxFlow = Math.max(0, ...model.links.map((l) => l.layoutValue));
  const graph = (): SankeyGraph<DNode, DLink> => ({
    nodes: labelNodes.map((n) => ({ ...n })),
    links: model.links.map((l) => ({ ...l, value: linkWeight(l.layoutValue, maxFlow) })),
  });
  const my = marginY(sizes);
  const base = () =>
    sankey<DNode, DLink>()
      .nodeId((d) => d.id)
      .nodeAlign((n) => layer.get(n.id) ?? 0)
      .nodeWidth(NODE_WIDTH)
      .nodePadding(sizes.padding)
      .extent([[MARGIN_X, my], [width - MARGIN_X, height - my]]);

  // 1. Первая раскладка — начальный порядок в колонках.
  const first = base()(graph());
  const cols: string[][] = Array.from({ length: columns }, () => []);
  for (const n of [...first.nodes].sort((a, b) => (a.y0 ?? 0) - (b.y0 ?? 0))) cols[layer.get(n.id) ?? 0]!.push(n.id);
  // 2. Барицентрические проходы; цели — в порядке result.targets.
  const orderOf = new Map(model.nodes.map((n) => [n.id, n]));
  const { columns: ordered } = orderColumns(
    cols,
    model.links.map((l) => ({ source: l.source, target: l.target, weight: linkWeight(l.layoutValue, maxFlow) })),
    { passes: ORDER_PASSES, pinned: (id) => (orderOf.get(id)?.kind === "target" ? orderOf.get(id)!.order : undefined) },
  );
  const rank = new Map<string, number>();
  for (const col of ordered) col.forEach((id, i) => rank.set(id, i));
  // 3. Финальная раскладка.
  const widestLong = Math.max(0, ...first.links.map((link) => {
    const from = layer.get((link.source as DNode).id)!;
    const to = layer.get((link.target as DNode).id)!;
    return to - from > 1 ? link.width ?? 0 : 0;
  }));
  const availablePadding = (height - 2 * my - k * MIN_BAND) / Math.max(1, k - 1);
  const padding = Math.max(sizes.padding, Math.min(availablePadding, widestLong + 2));
  const g = base()
    .nodePadding(padding)
    .nodeSort((a, b) => rank.get(a.id)! - rank.get(b.id)!)
    .iterations(32)(graph());

  const lastLayer = columns - 1;
  const xOf = (l: number) => MARGIN_X + l * spacing;
  for (const n of g.nodes) {
    n.x0 = xOf(layer.get(n.id) ?? 0);
    n.x1 = n.x0 + NODE_WIDTH;
  }
  const path = sankeyLinkHorizontal<DNode, DLink>();
  const nodes: LaidNode[] = g.nodes.map((n) => {
    const y0 = n.y0 ?? 0;
    const y1 = n.y1 ?? 0;
    const mid = (y0 + y1) / 2;
    const h = Math.max(sizes.minHeight, y1 - y0);
    const { sourceLinks: _s, targetLinks: _t, index: _i, value: _v, depth: _d, height: _h, layer: _l, x0, x1, ...rest } = n as typeof n & { layer?: number };
    const nl = layer.get(n.id) ?? 0;
    return { ...rest, x0: x0 ?? 0, x1: x1 ?? 0, y0, y1, by0: mid - h / 2, by1: mid + h / 2, layer: nl, last: nl === lastLayer && lastLayer > 0 };
  });
  const obstacles: LaidNode[][] = Array.from({ length: columns }, () => []);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  for (const node of nodes) obstacles[node.layer]!.push(node);
  for (const col of obstacles) col.sort((a, b) => a.by0 - b.by0);
  let routedHeight = height;
  const links: LaidLink[] = g.links.map((l, index) => {
    const { source: _s, target: _t, value: _v, width: w, y0: _y0, y1: _y1, index: _i, ...rest } = l;
    const src = l.source as DNode;
    const dst = l.target as DNode;
    const long = (layer.get(dst.id) ?? 0) - (layer.get(src.id) ?? 0) > 1;
    const width = Math.max(MIN_LINK_PX, w ?? 0);
    const route = long ? routeLongLink(obstacles, byId.get(src.id)!, byId.get(dst.id)!, _y0!, _y1!, width, height) : null;
    if (route) routedHeight = Math.max(routedHeight, route.requiredHeight);
    return { ...rest, source: src.id, target: dst.id, index, path: route?.path ?? path(l) ?? "", width, long };
  });
  return { width, height: routedHeight, columns, spacing, lastLabelMax, sizes, nodes, links, crossings: layoutCrossings({ nodes, links }) };
}

/** Пересечения лент готовой раскладки: колонки узлов и центры их полос. */
export function layoutCrossings(l: Pick<SankeyLayout, "nodes" | "links">): number {
  return countCrossings(
    l.links,
    new Map(l.nodes.map((n) => [n.id, n.layer])),
    new Map(l.nodes.map((n) => [n.id, (n.y0 + n.y1) / 2])),
  );
}

/**
 * Наибольшая ширина подписи каждого узла, px: все подписи справа от узла; до следующей колонки минус 2 × LABEL_GAP,
 * в последней колонке — отведённое справа место (lastLabelMax).
 */
export function labelLimits(layout: Pick<SankeyLayout, "nodes" | "columns" | "spacing" | "lastLabelMax">): Map<string, number> {
  const gap = Math.max(0, layout.spacing - NODE_WIDTH - 2 * LABEL_GAP);
  return new Map(layout.nodes.map((n) => [n.id, n.layer === layout.columns - 1 ? layout.lastLabelMax : gap]));
}
