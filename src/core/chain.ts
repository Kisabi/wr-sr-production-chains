import { buildingFlows } from "./flows";
import { buildingPower, type Accuracy } from "./power";
import type { Building, GameData } from "./types";

// ---------------------------------------------------------------------------
// Вход и результат (всё сериализуемо: без Map/Set)
// ---------------------------------------------------------------------------

export interface ChainInput {
  resource: string;
  /** Цель, т/день. ≤ 0 → пустой результат. */
  perDay: number;
  year: number;
  /** Качество месторождения 0–1, только для шахт. */
  quality: number;
  /** Выбор производителя: ресурс → id здания. */
  recipe: Record<string, string>;
  /** Ресурсы, которые не производим, а ввозим. */
  imports: string[];
  /** Цена продажи за единицу (stats.ini); только для стоимости излишков. */
  prices?: Record<string, number>;
}

export type ChainWarningCode = "zeroOutput" | "cycle" | "unknownRecipe";

export interface ChainWarning {
  code: ChainWarningCode;
  resource: string;
  message: string;
}

/** Поток от зданий узла к одному из входов. */
export interface ChainEdge {
  resource: string;
  perDay: number;
  /** Вход замыкает цикл: не раскрывается, идёт в импорт. */
  cycle: boolean;
}

export interface ChainNode {
  resource: string;
  /** Спрос, покрываемый производством (или импортом, если isImport). Без цикловой части. */
  demand: number;
  /** null — производителя нет или ресурс импортируется. */
  producerId: string | null;
  /** Выпуск ресурса одним зданием, т/день (0 для импорта). */
  outPerBuilding: number;
  /** Дробное число зданий, для показа. */
  n: number;
  /** ⌈n⌉ — реально построено. */
  built: number;
  /** Лист: весь спрос ввозится. */
  isImport: boolean;
  /** Сколько этого ресурса ввозится (лист — весь спрос; цикл — замыкающие потоки). */
  importPerDay: number;
  /** Потоки от построенных зданий к входам (от ⌈n⌉). */
  inputs: ChainEdge[];
  warnings: ChainWarningCode[];
}

/** Дерево «кто кому поставляет»: доля спроса этой ветки, числа берутся из nodes. */
export interface ChainTreeNode {
  /** Ключ в ChainResult.nodes. */
  resource: string;
  /** Доля спроса этой ветки, т/день. */
  perDay: number;
  producerId: string | null;
  isImport: boolean;
  /** Ветка замыкает цикл (ресурс есть выше по пути) — не раскрыта, импорт. */
  cycle: boolean;
  inputs: ChainTreeNode[];
}

export interface ChainBuildingTotals {
  count: number;
  workers: number;
  waterPerDay: number;
  processMW: number;
  maxMW: number;
  processMWhPerDay: number;
  maxMWhPerDay: number;
  accuracy: Accuracy;
}

export interface ChainResult {
  nodes: Record<string, ChainNode>;
  tree: ChainTreeNode | null;
  buildings: Record<string, ChainBuildingTotals>;
  totals: ChainBuildingTotals;
  imports: { resource: string; perDay: number }[];
  surplus: { resource: string; perDay: number; valuePerDay?: number }[];
  warnings: ChainWarning[];
}

// ---------------------------------------------------------------------------
// Производители
// ---------------------------------------------------------------------------

/** Здания factory|mine, у которых resource есть в production; по id. */
export function producersOf(
  data: GameData,
  resource: string,
  opts: { includeObsolete?: boolean } = {},
): Building[] {
  return Object.values(data.buildings)
    .filter(
      (b) =>
        (b.kind === "factory" || b.kind === "mine") &&
        (opts.includeObsolete || !b.obsolete) &&
        b.production.some((f) => f.resource === resource),
    )
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * Выбор по умолчанию. Сначала берутся здания, где resource идёт первой строкой $PRODUCTION
 * (для остальных он побочный); если таких нет — все. Среди них: первое vanilla без obsolete →
 * первое без obsolete → первое.
 */
export function defaultProducer(producers: Building[], resource: string): Building | undefined {
  const primary = producers.filter((b) => b.production[0]?.resource === resource);
  const pool = primary.length > 0 ? primary : producers;
  return (
    pool.find((b) => b.source.kind === "vanilla" && !b.obsolete) ?? pool.find((b) => !b.obsolete) ?? pool[0]
  );
}

// ---------------------------------------------------------------------------
// Расчёт
// ---------------------------------------------------------------------------

/** Погрешность float при округлении вверх: 2.0000000000000004 зданий → 2. */
const EPS = 1e-9;

function emptyTotals(): ChainBuildingTotals {
  return { count: 0, workers: 0, waterPerDay: 0, processMW: 0, maxMW: 0, processMWhPerDay: 0, maxMWhPerDay: 0, accuracy: "exact" };
}

export function emptyChainResult(): ChainResult {
  return { nodes: {}, tree: null, buildings: {}, totals: emptyTotals(), imports: [], surplus: [], warnings: [] };
}

interface Expanded {
  producer: Building | null;
  outputs: Map<string, number>;
  inputs: Map<string, number>;
}

export function calculateChain(data: GameData, input: ChainInput): ChainResult {
  if (!(input.perDay > 0)) return emptyChainResult();

  const flowOpts = { year: input.year, quality: input.quality };
  const importSet = new Set(input.imports);
  const warnings: ChainWarning[] = [];
  const nodes: Record<string, ChainNode> = {};
  const expanded = new Map<string, Expanded>();
  /** Входы, замыкающие цикл: "потребитель\0вход". */
  const backEdges = new Set<string>();
  const postorder: string[] = [];

  const warn = (node: ChainNode, code: ChainWarningCode, message: string) => {
    node.warnings.push(code);
    warnings.push({ code, resource: node.resource, message });
  };

  // a) Граф «ресурс → производитель → входы»: DFS, серые = текущий путь.
  const onPath = new Set<string>();
  const visit = (resource: string) => {
    const node: ChainNode = {
      resource,
      demand: 0,
      producerId: null,
      outPerBuilding: 0,
      n: 0,
      built: 0,
      isImport: true,
      importPerDay: 0,
      inputs: [],
      warnings: [],
    };
    nodes[resource] = node;
    let exp: Expanded = { producer: null, outputs: new Map(), inputs: new Map() };

    if (!importSet.has(resource)) {
      const all = producersOf(data, resource, { includeObsolete: true });
      const wanted = input.recipe[resource];
      let producer = wanted !== undefined ? all.find((b) => b.id === wanted) : undefined;
      if (wanted !== undefined && !producer && all.length > 0) {
        warn(node, "unknownRecipe", `Building ${wanted} does not produce ${resource}; using default`);
      }
      producer ??= defaultProducer(all, resource);

      if (producer) {
        const flows = buildingFlows(producer, flowOpts);
        const out = flows.outputs.get(resource) ?? 0;
        if (out > 0) {
          exp = { producer, ...flows };
          node.producerId = producer.id;
          node.outPerBuilding = out;
          node.isImport = false;
        } else {
          warn(node, "zeroOutput", `${producer.id} produces ${out} of ${resource} per day; imported instead`);
        }
      }
    }
    expanded.set(resource, exp);

    if (exp.producer) {
      onPath.add(resource);
      for (const c of exp.inputs.keys()) {
        if (onPath.has(c)) {
          backEdges.add(`${resource}\0${c}`);
          warn(nodes[c]!, "cycle", `${c} is consumed further down its own chain (via ${resource}); that part is imported`);
        } else if (!nodes[c]) {
          visit(c);
        }
      }
      onPath.delete(resource);
    }
    postorder.push(resource);
  };
  visit(input.resource);

  // b) Топологический порядок: потребители раньше поставщиков.
  const order = postorder.reverse();
  const importTotals = new Map<string, number>();
  const surplusTotals = new Map<string, number>();
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  const buildingCounts = new Map<string, number>();

  nodes[input.resource]!.demand = input.perDay;

  for (const resource of order) {
    const node = nodes[resource]!;
    const exp = expanded.get(resource)!;

    if (!exp.producer) {
      node.importPerDay += node.demand;
      add(importTotals, resource, node.demand);
      continue;
    }

    node.n = node.demand / node.outPerBuilding;
    node.built = Math.max(0, Math.ceil(node.n - EPS));
    if (node.built > 0) add(buildingCounts, exp.producer.id, node.built);

    // c) Излишки: основной ресурс сверх спроса и все побочные выходы целиком.
    for (const [r, out] of exp.outputs) {
      const extra = r === resource ? node.built * out - node.demand : node.built * out;
      if (extra > EPS) add(surplusTotals, r, extra);
    }

    for (const [c, perBuilding] of exp.inputs) {
      const perDay = node.built * perBuilding;
      const cycle = backEdges.has(`${resource}\0${c}`);
      node.inputs.push({ resource: c, perDay, cycle });
      if (cycle) {
        nodes[c]!.importPerDay += perDay;
        add(importTotals, c, perDay);
      } else {
        nodes[c]!.demand += perDay;
      }
    }
  }

  // Здания, электричество, вода.
  const buildings: Record<string, ChainBuildingTotals> = {};
  const totals = emptyTotals();
  for (const [id, count] of buildingCounts) {
    const b = data.buildings[id]!;
    const p = buildingPower(b);
    const t: ChainBuildingTotals = {
      count,
      workers: count * b.workers,
      waterPerDay: count * p.waterPerDay,
      processMW: count * p.processMW,
      maxMW: count * p.maxMW,
      processMWhPerDay: count * p.processMWhPerDay,
      maxMWhPerDay: count * p.maxMWhPerDay,
      accuracy: p.accuracy,
    };
    buildings[id] = t;
    totals.count += t.count;
    totals.workers += t.workers;
    totals.waterPerDay += t.waterPerDay;
    totals.processMW += t.processMW;
    totals.maxMW += t.maxMW;
    totals.processMWhPerDay += t.processMWhPerDay;
    totals.maxMWhPerDay += t.maxMWhPerDay;
    if (t.accuracy === "estimate") totals.accuracy = "estimate";
  }

  const imports = [...importTotals]
    .filter(([, perDay]) => perDay > EPS)
    .map(([resource, perDay]) => ({ resource, perDay }));

  const surplus = [...surplusTotals].map(([resource, perDay]) => {
    const price = input.prices?.[resource];
    return price !== undefined ? { resource, perDay, valuePerDay: perDay * price } : { resource, perDay };
  });

  return { nodes, tree: buildTree(nodes, input.resource, input.perDay, false), buildings, totals, imports, surplus, warnings };
}

/**
 * Дерево показа. Доля входа ветки = поток к входу узла × (доля ветки / спрос узла),
 * то есть надбавка от округления ⌈n⌉ делится между ветками пропорционально.
 * Рекурсия идёт только по рёбрам без цикла (они образуют DAG), поэтому конечна.
 */
function buildTree(nodes: Record<string, ChainNode>, resource: string, perDay: number, cycle: boolean): ChainTreeNode {
  const node = nodes[resource]!;
  const tree: ChainTreeNode = {
    resource,
    perDay,
    producerId: cycle ? null : node.producerId,
    isImport: cycle || node.isImport,
    cycle,
    inputs: [],
  };
  if (cycle || node.isImport || node.demand <= 0) return tree;
  const share = perDay / node.demand;
  for (const e of node.inputs) tree.inputs.push(buildTree(nodes, e.resource, e.perDay * share, e.cycle));
  return tree;
}
