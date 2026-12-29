import { sewagePollution, type ChainResult } from "../core";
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
  const services = { wells, treatment, sewage, waste };
  const drinking = Math.max(0, result.totals.waterPerDay - services.wells - services.treatment);
  const technical = result.totals.techWaterPerDay;
  const flow = result.waterServices?.chainSewage.perDay ?? result.totals.sewagePerDay;
  return {
    services, drinking, technical, flow, pollution: result.waterServices ? sewagePollution(result.waterServices.chainSewage) : result.totals.sewagePollution,
    consumption: drinking + technical,
    purified: result.drinkingWater ? drinking + result.purifiedWater.productionPerDay : 0,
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
