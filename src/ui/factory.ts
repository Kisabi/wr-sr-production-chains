// Завод в панели (итерация 3 версии 2.2.0, п. 4): операции над рядом моделей строки цели-техники в режиме «зданий».
// Чистые функции без DOM; доли считает ядро (core/vehicleTarget.ts: setShare, displayShares). Веса хранятся как числа,
// показываются нормированными в %, сумма всегда 100 %.
import { MAX_FACTORY_QUEUE, type FactoryBatch, displayShares, factoryLineKind, MAX_FACTORY_MODELS, modelLineKind, setShare, unitsPerDay, type VehicleCatalog, type VehicleTargetMode } from "../core";
import { parseAmount, factoryModelsOf, fieldNumber, vehicleAmount, vehiclePerDay, type FactoryModel, type VehicleTargetInput } from "./targets";

const withModels = <T extends VehicleTargetInput>(v: T, models: FactoryModel[]): T => ({ ...v, model: models[0]!.model, models });
const equal = (ids: readonly string[]): FactoryModel[] => ids.map((model) => ({ model, weight: 1 }));

const withQueue = <T extends VehicleTargetInput>(v: T, queue: FactoryBatch[]): T => ({ ...v, model: queue[0]!.model, queue });

export function factoryMode<T extends VehicleTargetInput>(v: T, queued: boolean): T {
  if (v.period !== "buildings" || !!v.queue === queued || factoryModelsOf(v).length !== 1 || (v.queue && v.queue[0]!.count !== 1)) return v;
  const { queue: _queue, models: _models, ...base } = v;
  return { ...base, ...(queued ? { queue: [{ model: v.model, count: 1 }] } : { models: equal([v.model]) }) } as T;
}

export function factoryMove<T extends VehicleTargetInput>(v: T, index: number, delta: number): T {
  const q = v.queue?.slice();
  if (!q?.[index] || !q[index + delta]) return v;
  q.splice(index + delta, 0, ...q.splice(index, 1));
  return withQueue(v, q);
}

/** Ряд заполнен (MAX_FACTORY_MODELS моделей). */
export const factoryFull = (v: VehicleTargetInput): boolean => v.queue ? v.queue.length >= MAX_FACTORY_QUEUE : factoryModelsOf(v).length >= MAX_FACTORY_MODELS;

/** Добавить модель в ряд: доли выравниваются поровну. Ряд полон или модель уже в ряду — null. */
export function factoryAdd<T extends VehicleTargetInput>(v: T, model: string): T | null {
  const cur = factoryModelsOf(v);
  if (v.queue) {
    const last = v.queue[v.queue.length - 1]!;
    if (last.model === model) return factoryShare(v, v.queue.length - 1, String(last.count + 1));
    return factoryFull(v) ? null : withQueue(v, [...v.queue, { model, count: 1 }]);
  }
  if (cur.length >= MAX_FACTORY_MODELS || cur.some((m) => m.model === model)) return null;
  return withModels(v, equal([...cur.map((m) => m.model), model]));
}

/** Заменить модель в слоте index (доля слота остаётся). Модель уже в другом слоте или слота нет — null; та же модель — v. */
export function factoryReplace<T extends VehicleTargetInput>(v: T, index: number, model: string): T | null {
  const cur = factoryModelsOf(v);
  if (index < 0 || index >= cur.length) return null;
  if (cur[index]!.model === model) return v;
  if (v.queue) return withQueue(v, v.queue.map((b, i) => i === index ? { ...b, model } : b));
  if (cur.some((m) => m.model === model)) return null;
  return withModels(v, cur.map((m, i) => (i === index ? { model, weight: m.weight } : { ...m })));
}

/** Убрать модель из ряда; остальные сохраняют соотношение. Единственную модель убрать нельзя — null (строку удаляют целиком). */
export function factoryRemove<T extends VehicleTargetInput>(v: T, index: number): T | null {
  const cur = factoryModelsOf(v);
  if (cur.length <= 1 || index < 0 || index >= cur.length) return null;
  if (v.queue) return withQueue(v, v.queue.filter((_, i) => i !== index));
  return withModels(v, cur.filter((_, i) => i !== index).map((m) => ({ ...m })));
}

/** Доля модели из поля «%» (запятая или точка): остальные пересчитываются пропорционально. Нуль, пусто, не число, ≥ 100 — null. */
export function factoryShare<T extends VehicleTargetInput>(v: T, index: number, text: string): T | null {
  if (v.queue) {
    const count = Number(text);
    if (!v.queue[index] || !Number.isSafeInteger(count) || count < 1) return null;
    return withQueue(v, v.queue.map((b, i) => i === index ? { ...b, count } : b));
  }
  const percent = parseAmount(text);
  if (percent === null) return null;
  const cur = factoryModelsOf(v);
  const next = setShare(cur.map((m) => m.weight), index, percent);
  return next ? withModels(v, cur.map((m, i) => ({ model: m.model, weight: next[i]! }))) : null;
}

/**
 * Загрузка сохранения: модели другого вида линии, чем у ряда (вид — по первой модели, у которой он есть), из ряда убираются
 * (S-91; прежде они молча давали 0 шт/сут). Ряд из одной модели и ряд, где вид не определён, не меняются. Убранные модели — id в dropped.
 * Строка остаётся; её первая модель пересчитывается. Ничего не убрано → тот же объект.
 */
export function dropForeignKinds<T extends VehicleTargetInput>(v: T, catalog: VehicleCatalog): { v: T; dropped: string[] } {
  const cur = factoryModelsOf(v);
  if (v.queue || v.period !== "buildings" || cur.length < 2) return { v, dropped: [] };
  const kind = factoryLineKind(catalog, cur);
  if (kind === null) return { v, dropped: [] };
  const kept = cur.filter((m) => modelLineKind(catalog, m.model) === kind);
  if (kept.length === cur.length) return { v, dropped: [] };
  return { v: withModels(v, kept.map((m) => ({ ...m }))), dropped: cur.filter((m) => !kept.includes(m)).map((m) => m.model) };
}

/** Доли ряда в процентах для показа (сумма 100,0). */
export const factoryShares = (v: VehicleTargetInput): number[] => displayShares(factoryModelsOf(v).map((m) => m.weight));

/** Доля в поле: «50», «33,3» — без хвостового нуля, десятичный разделитель — как в поле number (точка). */
export const shareField = (p: number): string => String(p);

/**
 * Смена режима строки. Из «зданий» в период — только при одной модели (иначе blocked: интерфейс блокирует кнопки), число
 * пересчитывается в эквивалент (N линий → штук за период). Из периода в «зданий» — один слот, N = ⌈нужное число линий⌉ (не меньше 1),
 * чтобы не терять заданное. Период → период — число не меняется (журнал SPEC, 2026-12-10). pace — темп одной линии модели, шт/сут (null — не известен).
 */
export function switchVehicleMode<T extends VehicleTargetInput>(v: T, mode: VehicleTargetMode, pace: number | null): { v: T; blocked: boolean } {
  if (v.period === mode) return { v, blocked: false };
  const { models: _m, queue: _q, ...rest } = v;
  if (v.period === "buildings") {
    if (factoryModelsOf(v).length > 1 || (v.queue && v.queue[0]!.count !== 1)) return { v, blocked: true };
    const n = vehicleAmount(v);
    const perDay = n !== null && pace !== null && pace > 0 && mode !== "buildings" ? n * pace : null;
    const amount = perDay !== null && mode !== "buildings" ? fieldNumber(perDay / unitsPerDay(1, mode)) : v.amount;
    return { v: { ...rest, period: mode, amount } as T, blocked: false };
  }
  if (mode === "buildings") {
    const perDay = vehiclePerDay(v);
    const lines = perDay !== null && pace !== null && pace > 0 ? Math.max(1, Math.ceil(perDay / pace - 1e-9)) : 1;
    return { v: { ...rest, period: mode, amount: String(lines), queue: [{ model: v.model, count: 1 }] } as T, blocked: false };
  }
  return { v: { ...rest, period: mode } as T, blocked: false };
}
