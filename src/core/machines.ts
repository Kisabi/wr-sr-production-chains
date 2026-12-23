import type { DepositMachine } from "./deposits";
// Техника в карьерах (SPEC, «Формулы» → «Техника в карьерах»): машина с навыком s даёт выпуск как s работников.
import type { Deposits } from "./deposits";
import type { Building, GameData, Vehicle } from "./types";

/** Выбор пользователя для одного здания. */
export interface MachineChoice {
  /** Модель машины (все слоты одной моделью); при `slots` — первая занятая, пишется для совместимости. */
  vehicleId: string;
  /** Сколько слотов занято; при `slots` — число занятых, пишется для совместимости. */
  count: number;
  /**
   * Модель в каждом слоте ($WORKING_VEHICLES_NEEDED слотов): id машины, "" — слот пуст. Есть поле — расчёт идёт по нему,
   * vehicleId и count игнорируются; нет поля — vehicleId × count (прежний формат). Длиннее max — лишнее отбрасывается.
   */
  slots?: string[];
  /**
   * Карьер без работников (только машины): workers = 0 в выпуске, работников, базовой мощности, вод работникам и сточных водах.
   * Нет поля → true (так карьеры обычно строят).
   */
  noWorkers?: boolean;
}

/** Без работников по умолчанию. */
export const DEFAULT_NO_WORKERS = true;

export type MachineWarningCode = "unknownVehicle" | "defaultVehicleMissing";

/** Техника, с которой реально посчитано здание. */
export interface ResolvedMachines extends MachineChoice {
  noWorkers: boolean;
  /** Навык машины в первом занятом слоте (одна модель во всех слотах — навык каждой). */
  skill: number;
  /** Σ навыков по слотам: добавляется к работникам в выпуске. */
  skillTotal: number;
  /** Модель в каждом из max слотов, "" — слот пуст. */
  slots: string[];
  /** Сколько машин нужно зданию ($WORKING_VEHICLES_NEEDED). */
  max: number;
  warnings: MachineWarningCode[];
}

const skillOf = (b: Building, v: Vehicle | undefined): number => {
  const s = b.vehicles?.miningSkill;
  return s && v ? (v.skills[s] ?? 0) : 0;
};

/** Здание считает технику в выпуске. */
export const usesMachines = (b: Building | undefined): boolean => b?.vehicles?.miningSkill !== undefined;

/** Машины с навыком, нужным зданию, по убыванию навыка, затем по id. */
export function vehiclesFor(data: GameData, b: Building): Vehicle[] {
  return Object.values(data.vehicles ?? {})
    .filter((v) => skillOf(b, v) > 0)
    .sort((x, y) => skillOf(b, y) - skillOf(b, x) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
}

/**
 * Техника по умолчанию: все слоты ($WORKING_VEHICLES_NEEDED) заняты data.defaultVehicle, год не учитывается; без работников.
 * Если машины по умолчанию нет — машина с наибольшим навыком и warnings: ["defaultVehicleMissing"].
 * null — здание технику не считает или подходящих машин нет вовсе.
 */
export function defaultMachines(
  data: GameData,
  buildingId: string,
): (MachineChoice & { noWorkers: boolean; warnings: MachineWarningCode[] }) | null {
  const b = data.buildings[buildingId];
  if (!b || !usesMachines(b)) return null;
  const count = b.vehicles?.workingNeeded ?? 0;
  const def = data.defaultVehicle !== undefined ? data.vehicles?.[data.defaultVehicle] : undefined;
  if (def && skillOf(b, def) > 0) return { vehicleId: def.id, count, noWorkers: DEFAULT_NO_WORKERS, warnings: [] };
  const best = vehiclesFor(data, b)[0];
  return best ? { vehicleId: best.id, count, noWorkers: DEFAULT_NO_WORKERS, warnings: ["defaultVehicleMissing"] } : null;
}

/** count обрезается до 0…max и до целого; нечисло → 0. */
export function clampCount(count: number, max: number): number {
  return Number.isFinite(count) ? Math.min(max, Math.max(0, Math.floor(count))) : 0;
}

/**
 * Техника здания с учётом выбора пользователя. Неизвестный vehicleId (или машина без нужного навыка) →
 * техника по умолчанию и warnings: ["unknownVehicle"]. noWorkers берётся из выбора (нет поля → true) и при неизвестной машине.
 * null — здание технику не считает.
 */
export function resolveMachines(data: GameData, buildingId: string, choice?: MachineChoice): ResolvedMachines | null {
  const b = data.buildings[buildingId];
  if (!b || !usesMachines(b)) return null;
  const max = b.vehicles?.workingNeeded ?? 0;
  const warnings: MachineWarningCode[] = [];

  const def = defaultMachines(data, buildingId);
  const valid = (id: string): boolean => {
    const v = data.vehicles?.[id];
    return v !== undefined && skillOf(b, v) > 0;
  };
  let slots: string[];
  if (choice && Array.isArray(choice.slots)) {
    // По слотам: пустой остаётся пустым, неизвестная машина заменяется машиной по умолчанию.
    let unknown = false;
    slots = Array.from({ length: max }, (_, i) => {
      const id = choice.slots![i] ?? "";
      if (id === "") return "";
      if (valid(id)) return id;
      unknown = true;
      return def?.vehicleId ?? "";
    });
    if (unknown) {
      warnings.push("unknownVehicle");
      if (def) warnings.push(...def.warnings);
    }
  } else {
    let vehicleId: string | undefined;
    let count: number;
    if (choice && valid(choice.vehicleId)) {
      vehicleId = choice.vehicleId;
      count = choice.count;
    } else {
      if (choice) warnings.push("unknownVehicle");
      if (def) warnings.push(...def.warnings);
      vehicleId = def?.vehicleId;
      count = def?.count ?? 0;
    }
    count = vehicleId !== undefined ? clampCount(count, max) : 0;
    slots = Array.from({ length: max }, (_, i) => (i < count ? vehicleId! : ""));
  }

  const filled = slots.filter((id) => id !== "");
  const skillTotal = filled.reduce((sum, id) => sum + skillOf(b, data.vehicles?.[id]), 0);
  const first = filled[0];
  const noWorkers = typeof choice?.noWorkers === "boolean" ? choice.noWorkers : DEFAULT_NO_WORKERS;
  return { vehicleId: first ?? "", count: filled.length, noWorkers, skill: first !== undefined ? skillOf(b, data.vehicles?.[first]) : 0, skillTotal, slots, max, warnings };
}

/** Техника одной группы залежей (или «остальных» шахт): навык и своя машина. */
export interface GroupMachine {
  /** Σ навыков по слотам группы (прибавляется к работникам в выпуске). */
  skillTotal: number;
  /** Своя машина группы (id); нет — «как в Настройках». */
  machine?: DepositMachine;
  /** Заданная машина неизвестна зданию (нет в данных или без нужного навыка): группа считается «как в Настройках». */
  unknown?: string;
}

/**
 * Техника группы залежей по слотам. Старый id модели заменяет только занятые места.
 * Нет machineId — base как есть; неизвестная машина — base и unknown. base = null (здание технику не считает) — навык 0.
 */
export function groupMachine(data: GameData, buildingId: string, base: ResolvedMachines | null, machineId?: DepositMachine): GroupMachine {
  if (!base) return { skillTotal: 0 };
  if (machineId === undefined || machineId === "") return { skillTotal: base.skillTotal };
  const b = data.buildings[buildingId];
  if (Array.isArray(machineId)) {
    const slots = machineId.slice(0, base.max);
    const unknown = slots.find(id => id && (!b || skillOf(b, data.vehicles?.[id]) <= 0));
    if (unknown) return { skillTotal: base.skillTotal, unknown };
    return { skillTotal: slots.reduce((sum, id) => sum + (id ? skillOf(b!, data.vehicles?.[id]) : 0), 0), machine: slots };
  }
  const v = data.vehicles?.[machineId];
  if (!b || !v || skillOf(b, v) <= 0) return { skillTotal: base.skillTotal, unknown: machineId };
  const filled = base.slots.filter((id) => id !== "").length;
  return { skillTotal: filled * skillOf(b, v), machine: machineId };
}

/** Σ навыков одной «дополнительной» шахты (богатство rest): техника restMachine из deposits, иначе — из Настроек (base). */
export function restSkillTotal(data: GameData, buildingId: string, choice: MachineChoice | undefined, deposits?: Deposits): number {
  const base = resolveMachines(data, buildingId, choice);
  return groupMachine(data, buildingId, base, deposits?.[buildingId]?.restMachine).skillTotal;
}
