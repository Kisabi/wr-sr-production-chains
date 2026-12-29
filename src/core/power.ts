import type { Building } from "./types";
import { staff } from "./staff";
import { WATER_PER_WORKER_DAY, workersWaterPerDay } from "./water";

export { WATER_PER_WORKER_DAY };

/** МВт на рабочего при living = 1 (SPEC, «Электричество и вода»). */
export const BASE_MW_PER_WORKER = 0.0005;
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
  /** Вода работникам, м³/день (0 при $WATERSEWAGE_DISABLE). */
  waterPerDay: number;
  accuracy: Accuracy;
}

/**
 * Электричество и вода для одного полного процесса и указанного штата (по умолчанию все места).
 * Ничего «с панели» к процессу не прибавляется: max = процесс + базовая (+ погрузка = 0).
 */
export function buildingPower(b: Building, people = staff(b)): BuildingPower {
  const processMW = b.electricity.processMW;
  // Базовая мощность — от всех людей здания (работники + с высшим образованием).
  const baseMW = people * BASE_MW_PER_WORKER * b.electricity.workerFactors.living;
  const loadingMW = 0;
  const maxMW = processMW + baseMW + loadingMW;
  return {
    processMW,
    baseMW,
    loadingMW,
    maxMW,
    processMWhPerDay: processMW * MWH_PER_MW_DAY,
    maxMWhPerDay: maxMW * MWH_PER_MW_DAY,
    waterPerDay: workersWaterPerDay(b, people),
    accuracy: b.electricity.totalAccuracy,
  };
}
