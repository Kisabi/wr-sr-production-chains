// Здания переработки отходов: хоть один вход — ресурс-отход (список — scripts/config/waste-resources.json).
import type { Building } from "./types";

/** Есть ли у здания вход из списка отходов. */
export function isRecycling(b: Pick<Building, "consumption">, waste: ReadonlySet<string>): boolean {
  return b.consumption.some((f) => waste.has(f.resource));
}

/** Ставит recycling = true зданиям с входом-отходом (и снимает у остальных). Возвращает id помеченных. */
export function markRecycling(buildings: Iterable<Building>, waste: ReadonlySet<string>): string[] {
  const marked: string[] = [];
  for (const b of buildings) {
    if (isRecycling(b, waste)) {
      b.recycling = true;
      marked.push(b.id);
    } else delete b.recycling;
  }
  return marked;
}
