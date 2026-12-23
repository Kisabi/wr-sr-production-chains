// Богатство залежей по шахтам (SPEC, «v2 — Второй пятилетний план», этап 1; журнал решений 2026-12-05).
// У типа шахты — список залежей «N шахт × богатство» и богатство остальных шахт этого типа.
import type { Building, GameData } from "./types";

/** Строка — прежняя замена всех занятых мест. Массив — состав по местам, "" означает пустое место. */
export type DepositMachine = string | string[];
export const isDepositMachine = (v: unknown): v is DepositMachine =>
  typeof v === "string" ? v !== "" : Array.isArray(v) && v.length > 0 && v.every(id => typeof id === "string");

/** Одна залежь: count шахт с богатством quality (0–1). */
export interface DepositGroup {
  /** Целое ≥ 1. */
  count: number;
  /** 0–1. */
  quality: number;
  /** Модель машины для всех слотов группы (S-51, V1); нет — «как в Настройках». Только здания с vehicles.miningSkill. */
  noWorkers?: boolean;
  machine?: DepositMachine;
}

/** Залежи одного типа шахты. */
export interface BuildingDeposits {
  groups: DepositGroup[];
  /** Богатство остальных (дополнительных) шахт этого типа, 0–1; нет — общее quality расчёта. */
  rest?: number;
  /** Модель машины для «остальных» (дополнительных) шахт; нет — «как в Настройках». */
  restNoWorkers?: boolean;
  restMachine?: DepositMachine;
}

/** id здания → залежи. */
export type Deposits = Record<string, BuildingDeposits>;

/** Качество вне 0–1 обрезается; нечисло считается 0. */
export function clampQuality(q: number): number {
  return Number.isNaN(q) ? 0 : Math.min(1, Math.max(0, q));
}

/** Водозабор любого вида: TYPE_MINE_WATER, TYPE_MINE_WATER_SURFACE и т. п. */
export const isWaterMine = (b: Pick<Building, "typeToken">): boolean => b.typeToken.startsWith("TYPE_MINE_WATER");

/**
 * Зависит ли выпуск здания от богатства залежей: шахты (kind = "mine"), кроме водозаборов TYPE_MINE_WATER*.
 * Нефтяная вышка и лесопункты (тоже kind = "mine") участвуют. Только к таким зданиям применяются quality и deposits.
 */
export const usesDepositQuality = (b: Pick<Building, "kind" | "typeToken">): boolean => b.kind === "mine" && !isWaterMine(b);

/** Непустой id машины для здания, считающего технику (vehicles.miningSkill); иначе undefined. */
const machineId = (b: Building, v: unknown) => isDepositMachine(v) && b.vehicles?.miningSkill !== undefined ? v : undefined;

/**
 * Залежи для расчёта: только здания из data с usesDepositQuality; группы с нецелым, < 1 или нечисловым count
 * и с нечисловым богатством отбрасываются, богатство ограничивается clampQuality; тип без групп и без rest удаляется.
 */
export function normalizeDeposits(data: GameData, deposits: Deposits | undefined): Deposits {
  const out: Deposits = {};
  for (const [id, d] of Object.entries(deposits ?? {})) {
    const b = data.buildings[id];
    if (!b || !usesDepositQuality(b) || typeof d !== "object" || d === null) continue;
    const groups = (Array.isArray(d.groups) ? d.groups : [])
      .filter((g) => Number.isInteger(g?.count) && g.count >= 1 && typeof g.quality === "number" && Number.isFinite(g.quality))
      .map((g) => ({ count: g.count, quality: clampQuality(g.quality), ...(b.vehicles?.miningSkill !== undefined && typeof g.noWorkers === "boolean" ? { noWorkers: g.noWorkers } : {}), ...(machineId(b, g.machine) ? { machine: g.machine } : {}) }));
    const rest = typeof d.rest === "number" && Number.isFinite(d.rest) ? clampQuality(d.rest) : undefined;
    const restNoWorkers = b.vehicles?.miningSkill !== undefined && typeof d.restNoWorkers === "boolean" ? d.restNoWorkers : undefined;
    const restMachine = machineId(b, d.restMachine);
    if (groups.length === 0 && rest === undefined && restMachine === undefined && restNoWorkers === undefined) continue;
    out[id] = { groups, ...(rest === undefined ? {} : { rest }), ...(restNoWorkers !== undefined ? { restNoWorkers } : {}), ...(restMachine ? { restMachine } : {}) };
  }
  return out;
}

/** Богатство остальных шахт типа b: deposits[b].rest, иначе общее quality. Для зданий без usesDepositQuality — quality как есть. */
export function restQuality(b: Pick<Building, "id" | "kind" | "typeToken">, quality: number, deposits?: Deposits): number {
  const rest = usesDepositQuality(b) ? deposits?.[b.id]?.rest : undefined;
  return rest !== undefined ? rest : quality;
}

/** Заданы ли у здания залежи (группы). */
export const hasDepositGroups = (id: string, deposits?: Deposits): boolean => (deposits?.[id]?.groups.length ?? 0) > 0;

/** Основной ресурс типа шахты с залежами (первая строка $PRODUCTION): к нему относятся его залежи. */
export const depositResource = (b: Pick<Building, "production">): string | undefined => b.production[0]?.resource;

/**
 * Залежи, которые не используются для ресурсов resources (S-50, вариант (г): цель «N зданий» — N шахт без заданных залежей).
 * Группы типов, чей основной ресурс среди resources, убираются; «остальные» (rest) и их машина (restMachine) остаются —
 * N шахт считаются с ними. Тип, у которого после этого ничего не осталось, удаляется. Ничего не менялось → тот же объект.
 */
export function withoutDepositGroups(data: GameData, deposits: Deposits, resources: ReadonlySet<string>): Deposits {
  if (resources.size === 0) return deposits;
  let changed = false;
  const out: Deposits = {};
  for (const [id, d] of Object.entries(deposits)) {
    const b = data.buildings[id];
    const r = b ? depositResource(b) : undefined;
    if (d.groups.length === 0 || r === undefined || !resources.has(r)) {
      out[id] = d;
      continue;
    }
    changed = true;
    if (d.rest !== undefined || d.restMachine !== undefined || d.restNoWorkers !== undefined) out[id] = { groups: [], ...(d.restNoWorkers !== undefined ? { restNoWorkers: d.restNoWorkers } : {}), ...(d.rest !== undefined ? { rest: d.rest } : {}), ...(d.restMachine !== undefined ? { restMachine: d.restMachine } : {}) };
  }
  return changed ? out : deposits;
}
