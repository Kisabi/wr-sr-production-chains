// Выбор на здании мода «в ожидании» (SPEC, «Моды в браузере», решение автора 2026-12-06).
// Здание, которого нет в данных: id мода Workshop (workshop:…) — мод не загружен или выключен, выбор сохраняется и снова
// действует, когда мод загрузят или включат; id vanilla / dlc3 / cwc — здание пропало после патча, выбор удаляется.
// Единственное место правила: переопределения цепочки (targets.v2), производитель по умолчанию (settings.v1), техника,
// залежи и состояние сохранённых цепочек.
import { WORKSHOP_PREFIX, workshopItemId, type GameData, type VehicleCatalog } from "../../core";

export const isWorkshopId = (id: string): boolean => id.startsWith(WORKSHOP_PREFIX);

/** Здание мода, которого сейчас нет в данных: выбор на нём «в ожидании». */
export const isPendingMod = (data: Pick<GameData, "buildings">, id: string): boolean => isWorkshopId(id) && !(id in data.buildings);

/** Workshop vehicle model absent from the currently merged catalog (item not loaded or disabled). */
export const isPendingVehicleModel = (catalog: Pick<VehicleCatalog, "vehicles">, id: string): boolean =>
  isWorkshopId(id) && !catalog.vehicles.some((v) => v.id === id);

/** Workshop-машина для карьеров, которой сейчас нет в объединённых данных. */
export const isPendingMiningVehicle = (data: Pick<GameData, "vehicles">, id: string): boolean =>
  isWorkshopId(id) && data.vehicles?.[id] === undefined;

/**
 * Что делать с записью, которая указывает на здание id: "keep" — здание есть и запись верна (valid),
 * "pending" — мода нет в данных, запись сохраняется, но в расчёт не идёт, "drop" — удалить.
 */
export function choiceStatus(data: Pick<GameData, "buildings">, id: string, valid: (id: string) => boolean): "keep" | "pending" | "drop" {
  if (isPendingMod(data, id)) return "pending";
  return valid(id) ? "keep" : "drop";
}

/** Записи «ресурс → здание», которые можно применить сейчас: без зданий «в ожидании». Ничего не убрано → тот же объект. */
export function activeChoices(data: Pick<GameData, "buildings">, recipe: Record<string, string>): Record<string, string> {
  const keep = Object.entries(recipe).filter(([, id]) => !isPendingMod(data, id));
  return keep.length === Object.keys(recipe).length ? recipe : Object.fromEntries(keep);
}

/** Записи «в ожидании»: ресурс → id здания мода. */
export function pendingChoices(data: Pick<GameData, "buildings">, recipe: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(recipe).filter(([, id]) => isPendingMod(data, id)));
}

/**
 * Нужные моды цепочки: ITEM_ID модов из зданий переопределений (значения recipe) и залежей (ключи deposits).
 * По алфавиту, без повторов. Одна функция (SPEC, «Сохранение цепочек»: этап 4 меняет правило здесь).
 */
export function requiredMods(state: {
  recipe: Record<string, string>;
  deposits: Record<string, unknown>;
  vehicleTargets?: readonly { model: string; models?: readonly { model: string }[]; queue?: readonly { model: string }[] }[];
}): string[] {
  const ids = [...Object.values(state.recipe), ...Object.keys(state.deposits)];
  for (const target of state.vehicleTargets ?? []) {
    ids.push(target.model, ...(target.queue ?? target.models ?? []).map((m) => m.model));
  }
  for (const deposit of Object.values(state.deposits)) {
    if (typeof deposit !== "object" || deposit === null) continue;
    function collectMachine(choice: unknown) {
      for (const id of Array.isArray(choice) ? choice : [choice]) if (typeof id === "string" && id) ids.push(id);
    }
    const d = deposit as { groups?: unknown; restMachine?: unknown };
    if (Array.isArray(d.groups)) {
      for (const group of d.groups) {
        if (typeof group === "object" && group !== null) collectMachine((group as { machine?: unknown }).machine);
      }
    }
    collectMachine(d.restMachine);
  }
  return [...new Set(ids.map(workshopItemId).filter((x): x is string => x !== undefined && x !== ""))].sort();
}
