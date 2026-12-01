import type { Building } from "./types";

/** МВт на рабочего при living = 1 (SPEC, «Электричество и вода»). */
export const BASE_MW_PER_WORKER = 0.0005;
/** м³ воды на рабочего в день. */
export const WATER_PER_WORKER_DAY = 0.02;
/** МВт × 60 = МВт·ч за игровой день. */
export const MWH_PER_MW_DAY = 60;

export type Accuracy = "exact" | "estimate";

export interface BuildingPower {
  processMW: number;
  baseMW: number;
  /** Мощность погрузки: формула неизвестна, в v1 всегда 0. */
  loadingMW: number;
  maxMW: number;
  processMWhPerDay: number;
  maxMWhPerDay: number;
  waterPerDay: number;
  accuracy: Accuracy;
}

/**
 * Электричество и вода одного здания при полном штате.
 * Ничего «с панели» к процессу не прибавляется: max = процесс + базовая (+ погрузка = 0).
 */
export function buildingPower(b: Building): BuildingPower {
  const processMW = b.electricity.processMW;
  const baseMW = b.workers * BASE_MW_PER_WORKER * b.electricity.workerFactors.living;
  const loadingMW = 0;
  const maxMW = processMW + baseMW + loadingMW;
  return {
    processMW,
    baseMW,
    loadingMW,
    maxMW,
    processMWhPerDay: processMW * MWH_PER_MW_DAY,
    maxMWhPerDay: maxMW * MWH_PER_MW_DAY,
    waterPerDay: b.workers * WATER_PER_WORKER_DAY,
    accuracy: b.electricity.totalAccuracy,
  };
}
