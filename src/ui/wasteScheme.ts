// Модель схемы пути мусора (вкладка «Утилизация», этап 2.4.0, шаг 3б): узлы и ленты в формате схемы ресурсов (SankeyModel),
// чтобы раскладка (ui/sankeyLayout.ts) и отрисовка (components/Scheme.tsx → SankeyView) были общими. Чистая функция, без DOM.
// Числа — только из ChainResult.wastePath (core/wastePath.ts) и ChainResult.waste; здесь они раскладываются по лентам.
//
// Колонки получаются из видов узлов (schemeColumns): источники («raw») — левее потребителя; здания пути («building») — по глубине;
// свалка («target») — последняя колонка; конечные узлы («surplus») — на колонку правее своего здания.
//   0: смешанный, опасный, химикаты → 1: площадка у производства / сортировочный завод, завод опасных, мусор работников переработки →
//   2: печь, отсортированные виды, «уничтожено» → 3: свалка, «сожжено» (и «остаток печи», если есть).
import { primarySort, WASTE_KIND_RESOURCE, WASTE_KINDS, WASTE_MIXED, WASTE_TOXIC, type WasteAmounts, type WasteComposition, type WasteKind, type WastePathResult, type WastePathStage, type WasteShareKey } from "../core";
import type { SankeyLink, SankeyModel, SankeyNode } from "./sankey";

/** Роль узла на схеме пути. */
export type WasteNodeRole =
  | "mixed" // источник: смешанные отходы цепочки
  | "hazardous" // источник: опасные отходы цепочки
  | "chemicals" // вход завода опасных (расходник)
  | "workers" // мусор работников зданий переработки (малый источник, сразу в печь)
  | "site" // площадка у производства (первичная сортировка)
  | "sorting" // мусоросортировочный завод
  | "hazardousPlant" // завод утилизации опасных отходов
  | "incinerator" // печь
  | "dump" // свалка
  | "sorted" // конечный: отсортированный вид
  | "burned" // конечный: сожжено в печи
  | "destroyed" // конечный: уничтожено заводом опасных
  | "residue"; // конечный: остаток печи (в этом пути не должно быть)

export interface WasteSchemeNode extends SankeyNode {
  role: WasteNodeRole;
  /** Здание пути (data.json → wasteInfra): сортировка, завод опасных, печь, свалка. */
  infraId?: string;
  /** Конечный узел «sorted»: вид. */
  wasteKind?: WasteKind;
}

/** Цвет ленты: смешанный и опасный — как в легенде таблицы «Мусор»; зола и расходники — свои. */
export type WasteStream = "mixed" | "hazardous" | "ash" | "chemicals";

export interface WasteSchemeLink extends SankeyLink {
  stream: WasteStream;
  /** Состав ленты по видам, т/день; нет — масса без видов (сожжено, химикаты). */
  composition?: WasteComposition;
}

export interface WasteSchemeModel extends SankeyModel {
  nodes: WasteSchemeNode[];
  links: WasteSchemeLink[];
}

/** Порог ленты: меньше — погрешность float, ленты нет. */
const EPS = 1e-9;

const sumOf = (c: WasteComposition): number => Object.values(c).reduce((s, v) => s + (v ?? 0), 0);

export const wasteNodeId = {
  mixed: "src:mixed",
  hazardous: "src:hazardous",
  chemicals: (r: string) => `src:chem:${r}`,
  workers: "src:workers",
  site: "site",
  building: (id: string) => `b:${id}`,
  dump: (id: string) => `dump:${id}`,
  sorted: (k: WasteKind) => `out:${k}`,
  burned: "out:burned",
  destroyed: "out:destroyed",
  residue: "out:residue",
} as const;

/** Загрузка здания пути: поток / (пропускная × число зданий), как в «Нуждах переработки». */
const loadOf = (s: WastePathStage) => (s.count > 0 && s.throughputPerDay > 0 ? s.inputPerDay / (s.throughputPerDay * s.count) : 0);

/**
 * Схема пути мусора цепочки. p — ChainResult.wastePath, waste — ChainResult.waste (составы контейнеров).
 * Ленты одного вида между двумя узлами не суммируются (пары узлов уникальны по построению). Узлы без лент не показываются.
 */
export function wasteSchemeModel(p: WastePathResult, waste: Pick<WasteAmounts, "mixedComposition" | "hazardousComposition">): WasteSchemeModel {
  const nodes = new Map<string, WasteSchemeNode>();
  const node = (n: WasteSchemeNode): string => {
    if (!nodes.has(n.id)) nodes.set(n.id, n);
    return n.id;
  };
  const links: WasteSchemeLink[] = [];
  const link = (source: string, target: string, resource: string, perDay: number, stream: WasteStream, composition?: WasteComposition) => {
    if (!(perDay > EPS)) return;
    links.push({ source, target, resource, perDay, unit: "t", layoutValue: perDay, stream, ...(composition ? { composition } : {}) });
  };
  const building = (role: "sorting" | "hazardousPlant" | "incinerator", s: WastePathStage) =>
    node({ id: wasteNodeId.building(s.id), kind: "building", role, infraId: s.id, built: s.count, load: loadOf(s) });
  /** Отсортированные виды стадии → конечные узлы видов. */
  const sortedLinks = (from: string, sorted: WasteComposition, stream: WasteStream) => {
    for (const k of WASTE_KINDS) {
      const v = sorted[k] ?? 0;
      if (!(v > EPS)) continue;
      const to = node({ id: wasteNodeId.sorted(k), kind: "surplus", role: "sorted", wasteKind: k, resource: WASTE_KIND_RESOURCE[k] });
      link(from, to, WASTE_KIND_RESOURCE[k], v, stream, { [k]: v });
    }
  };

  const inc = p.incinerator;
  const incId = inc && inc.inputPerDay > EPS ? building("incinerator", inc) : null;

  // Смешанный контейнер: площадка у производства или сортировочный завод, остаток — в печь.
  const mixedTotal = sumOf(waste.mixedComposition);
  if (mixedTotal > EPS) {
    const src = node({ id: wasteNodeId.mixed, kind: "raw", role: "mixed", resource: WASTE_MIXED });
    if (p.params.primarySorting) {
      const site = node({ id: wasteNodeId.site, kind: "building", role: "site" });
      link(src, site, WASTE_MIXED, mixedTotal, "mixed", waste.mixedComposition);
      sortedLinks(site, p.primarySorted, "mixed");
      const rest = primarySort(waste.mixedComposition, p.params.primarySortingBio).rest;
      if (incId) link(site, incId, WASTE_MIXED, sumOf(rest), "mixed", rest);
    } else if (p.sorting && p.sorting.inputPerDay > EPS) {
      const s = building("sorting", p.sorting);
      link(src, s, WASTE_MIXED, mixedTotal, "mixed", waste.mixedComposition);
      sortedLinks(s, p.sorting.sorted, "mixed");
      if (incId) link(s, incId, WASTE_MIXED, sumOf(p.sorting.output), "mixed", p.sorting.output);
    } else if (incId) link(src, incId, WASTE_MIXED, mixedTotal, "mixed", waste.mixedComposition);
  }

  // Опасный контейнер: завод утилизации (химикаты — входом), отсортированные виды, уничтожено, смешанный выход — в печь.
  const hz = p.hazardousPlant;
  if (hz && hz.inputPerDay > EPS) {
    const src = node({ id: wasteNodeId.hazardous, kind: "raw", role: "hazardous", resource: WASTE_TOXIC });
    const plant = building("hazardousPlant", hz);
    link(src, plant, WASTE_TOXIC, hz.inputPerDay, "hazardous", waste.hazardousComposition);
    for (const c of p.processing.consumables) {
      const chem = node({ id: wasteNodeId.chemicals(c.resource), kind: "raw", role: "chemicals", resource: c.resource });
      link(chem, plant, c.resource, c.perDay, "chemicals");
    }
    sortedLinks(plant, hz.sorted, "mixed");
    if (hz.destroyed > EPS) link(plant, node({ id: wasteNodeId.destroyed, kind: "surplus", role: "destroyed", resource: WASTE_TOXIC }), WASTE_TOXIC, hz.destroyed, "hazardous", { hazardous: hz.destroyed });
    if (incId) link(plant, incId, WASTE_MIXED, sumOf(hz.output), "mixed", hz.output);
  }

  // Печь: мусор работников переработки — малый источник; сожжено, зола → свалка, остаток (если есть).
  if (inc && incId) {
    if (p.processing.workersWaste > EPS) {
      const w = node({ id: wasteNodeId.workers, kind: "raw", role: "workers", resource: WASTE_MIXED });
      link(w, incId, WASTE_MIXED, p.processing.workersWaste, "mixed", p.processing.workersWasteComposition);
    }
    link(incId, node({ id: wasteNodeId.burned, kind: "surplus", role: "burned" }), WASTE_MIXED, inc.burned, "mixed");
    if (p.dump) link(incId, node({ id: wasteNodeId.dump(p.dump.id), kind: "target", role: "dump", infraId: p.dump.id, resource: WASTE_KIND_RESOURCE.ash, order: 0 }), WASTE_KIND_RESOURCE.ash, p.ash.total, "ash", { ash: p.ash.total });
    const residue = sumOf(inc.residue);
    if (residue > EPS) link(incId, node({ id: wasteNodeId.residue, kind: "surplus", role: "residue" }), WASTE_MIXED, residue, "mixed", inc.residue);
  }

  const used = new Set(links.flatMap((l) => [l.source, l.target]));
  return { nodes: [...nodes.values()].filter((n) => used.has(n.id)), links, showWater: false, waterForced: false, hiddenBuildings: 0, waterScale: 1 };
}

/** Состав по видам: сумма составов лент; ленты без состава — отдельными строками (название — по узлу на другом конце). */
export interface NodeFlows {
  composition: WasteComposition;
  /** Ленты без состава: химикаты (вход), сожжено (выход). */
  other: WasteSchemeLink[];
  total: number;
}

/** Вход и выход узла по видам — для карточки узла («состав входа и выхода по видам»). */
export function nodeFlows(model: Pick<WasteSchemeModel, "links">, id: string): { in: NodeFlows; out: NodeFlows } {
  const collect = (ls: WasteSchemeLink[]): NodeFlows => {
    const composition: WasteComposition = {};
    const other: WasteSchemeLink[] = [];
    let total = 0;
    for (const l of ls) {
      total += l.stream === "chemicals" ? 0 : l.perDay;
      if (!l.composition) {
        other.push(l);
        continue;
      }
      for (const [k, v] of Object.entries(l.composition) as [WasteShareKey, number][]) composition[k] = (composition[k] ?? 0) + v;
    }
    return { composition, other, total };
  };
  return { in: collect(model.links.filter((l) => l.target === id)), out: collect(model.links.filter((l) => l.source === id)) };
}
