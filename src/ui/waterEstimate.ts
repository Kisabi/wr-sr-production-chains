import { addSewage, WORKERS_SEWAGE_POLLUTION, sewagePollution, type ChainResult } from "../core";
import { dicts, type Lang } from "../i18n";
import { formatWater } from "./format";

export interface WaterEstimate {
  title: string;
  chain: string;
  rows: { label: string; value: string; total?: boolean }[];
  note?: string;
}

export type WaterEstimates = Record<"drinking" | "consumption" | "sewage" | "purified", WaterEstimate>;

export interface WaterSplit {
  chain: number;
  wells: number;
  treatment: number;
  sewage: number;
  waste: number;
}

/** Видимые строки таблицы и службы считаются раздельно, до форматирования. */
export function splitWater(result: ChainResult) {
  const { wells = 0, treatment = 0, sewage = 0, waste = 0 } = result.waterServices ?? {};
  const ownWells = result.targets.some(g => g.resource === "water");
  const ownTreatment = result.targets.some(g => g.resource === "drinking_water");
  const services = { wells: ownWells ? 0 : wells, treatment: ownTreatment ? 0 : treatment, sewage, waste };
  // Персонал целевых зданий уже входит в потребление комплекса.
  const restored = (ownWells ? wells : 0) + (ownTreatment ? treatment : 0);
  const visible = result.waterServices && addSewage(result.waterServices.chainSewage, {
    perDay: restored, knownPerDay: restored, pollutant: restored * WORKERS_SEWAGE_POLLUTION,
  });
  const drinking = Math.max(0, result.totals.waterPerDay - services.wells - services.treatment);
  const technical = result.totals.techWaterPerDay;
  const flow = visible?.perDay ?? result.totals.sewagePerDay;
  return {
    ownWells, ownTreatment, services, drinking, technical, flow, pollution: visible ? sewagePollution(visible) : result.totals.sewagePollution,
    consumption: drinking + technical,
    purified: result.drinkingWater ? Math.max(0, drinking - (ownTreatment ? treatment : 0)) + result.purifiedWater.productionPerDay : 0,
  };
}

/** Форматируем только после суммирования. */
export function waterEstimate(lang: Lang, title: string, parts: WaterSplit, note?: string): WaterEstimate {
  const t = dicts[lang];
  const { chain, wells, treatment, sewage, waste } = parts;
  const line = (label: string, value: number) => ({ label, value: formatWater(value, lang) });
  const extra = wells + treatment + sewage + waste;
  return {
    title: title + ", " + t.colPerDayM3,
    chain: formatWater(chain, lang),
    rows: [
      line(t.connectPowerChain, chain),
      ...(wells ? [line(t.estimateIntake, wells)] : []),
      ...(treatment ? [line(t.estimateTreatment, treatment)] : []),
      ...(sewage ? [line(t.utilSewageTitle, sewage)] : []),
      ...(waste ? [line(t.connectPowerProcessing, waste)] : []),
      { ...line(t.estimateServices, extra), total: true },
      { ...line(t.totalRow, chain + extra), total: true },
    ],
    ...(note ? { note } : {}),
  };
}
