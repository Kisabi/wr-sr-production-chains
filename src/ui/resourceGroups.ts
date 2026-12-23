// Группы ресурсов для сетки выбора. Чистая функция по data.json, без DOM.
import { isLineResource, producersOf, type GameData } from "../core";
import { isSelectable } from "./names";

export type ResourceGroup = "raw" | "intermediate" | "product";
export const RESOURCE_GROUPS: readonly ResourceGroup[] = ["raw", "intermediate", "product"];

/**
 * Только ресурсы, у которых есть производитель (без obsolete и hidden), без трудодней линий (line:*). Группа:
 * - raw — все производители шахты или здания без входов;
 * - intermediate — иначе, если ресурс потребляет хоть одно видимое здание (factory|mine);
 * - product — никем не потребляется.
 * Внутри группы — по id (сортировку по названию делает интерфейс).
 */
export function resourceGroups(data: GameData): Record<ResourceGroup, string[]> {
  const consumed = new Set<string>();
  for (const b of Object.values(data.buildings)) {
    if ((b.kind === "factory" || b.kind === "mine") && isSelectable(b)) for (const f of b.consumption) consumed.add(f.resource);
  }
  const out: Record<ResourceGroup, string[]> = { raw: [], intermediate: [], product: [] };
  for (const id of Object.keys(data.resources).sort()) {
    if (isLineResource(id)) continue;
    const producers = producersOf(data, id);
    if (producers.length === 0) continue;
    const raw = producers.every((b) => b.kind === "mine" || b.consumption.length === 0);
    out[raw ? "raw" : consumed.has(id) ? "intermediate" : "product"].push(id);
  }
  return out;
}

// Только выбор цели. Группы потоков Sankey по-прежнему зависят от рецептов.
const topics = {
  groupExtraction: ["rawbauxite", "rawcoal", "rawgravel", "rawiron", "oil", "wood", "water", "drinking_water"],
  groupConstruction: ["gravel", "cement", "asphalt", "concrete", "prefabpanels", "boards", "bricks", "bitumen"],
  groupIndustry: ["iron", "steel", "bauxite", "alumina", "aluminium", "mcomponents", "ecomponents", "service_material"],
  groupEnergy: ["coal", "chemicals", "fuel", "plastics", "explosives", "kerosene", "lox", "n2o4", "udmh", "heat", "eletric"],
  groupFarming: ["plants", "livestock", "meat", "food", "fertiliser", "fertiliser_liquid"],
  groupConsumer: ["alcohol", "fabric", "clothes", "eletronics"],
  groupNuclear: ["uranium", "yellowcake", "uf6", "nuclearfuel", "nuclearfuelburned"],
};

export function pickerGroups(data: GameData) {
  const available = new Set(Object.values(resourceGroups(data)).flat());
  const groups: { key: keyof typeof topics | "groupOther"; ids: string[] }[] = [];
  for (const key of Object.keys(topics) as (keyof typeof topics)[]) {
    groups.push({ key, ids: topics[key].filter(id => available.delete(id)) });
  }
  groups.push({ key: "groupOther", ids: [...available] });
  return groups.filter(g => g.ids.length);
}
