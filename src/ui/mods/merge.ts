// Моды в данных: включённые здания добавляются в buildings, а машины карьеров — в vehicles данных в памяти.
import { workshopItemId, type Building, type GameData, type ParsedMod } from "../../core";
import { pickName } from "../names";
import type { Lang } from "../../i18n";
import type { StoredMod } from "./store";
import type { VehiclesFile } from "../vehiclesData";

/** Запасная иконка здания мода: иконка основного выпуска (первая строка $PRODUCTION), иначе нет (общая заглушка). */
export const fallbackIcon = (data: Pick<GameData, "resources">, b: Pick<Building, "production">): string | undefined =>
  b.production[0] ? data.resources[b.production[0].resource]?.icon : undefined;

/**
 * Данные с включёнными модами: здания и машины карьеров добавляются поверх data.json; иконки берутся из IndexedDB.
 * Ресурсы модов, которых нет в data.json, — с пустыми названиями (показываются по id). Исходные данные не меняются.
 * Модов нет — те же данные.
 */
export function mergeMods(base: GameData, mods: readonly StoredMod[]): GameData {
  const on = mods.filter((m) => m.enabled && (m.buildings.length > 0 || (m.miningVehicles?.length ?? 0) > 0));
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
  const miningMods = on.filter((m) => (m.miningVehicles?.length ?? 0) > 0);
  if (miningMods.length > 0) {
    const vehicles = { ...base.vehicles };
    for (const m of miningMods) {
      for (const vehicle of m.miningVehicles ?? []) {
        const icon = m.vehicleIcons?.[vehicle.id];
        vehicles[vehicle.id] = icon ? { ...vehicle, icon } : { ...vehicle };
      }
    }
    return { ...base, buildings, resources, vehicles };
  }
  return { ...base, buildings, resources };
}

/** Включённая техника Workshop добавляется к лениво загруженному каталогу; база остаётся неизменной. */
export function mergeVehicleMods(base: VehiclesFile, mods: readonly StoredMod[]): VehiclesFile {
  const enabled = mods.filter((m) => m.enabled && (m.vehicles?.length ?? 0) > 0);
  if (enabled.length === 0) return base;
  const vehicles = new Map(base.vehicles.map((v) => [v.id, v]));
  for (const mod of enabled) {
    for (const vehicle of mod.vehicles ?? []) {
      const { icon: _catalogIcon, ...record } = vehicle;
      const icon = mod.vehicleIcons?.[vehicle.id];
      vehicles.set(vehicle.id, { ...record, ...(icon ? { icon } : {}) });
    }
  }
  return { ...base, vehicles: [...vehicles.values()] };
}

/**
 * Загруженный мод в хранилище: тот же ITEM_ID заменяет прежний, сохраняя его вкл./выкл.; новый — включён.
 * icons — data:-URL по id здания.
 */
export function toStoredMod(parsed: ParsedMod, icons: Record<string, string>, previous: StoredMod | undefined, now: Date, vehicleIcons: Record<string, string> = {}): StoredMod {
  return {
    itemId: parsed.itemId,
    itemName: parsed.itemName,
    enabled: previous?.enabled ?? true,
    loadedAt: now.toISOString(),
    buildings: parsed.buildings.map((x) => x.building),
    vehicles: parsed.vehicles ?? [],
    miningVehicles: parsed.miningVehicles ?? [],
    vehicleIcons,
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

/** Подпись Workshop-мода для списка моделей: при совпадающем имени дополняет его ITEM_ID. */
export function workshopModLabels(mods: readonly StoredMod[]): Map<string, string> {
  const counts = new Map<string, number>();
  for (const mod of mods) {
    const name = mod.itemName.trim() || mod.itemId;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return new Map(mods.map((mod) => {
    const name = mod.itemName.trim() || mod.itemId;
    return [mod.itemId, (counts.get(name) ?? 0) > 1 ? `${name} (${mod.itemId})` : name];
  }));
}
