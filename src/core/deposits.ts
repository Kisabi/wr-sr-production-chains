// Богатство залежей по шахтам (SPEC, «v2 — Второй пятилетний план», этап 1; журнал решений 2026-12-05).
// У типа шахты — список залежей «N шахт × богатство» и богатство остальных шахт этого типа.
import type { Building, GameData } from "./types";

/** Одна залежь: count шахт с богатством quality (0–1). */
export interface DepositGroup {
  /** Целое ≥ 1. */
  count: number;
  /** 0–1. */
  quality: number;
}

/** Залежи одного типа шахты. */
export interface BuildingDeposits {
  groups: DepositGroup[];
  /** Богатство остальных (дополнительных) шахт этого типа, 0–1; нет — общее quality расчёта. */
  rest?: number;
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
      .map((g) => ({ count: g.count, quality: clampQuality(g.quality) }));
    const rest = typeof d.rest === "number" && Number.isFinite(d.rest) ? clampQuality(d.rest) : undefined;
    if (groups.length === 0 && rest === undefined) continue;
    out[id] = rest === undefined ? { groups } : { groups, rest };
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
