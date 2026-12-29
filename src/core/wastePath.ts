// Путь переработки мусора цепочки (этап 2.4.0, шаг 2; SPEC «Мусор» → «Переработка мусора»). Чистые функции: без DOM и fs.
// Один фиксированный путь (решения автора 2026-12-12…15):
//   0. первичная сортировка у производства (по выбору): строительные, металлолом, алюминий, пластик (и по выбору био) целиком
//      выходят из смешанного контейнера (замер C11А); общая сортировка тогда не нужна;
//   1. общая сортировка (иначе): извлечение по $WASTE_EXTRACTION, неизвлечённая доля этих видов → «прочие»;
//   2. завод утилизации опасных отходов (опасный контейнер): извлечение по его $WASTE_EXTRACTION, неизвлечённое → «прочие»;
//      вид «опасные» — доля $WASTE_CONSUMPTION уничтожается, остаток → «прочие», золы нет (C1); смешанный выход — в печь;
//   3. печь: остаток смешанного + выход завода + мусор работников зданий переработки; доля $WASTE_CONSUMPTION вида сгорает,
//      остаток — зола; виды без доли проходят («остаток печи»; зола в составе — в золу);
//   4. зола = зола в составе + зола печи; 5. свалка: дней до заполнения с выветриванием (C2); 6. отсортированные виды — выход.
// Числа зданий — из data.json → wasteInfra (ini; электричество печей — карточка, S-119). Нужды переработки в итоги и спрос не идут (B2).
import { processingStaff } from "./staffing";
import { BASE_MW_PER_WORKER, MWH_PER_MW_DAY } from "./power";
import type { WasteInfraBuilding, WasteKind, WasteModel } from "./types";
import { WASTE_KIND_RESOURCE, WASTE_UNKNOWN, type WasteAmounts, type WasteComposition, type WasteShareKey } from "./waste";

/** Параметры пути (выбор пользователя; в шаге 2 — значения по умолчанию). */
export interface WastePathParams {
  /** id печи из wasteInfra (роль incinerator), в том числе теплостанция и электростанция (B4). */
  incinerator: string;
  /** id свалки из wasteInfra (роль dump; 5 типов, B3). */
  dump: string;
  /** Первичная сортировка у производства (площадка в пределах 120 м пути, C11А). */
  primarySorting: boolean;
  /** При первичной сортировке — и био-отходы. */
  primarySortingBio: boolean;
}

export const DEFAULT_WASTE_PATH: WastePathParams = {
  incinerator: "vanilla:incinerator_big",
  dump: "vanilla:waste_storage_basic_big",
  primarySorting: false,
  primarySortingBio: false,
};

/** Виды, которые забирает первичная сортировка (без био; био — по primarySortingBio). */
export const PRIMARY_SORTED_KINDS: readonly WasteKind[] = ["construction", "metal", "aluminium", "plastic"];

/** Здание переработки на шаге: поток, число зданий и загрузка. */
export interface WastePathStage {
  id: string;
  /** Вход шага, т/сут. */
  inputPerDay: number;
  /** Пропускная одного здания, т/сут (ini). */
  throughputPerDay: number;
  /** ⌈вход / пропускная⌉; нет входа — 0. */
  count: number;
  /** Загрузка: вход / пропускная (для показа; 1.4 = 2 здания, второе на 40 %). */
  load: number;
}

export interface WasteSortingStage extends WastePathStage {
  /** Извлечено по видам, т/сут. */
  sorted: WasteComposition;
  /** Остаток — в печь, т/сут по видам. */
  output: WasteComposition;
}

export interface WasteHazardousStage extends WasteSortingStage {
  /** Уничтожено (вид «опасные», доля $WASTE_CONSUMPTION), т/сут. */
  destroyed: number;
}

export interface WasteIncineratorStage extends WastePathStage {
  /** Вход печи по видам, т/сут: остаток смешанного + выход завода опасных + мусор работников переработки. */
  input: WasteComposition;
  /** Вход по источникам, т/сут (для показа; сумма = inputPerDay). */
  sources: { mixed: number; hazardousPlant: number; processingWorkers: number };
  /** Сгорело, т/сут. */
  burned: number;
  /** Зола печи (от сгоревших видов), т/сут. */
  ash: number;
  /** Негорючие после печи (видов нет в $WASTE_CONSUMPTION, кроме золы), т/сут по видам. В этом пути их быть не должно. */
  residue: WasteComposition;
}

export interface WasteDumpStage {
  id: string;
  /** Вместимость, т. */
  capacity: number;
  /** Средняя потеря золы от ветра, т/сут (C2; нет данных — 0). */
  lossPerDay: number;
  /** Приток золы, т/сут. */
  inflowPerDay: number;
  /** Дней до заполнения = вместимость / (приток − потеря); null — не заполняется (приток ≤ потери). */
  daysToFill: number | null;
  notFilling: boolean;
  /** Свалок, заполняемых за год: ⌈(приток − потеря) × 365 / вместимость⌉; не заполняется — 1 (одной достаточно); нет притока — 0. */
  perYear: number;
  /** Свалок, чтобы ни одна не заполнялась: ⌈приток / потеря⌉ (потеря на каждой); нет потери — null; нет притока — 0. */
  toNotFill: number | null;
}

/** Дней в году для «свалок в год». */
export const DAYS_PER_YEAR = 365;

/** Нужды здания переработки на число зданий (B2: в итоги цепочки и спрос не входят). */
export interface WasteProcessingBuilding {
  /** Расход по фактически переработанной массе, т/сут. */
  consumables?: { resource: string; perDay: number }[];
  id: string;
  count: number;
  /** Работники всего (× count). */
  workers: number;
  /** ≥ МВт всего: процесс × load + работники × 0.0005 — правило core/power.ts. */
  maxMW: number;
  maxMWhPerDay: number;
  /** Мусор работников, т/сут (идёт сразу в печь). */
  workersWaste: number;
}

export interface WasteProcessing {
  buildings: WasteProcessingBuilding[];
  workers: number;
  maxMW: number;
  maxMWhPerDay: number;
  /** Расходники (химикаты завода опасных), т/сут — пропорционально переработанной массе (C1, C11Б). */
  consumables: { resource: string; perDay: number }[];
  /** Расходники уже в спросе цепочки (кнопка «Не учитывать химикаты…» выключена); ставит calculateChain. */
  consumablesInDemand?: boolean;
  /** Расходники не в спросе по просьбе пользователя (кнопка включена): значок «!» у кнопки; ставит calculateChain. */
  consumablesSkipped?: boolean;
  /** Мусор работников зданий переработки, т/сут и по видам: своя площадка, сразу в печь (решение автора 2026-12-15). */
  workersWaste: number;
  workersWasteComposition: WasteComposition;
}

export interface WastePathResult {
  params: WastePathParams;
  /** Шаг 0: отсортировано у производства, т/сут по видам (пусто без первичной сортировки). */
  primarySorted: WasteComposition;
  /** Шаг 1: общая сортировка; null — при первичной сортировке или нет здания в данных. */
  sorting: WasteSortingStage | null;
  /** Шаг 2: завод утилизации опасных отходов; null — нет здания в данных. */
  hazardousPlant: WasteHazardousStage | null;
  /** Шаг 3: печь; null — нет выбранной печи в данных. */
  incinerator: WasteIncineratorStage | null;
  /** Шаг 4: зола, т/сут. */
  ash: { inComposition: number; fromIncinerator: number; total: number };
  /** Шаг 5: свалка; null — нет выбранной свалки в данных. */
  dump: WasteDumpStage | null;
  /** Шаг 6: отсортированные виды, т/сут: у производства, общая сортировка, завод опасных и итог. */
  sorted: { atProduction: WasteComposition; sorting: WasteComposition; hazardousPlant: WasteComposition; total: WasteComposition };
  processing: WasteProcessing;
  /** Чего нет в данных: «<роль>: <id>» (здание не найдено или без нужного поля). */
  missing: string[];
}

/** Ресурс игры → вид (ключи $WASTE_EXTRACTION и $WASTE_CONSUMPTION — ресурсы). */
const KIND_OF_RESOURCE: Record<string, WasteKind> = Object.fromEntries(Object.entries(WASTE_KIND_RESOURCE).map(([k, r]) => [r, k as WasteKind]));

const sumOf = (c: WasteComposition): number => Object.values(c).reduce((s, v) => s + (v ?? 0), 0);

function add(to: WasteComposition, k: WasteShareKey, v: number): void {
  if (v > 0) to[k] = (to[k] ?? 0) + v;
}

function addAll(a: WasteComposition, b: WasteComposition): WasteComposition {
  const out: WasteComposition = { ...a };
  for (const [k, v] of Object.entries(b) as [WasteShareKey, number][]) add(out, k, v);
  return out;
}

/** Доли зданий по видам: ресурс → доля в вид → доля. */
function byKind(r: Record<string, number> | undefined): Partial<Record<WasteKind, number>> {
  const out: Partial<Record<WasteKind, number>> = {};
  for (const [res, v] of Object.entries(r ?? {})) {
    const k = KIND_OF_RESOURCE[res];
    if (k) out[k] = v;
  }
  return out;
}

/** Число зданий и загрузка: ⌈вход / пропускная⌉ (решение автора 2026-12-15). */
function stage(b: WasteInfraBuilding, inputPerDay: number): WastePathStage {
  const throughputPerDay = b.throughputPerDay ?? 0;
  const load = throughputPerDay > 0 ? inputPerDay / throughputPerDay : 0;
  // Запас на погрешность float: 50.000000000001 / 50 не должно давать 2 здания.
  return { id: b.id, inputPerDay, throughputPerDay, count: inputPerDay > 0 && throughputPerDay > 0 ? Math.ceil(load - 1e-9) : 0, load };
}

/**
 * Шаг 0 (C11А): первичная сортировка — выбранные виды целиком выходят из смешанного контейнера.
 * Возвращает отсортированное и остаток смешанного.
 */
export function primarySort(mixed: WasteComposition, bio: boolean): { sorted: WasteComposition; rest: WasteComposition } {
  const kinds = new Set<WasteShareKey>(bio ? [...PRIMARY_SORTED_KINDS, "bio"] : PRIMARY_SORTED_KINDS);
  const sorted: WasteComposition = {};
  const rest: WasteComposition = {};
  for (const [k, v] of Object.entries(mixed) as [WasteShareKey, number][]) add(kinds.has(k) ? sorted : rest, k, v);
  return { sorted, rest };
}

/**
 * Сортировка (общая и часть завода опасных): извлекается доля $WASTE_EXTRACTION вида, остаток вида → «прочие»;
 * у завода опасных ещё и $WASTE_CONSUMPTION: доля уничтожается, остаток → зола при $WASTE_PRODUCTION_ASH, иначе → «прочие» (C1).
 * Остальные виды — без изменений.
 */
export function sortStep(input: WasteComposition, b: WasteInfraBuilding): { sorted: WasteComposition; output: WasteComposition; destroyed: number } {
  const extraction = byKind(b.extraction);
  const destruction = byKind(b.destruction);
  const sorted: WasteComposition = {};
  const output: WasteComposition = {};
  let destroyed = 0;
  for (const [k, v] of Object.entries(input) as [WasteShareKey, number][]) {
    if (!(v > 0)) continue;
    const e = k === WASTE_UNKNOWN ? undefined : extraction[k];
    const d = k === WASTE_UNKNOWN ? undefined : destruction[k];
    if (e !== undefined) {
      add(sorted, k, v * e);
      add(output, "other", v * (1 - e));
    } else if (d !== undefined) {
      destroyed += v * d;
      add(output, b.ash ? "ash" : "other", v * (1 - d));
    } else add(output, k, v);
  }
  return { sorted, output, destroyed };
}

/**
 * Шаг 3, печь (C9): доля $WASTE_CONSUMPTION вида сгорает, остаток — зола ($WASTE_PRODUCTION_ASH); зола проходит как зола;
 * остальные виды (строительные, металлолом, алюминий, «не определён») — «остаток печи». «Калорийность» не учитывается.
 */
export function incinerate(input: WasteComposition, b: WasteInfraBuilding): { burned: number; ash: number; ashInComposition: number; residue: WasteComposition } {
  const destruction = byKind(b.destruction);
  let burned = 0;
  let ash = 0;
  let ashInComposition = 0;
  const residue: WasteComposition = {};
  for (const [k, v] of Object.entries(input) as [WasteShareKey, number][]) {
    if (!(v > 0)) continue;
    const d = k === WASTE_UNKNOWN ? undefined : destruction[k];
    if (k === "ash") ashInComposition += v;
    else if (d !== undefined) {
      burned += v * d;
      if (b.ash) ash += v * (1 - d);
      else add(residue, k, v * (1 - d));
    } else add(residue, k, v);
  }
  return { burned, ash, ashInComposition, residue };
}

/** ⌈x⌉ с запасом на погрешность float (48.0000000001 → 48). */
const ceilEps = (x: number) => Math.ceil(x - 1e-9);

/**
 * Шаг 5: свалка (шаг 3б). Дней до заполнения = вместимость / (приток − потеря); приток ≤ потери — не заполняется.
 * В год ≈ ⌈(приток − потеря) × 365 / вместимость⌉ свалок; чтобы не заполнялись — ⌈приток / потеря⌉ (решение автора 2026-12-15).
 */
export function dumpFill(b: WasteInfraBuilding, inflowPerDay: number): WasteDumpStage {
  const capacity = b.capacity ?? 0;
  const lossPerDay = b.ashLossPerDay ?? 0;
  const net = inflowPerDay - lossPerDay;
  const notFilling = !(net > 1e-12);
  const hasInflow = inflowPerDay > 1e-12;
  const perYear = !hasInflow ? 0 : notFilling ? 1 : capacity > 0 ? ceilEps((net * DAYS_PER_YEAR) / capacity) : 0;
  const toNotFill = !hasInflow ? 0 : lossPerDay > 0 ? ceilEps(inflowPerDay / lossPerDay) : null;
  return { id: b.id, capacity, lossPerDay, inflowPerDay, daysToFill: notFilling ? null : capacity / net, notFilling, perYear, toNotFill };
}

/** Мусор требуемого персонала ступени переработки, т/сут, и доли видов (профиль заводов); $WASTE_WORKERS_DISABLE — нет. */
function processingWorkersWaste(b: WasteInfraBuilding, model: WasteModel, people: number): { total: number; shares: WasteComposition } {
  if (b.workersWasteDisabled || !(people > 0)) return { total: 0, shares: {} };
  const shares: WasteComposition = {};
  for (const [k, v] of Object.entries(model.workerKinds.factory) as [WasteKind, number][]) if (v > 0) shares[k] = v / model.workerKg;
  return { total: (model.workerKg * people) / 1000, shares };
}

/** Процесс зависит от массы, бытовая часть — от целого штата. */
function needs(b: WasteInfraBuilding, st: WastePathStage, powerId?: string): WasteProcessingBuilding {
  const workers = processingStaff(st, b.workers, powerId).required.total;
  const mw = b.processMW * st.load + workers * BASE_MW_PER_WORKER;
  return { id: b.id, count: st.count, workers, maxMW: mw, maxMWhPerDay: mw * MWH_PER_MW_DAY, workersWaste: 0 };
}

/**
 * Путь переработки мусора цепочки. waste — мусор цепочки (ChainResult.waste): составы контейнеров по видам, т/сут.
 * infra — data.json → wasteInfra. Здания по ролям: общая сортировка — роль sorting, завод — hazardousPlant (B5: только v2 в данных),
 * печь и свалка — по params.
 */
export function wastePath(waste: WasteAmounts, infra: readonly WasteInfraBuilding[], model: WasteModel, params: Partial<WastePathParams> = {}, powerId?: string): WastePathResult {
  const p: WastePathParams = { ...DEFAULT_WASTE_PATH, ...params };
  const missing: string[] = [];
  const find = (role: WasteInfraBuilding["role"], id?: string): WasteInfraBuilding | undefined => {
    const b = infra.find((x) => x.role === role && (id === undefined || x.id === id));
    if (!b) missing.push(`${role}: ${id ?? "—"}`);
    return b;
  };

  // Шаг 0 / 1: смешанный контейнер.
  let mixedRest: WasteComposition = { ...waste.mixedComposition };
  let primarySorted: WasteComposition = {};
  let sorting: WasteSortingStage | null = null;
  let sortB: WasteInfraBuilding | undefined;
  if (p.primarySorting) {
    const r = primarySort(waste.mixedComposition, p.primarySortingBio);
    primarySorted = r.sorted;
    mixedRest = r.rest;
  } else {
    sortB = find("sorting");
    if (sortB) {
      const r = sortStep(waste.mixedComposition, sortB);
      sorting = { ...stage(sortB, sumOf(waste.mixedComposition)), sorted: r.sorted, output: r.output };
      mixedRest = r.output;
    }
  }

  // Шаг 2: опасный контейнер.
  let hazardousPlant: WasteHazardousStage | null = null;
  const hazB = find("hazardousPlant");
  const hazIn = sumOf(waste.hazardousComposition);
  if (hazB) {
    const r = sortStep(waste.hazardousComposition, hazB);
    hazardousPlant = { ...stage(hazB, hazIn), sorted: r.sorted, output: r.output, destroyed: r.destroyed };
  }

  // Нужды и мусор работников зданий переработки (до печи: их мусор идёт в печь; у печей $WASTE_WORKERS_DISABLE — петли нет).
  const processingBuildings: WasteProcessingBuilding[] = [];
  const workersWasteComposition: WasteComposition = {};
  const consumables = new Map<string, number>();
  const steps: [WastePathStage | null, WasteInfraBuilding | undefined][] = [
    [sorting, sortB],
    [hazardousPlant, hazB],
  ];
  for (const [st, b] of steps) {
    if (!st || !b || st.count === 0) continue;
    const building = needs(b, st, powerId);
    const ww = processingWorkersWaste(b, model, building.workers);
    const t = ww.total;
    for (const [k, v] of Object.entries(ww.shares) as [WasteShareKey, number][]) add(workersWasteComposition, k, t * v);
    building.workersWaste = t;
    processingBuildings.push(building);
    // Расходники — пропорционально переработанной массе: норма / пропускная × вход (C1, C11Б).
    for (const c of b.consumables ?? []) {
      if (!(st.throughputPerDay > 0)) continue;
      const perDay = (c.perDay / st.throughputPerDay) * st.inputPerDay;
      (building.consumables ??= []).push({ resource: c.resource, perDay });
      consumables.set(c.resource, (consumables.get(c.resource) ?? 0) + perDay);
    }
  }
  const processingWorkersWasteTotal = sumOf(workersWasteComposition);

  // Шаг 3: печь.
  const incIn = addAll(addAll(mixedRest, hazardousPlant?.output ?? {}), workersWasteComposition);
  let incinerator: WasteIncineratorStage | null = null;
  let ashInComposition = incIn.ash ?? 0;
  let fromIncinerator = 0;
  const incB = find("incinerator", p.incinerator);
  if (incB) {
    const r = incinerate(incIn, incB);
    const sources = { mixed: sumOf(mixedRest), hazardousPlant: sumOf(hazardousPlant?.output ?? {}), processingWorkers: processingWorkersWasteTotal };
    incinerator = { ...stage(incB, sumOf(incIn)), input: incIn, sources, burned: r.burned, ash: r.ash, residue: r.residue };
    ashInComposition = r.ashInComposition;
    fromIncinerator = r.ash;
    // Мусор работников печи не моделируется: у всех печей игры $WASTE_WORKERS_DISABLE (C9).
    if (incinerator.count > 0) processingBuildings.push(needs(incB, incinerator, powerId));
  }

  // Шаг 4, 5: зола и свалка.
  const ash = { inComposition: ashInComposition, fromIncinerator, total: ashInComposition + fromIncinerator };
  const dumpB = find("dump", p.dump);
  const dump = dumpB ? dumpFill(dumpB, ash.total) : null;

  // Шаг 6: отсортированные виды.
  const sortingSorted = sorting?.sorted ?? {};
  const hazSorted = hazardousPlant?.sorted ?? {};
  const sorted = { atProduction: primarySorted, sorting: sortingSorted, hazardousPlant: hazSorted, total: addAll(addAll(primarySorted, sortingSorted), hazSorted) };

  const processing: WasteProcessing = {
    buildings: processingBuildings,
    workers: processingBuildings.reduce((s, b) => s + b.workers, 0),
    maxMW: processingBuildings.reduce((s, b) => s + b.maxMW, 0),
    maxMWhPerDay: processingBuildings.reduce((s, b) => s + b.maxMWhPerDay, 0),
    consumables: [...consumables].map(([resource, perDay]) => ({ resource, perDay })),
    workersWaste: processingWorkersWasteTotal,
    workersWasteComposition,
  };
  return { params: p, primarySorted, sorting, hazardousPlant, incinerator, ash, dump, sorted, processing, missing };
}
