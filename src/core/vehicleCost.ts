// Расход на штуку техники (SPEC, «Техника: расход на штуку»): человеко-дни и ресурсы по единицам модели.
// Чистые функции без DOM, fs и без зависимости от ядра цепочек: их берут и цепочки, и (позже) Вики.
// Коэффициенты — только из costModel (scripts/config/vehicle-cost.json → vehicles.json); здесь формул группы нет.

/** Ресурсы расхода: id из data.json. Алюминий и электроника — только у авиации. */
export const COST_RESOURCES = ["steel", "plastics", "mcomponents", "ecomponents", "fabric", "aluminium", "eletronics"] as const;
export type CostResource = (typeof COST_RESOURCES)[number];

/** Статус формул группы: confirmed — подтверждено карточками, hypothesis — гипотеза, unknown — формулы не заданы. */
export type FormulaStatus = "confirmed" | "hypothesis" | "unknown";

/** [a, b]: a × P (кВт) + b × W (т). */
export type Linear = [number, number];

/** Вид тяги ж/д локомотива (по звуку и частице, scripts/lib/vehicleBuild.ts). */
export type Traction = "E" | "D" | "S";

export interface GroupCost {
  status: FormulaStatus;
  points?: string;
  note?: string;
  /** Формулы берутся у другой группы (ключ costModel.groups); собственные ключи группы их перекрывают. */
  like?: string;
  /** Формулы берутся у группы по виду тяги модели (E / D / S → ключ группы); вид тяги не определён — «не считается». */
  likeByTraction?: Partial<Record<Traction, string>>;
  /** Порог года Y0 по данным замеров: [наименьший, наибольший] год, при которых все точки группы сходятся (M-36). Единицы с from внутри [lo, hi) — под вопросом. */
  y0Range?: [number, number];
  workDays?: Linear;
  fabric?: { perSeat: number | null; flat: number };
  /** Остальные ключи — ресурсы (Linear); у группы с status "unknown" формул нет. */
  [resource: string]: unknown;
}

export interface CostModel {
  rounding: { rule: string; arithmetic: string };
  /** Правило года (M-36): ресурсы `resources` считаются только по единицам с from ≥ Y0; единица без $AVAILABLE вклада не даёт. from = null — правило выключено. */
  yearRule: { from: number | null; resources: string[]; status: FormulaStatus; note?: string };
  /** Масса единицы без $MOVEMENT_EMPTY_WEIGHT (M-07). null — подстановки нет, модель «не считается». */
  defaultUnitWeight: { value: number | null; status: FormulaStatus; note?: string };
  /** Масса-строка читается как atof (M-38): «32,5» → 32. Выключено — «не считается» (badWeight). */
  weightAtof: { enabled: boolean; status: FormulaStatus; note?: string };
  /** HP: мощность единиц $TYPE RAIL_VAGON в расход не входит (W и C входят). */
  wagonPower: { excluded: boolean; status: FormulaStatus; note?: string };
  groups: Record<string, GroupCost>;
}

/** Единица модели: одиночная модель — одна единица, состав — голова, $TRAINSET*, $TRAINSET_REVERSE. */
export interface CostUnit {
  /** $MOVEMENT_POWER_KW, кВт (0, если токена нет). */
  P: number;
  /** $MOVEMENT_EMPTY_WEIGHT, т, как в ini: число, строка (метро: «32,5» — не читается) или null, если токена нет. */
  W: number | string | null;
  /** $RESOURCE_CAPACITY (0, если нет). */
  C: number;
  /** Первый год $AVAILABLE; null — токена нет. */
  from: number | null;
  /** $RESOURCE_TRANSPORT_TYPE = PASSANGER. */
  pass: boolean;
  /** $TYPE единицы — RAIL_VAGON (HP: мощность в расход не входит). Нет поля — не вагон. */
  wagon?: boolean;
}

/** Почему модель не считается: noFormula — у группы нет формулы (или не определён вид тяги); noWeight — у единицы нет массы; badWeight — масса не число. */
export type NotComputedReason = "noFormula" | "noWeight" | "badWeight";

export type VehicleCost =
  | {
      computed: true;
      /** Человеко-дни на штуку (сырое число). */
      workDays: number;
      /** Расход по ресурсам на штуку (сырые числа); ключи — id ресурсов data.json, у не авиации без aluminium и eletronics. */
      resources: Partial<Record<CostResource, number>>;
    }
  | { computed: false; reason: NotComputedReason };


const lin = (f: unknown): Linear | null => (Array.isArray(f) && f.length === 2 && f.every((x) => typeof x === "number") ? (f as Linear) : null);

/**
 * Группа, по формулам которой считается модель: собственные ключи группы поверх `like` / `likeByTraction`.
 * null — группы нет, формул нет (status unknown) или нужен вид тяги, а он не определён.
 */
export function resolveGroup(model: CostModel, group: string, traction: Traction | null = null): GroupCost | null {
  const g = model.groups[group];
  if (!g || g.status === "unknown") return null;
  let base: GroupCost | null = null;
  const via = g.like ?? (g.likeByTraction && traction ? g.likeByTraction[traction] : undefined);
  if (via !== undefined) {
    base = resolveGroup(model, via, traction);
    if (!base) return null;
  } else if (g.likeByTraction) return null;
  if (!base) return g;
  const { like: _l, likeByTraction: _t, y0Range: _y, points: _p, note: _n, status: _s, ...own } = g;
  return { ...base, ...own, status: g.status, y0Range: g.y0Range ?? base.y0Range };
}

/** Строка массы как atof в C: ведущее число, остальное отбрасывается («32,5» → 32); нет числа в начале — NaN. */
export function atof(s: string): number {
  const m = /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(s);
  return m ? Number(m[0]) : NaN;
}

const f32 = Math.fround;

/**
 * Расход на штуку: суммы P, W, C по единицам × коэффициенты группы.
 * Нет формулы у группы (status unknown, группы нет в модели, вид тяги не определён) или нет массы у единицы → { computed: false } с причиной, не ноль.
 * Арифметика (SPEC, «Округление»): коэффициенты и входы — float32 (как в ini и в игре), умножение и сложение в двойной точности, результат — float32.
 * Правило года (M-36): ресурсы yearRule.resources — только по единицам с from ≥ Y0. HP: P единиц RAIL_VAGON не входит. Масса-строка — atof (M-38).
 */
export function vehicleCost(units: readonly CostUnit[], group: string, model: CostModel, traction: Traction | null = null): VehicleCost {
  const g = resolveGroup(model, group, traction);
  const workDays = g ? lin(g.workDays) : null;
  if (!g || !workDays || !g.fabric) return { computed: false, reason: "noFormula" };

  const fallback = model.defaultUnitWeight.value;
  const weights: number[] = [];
  for (const u of units) {
    let w: number | null = u.W === null ? fallback : typeof u.W === "string" ? (model.weightAtof.enabled ? atof(u.W) : NaN) : u.W;
    if (typeof u.W === "string" && Number.isNaN(w)) return { computed: false, reason: "badWeight" };
    if (w === null) return { computed: false, reason: "noWeight" };
    weights.push(w);
  }
  const powers = units.map((u) => (model.wagonPower.excluded && u.wagon ? 0 : u.P));

  const sum = (idx: readonly number[], xs: readonly number[]) => idx.reduce((s, i) => s + f32(xs[i]!), 0);
  const all = units.map((_, i) => i);
  const apply = ([a, b]: Linear, idx: readonly number[]) => f32(f32(a) * sum(idx, powers) + f32(b) * sum(idx, weights));

  const y0 = model.yearRule.from;
  const counted = y0 === null ? all : all.filter((i) => units[i]!.from !== null && units[i]!.from! >= y0);

  const resources: Partial<Record<CostResource, number>> = {};
  for (const r of COST_RESOURCES) {
    if (r === "fabric") continue;
    const f = lin(g[r]);
    if (f) resources[r] = apply(f, model.yearRule.resources.includes(r) ? counted : all);
  }
  const fab = g.fabric;
  resources.fabric = f32(units.reduce((s, u) => s + (u.pass && fab.perSeat !== null ? f32(fab.perSeat) * f32(u.C) : f32(fab.flat)), 0));

  return { computed: true, workDays: apply(workDays, all), resources };
}

/**
 * Правило года (M-36) подтверждено для группы только интервалом: у модели есть единица с from в [lo, hi), для неё «считается ли» зависит
 * от точного Y0 внутри интервала. Группа без y0Range (или правило выключено) — неопределённости нет.
 */
export function yearUncertain(units: readonly CostUnit[], group: string, model: CostModel, traction: Traction | null = null): boolean {
  const range = resolveGroup(model, group, traction)?.y0Range;
  if (!range || model.yearRule.from === null) return false;
  return units.some((u) => u.from !== null && u.from >= range[0] && u.from < range[1]);
}

/**
 * Округление числа карточки (SPEC): значение < 10 — две значащие цифры с округлением, ≥ 10 — вниз до целого;
 * арифметика одинарной точности (Math.fround): 0.235 → 0.23 (в float32 это 0.23499999…).
 */
export function roundCard(x: number): number {
  const v = Math.fround(x);
  if (!(v > 0)) return 0;
  if (v >= 10) return Math.floor(v);
  return Number(v.toPrecision(2));
}

/** Карточка целиком: ч-д и ресурсы, округлённые как в игре. «Не считается» остаётся «не считается». */
export function cardOf(cost: VehicleCost): VehicleCost {
  if (!cost.computed) return cost;
  const resources: Partial<Record<CostResource, number>> = {};
  for (const r of COST_RESOURCES) if (cost.resources[r] !== undefined) resources[r] = roundCard(cost.resources[r]!);
  return { computed: true, workDays: roundCard(cost.workDays), resources };
}

/**
 * Масса единицы для карточки и сортировки: как в расходе (vehicleCost) — нет токена → defaultUnitWeight, строка → atof (если включено).
 * null — масса не читается.
 */
export function unitWeight(w: CostUnit["W"], model: Pick<CostModel, "defaultUnitWeight" | "weightAtof">): number | null {
  if (w === null) return model.defaultUnitWeight.value;
  if (typeof w === "string") {
    const x = model.weightAtof.enabled ? atof(w) : NaN;
    return Number.isNaN(x) ? null : x;
  }
  return w;
}
