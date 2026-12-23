import { clampQuality, isWaterMine, restQuality, usesDepositQuality, type Deposits } from "./deposits";
import type { DlcId } from "./dlc";
import { groupMachine, resolveMachines, type MachineChoice } from "./machines";
import { outputWorkers } from "./staff";
import type { Building, GameData } from "./types";
import { CHEMICALS, DRINKING_WATER, isWaterTreatment, TECH_WATER, treatmentCapacity, TREATMENT_POLLUTION_LIMIT } from "./water";
import { fCons, fProd } from "./yearFactors";

export interface FlowOptions {
  year: number;
  /** Качество месторождения; ограничивается диапазоном 0–1 и применяется только к выпуску шахт (kind = "mine"). */
  quality: number;
  /**
   * Σ навыков машин (SPEC, «Техника в карьерах»): добавляется к работникам в выпуске,
   * только если у здания есть vehicles.miningSkill. Потребление не меняется.
   */
  machineSkill?: number;
  /** Здание с vehicles.miningSkill без работников: в выпуске workers = 0 (остаётся только Σ skill). Потребление не меняется. */
  noWorkers?: boolean;
  /**
   * Качество воды скважин 0–1: только для станции водоподготовки. Задано — мощность F = min(Fmax, Pmax / ΔQ)
   * и химикаты по ΔQ (core/water.ts, treatmentCapacity); нет — станция на пределе потока Fmax, химикаты из ini.
   */
  wellQuality?: number;
}

export interface BuildingFlows {
  /** Ресурс → т/день одного здания при полном штате. */
  outputs: Map<string, number>;
  inputs: Map<string, number>;
}

export { clampQuality } from "./deposits";

/**
 * Потоки одного здания в день (SPEC, «Формулы»):
 * out_r = perWorkerDay × workers × fProd(y) × q (q только для шахт),
 * in_r  = perWorkerDay × workers × fCons(y).
 * Для зданий с vehicles.miningSkill в выпуске workers → workers + Σ skill машин (opts.noWorkers — только Σ skill).
 * Здания без работников (workers = 0, «Здания без рабочих») и все водозаборы TYPE_MINE_WATER* (даже с работниками):
 * perWorkerDay — уже на здание в день, множитель работников = 1; у водозаборов выпуск не зависит ни от качества, ни от года.
 * Работники водозаборов по-прежнему считаются в вод работникам и электричестве (power.ts).
 * Несколько строк с одним ресурсом суммируются.
 * Станция водоподготовки (kind waterTreatment): в цепочке выпускает drinking_water. С opts.wellQuality — F = min(Fmax, Pmax / ΔQ),
 * на входе столько же технической воды (объём не теряется) и F × ΔQ × Cmax / Pmax химикатов; без него — Fmax и химикаты из ini.
 * usagewater — лимит загрязнений, не поток.
 */
export function buildingFlows(b: Building, opts: FlowOptions): BuildingFlows {
  // Множитель — только $WORKERS_NEEDED (outputWorkers): работники с высшим образованием в выпуске не участвуют.
  const workers = outputWorkers(b);
  const fixed = isWaterMine(b);
  const perBuilding = workers === 0 || fixed;
  const q = usesDepositQuality(b) ? clampQuality(opts.quality) : 1;
  const mining = b.vehicles?.miningSkill !== undefined;
  const machines = mining ? Math.max(0, opts.machineSkill ?? 0) : 0;
  const outStaff = mining && opts.noWorkers ? 0 : workers;
  const outK = (perBuilding ? 1 : outStaff + machines) * (fixed ? 1 : fProd(opts.year, b.yearFactors?.production)) * q;
  const inK = (perBuilding ? 1 : workers) * fCons(opts.year, b.yearFactors?.consumption);

  const outputs = new Map<string, number>();
  for (const f of b.production) outputs.set(f.resource, (outputs.get(f.resource) ?? 0) + f.perWorkerDay * outK);
  const inputs = new Map<string, number>();
  for (const f of b.consumption) inputs.set(f.resource, (inputs.get(f.resource) ?? 0) + f.perWorkerDay * inK);
  if (isWaterTreatment(b)) {
    const cap = opts.wellQuality !== undefined ? treatmentCapacity(b, opts.wellQuality) : undefined;
    const treated = cap ? cap.flow : (outputs.get(TECH_WATER) ?? 0);
    outputs.delete(TECH_WATER);
    outputs.set(DRINKING_WATER, (outputs.get(DRINKING_WATER) ?? 0) + treated);
    inputs.delete(TREATMENT_POLLUTION_LIMIT);
    if (cap) inputs.set(CHEMICALS, treated * cap.chemicalsPerM3);
    // Сырая вода первой строкой входов.
    const rest = [...inputs];
    inputs.clear();
    inputs.set(TECH_WATER, treated);
    for (const [r, v] of rest) if (r !== TECH_WATER) inputs.set(r, v);
  }
  return { outputs, inputs };
}

export interface OutputOptions {
  year: number;
  /** Качество месторождения 0–1, только для шахт. */
  quality: number;
  /** Техника по id здания; нет записи → defaultMachines (как в calculateChain). */
  machines?: Record<string, MachineChoice>;
  /** Качество воды скважин 0–1 — для мощности станции водоподготовки (FlowOptions.wellQuality). */
  wellQuality?: number;
  /** Залежи по шахтам: у типа с rest выпуск считается с rest вместо quality (выбор производителя, автовыбор). */
  deposits?: Deposits;
  /** Здания модов в выборе по умолчанию (ChainInput.modsInAuto); на выпуск не влияет. */
  modsInAuto?: boolean;
  /** Гужевые здания в выборе по умолчанию (ChainInput.horseInAuto); на выпуск не влияет. */
  horseInAuto?: boolean;
  /** Включённые DLC (ChainInput.dlcs); нет — все. Автовыбор не берёт здания выключенных DLC. */
  dlcs?: readonly DlcId[];
}

/**
 * Выпуск resource одним зданием b, т/день, с техникой из opts.machines (или по умолчанию).
 * Богатство — restQuality: у типа шахты с deposits[b].rest — rest (выпуск одной дополнительной шахты), иначе quality;
 * техника — deposits[b].restMachine (S-51), иначе из opts.machines.
 */
export function buildingOutput(data: GameData, b: Building, resource: string, opts: OutputOptions): number {
  const m = resolveMachines(data, b.id, opts.machines?.[b.id]);
  const flowOpts = { year: opts.year, quality: restQuality(b, opts.quality, opts.deposits), machineSkill: groupMachine(data, b.id, m, opts.deposits?.[b.id]?.restMachine).skillTotal, noWorkers: opts.deposits?.[b.id]?.restNoWorkers ?? m?.noWorkers ?? false, wellQuality: opts.wellQuality };
  return buildingFlows(b, flowOpts).outputs.get(resource) ?? 0;
}
