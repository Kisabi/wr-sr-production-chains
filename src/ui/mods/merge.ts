// Моды в данных: включённые моды добавляются в buildings данных в памяти (SPEC, «Схема выходного JSON»).
import { workshopItemId, type Building, type GameData, type ParsedMod } from "../../core";
import { pickName } from "../names";
import type { Lang } from "../../i18n";
import type { StoredMod } from "./store";

/** Запасная иконка здания мода: иконка основного выпуска (первая строка $PRODUCTION), иначе нет (общая заглушка). */
export const fallbackIcon = (data: Pick<GameData, "resources">, b: Pick<Building, "production">): string | undefined =>
  b.production[0] ? data.resources[b.production[0].resource]?.icon : undefined;

/**
 * Данные с включёнными модами: здания модов (иконка — из мода, иначе запасная) поверх зданий data.json;
 * ресурсы модов, которых нет в data.json, — с пустыми названиями (показываются по id). Исходные данные не меняются.
 * Модов нет — те же данные.
 */
export function mergeMods(base: GameData, mods: readonly StoredMod[]): GameData {
  const on = mods.filter((m) => m.enabled && m.buildings.length > 0);
  if (on.length === 0) return base;
  const buildings = { ...base.buildings };
  const resources = { ...base.resources };
  for (const m of on) {
    for (const b of m.buildings) {
      const icon = m.icons[b.id] ?? fallbackIcon(base, b);
      buildings[b.id] = icon ? { ...b, icon } : { ...b };
      for (const f of [...b.production, ...b.consumption]) {
        if (!resources[f.resource]) resources[f.resource] = { id: f.resource, names: {}, unit: "t" };
      }
    }
  }
  return { ...base, buildings, resources };
}

/**
 * Загруженный мод в хранилище: тот же ITEM_ID заменяет прежний, сохраняя его вкл./выкл.; новый — включён.
 * icons — data:-URL по id здания.
 */
export function toStoredMod(parsed: ParsedMod, icons: Record<string, string>, previous: StoredMod | undefined, now: Date): StoredMod {
  return {
    itemId: parsed.itemId,
    itemName: parsed.itemName,
    enabled: previous?.enabled ?? true,
    loadedAt: now.toISOString(),
    buildings: parsed.buildings.map((x) => x.building),
    icons,
    report: parsed.report,
  };
}

/** Название здания мода из хранилища (мод выключен или не загружен — данных нет); нет — id. */
export function storedBuildingName(mods: readonly StoredMod[], id: string, lang: Lang): string {
  const itemId = workshopItemId(id);
  const b = mods.find((m) => m.itemId === itemId)?.buildings.find((x) => x.id === id);
  return b ? pickName(b, id, lang) : id;
}

/** Мод по ITEM_ID: название (из хранилища) и включён ли. */
export function modInfo(mods: readonly StoredMod[], itemId: string): { name: string; stored: boolean; enabled: boolean } {
  const m = mods.find((x) => x.itemId === itemId);
  return { name: m?.itemName ?? itemId, stored: m !== undefined, enabled: m?.enabled === true };
}
