// Гужевые здания (решение автора 2026-12-06, QUESTIONS P-10): признак Building.horse.
import type { Building } from "./types";

/** Конфиг scripts/config/horse-buildings.json: id, которые признак надо добавить или убрать. */
export interface HorseConfig {
  include: string[];
  exclude: string[];
}

/** Префикс id гужевых зданий игры (dlc3:h_woodcutting_post). Моды Workshop префикс не получают: у них только токен. */
export const HORSE_PREFIX = "h_";

/** Имя здания после «источник:» (для workshop — после «<ITEM_ID>/»). */
const folderOf = (id: string): string => id.slice(Math.max(id.lastIndexOf(":"), id.lastIndexOf("/")) + 1);

/** Признак по префиксу: id начинается с «h_» (только vanilla / DLC). */
export const horseByPrefix = (b: Pick<Building, "id" | "source">): boolean => b.source.kind !== "workshop" && folderOf(b.id).startsWith(HORSE_PREFIX);

/**
 * Включения и исключения из конфига: include ставит horse, exclude снимает (исключение сильнее).
 * Возвращает предупреждения — id, которых нет среди зданий.
 */
export function applyHorseConfig(buildings: ReadonlyMap<string, Building>, config: HorseConfig, file = "horse-buildings.json"): string[] {
  const warnings: string[] = [];
  for (const id of config.include) {
    const b = buildings.get(id);
    if (b) b.horse = true;
    else warnings.push(`${file}: include: здания ${id} нет в игре`);
  }
  for (const id of config.exclude) {
    const b = buildings.get(id);
    if (b) delete b.horse;
    else warnings.push(`${file}: exclude: здания ${id} нет в игре`);
  }
  return warnings;
}
