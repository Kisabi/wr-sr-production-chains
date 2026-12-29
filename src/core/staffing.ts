import type { GameData } from "./types";
import type { UtilitiesResult } from "./utilities";
import type { WastePathResult, WastePathStage } from "./wastePath";

const EPS = 1e-9;

/** В каждой записи workers и professors раздельны, total включает обе профессии. */
export interface Headcount {
  workers: number;
  professors: number;
  total: number;
}
export interface StaffTotals {
  places: Headcount;
  required: Headcount;
}
/** count одинаковых копий, штат указан на одну. Сжатое представление и для больших целей. */
export interface StaffRun {
  count: number;
  workers: number;
  professors: number;
}
export interface StaffGroup extends StaffTotals {
  buildingId: string;
  count: number;
  /** Эквивалент полных смен персонала группы до округления. */
  units: number;
  deposit?: { quality: number; skill: number; noWorkers: boolean };
  even: StaffRun[];
  sequential: StaffRun[];
}
export interface StaffSection extends StaffTotals {
  groups: StaffGroup[];
}
export interface Staffing extends StaffTotals {
  chain: StaffSection;
  processing: StaffSection;
  power: StaffSection;
  sewage: StaffSection;
}

const people = (workers: number, professors: number): Headcount => ({ workers, professors, total: workers + professors });
const totals = (): StaffTotals => ({ places: people(0, 0), required: people(0, 0) });
const section = (): StaffSection => ({ ...totals(), groups: [] });
export const emptyStaffing = (): Staffing => ({
  ...totals(), chain: section(), processing: section(), power: section(), sewage: section(),
});

function accumulate(to: StaffTotals, from: StaffTotals) {
  for (const key of ["places", "required"] as const) {
    to[key].workers += from[key].workers;
    to[key].professors += from[key].professors;
    to[key].total += from[key].total;
  }
}

export function staffSubtotal(groups: readonly StaffGroup[]): StaffTotals {
  const sum = totals();
  for (const group of groups) accumulate(sum, group);
  return sum;
}

function append(runs: StaffRun[], count: number, workers: number, professors: number) {
  if (count <= 0) return;
  const last = runs[runs.length - 1];
  if (last && last.workers === workers && last.professors === professors) last.count += count;
  else runs.push({ count, workers, professors });
}

// Обе профессии заполняют здания в одном порядке. Остатки приходятся на первые копии.
function distribute(n: number, w: number, p: number, caps: Headcount, even: boolean): StaffRun[] {
  const baseW = even ? Math.floor(w / n) : 0;
  const baseP = even ? Math.floor(p / n) : 0;
  const dw = even ? 1 : caps.workers;
  const dp = even ? 1 : caps.professors;
  const at = (i: number, total: number, base: number, step: number) =>
    base + Math.max(0, Math.min(step, total - base * n - i * step));
  const cuts = [0, n];
  for (const [amount, step] of [[w - baseW * n, dw], [p - baseP * n, dp]]) {
    if (step > 0) cuts.push(Math.floor(amount / step), Math.ceil(amount / step));
  }
  cuts.sort((a, b) => a - b);
  const runs: StaffRun[] = [];
  for (let j = 1; j < cuts.length; j++) {
    const i = cuts[j - 1];
    append(runs, cuts[j] - i, at(i, w, baseW, dw), at(i, p, baseP, dp));
  }
  return runs;
}

// S-131. Проверяем достаточность пропорций, не предсказываем фактический КПД при перекосе (M-02).
function balanced(n: number, w: number, p: number, caps: Headcount, units: number): StaffRun[] {
  const even = distribute(n, w, p, caps, true);
  const W = caps.workers, P = caps.professors;
  if (!W || !P || even.length === 1) return even;
  const capacity = (a: number, b: number) => Math.min(a / W, b / P);
  if (even.reduce((sum, r) => sum + r.count * capacity(r.workers, r.professors), 0) + EPS >= units) return even;

  // Для пары перебираем число рабочих в первой копии. Из двух смешанных ограничений
  // min(x/W,y/P) + min((w-x)/W,(p-y)/P) >= units получаем допустимый интервал y.
  if (n === 2 && Number.isSafeInteger(W) && Number.isSafeInteger(P)) {
    const x0 = Math.ceil(w / 2), y0 = Math.ceil(p / 2);
    let distance = Infinity, best: StaffRun[] = [];
    for (let x = x0; x <= Math.min(W, w) && x - x0 < distance; x++) {
      const lo = Math.max(0, p - P, Math.ceil(P * (units - (w - x) / W) - EPS));
      const hi = Math.min(P, p, p - Math.ceil(P * (units - x / W) - EPS));
      if (lo > hi) continue;
      const y = Math.max(lo, Math.min(hi, y0));
      const cost = x - x0 + Math.abs(y - y0);
      if (cost >= distance) continue;
      distance = cost;
      best = [{ count: 1, workers: x, professors: y }, { count: 1, workers: w - x, professors: p - y }];
    }
    if (best.length) return best;
  }

  // Полные блоки в точной пропорции делим поровну, дробный остаток обеих
  // профессий оставляем вместе в одной из менее заполненных копий.
  let a = W, b = P;
  while (b) [a, b] = [b, a % b];
  const bw = W / a, bp = P / a;
  const blocks = Math.min(Math.floor(w / bw), Math.floor(p / bp));
  const base = Math.floor(blocks / n), extra = blocks % n;
  const runs: StaffRun[] = [];
  append(runs, extra, (base + 1) * bw, (base + 1) * bp);
  append(runs, 1, base * bw + w - blocks * bw, base * bp + p - blocks * bp);
  append(runs, n - extra - 1, base * bw, base * bp);
  return runs;
}

/** Округляем только после объединения взаимозаменяемых копий. */
export function staffGroup(buildingId: string, count: number, workers: number, professors: number, work: number): StaffGroup {
  const units = Math.max(0, Math.min(count, work));
  const caps = people(workers, professors);
  const ceil = (v: number) => Math.max(0, Math.ceil(v - EPS));
  const w = ceil(workers * units), p = ceil(professors * units);
  return {
    buildingId, count, units, places: people(workers * count, professors * count), required: people(w, p),
    even: balanced(count, w, p, caps, units),
    sequential: distribute(count, w, p, caps, false),
  };
}

export function addStaffGroup(plan: Staffing, key: "chain" | "processing" | "power" | "sewage", group: StaffGroup) {
  plan[key].groups.push(group);
  accumulate(plan[key], group);
  accumulate(plan, group);
}

/** S-130 и M-51. Обе станции держат резерв даже при частичной загрузке печи. */
export function processingStaff(stage: WastePathStage, workers: number, powerId?: string) {
  const critical = stage.id === "vanilla:incinerator_heat" || stage.id === "vanilla:incinerator_powerplant" || stage.id === powerId;
  return staffGroup(stage.id, stage.count, workers, 0, critical ? stage.count : stage.load);
}

/** Достраиваем сводку после определения числа станций. Водоподготовка уже в chain. */
export function addServiceStaff(plan: Staffing, data: GameData, waste: WastePathResult | null, utilities: UtilitiesResult | null) {
  if (waste) for (const stage of [waste.sorting, waste.hazardousPlant, waste.incinerator]) {
    if (!stage?.count) continue;
    const b = data.wasteInfra?.find(x => x.id === stage.id);
    if (!b) continue;
    addStaffGroup(plan, "processing", processingStaff(stage, b.workers, data.utilityInfra?.find(x => x.role === "wastePower")?.id));
  }
  for (const key of ["power", "sewage"] as const) {
    const stage = utilities?.[key];
    if (!stage?.count) continue;
    const { count, needs } = stage;
    addStaffGroup(plan, key, staffGroup(stage.id, count, needs.workers / count, needs.professors / count, count));
  }
}
