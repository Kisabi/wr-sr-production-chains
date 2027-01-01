// Цель-техника (SPEC, «Цель-техника в цепочке»): разбор целей «модель × N за период» по каталогу vehicles.json в спрос,
// который понимает расчёт цепочки (ChainInput.vehicles), и копия данных с расходом линий (withLineFlows).
// Чистые функции без DOM и fs. Каталог в calculateChain не передаётся: ядро цепочек получает уже разобранный спрос.
import { vehicleSrcDlc, type DlcId } from "./dlc";
import type { Building, GameData, LineKind } from "./types";
import { vehicleCost, type CostModel, type CostUnit, type Traction } from "./vehicleCost";
import { LINE_KINDS, lineKindOfGroup, linePace, lineResourceId, type LineKindInfo, type LineRecord, type LineWasteModel } from "./vehicleLine";

export type VehiclePeriod = "month" | "year";
/** Режим цели-техники: «N линий» (линии работают на полную мощность) или «N штук за период». Порядок в интерфейсе — как у ресурса. */
export type VehicleTargetMode = "buildings" | VehiclePeriod;
export const DAYS_PER_YEAR = 365;
/** Месяц игры для цели-техники — 365 / 12 суток (решение автора 2026-12-10). */
export const DAYS_PER_MONTH = DAYS_PER_YEAR / 12;

/** Штук в сутки из «amount штук за период». */
export const unitsPerDay = (amount: number, period: VehiclePeriod): number => amount / (period === "month" ? DAYS_PER_MONTH : DAYS_PER_YEAR);

/** Вид линии, которая строит модель; null — модели нет, ни одна линия не строит её группу или группа вне охвата. */
export function modelLineKind(catalog: VehicleCatalog, model: string): LineKind | null {
  const v = catalog.vehicles.find((x) => x.id === model);
  if (!v) return null;
  const line = lineKindOfGroup(catalog.lineKinds, v.group);
  return line === null || catalog.lineKinds[line].outOfScope.includes(v.group) ? null : line;
}

/**
 * Темп одной линии модели, шт/сут при полном штате: workers(вид линии) / трудодни на штуку. workers — штат линии, которую цепочка ставит
 * для этого вида (undefined — линии нет → null). null — модели нет, она «не считается» или вне охвата линий.
 */
export function modelLinePace(catalog: VehicleCatalog, model: string, workers: (kind: LineKind) => number | undefined): number | null {
  const v = catalog.vehicles.find((x) => x.id === model);
  const line = modelLineKind(catalog, model);
  if (!v || v.status !== "ok" || line === null) return null;
  const w = workers(line);
  if (w === undefined) return null;
  return linePace(w, vehicleCost(v.units, v.group, catalog.costModel, v.traction));
}

/** Модель каталога: только поля, нужные расчёту (vehicles.json → vehicles[]; остальные поля файла не мешают). */
export interface VehicleCatalogModel {
  id: string;
  group: string;
  traction: Traction | null;
  units: CostUnit[];
  /** Источник модели (vanilla, cwc, dlc3, dlc5): по нему цель проверяется на включённые DLC (VehicleDemand.dlc). Нет — без DLC. */
  src?: string;
  /** ok — считается; unverified — «не считается» (причины в reasons). */
  status: "ok" | "unverified";
  reasons?: string[];
}

/** Каталог техники (vehicles.json): формулы, виды линий и модели. */
export interface VehicleCatalog {
  costModel: CostModel;
  lineKinds: Record<LineKind, LineKindInfo>;
  vehicles: readonly VehicleCatalogModel[];
  lines?: LineRecord[];
  lineWaste?: LineWasteModel;
}

/** Цель-техника до разбора: id модели и шт/сут (период уже пересчитан, unitsPerDay). */
export interface VehicleTargetInput {
  model: string;
  unitsPerDay: number;
}

/** Разобранная цель-техника: всё, что нужно расчёту, без ссылки на каталог. */
export interface VehicleDemand {
  /** id модели. */
  model: string;
  unitsPerDay: number;
  /** Вид линии, которая строит модель. */
  line: LineKind;
  /** Трудодни на штуку, сырое число vehicleCost (не округление карточки). */
  workDays: number;
  /** Расход на штуку по ресурсам, т, сырые числа vehicleCost. */
  resources: Record<string, number>;
  /** DLC модели (dlc3 / dlc5); нет — vanilla, cwc или источник не известен. Выключенный DLC: цель считается, расчёт добавляет предупреждение dlcRequired. */
  dlc?: DlcId;
}

/**
 * Почему цель не попала в спрос: unknown — модели нет в каталоге; notComputed — модель «не считается», codes — коды причин
 * (status unverified — её reasons; расход не посчитан — причина vehicleCost: noFormula / noWeight / badWeight; outOfScope —
 * группа вне охвата линии; noLine — ни одна линия не строит группу; noWorkDays — трудодни на штуку ≤ 0).
 */
export interface VehicleTargetError {
  model: string;
  reason: "unknown" | "notComputed";
  codes?: string[];
}

/**
 * Каталог + цели → спрос. Цели с unitsPerDay ≤ 0 (или не числом) пропускаются без ошибки — как цели-ресурсы с perDay ≤ 0.
 * Одинаковые модели складываются (место — первой по порядку). Модель с ошибкой в demands не попадает (не ноль), ошибка — одна на модель.
 */
export function resolveVehicleTargets(catalog: VehicleCatalog, targets: readonly VehicleTargetInput[]): { demands: VehicleDemand[]; errors: VehicleTargetError[] } {
  const byId = new Map(catalog.vehicles.map((v) => [v.id, v]));
  const demands: VehicleDemand[] = [];
  const errors: VehicleTargetError[] = [];
  const failed = new Set<string>();
  const fail = (e: VehicleTargetError) => {
    if (failed.has(e.model)) return;
    failed.add(e.model);
    errors.push(e);
  };
  for (const t of targets) {
    if (!(t.unitsPerDay > 0) || !Number.isFinite(t.unitsPerDay)) continue;
    const same = demands.find((d) => d.model === t.model);
    if (same) {
      same.unitsPerDay += t.unitsPerDay;
      continue;
    }
    if (failed.has(t.model)) continue;
    const v = byId.get(t.model);
    if (!v) {
      fail({ model: t.model, reason: "unknown" });
      continue;
    }
    if (v.status !== "ok") {
      fail({ model: v.id, reason: "notComputed", codes: [...(v.reasons ?? [])] });
      continue;
    }
    const line = lineKindOfGroup(catalog.lineKinds, v.group);
    if (line === null) {
      fail({ model: v.id, reason: "notComputed", codes: ["noLine"] });
      continue;
    }
    if (catalog.lineKinds[line].outOfScope.includes(v.group)) {
      fail({ model: v.id, reason: "notComputed", codes: ["outOfScope"] });
      continue;
    }
    const cost = vehicleCost(v.units, v.group, catalog.costModel, v.traction);
    if (!cost.computed) {
      fail({ model: v.id, reason: "notComputed", codes: [cost.reason] });
      continue;
    }
    if (!(cost.workDays > 0)) {
      fail({ model: v.id, reason: "notComputed", codes: ["noWorkDays"] });
      continue;
    }
    const resources: Record<string, number> = {};
    for (const [r, x] of Object.entries(cost.resources)) if (x !== undefined) resources[r] = x;
    const dlc = vehicleSrcDlc(v.src);
    demands.push({ model: v.id, unitsPerDay: t.unitsPerDay, line, workDays: cost.workDays, resources, ...(dlc ? { dlc } : {}) });
  }
  return { demands, errors };
}

/** Спрос, который расчёт берёт: шт/сут > 0, трудодни > 0 (остальное отбрасывается молча). */
export const usableDemands = (demands: readonly VehicleDemand[] | undefined): VehicleDemand[] =>
  (demands ?? []).filter((d) => d.unitsPerDay > 0 && Number.isFinite(d.unitsPerDay) && d.workDays > 0 && Number.isFinite(d.workDays));

/** Трудодни в сутки по видам линий: D_k = Σ unitsPerDay × workDays (модели одной линии складываются); виды с D_k = 0 не входят. */
export function lineWorkDays(demands: readonly VehicleDemand[]): Map<LineKind, number> {
  const out = new Map<LineKind, number>();
  for (const k of LINE_KINDS) {
    const d = demands.filter((x) => x.line === k).reduce((s, x) => s + x.unitsPerDay * x.workDays, 0);
    if (d > 0) out.set(k, d);
  }
  return out;
}

/**
 * Средний расход смеси моделей вида k на один трудодень: Σ unitsPerDay × resources / D_k, т/трудодень.
 * У vanilla и ES одинаков: выбор линии материалы не меняет.
 */
export function lineConsumptionPerWorkDay(demands: readonly VehicleDemand[], kind: LineKind): Map<string, number> {
  const mine = demands.filter((d) => d.line === kind);
  const D = mine.reduce((s, d) => s + d.unitsPerDay * d.workDays, 0);
  const out = new Map<string, number>();
  if (!(D > 0)) return out;
  for (const d of mine) for (const [r, x] of Object.entries(d.resources)) if (x > 0) out.set(r, (out.get(r) ?? 0) + d.unitsPerDay * x);
  for (const [r, x] of out) out.set(r, x / D);
  return out;
}

/**
 * Копия данных с расходом линий: consumption каждой линии вида k (perWorkerDay — на один трудодень, выпуск линии — 1 трудодень на
 * работника в сутки) = средний расход смеси (lineConsumptionPerWorkDay). data не меняется; нет спроса — возвращается data как есть.
 * Линия вида без спроса остаётся с пустым consumption.
 */
export function withLineFlows(data: GameData, demands: readonly VehicleDemand[]): GameData {
  const used = usableDemands(demands);
  if (used.length === 0) return data;
  const perKind = new Map<LineKind, Map<string, number>>();
  for (const k of lineWorkDays(used).keys()) perKind.set(k, lineConsumptionPerWorkDay(used, k));
  const buildings: Record<string, Building> = { ...data.buildings };
  for (const b of Object.values(data.buildings)) {
    const flows = b.kind === "productionLine" && b.line ? perKind.get(b.line.kind) : undefined;
    if (!flows) continue;
    buildings[b.id] = { ...b, consumption: [...flows].map(([resource, perWorkerDay]) => ({ resource, perWorkerDay })) };
  }
  return { ...data, buildings };
}

/** Внутренние цели цепочки по линиям: { line:k, D_k } в порядке LINE_KINDS. */
export const lineTargets = (demands: readonly VehicleDemand[]): { resource: string; perDay: number }[] =>
  [...lineWorkDays(usableDemands(demands))].map(([k, perDay]) => ({ resource: lineResourceId(k), perDay }));

// ---------------------------------------------------------------------------
// Завод (итерация 3 версии 2.2.0, п. 4): режим «зданий» — N линий одного вида, на них ряд из 1–5 моделей с долями мощности
// ---------------------------------------------------------------------------

/** Лимит прежнего ряда с долями мощности. */
export const MAX_FACTORY_MODELS = 5;

/** Модель ряда: id и вес (доля мощности линии = вес / сумма весов). */
export interface FactoryModelInput {
  model: string;
  weight: number;
}

/** Завод: N линий (целое ≥ 1), штат одной линии (рабочих; у vanilla и Early Start разный), ряд моделей. */
export interface FactoryInput {
  lines: number;
  /** Работников одной линии выбранного здания; нет линии — 0 (выпуск нулевой). */
  workers: number;
  models: readonly FactoryModelInput[];
}

/** Доли моделей по весам, сумма 1; веса ≤ 0 или не числа дают нулевую долю, все нулевые — поровну. */
export function normalizeShares(weights: readonly number[]): number[] {
  const w = weights.map((x) => (x > 0 && Number.isFinite(x) ? x : 0));
  const sum = w.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) return weights.map(() => (weights.length > 0 ? 1 / weights.length : 0));
  return w.map((x) => x / sum);
}

/**
 * Ввод «%» у модели index: остальные пересчитываются пропорционально, сумма остаётся 100 %. Возвращает новые веса (в процентах, сумма 100);
 * null — ввод недопустим: не число, ≤ 0, ≥ 100 при нескольких моделях (у единственной модели доля всегда 100 %, ввода нет).
 */
export function setShare(weights: readonly number[], index: number, percent: number): number[] | null {
  const n = weights.length;
  if (index < 0 || index >= n || !(percent > 0) || !Number.isFinite(percent)) return null;
  if (n === 1) return percent === 100 ? [100] : null;
  if (!(percent < 100)) return null;
  const s = normalizeShares(weights);
  const rest = 1 - s[index]!;
  return s.map((x, i) => (i === index ? percent : rest > 0 ? (x / rest) * (100 - percent) : (100 - percent) / (n - 1)));
}

/** Доли, как их показывает панель: проценты с одним знаком, сумма ровно 100,0 (наибольший остаток). */
export function displayShares(weights: readonly number[]): number[] {
  const s = normalizeShares(weights).map((x) => x * 1000);
  const floor = s.map(Math.floor);
  let left = 1000 - floor.reduce((a, b) => a + b, 0);
  const order = s.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left <= 0) break;
    floor[i]!++;
    left--;
  }
  return floor.map((x) => x / 10);
}

/** Вид линии ряда: вид первой модели, у которой он есть (null — ни одна не строится линией). */
export function factoryLineKind(catalog: VehicleCatalog, models: readonly FactoryModelInput[]): LineKind | null {
  for (const m of models) {
    const k = modelLineKind(catalog, m.model);
    if (k !== null) return k;
  }
  return null;
}

/**
 * Завод → цели «модель, шт/сут» (их разбирает resolveVehicleTargets): W = N × штат линии трудодней в сутки при полном штате;
 * модель i получает долю s_i, шт/сут = s_i × W / трудодни на штуку. Модели другого вида линии, чем у первой, не выпускаются
 * (в интерфейсе их в ряд не добавить); модель, у которой расход не известен, получает 0 — ошибку даёт разбор (resolveVehicleTargets).
 * Одна модель с долей 100 % даёт N × workers / трудодни = N × темп одной линии (режим «зданий» итерации 1).
 */
export function factoryTargets(catalog: VehicleCatalog, f: FactoryInput): VehicleTargetInput[] {
  const kind = factoryLineKind(catalog, f.models);
  const shares = normalizeShares(f.models.map((m) => m.weight));
  const W = f.lines * f.workers;
  const byId = new Map(catalog.vehicles.map((v) => [v.id, v]));
  return f.models.map((m, i) => {
    const v = byId.get(m.model);
    const cost = v && v.status === "ok" && kind !== null && modelLineKind(catalog, m.model) === kind ? vehicleCost(v.units, v.group, catalog.costModel, v.traction) : null;
    const wd = cost?.computed ? cost.workDays : 0;
    return { model: m.model, unitsPerDay: wd > 0 && W > 0 ? (shares[i]! * W) / wd : 0 };
  });
}

/** Q-27. Лимит позиций цикла, включая повторы одной модели. */
export const MAX_FACTORY_QUEUE = 24;

export interface FactoryBatch {
  model: string;
  count: number;
}

export interface FactoryCycleInput {
  lines: number;
  workers: number;
  queue: readonly FactoryBatch[];
}

export interface FactoryCycle {
  line: LineKind;
  /** Один оборот одной линии. При нулевой мощности срок неизвестен. */
  workDays: number;
  days: number | null;
  resources: Record<string, number>;
  batches: (FactoryBatch & { workDays: number; share: number })[];
  /** Средний суточный выпуск всех линий, одинаковые модели объединены. */
  demands: VehicleDemand[];
}

export type FactoryCycleResult =
  | { ok: true; cycle: FactoryCycle }
  | { ok: false; reason: "length" | "capacity" | "quantity" | "mixedLines" }
  | { ok: false; reason: "models"; errors: VehicleTargetError[] };

/**
 * Q-26. Повторяется вся заданная очередь. Сначала считаем труд и материалы
 * одного цикла, затем переводим количества в обычный спрос цепочки за сутки.
 * Веса старого ряда и округлённые проценты в этом расчёте не участвуют.
 */
export function factoryCycle(catalog: VehicleCatalog, { lines, workers, queue }: FactoryCycleInput): FactoryCycleResult {
  if (!queue.length || queue.length > MAX_FACTORY_QUEUE) return { ok: false, reason: "length" };
  if (!Number.isSafeInteger(lines) || lines < 0 || !Number.isFinite(workers) || workers < 0 || !Number.isFinite(lines * workers)) {
    return { ok: false, reason: "capacity" };
  }
  if (queue.some(({ count }) => !Number.isSafeInteger(count) || count < 1)) return { ok: false, reason: "quantity" };

  // На этом шаге единица времени — один цикл. Общий разбор каталога
  // суммирует штуки одинаковых моделей, исходный порядок остаётся в queue.
  const { demands: perCycle, errors } = resolveVehicleTargets(catalog, queue.map(b => ({ model: b.model, unitsPerDay: b.count })));
  if (errors.length) return { ok: false, reason: "models", errors };
  const line = perCycle[0]!.line;
  if (perCycle.some(d => d.line !== line)) return { ok: false, reason: "mixedLines" };

  const byModel = new Map(perCycle.map(d => [d.model, d]));
  const resources: Record<string, number> = {};
  for (const { resources: cost, unitsPerDay: count } of perCycle) {
    for (const [id, tons] of Object.entries(cost)) resources[id] = (resources[id] ?? 0) + count * tons;
  }
  const workDays = lineWorkDays(perCycle).get(line)!;
  const cyclesPerDay = lines * workers / workDays;
  return {
    ok: true,
    cycle: {
      line, workDays, resources,
      days: cyclesPerDay > 0 ? workDays / workers : null,
      batches: queue.map(({ model, count }) => {
        const labor = count * byModel.get(model)!.workDays;
        return { model, count, workDays: labor, share: labor / workDays };
      }),
      demands: perCycle.map(d => ({ ...d, unitsPerDay: d.unitsPerDay * cyclesPerDay })),
    },
  };
}
