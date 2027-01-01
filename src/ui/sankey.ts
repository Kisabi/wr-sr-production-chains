// Модель вкладки «Схема» (Sankey): узлы и ленты из ChainResult. Чистая функция, без DOM.
// SPEC, «Отображение» → «Вкладка «Схема»».
import { DRINKING_WATER, isLineResource, lineResourceId, type ChainNode, type ChainResult, type GameData, type Resource } from "../core";

export type SankeyNodeKind = "building" | "raw" | "import" | "stock" | "target" | "surplus" | "workersWater";

export interface SankeyNode {
  /** "b:<id здания>", "raw:<ресурс>", "imp:<ресурс>", "stk:<ресурс>" («Уже есть»), "cyc:<ресурс>", "tgt:<ресурс>", "sur:<ресурс>", "workers". */
  id: string;
  kind: SankeyNodeKind;
  /** Заданный выпуск израсходован, но у построенных зданий остался излишек. */
  surplusOnly?: true;
  balance?: { planned: number; produced: number; internal: number; imported: number; raw: number; existing: number; surplus: number };
  /** Ресурс узла (у всех, кроме building и workersWater). */
  resource?: string;
  /** building: id здания, ⌈n⌉ и средняя загрузка (buildings[id]). */
  buildingId?: string;
  built?: number;
  /** building: у узла шахты нескольких типов (S-49, S-124) — типы и число шахт каждого; built — все шахты узла. Один тип — поля нет. */
  mines?: { buildingId: string; count: number }[];
  load?: number;
  /** import: источник замыкающей ленты цикла на уровне зданий («↺ из цепочки»), а не настоящий импорт. */
  cycle?: boolean;
  /** Стоки: порядок в правой колонке (цели — по result.targets, затем цели-техника, излишки, «Рабочим»). */
  order?: number;
  /** Цель-техника (узел "veh:<модель>", kind target, resource — line:k): id модели. */
  model?: string;
}

export interface SankeyLink {
  source: string;
  target: string;
  resource: string;
  /** Настоящий поток, т/день или м³/день. */
  perDay: number;
  unit: Resource["unit"];
  /** Ширина для раскладки: perDay, у водяных лент — perDay × waterScale. */
  layoutValue: number;
  /** Замыкающая лента цикла на уровне зданий: источник перенаправлен в "cyc:<ресурс>". */
  cycle?: boolean;
  /** cycle: здание, от которого лента шла на самом деле (для баланса и подписи). */
  origin?: string;
  /**
   * Лента «линия → техника»: perDay — трудодни модели в сутки (баланс узла line:* — в трудоднях), толщина (layoutValue) —
   * масса материалов модели в сутки, т (S-72), чтобы лента была соизмерима со входами линии в тоннах.
   */
  vehicle?: { model: string; unitsPerDay: number; massPerDay: number };
}

export interface SankeyModel {
  nodes: SankeyNode[];
  links: SankeyLink[];
  /** Вода показана (переключатель или цель в м³). */
  showWater: boolean;
  /** Вода показана принудительно: среди целей есть ресурс в м³. */
  waterForced: boolean;
  /** Зданий (⌈n⌉, сумма), скрытых вместе с водой. */
  hiddenBuildings: number;
  /** k = min(1, самая широкая лента в тоннах / самая широкая водяная); 1 — масштаба нет. */
  waterScale: number;
}

/** Порог «остатка» выпуска: меньше — погрешность float. */
const EPS = 1e-9;

const SINK_KINDS: ReadonlySet<SankeyNodeKind> = new Set(["target", "surplus", "workersWater"]);
export const isSink = (n: Pick<SankeyNode, "kind">): boolean => SINK_KINDS.has(n.kind);

export const isWaterResource = (data: GameData, resource: string): boolean => data.resources[resource]?.unit === "m3";

export const buildingNodeId = (id: string) => `b:${id}`;
export const vehicleNodeId = (model: string) => `veh:${model}`;
/** Ширина ленты до масштаба воды: у ленты «линия → техника» — масса материалов, у остальных — поток. */
const baseValue = (l: Pick<SankeyLink, "perDay" | "vehicle">) => (l.vehicle ? l.vehicle.massPerDay : l.perDay);

/** Скрытие лент излишков сохраняет все цели и их фактические значения. */
export function withoutSurplus(model: SankeyModel): SankeyModel {
  const hidden = new Set(model.nodes.filter(n => n.kind === "surplus").map(n => n.id));
  return {
    ...model,
    nodes: model.nodes.filter(n => n.kind !== "surplus"),
    links: model.links.filter(l => !hidden.has(l.target)),
  };
}

export function sankeyModel(result: ChainResult, data: GameData, opts: { showWater: boolean }): SankeyModel {
  const waterForced = result.targets.some((t) => isWaterResource(data, t.resource));
  const showWater = opts.showWater || waterForced;
  const unitOf = (r: string): Resource["unit"] => data.resources[r]?.unit ?? "t";

  const nodes = new Map<string, SankeyNode>();
  const node = (n: SankeyNode): string => {
    if (!nodes.has(n.id)) nodes.set(n.id, n);
    return n.id;
  };
  const building = (id: string, n?: ChainNode) => {
    const row = result.buildings[id];
    // Узел с залежами нескольких типов: «N шахт, 2 типа» — N по всем шахтам узла, разбивка по типам — в подсказке.
    const dep = n?.deposits;
    const counts = new Map<string, number>();
    if (dep) {
      for (const g of dep.groups) counts.set(g.buildingId, (counts.get(g.buildingId) ?? 0) + g.count);
      if (dep.extra.count > 0) counts.set(dep.extra.buildingId, (counts.get(dep.extra.buildingId) ?? 0) + dep.extra.count);
    }
    if (n && counts.size > 1) {
      const mines = [...counts].map(([buildingId, count]) => ({ buildingId, count }));
      return node({ id: buildingNodeId(id), kind: "building", buildingId: id, built: n.built, mines, load: row?.load ?? 0 });
    }
    return node({ id: buildingNodeId(id), kind: "building", buildingId: id, built: row?.count ?? 0, load: row?.load ?? 0 });
  };
  /** Ленты с одинаковой тройкой (источник, получатель, ресурс) суммируются. */
  const links = new Map<string, SankeyLink>();
  const link = (source: string, target: string, resource: string, perDay: number, extra: Pick<SankeyLink, "cycle" | "origin" | "vehicle"> = {}) => {
    if (!(perDay > EPS)) return;
    const key = `${source}\0${target}\0${resource}`;
    const l = links.get(key);
    if (l) {
      l.perDay += perDay;
      l.layoutValue = baseValue(l);
    } else links.set(key, { source, target, resource, perDay, unit: unitOf(resource), layoutValue: extra.vehicle ? extra.vehicle.massPerDay : perDay, ...extra });
  };

  const stock = (r: string) => node({ id: `stk:${r}`, kind: "stock", resource: r });
  // При нулевом богатстве остальных залежей часть спроса покрывает импорт.
  const deficits = new Map(result.imports.filter(i => i.reason === "deposits").map(i => [i.resource, i.perDay]));
  const netLinks = (r: string, target: string, amount: number) => {
    if (!(amount > EPS)) return;
    const deficit = deficits.get(r);
    const n = result.nodes[r];
    const imported = deficit && n ? amount * deficit / (n.demand - n.existing) : 0;
    if (imported > EPS) link(supplierOf(r, true), target, r, imported);
    link(supplierOf(r, false), target, r, amount - imported);
  };
  // Только остаток цели идёт на вывоз. Остальной спрос уже включает запас и внутренних потребителей.
  const exportsByResource = new Map(result.targets.map(t => [t.resource, Math.max(0, t.perDay - (t.chainNeed ?? 0))]));
  /**
   * Поток perDay ресурса r к потребителю target: доля запаса «Уже есть» (existing / внутренний спрос) идёт от узла-запаса,
   * остальное — от здания, сырья или импорта. Сумма по потребителям = existing у запаса и net у производителя: ленты сходятся.
   */
  const supplyLinks = (r: string, cycle: boolean, target: string, perDay: number) => {
    const n = result.nodes[r];
    if (!cycle && n && n.existing > EPS) {
      if (n.isStock) return void link(stock(r), target, r, perDay);
      const internal = n.demand - (exportsByResource.get(r) ?? 0);
      const frac = internal > 0 ? Math.min(1, n.existing / internal) : 0;
      link(stock(r), target, r, perDay * frac);
      netLinks(r, target, perDay * (1 - frac));
      return;
    }
    if (cycle) link(supplierOf(r, true), target, r, perDay);
    else netLinks(r, target, perDay);
  };

  /** Откуда берётся ресурс r: здание-производитель, сырьё или импорт. */
  const supplierOf = (r: string, cycle: boolean): string => {
    const n = result.nodes[r];
    if (cycle || !n || n.isImport) return node({ id: `imp:${r}`, kind: "import", resource: r });
    if (n.isStock) return stock(r);
    if (n.isRaw) return node({ id: `raw:${r}`, kind: "raw", resource: r });
    if (n.producerId !== null && n.built > 0) return building(n.producerId, n);
    return node({ id: `imp:${r}`, kind: "import", resource: r });
  };

  // 1. Входы построенных узлов: поставщик → производитель.
  for (const n of Object.values(result.nodes)) {
    if (n.producerId === null || n.built <= 0) continue;
    const p = building(n.producerId, n);
    for (const e of n.inputs) supplyLinks(e.resource, e.cycle, p, e.perDay);
  }

  // 2. Цели: производитель → цель.
  // Внутренние цели line:* (трудодни линий) узлом не показываются: вместо них — узел на каждую модель цели-техники.
  result.targets.forEach((t, i) => {
    if (t.internal) return;
    const amount = exportsByResource.get(t.resource)!;
    const source = result.nodes[t.resource]!;
    const balance = {
      planned: t.perDay,
      produced: Object.values(result.buildings).reduce((sum, b) => sum + (b.produced.find(p => p.resource === t.resource)?.perDay ?? 0), 0),
      internal: Math.max(0, source.demand - amount),
      imported: source.isImport ? source.demand - source.existing : deficits.get(t.resource) ?? 0,
      raw: source.isRaw ? source.demand - source.existing : 0,
      existing: source.existing,
      surplus: result.surplus.find(p => p.resource === t.resource)?.perDay ?? 0,
    };
    const sink = node({ id: `tgt:${t.resource}`, kind: "target", resource: t.resource, order: i, balance });
    netLinks(t.resource, sink, amount);
  });
  // Цели-техника (этап 5): линия → модель; лента несёт трудодни модели, толщина — масса её материалов в сутки.
  const vehicles = (result.vehicles ?? []).filter((v) => v.producerId !== null && (result.nodes[lineResourceId(v.line)]?.built ?? 0) > 0);
  vehicles.forEach((v, j) => {
    const r = lineResourceId(v.line);
    const sink = node({ id: vehicleNodeId(v.model), kind: "target", resource: r, model: v.model, order: result.targets.length + j });
    const massPerDay = Object.values(v.resources).reduce((a, x) => a + x, 0);
    link(building(v.producerId!), sink, r, v.workDaysPerDay, { vehicle: { model: v.model, unitsPerDay: v.unitsPerDay, massPerDay } });
  });

  // 3. Излишки — по зданиям: произведено − ушло потребителям и в цели. drinking_water — «Рабочим».
  const outflow = (source: string, resource: string) => {
    let s = 0;
    for (const l of links.values()) if (l.source === source && l.resource === resource) s += l.perDay;
    return s;
  };
  let surplusOrder = result.targets.length + vehicles.length;
  const workersSink = () => node({ id: "workers", kind: "workersWater", order: Number.MAX_SAFE_INTEGER });
  const direct = result.waterServices?.directWorkers ?? 0;
  if (direct > EPS) supplyLinks("water", false, workersSink(), direct);
  for (const [id, row] of Object.entries(result.buildings)) {
    const b = buildingNodeId(id);
    if (!nodes.has(b)) building(id);
    for (const p of row.produced) {
      // Трудодни линии не уходят в «излишек»: линия считается по загрузке, весь её выход — ленты к моделям.
      if (isLineResource(p.resource)) continue;
      const rest = p.perDay - outflow(b, p.resource);
      if (!(rest > EPS)) continue;
      // Весь свободный выпуск цели идёт в один узел, включая излишек каждого производителя.
      const goal = nodes.get(`tgt:${p.resource}`);
      if (goal?.balance && p.resource !== DRINKING_WATER) {
        if (exportsByResource.get(p.resource)! <= EPS) goal.surplusOnly = true;
        link(b, goal.id, p.resource, rest);
        continue;
      }
      const sink = p.resource === DRINKING_WATER
        ? workersSink()
        : node({ id: `sur:${p.resource}`, kind: "surplus", resource: p.resource, order: surplusOrder++ });
      link(b, sink, p.resource, rest);
    }
  }
  // Очищенная вода без станции (импорт): часть рабочим — тоже в «Рабочим».
  const dw = result.nodes[DRINKING_WATER];
  if (dw?.isImport && result.drinkingWater && result.drinkingWater.workersPerDay > EPS) {
    link(supplierOf(DRINKING_WATER, false), workersSink(), DRINKING_WATER, result.drinkingWater.workersPerDay);
  }

  let nodeList = [...nodes.values()];
  let linkList = breakBuildingCycles(nodeList, [...links.values()], (r) => node({ id: `cyc:${r}`, kind: "import", resource: r, cycle: true }));
  nodeList = [...nodes.values()];

  // 4. Вода скрыта: водяные ленты убираются, затем тупики — вместе со входящими лентами. Тупик — не сток, у которого
  // не осталось исходящих лент, кроме лент в излишки: здание строилось ради потребителя, а он скрыт (химзавод,
  // работавший только на водоочистную, иначе остался бы ради излишка от округления). Перенаправленная лента цикла
  // считается исходящей у своего настоящего источника (origin).
  let hiddenBuildings = 0;
  if (!showWater) {
    linkList = linkList.filter((l) => l.unit !== "m3");
    const kindOf = new Map(nodeList.map((n) => [n.id, n.kind]));
    const removed = new Set<string>();
    for (;;) {
      const hasOut = new Set(linkList.filter((l) => kindOf.get(l.target) !== "surplus").flatMap((l) => (l.origin ? [l.source, l.origin] : [l.source])));
      // Линия — не тупик ни при каких переключателях: она построена ради цели-техники (лента к модели есть всегда, а без
      // каталога или при нулевой массе её может не быть).
      const isLine = (n: SankeyNode) => n.kind === "building" && n.buildingId !== undefined && data.buildings[n.buildingId]?.kind === "productionLine";
      const dead = nodeList.filter((n) => !removed.has(n.id) && !isSink(n) && !isLine(n) && !hasOut.has(n.id));
      if (dead.length === 0) break;
      for (const n of dead) {
        removed.add(n.id);
        // Здание, у которого были ленты (а не пустое), скрыто вместе с водой.
        if (n.kind === "building") hiddenBuildings += n.built ?? 0;
      }
      linkList = linkList.filter((l) => !removed.has(l.target) && !removed.has(l.source) && !(l.origin !== undefined && removed.has(l.origin)));
    }
  }
  // Цель, полностью потреблённая цепочкой, остаётся видимой без ленты.
  const used = new Set(linkList.flatMap((l) => [l.source, l.target]));
  nodeList = nodeList.filter((n) => n.balance || used.has(n.id));

  // 5. Вода показана: водяные ленты не шире самой широкой ленты в тоннах.
  let waterScale = 1;
  if (showWater) {
    const maxOf = (water: boolean) => Math.max(0, ...linkList.filter((l) => (l.unit === "m3") === water).map(baseValue));
    const maxTon = maxOf(false);
    const maxWater = maxOf(true);
    if (maxTon > 0 && maxWater > 0) waterScale = Math.min(1, maxTon / maxWater);
    for (const l of linkList) l.layoutValue = l.unit === "m3" ? l.perDay * waterScale : baseValue(l);
  }

  return { nodes: nodeList, links: linkList, showWater, waterForced, hiddenBuildings, waterScale };
}

/**
 * Граф ресурсов ацикличен, но граф зданий может замкнуться (здание выпускает два ресурса, один из которых
 * через другое здание возвращается к нему же; или здание ест свой же побочный выход). d3-sankey на циклах падает,
 * поэтому обратные ленты DFS перенаправляются от источника "cyc:<ресурс>" (cycle: true, origin — настоящий источник).
 * Обход — от источников (узлов без входящих лент), затем от остальных, в порядке узлов: результат детерминирован.
 */
function breakBuildingCycles(nodes: SankeyNode[], links: SankeyLink[], cycleSource: (resource: string) => string): SankeyLink[] {
  const out = new Map<string, SankeyLink[]>();
  for (const l of links) out.set(l.source, [...(out.get(l.source) ?? []), l]);
  const hasIn = new Set(links.map((l) => l.target));
  const state = new Map<string, 1 | 2>(); // 1 — на пути, 2 — пройден
  const back = new Set<SankeyLink>();
  const visit = (id: string) => {
    state.set(id, 1);
    for (const l of out.get(id) ?? []) {
      const s = state.get(l.target);
      if (s === 1) back.add(l);
      else if (s === undefined) visit(l.target);
    }
    state.set(id, 2);
  };
  for (const n of [...nodes.filter((n) => !hasIn.has(n.id)), ...nodes]) if (!state.has(n.id)) visit(n.id);
  if (back.size === 0) return links;

  const merged = new Map<string, SankeyLink>();
  for (const l of links) {
    const moved = back.has(l) ? { ...l, source: cycleSource(l.resource), cycle: true, origin: l.source } : l;
    const key = `${moved.source}\0${moved.target}\0${moved.resource}\0${moved.origin ?? ""}`;
    const m = merged.get(key);
    if (m) m.perDay += moved.perDay;
    else merged.set(key, { ...moved });
  }
  return [...merged.values()].map((l) => ({ ...l, layoutValue: baseValue(l) }));
}

/** Узлы, связанные с id лентами вверх (поставщики) и вниз (потребители), и эти ленты — для выделения. */
export function connected(model: Pick<SankeyModel, "links">, id: string): { nodes: Set<string>; links: Set<number> } {
  const nodes = new Set([id]);
  const linkIdx = new Set<number>();
  const walk = (start: string, down: boolean) => {
    const stack = [start];
    const seen = new Set([start]);
    while (stack.length) {
      const cur = stack.pop()!;
      model.links.forEach((l, i) => {
        const [from, to] = down ? [l.source, l.target] : [l.target, l.source];
        if (from !== cur) return;
        linkIdx.add(i);
        nodes.add(to);
        if (!seen.has(to)) {
          seen.add(to);
          stack.push(to);
        }
      });
    }
  };
  walk(id, true);
  walk(id, false);
  return { nodes, links: linkIdx };
}

// --- Колонки и порядок узлов (раскладка; SPEC, «Вкладка «Схема»» → «Раскладка») ---------------------------------

/**
 * Колонки схемы: здания — по глубине (длиннейший путь от узлов без входящих лент); источники (raw, import) — на
 * колонку левее самого левого потребителя-здания или цели; «Уже есть» — как они; цели — в последней колонке (глубина самого глубокого
 * здания + 1); излишки и «Рабочим» — на колонку правее самого правого своего производителя, но не правее последней.
 */
export function schemeColumns(model: Pick<SankeyModel, "nodes" | "links">): { layer: Map<string, number>; columns: number } {
  const out = new Map<string, string[]>();
  const into = new Map<string, string[]>();
  const indeg = new Map<string, number>(model.nodes.map((n) => [n.id, 0]));
  for (const l of model.links) {
    out.set(l.source, [...(out.get(l.source) ?? []), l.target]);
    into.set(l.target, [...(into.get(l.target) ?? []), l.source]);
    indeg.set(l.target, (indeg.get(l.target) ?? 0) + 1);
  }
  const depth = new Map<string, number>();
  const queue = model.nodes.filter((n) => indeg.get(n.id) === 0).map((n) => n.id);
  for (const id of queue) depth.set(id, 0);
  while (queue.length) {
    const id = queue.shift()!;
    for (const t of out.get(id) ?? []) {
      depth.set(t, Math.max(depth.get(t) ?? 0, depth.get(id)! + 1));
      const d = indeg.get(t)! - 1;
      indeg.set(t, d);
      if (d === 0) queue.push(t);
    }
  }
  const buildings = model.nodes.filter((n) => n.kind === "building");
  const last = Math.max(1, ...buildings.map((n) => (depth.get(n.id) ?? 0) + 1));
  const layer = new Map<string, number>();
  for (const n of buildings) layer.set(n.id, depth.get(n.id) ?? 0);
  for (const n of model.nodes) if (n.kind === "target") layer.set(n.id, last);
  for (const n of model.nodes) {
    if (n.kind !== "raw" && n.kind !== "import" && n.kind !== "stock") continue;
    const cons = (out.get(n.id) ?? []).map((t) => layer.get(t)).filter((x): x is number => x !== undefined);
    layer.set(n.id, cons.length ? Math.max(0, Math.min(...cons) - 1) : last - 1);
  }
  for (const n of model.nodes) {
    if (n.kind !== "surplus" && n.kind !== "workersWater") continue;
    const prod = (into.get(n.id) ?? []).map((s) => layer.get(s) ?? 0);
    layer.set(n.id, Math.min(last, Math.max(0, ...prod) + 1));
  }
  return { layer, columns: last + 1 };
}

/** Лента для подсчёта пересечений и упорядочивания: концы и вес. */
export interface OrderLink {
  source: string;
  target: string;
  weight?: number;
}

/**
 * Число пересечений лент между соседними колонками. Лента идёт от (колонка источника, pos источника) к (колонка
 * получателя, pos получателя); через промежуточные колонки — по линейной интерполяции. Две ленты, проходящие через
 * промежуток между колонками c и c + 1, пересекаются, если их порядок на c и на c + 1 строго противоположный
 * (ленты из одного узла или в один узел на его колонке не пересекаются — их порядок у узла задаёт раскладка).
 */
export function countCrossings(links: readonly OrderLink[], layer: ReadonlyMap<string, number>, pos: ReadonlyMap<string, number>): number {
  const segs = links
    .map((l) => ({ l0: layer.get(l.source) ?? 0, l1: layer.get(l.target) ?? 0, p0: pos.get(l.source) ?? 0, p1: pos.get(l.target) ?? 0 }))
    .filter((s) => s.l1 > s.l0);
  if (segs.length < 2) return 0;
  const at = (s: (typeof segs)[number], c: number) => (c <= s.l0 ? s.p0 : c >= s.l1 ? s.p1 : s.p0 + ((s.p1 - s.p0) * (c - s.l0)) / (s.l1 - s.l0));
  const maxLayer = Math.max(...segs.map((s) => s.l1));
  let crossings = 0;
  for (let c = 0; c < maxLayer; c++) {
    const span = segs.filter((s) => s.l0 <= c && s.l1 >= c + 1);
    for (let i = 0; i < span.length; i++) {
      for (let j = i + 1; j < span.length; j++) {
        const a = at(span[i]!, c) - at(span[j]!, c);
        const b = at(span[i]!, c + 1) - at(span[j]!, c + 1);
        if (a * b < 0) crossings++;
      }
    }
  }
  return crossings;
}

/** Положение узлов колонок для подсчёта: (номер в колонке + 0,5) / узлов в колонке. */
export function rankPositions(columns: readonly (readonly string[])[]): Map<string, number> {
  const pos = new Map<string, number>();
  for (const col of columns) col.forEach((id, i) => pos.set(id, (i + 0.5) / col.length));
  return pos;
}

/**
 * Порядок узлов в колонках барицентрическими проходами: попеременно слева направо (по входящим лентам) и справа
 * налево (по исходящим) узел ставится по взвешенному потоком среднему положению соседей; узел без соседей с этой
 * стороны остаётся на своём месте. После каждого прохода считается число пересечений; возвращается лучший порядок
 * (при равенстве — более ранний). pinned: узлы с фиксированным взаимным порядком (цели по result.targets) — после
 * сортировки колонки они занимают те же места, что заняли, но в порядке pinned.
 */
export function orderColumns(
  columns: readonly (readonly string[])[],
  links: readonly OrderLink[],
  opts: { passes?: number; pinned?: (id: string) => number | undefined } = {},
): { columns: string[][]; before: number; after: number } {
  const passes = opts.passes ?? 10;
  const layer = new Map<string, number>();
  columns.forEach((col, c) => col.forEach((id) => layer.set(id, c)));
  const cur = columns.map((col) => [...col]);
  const crossings = () => countCrossings(links, layer, rankPositions(cur));
  const before = crossings();
  let best = { cols: cur.map((c) => [...c]), n: before };

  const incoming = new Map<string, OrderLink[]>();
  const outgoing = new Map<string, OrderLink[]>();
  for (const l of links) {
    incoming.set(l.target, [...(incoming.get(l.target) ?? []), l]);
    outgoing.set(l.source, [...(outgoing.get(l.source) ?? []), l]);
  }
  const sortColumn = (c: number, down: boolean) => {
    const pos = rankPositions(cur);
    const col = cur[c]!;
    const bary = new Map<string, number>();
    for (const id of col) {
      let s = 0;
      let w = 0;
      for (const l of (down ? incoming.get(id) : outgoing.get(id)) ?? []) {
        const other = down ? l.source : l.target;
        const lw = l.weight ?? 1;
        s += (pos.get(other) ?? 0) * lw;
        w += lw;
      }
      bary.set(id, w > 0 ? s / w : pos.get(id)!);
    }
    const sorted = [...col].sort((a, b) => bary.get(a)! - bary.get(b)! || pos.get(a)! - pos.get(b)!);
    if (opts.pinned) {
      const pin = opts.pinned;
      const pinnedIds = sorted.filter((id) => pin(id) !== undefined).sort((a, b) => pin(a)! - pin(b)!);
      let k = 0;
      for (let i = 0; i < sorted.length; i++) if (pin(sorted[i]!) !== undefined) sorted[i] = pinnedIds[k++]!;
    }
    cur[c] = sorted;
  };
  for (let p = 0; p < passes; p++) {
    const down = p % 2 === 0;
    if (down) for (let c = 1; c < cur.length; c++) sortColumn(c, true);
    else for (let c = cur.length - 2; c >= 0; c--) sortColumn(c, false);
    const n = crossings();
    if (n < best.n) best = { cols: cur.map((col) => [...col]), n };
  }
  // Точечно меняем соседей, если их связи с соседними колонками
  // пересекаются реже. Проверяем общий результат с учётом длинных лент.
  const positions = rankPositions(best.cols);
  const local = best.cols.map((col) => [...col]);
  function gain(a: string, b: string, edges: Map<string, OrderLink[]>, end: "source" | "target") {
    let saved = 0;
    for (const left of edges.get(a) ?? []) {
      const from = left[end];
      if (Math.abs(layer.get(from)! - layer.get(a)!) !== 1) continue;
      for (const right of edges.get(b) ?? []) {
        const to = right[end];
        if (layer.get(from) === layer.get(to)) saved += Math.sign(positions.get(from)! - positions.get(to)!);
      }
    }
    return saved;
  }
  for (let pass = 0; pass < 4 && best.n > 0; pass++) {
    let changed = false;
    for (const col of local) {
      for (let i = 1; i < col.length; i++) {
        const a = col[i - 1]!;
        const b = col[i]!;
        if (opts.pinned?.(a) !== undefined || opts.pinned?.(b) !== undefined) continue;
        if (gain(a, b, incoming, "source") + gain(a, b, outgoing, "target") <= 0) continue;
        const previous = positions.get(a)!;
        positions.set(a, positions.get(b)!);
        positions.set(b, previous);
        col[i - 1] = b;
        col[i] = a;
        changed = true;
      }
    }
    if (!changed) break;
    const n = countCrossings(links, layer, positions);
    if (n <= best.n) best = { cols: local.map((col) => [...col]), n };
  }
  return { columns: best.cols, before, after: best.n };
}
