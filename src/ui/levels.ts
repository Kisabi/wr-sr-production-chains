// Уровни зданий для иерархии таблицы. Без DOM.
import { isWaterTreatment, nodeDepositTypes, type ChainResult, type GameData } from "../core";

export interface BuildingLevel {
  level: number;
  /** «Общее» здание: водоочистная или недостижимое от целей; внутри уровня идёт последним. */
  common: boolean;
}

/**
 * Уровень здания = длиннейший путь от любой цели (производители целей — 0) по рёбрам «потребитель → поставщик».
 * Здание, которое кормит несколько веток, получает один уровень — самый глубокий.
 * «Общие» здания — водоочистные и здания, до которых от целей не дойти (вода рабочим), — ставятся на последний
 * уровень, вместе с самыми глубокими; их поставщики — ниже них. Рёбра-циклы (edge.cycle) не учитываются;
 * на случай цикла через здание с несколькими узлами число проходов ограничено.
 */
export function buildingLevels(result: ChainResult, data: GameData): Record<string, BuildingLevel> {
  const ids = Object.keys(result.buildings);
  // Поставщики каждого здания: по узлам, которые оно покрывает, и их входам.
  const suppliers = new Map<string, Set<string>>();
  for (const id of ids) suppliers.set(id, new Set());
  for (const node of Object.values(result.nodes)) {
    const p = node.producerId;
    if (p === null || node.isImport || node.isRaw || !suppliers.has(p)) continue;
    for (const e of node.inputs) {
      if (e.cycle) continue;
      const q = result.nodes[e.resource];
      if (!q || q.producerId === null || q.isImport || q.isRaw) continue;
      // Узел с залежами нескольких типов (S-49): поставщики — все его типы.
      for (const sid of nodeDepositTypes(q)) if (sid !== p && suppliers.has(sid)) suppliers.get(p)!.add(sid);
    }
  }
  const common = new Set(ids.filter((id) => data.buildings[id] && isWaterTreatment(data.buildings[id]!)));

  /** Длиннейшие пути от корней; рёбра из «общих» зданий не идут, пока они не стали корнями. */
  const relax = (level: Map<string, number>, through: (id: string) => boolean) => {
    for (let pass = 0; pass <= ids.length; pass++) {
      let changed = false;
      for (const [id, l] of [...level]) {
        if (!through(id)) continue;
        for (const s of suppliers.get(id) ?? []) {
          if (common.has(s) && !through(s)) continue;
          if ((level.get(s) ?? -1) < l + 1) {
            level.set(s, l + 1);
            changed = true;
          }
        }
      }
      if (!changed) break;
    }
  };

  const level = new Map<string, number>();
  for (const t of result.targets) {
    if (t.producerId === null) continue;
    for (const sid of nodeDepositTypes(result.nodes[t.resource] ?? { producerId: t.producerId })) if (suppliers.has(sid)) level.set(sid, 0);
  }
  relax(level, (id) => !common.has(id));
  for (const id of common) level.delete(id);

  // Общие и недостижимые — на самый глубокий уровень; от них — их поставщики.
  const deepest = Math.max(0, ...level.values());
  const isCommon = new Set(ids.filter((id) => common.has(id) || !level.has(id)));
  for (const id of ids) {
    if (common.has(id) || !level.has(id)) level.set(id, Math.max(deepest, level.get(id) ?? 0));
  }
  relax(level, () => true);
  return Object.fromEntries(ids.map((id) => [id, { level: level.get(id) ?? deepest, common: isCommon.has(id) }]));
}
