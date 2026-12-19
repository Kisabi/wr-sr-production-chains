// Выпуск одного здания и выбранный производитель ресурса — для цели «зданий» и настроек.
import { autoOf, defaultProducer, depositProducer, producersOf } from "./chain";
import { buildingOutput, type OutputOptions } from "./flows";
import type { Building, GameData } from "./types";

export type { OutputOptions } from "./flows";

/**
 * Производитель ресурса так же, как его выбирает calculateChain: recipe[resource], если это здание
 * производит ресурс, иначе тип дополнительных шахт при залежах (opts.deposits, depositProducer; S-49), иначе defaultProducer
 * (с opts — пропуская здания с выпуском ≤ 0; у типа с rest выпуск по rest). undefined — производителя нет.
 * opts.deposits должны быть уже проверены (normalizeDeposits), как в расчёте.
 */
export function selectedProducer(
  data: GameData,
  resource: string,
  recipe: Record<string, string> = {},
  opts?: OutputOptions,
): Building | undefined {
  const all = producersOf(data, resource, { includeObsolete: true });
  const wanted = recipe[resource];
  const outputOf = opts ? (b: Building) => buildingOutput(data, b, resource, opts) : undefined;
  return (wanted !== undefined ? all.find((b) => b.id === wanted) : undefined) ?? depositProducer(all, resource, opts?.deposits, outputOf, autoOf(opts ?? {})) ?? defaultProducer(all, resource, outputOf, autoOf(opts ?? {}));
}

/**
 * Выпуск resource одним зданием buildingId, т/день: buildingFlows с учётом года, качества (шахты)
 * и техники (здания с vehicles.miningSkill). Неизвестное здание или ресурс не из его выпуска → 0.
 */
export function outputPerBuilding(data: GameData, buildingId: string, resource: string, opts: OutputOptions): number {
  const b = data.buildings[buildingId];
  return b ? buildingOutput(data, b, resource, opts) : 0;
}
