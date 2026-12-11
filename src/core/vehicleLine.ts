// Производственные линии техники (SPEC, «Мусор» → «Производственные линии», «Темп производственных линий»).
// Чистые функции без DOM, fs и зависимости от ядра цепочек — рядом с vehicleCost; числа берутся только из моделей
// (scripts/config/waste-model.json → vehicles.json → lineWaste; scripts/config/vehicle-lines.json → vehicles.json → lineKinds).
import type { LineKind, Resource, WasteKind, WasteProfile } from "./types";
import type { VehicleCost } from "./vehicleCost";

export type { LineKind };
export const LINE_KINDS: readonly LineKind[] = ["vehicle", "rail", "air", "dock"];

/** Префикс условных ресурсов «трудодни линии». */
export const LINE_RESOURCE_PREFIX = "line:";
/** id условного ресурса «трудодни линии» вида k: `line:<вид>`. */
export const lineResourceId = (kind: LineKind): string => `${LINE_RESOURCE_PREFIX}${kind}`;

/**
 * Условный ресурс «трудодни линии» (`line:*`): в списках выбора, «Ресурсах», режимах, статистике и консоли не показывается.
 * id — по префиксу `line:`; запись ресурса — по полю line.
 */
export function isLineResource(r: string | Pick<Resource, "id" | "line">): boolean {
  return typeof r === "string" ? r.startsWith(LINE_RESOURCE_PREFIX) : r.line !== undefined || r.id.startsWith(LINE_RESOURCE_PREFIX);
}

/** Модель мусора линий (vehicles.json → lineWaste). */
export interface LineWasteModel {
  /** Т мусора производства на т израсходованных материалов (0.0125). */
  rate: number;
  /** Мусор работников, кг/чел/сут, максимум (общее правило заводов). */
  workerKg: number;
  /** Мусор работников по видам, кг/чел/сут (сумма = workerKg). */
  workerKinds: WasteProfile;
  /** Фиксированный профиль состава мусора производства по виду линии, сумма долей 1. */
  profiles: Record<LineKind, WasteProfile>;
}

/** Виды линий и охват групп техники (vehicles.json → lineKinds). */
export interface LineKindInfo {
  /** `$SUBTYPE_*` линии в ini. */
  subtype: string;
  /** Группы формул техники (costModel.groups), которые линия может строить. */
  groups: string[];
  /** Из groups: строятся на линии, но формул расхода нет — вне охвата. */
  outOfScope: string[];
}

/** Линия в vehicles.json. */
export interface LineRecord {
  /** `источник:папка` в нижнем регистре, как id здания. */
  id: string;
  kind: LineKind;
  /** $WORKERS_NEEDED. */
  workers: number;
  /** $PROFESORS_NEEDED (инженеры; темп не увеличивают). */
  engineers: number;
  /** window — группы техники сняты автором в окне построенной линии; analogy — по аналогии с vanilla-линией того же вида. */
  groupsStatus: "window" | "analogy";
}

/** Линии вида kind: vanilla первой, затем остальные (по id). */
export function linesOfKind<L extends Pick<LineRecord, "id" | "kind">>(catalog: { lines?: L[] }, kind: LineKind): L[] {
  return (catalog.lines ?? []).filter((l) => l.kind === kind).sort((a, b) => Number(b.id.startsWith("vanilla:")) - Number(a.id.startsWith("vanilla:")) || (a.id < b.id ? -1 : 1));
}

/** Вид линии, которая строит группу техники; null — ни одна. */
export function lineKindOfGroup(kinds: Record<LineKind, LineKindInfo>, group: string): LineKind | null {
  for (const k of LINE_KINDS) if (kinds[k].groups.includes(group)) return k;
  return null;
}

/**
 * Темп линии, шт/сут при полном штате: `$WORKERS_NEEDED` человеко-дней в сутки / человеко-дни единицы.
 * Только работники; инженеры обязательны, но темп не увеличивают. null — расход не считается или ч-д ≤ 0.
 */
export function linePace(workers: number, cost: VehicleCost): number | null {
  if (!cost.computed || !(cost.workDays > 0)) return null;
  return workers / cost.workDays;
}

/** Масса материалов на штуку, т (сумма расхода по всем ресурсам); null — модель «не считается». */
export function materialsPerUnit(cost: VehicleCost): number | null {
  if (!cost.computed) return null;
  return Object.values(cost.resources).reduce((s, x) => s + (x ?? 0), 0);
}

/** Мусор по видам, т. */
export type LineWaste = Partial<Record<WasteKind, number>>;

const scaled = (profile: WasteProfile, total: number): LineWaste => {
  const out: LineWaste = {};
  for (const [k, share] of Object.entries(profile) as [WasteKind, number][]) out[k] = share * total;
  return out;
};

/** Мусор производства, т: `rate × materialsT` по фиксированному профилю вида линии (от состава материалов не зависит). */
export function lineProductionWaste(model: LineWasteModel, kind: LineKind, materialsT: number): LineWaste {
  return scaled(model.profiles[kind], model.rate * materialsT);
}

/** Мусор работников, т — максимум: `workerKg × люди × сутки / 1000` по долям `workerKinds` (работники + инженеры). */
export function lineWorkersWaste(model: LineWasteModel, people: number, days = 1): LineWaste {
  const kg = model.workerKg;
  return scaled(
    Object.fromEntries(Object.entries(model.workerKinds).map(([k, v]) => [k, (v as number) / kg])) as WasteProfile,
    (kg * people * days) / 1000,
  );
}

export const wasteTotal = (w: LineWaste): number => Object.values(w).reduce((s, x) => s + (x ?? 0), 0);

/** Сумма мусора по видам. */
export function addWaste(...parts: LineWaste[]): LineWaste {
  const out: LineWaste = {};
  for (const p of parts) for (const [k, v] of Object.entries(p) as [WasteKind, number][]) out[k] = (out[k] ?? 0) + v;
  return out;
}

/**
 * Мусор линии в сутки при темпе `unitsPerDay` шт/сут выбранной модели: производство `rate × Σ расход на штуку × шт/сут` + работники (максимум).
 * null — модель «не считается».
 */
export function lineDailyWaste(model: LineWasteModel, kind: LineKind, cost: VehicleCost, unitsPerDay: number, people: number): { production: LineWaste; workers: LineWaste } | null {
  const per = materialsPerUnit(cost);
  if (per === null) return null;
  return { production: lineProductionWaste(model, kind, per * unitsPerDay), workers: lineWorkersWaste(model, people) };
}
