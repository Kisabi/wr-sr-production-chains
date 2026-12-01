// ChainResult → готовые к показу строки. Без DOM: используется сайтом и scripts/chain.ts.
import type { ChainBuildingTotals, ChainResult, GameData } from "../core";
import { dicts, fill, type DictKey, type Lang } from "../i18n";
import { formatInt, formatMW, formatMWh, formatNumber, formatTons, formatWater } from "./format";
import { buildingName, resourceName } from "./names";

export interface Cell {
  text: string;
  /** Подсказка (title); есть у оценочных значений. */
  title?: string;
}

export interface BuildingRow {
  /** id здания; у строки «Итого» — null. */
  id: string | null;
  name: string;
  count: string;
  workers: string;
  water: string;
  processMW: string;
  totalMW: Cell;
  totalMWh: Cell;
  estimate: boolean;
}

export interface FlowRow {
  resource: string;
  name: string;
  perDay: string;
}

export interface ViewModel {
  buildings: BuildingRow[];
  total: BuildingRow;
  imports: FlowRow[];
  surplus: FlowRow[];
  warnings: string[];
}

const ESTIMATE_PREFIX = "≥ ";

const WARNING_KEY: Record<string, DictKey> = {
  cycle: "warnCycle",
  zeroOutput: "warnZeroOutput",
  unknownRecipe: "warnUnknownRecipe",
};

function row(id: string | null, name: string, t: ChainBuildingTotals, lang: Lang): BuildingRow {
  const estimate = t.accuracy === "estimate";
  const hint = estimate ? dicts[lang].estimateHint : undefined;
  const mark = (text: string): Cell => (estimate ? { text: ESTIMATE_PREFIX + text, title: hint } : { text });
  return {
    id,
    name,
    count: formatInt(t.count, lang),
    workers: formatInt(t.workers, lang),
    water: formatWater(t.waterPerDay, lang),
    processMW: formatMW(t.processMW, lang),
    // Оценка — нижняя граница: ноль печатается числом («≥ 0,00»), а не «—».
    totalMW: estimate ? mark(formatNumber(t.maxMW, 2, lang)) : mark(formatMW(t.maxMW, lang)),
    totalMWh: estimate ? mark(formatNumber(t.maxMWhPerDay, 1, lang)) : mark(formatMWh(t.maxMWhPerDay, lang)),
    estimate,
  };
}

export function toViewModel(result: ChainResult, data: GameData, lang: Lang): ViewModel {
  const t = dicts[lang];
  const rName = (id: string) => resourceName(data, id, lang);

  // Порядок зданий — как в результате ядра (от целевого ресурса к сырью).
  const buildings = Object.entries(result.buildings).map(([id, totals]) => row(id, buildingName(data, id, lang), totals, lang));
  const total = row(null, t.totalRow, result.totals, lang);

  const flow = (f: { resource: string; perDay: number }): FlowRow => ({
    resource: f.resource,
    name: rName(f.resource),
    perDay: formatTons(f.perDay, lang),
  });

  const warnings = result.warnings.map((w) => fill(t[WARNING_KEY[w.code] ?? "warnZeroOutput"], { resource: rName(w.resource) }));
  // «Нет производителя» ядро отдельным предупреждением не выдаёт: это узел-импорт без предупреждений,
  // который не попал в импорт по желанию пользователя (в M4 импорт не выбирается).
  for (const node of Object.values(result.nodes)) {
    if (node.isImport && node.producerId === null && node.warnings.length === 0 && node.importPerDay > 0) {
      warnings.push(fill(t.warnNoProducer, { resource: rName(node.resource) }));
    }
  }

  return {
    buildings,
    total,
    imports: result.imports.map(flow),
    surplus: result.surplus.map(flow),
    warnings,
  };
}
