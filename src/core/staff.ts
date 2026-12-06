// Штат здания (SPEC, «Работники с высшим образованием»).
// $WORKERS_NEEDED — множитель выпуска и потребления; $PROFESORS_NEEDED — работники с высшим образованием,
// часть полного штата: в людях (работники, вода, сточные воды, базовая мощность) — да, в выпуске — нет.
import type { Building } from "./types";

/** Работники с высшим образованием одного здания ($PROFESORS_NEEDED; нет токена — 0). */
export const professorsOf = (b: Pick<Building, "professors">): number => b.professors ?? 0;

/** Люди одного здания при полном штате: workers + professors. Для работников, воды, сточных вод, базовой мощности. */
export const staff = (b: Pick<Building, "workers" | "professors">): number => b.workers + professorsOf(b);

/** Множитель выпуска и потребления (норма × outputWorkers): только $WORKERS_NEEDED, без professors. */
export const outputWorkers = (b: Pick<Building, "workers">): number => b.workers;

/** Здание без людей (карьер «Без рабочих»): workers = professors = 0 в людях. */
export const withoutStaff = (b: Building): Building => ({ ...b, workers: 0, ...(b.professors !== undefined ? { professors: 0 } : {}) });
