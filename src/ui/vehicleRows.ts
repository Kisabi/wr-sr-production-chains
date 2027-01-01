// Строки целей-техника в панели (этап «Техника», шаг 4, этап 3; план 2.2.0, п. 4.1): название и иконка модели, пометка
// «Расход не известен», подсказка «≈ N шт/сут · <линия>: K линий, загрузка X %», предупреждения. Чистые функции, без DOM.
import { MAX_FACTORY_QUEUE, type FactoryCycleResult, type GameData, DAYS_PER_YEAR, DAYS_PER_MONTH, displayShares, factoryTargets, MAX_FACTORY_MODELS, lineResourceId, type ChainResult, type LineKind, type VehicleCatalog, type VehicleTargetError } from "../core";
import { fill, type Dict, type Lang } from "../i18n";
import { vehicleRateText, smallMass, formatVehicleDailyRate, formatVehicleAmount, formatTons, formatLines, formatPace, formatNonzeroPercent, formatPercent, formatUnitsPerDay } from "./format";
import { resourceName, pickName, type BuildingLabel, type Dlc } from "./names";
import { factoryModelsOf, vehicleAmount, vehiclePerDay, type VehicleTargetInput } from "./targets";
import type { TargetProducerView } from "./viewModel";
import type { VehicleModel, VehiclesFile } from "./vehiclesData";

/** Строка цели-техники, готовая к показу. */
export interface VehicleRowView {
  pendingMod?: boolean;
  key: number;
  input: VehicleTargetInput;
  /** Название модели; каталог ещё не загружен (или не загрузился) — id. */
  name: string;
  /** Иконка модели; нет — заглушка. */
  icon?: string;
  /** Метка DLC (короткая в строке). */
  dlc?: Dlc;
  /** «≈ 1,02 шт/сут · Автозавод: 1 линия, загрузка 22 %»; пусто — ввод неверен. */
  hint: string;
  /** На линии этого вида в цепочке несколько моделей: подсказка к hint. */
  hintShared?: string;
  invalid: boolean;
  /** «Расход не известен: <причина>» — модель «не считается», в расчёт не входит. */
  notComputed?: string;
  /** Режим «зданий»: завод — ряд моделей, линия и доли (итерация 3, п. 4). Нет — режим «в месяц / в год». */
  factory?: FactoryView;
  /** Одноразовая подсказка под строкой: «модель X убрана: другой вид линии» (S-91); пропадает, когда ряд меняют. */
  notes?: string[];
}

/** Слот ряда завода: иконка модели, доля в % (сумма всех слотов — 100). */
export interface FactorySlotView {
  model: string;
  name: string;
  icon?: string;
  dlc?: Dlc;
  /** Доля мощности линии, % (сумма 100,0). */
  share: number;
  /** Расход не известен — модель в расчёт не входит (причина). */
  notComputed?: string;
}

/** Завод в строке: ряд (1–5 слотов), вид линии, здание линии (выбор как «Строится на»). */
export interface CycleView {
  title: string;
  models: { model: string; icon?: string; name: string; count: number; day: string; month: string; year: string }[];
  materials: { name: string; icon?: string; cycle: string; day: string }[];
}

export interface FactoryView {
  cycle?: CycleView;
  slots: FactorySlotView[];
  /** Ряд заполнен: слота «+» нет. */
  full: boolean;
  /** Вид линии ряда; null — ни одна модель не строится линией (или каталога нет): выбор моделей на любой вкладке. */
  kind: LineKind | null;
  /** Ресурс-линия вида (line:<вид>) — ключ выбора здания в recipe; null — вида нет. */
  lineResource: string | null;
  /** Здание линии с выбором vanilla / ES (как «Строится на» у ресурса); нет — линии в данных нет. */
  producer?: TargetProducerView;
  overridden: boolean;
}

/** Метка источника модели: dlc3 — ES, dlc5 — SP; vanilla и cwc — без метки (как у зданий). */
export const modelDlc = (src: string | undefined): Dlc | undefined => (src === "dlc3" ? "dlc3" : src === "dlc5" ? "dlc5" : src === "workshop" ? "mod" : undefined);

/** Модель по id; каталога нет или модели нет — undefined. */
export const findModel = (catalog: Pick<VehiclesFile, "vehicles"> | null, id: string): VehicleModel | undefined => catalog?.vehicles.find((v) => v.id === id);

/** Название модели на языке интерфейса (→ другой язык → nameRaw → id). */
export const modelName = (catalog: Pick<VehiclesFile, "vehicles"> | null, id: string, lang: Lang): string => pickName(findModel(catalog, id), id, lang);

/** Текст причины «не считается»: коды через «; »; неизвестный код — как есть. */
export function reasonText(t: Dict, codes: readonly string[] | undefined): string {
  const list = codes && codes.length > 0 ? codes : ["noFormula"];
  return list.map((c) => (t as Record<string, string | undefined>)[`vehReason_${c}`] ?? c).join("; ");
}

/** Годы выпуска: «1967–1983», «с 1967», «—» (нет токена). */
export function yearsText(t: Dict, years: VehicleModel["years"]): string {
  if (!years) return "—";
  return years[1] === null ? fill(t.vehYearsFrom, { from: years[0] }) : fill(t.vehYears, { from: years[0], to: years[1] });
}

/**
 * Завод строки в режиме «зданий»: штат одной линии выбранного здания (0 — линии нет), её короткое название, вид и ресурс-линия,
 * выбор здания (как «Строится на») и признак «выбор переопределён». Собирает App — здесь только показ.
 */
export interface FactoryCtx {
  cycle?: FactoryCycleResult | undefined;
  data?: GameData | null;
  workers: number;
  lineName: string;
  kind: LineKind | null;
  lineResource: string | null;
  producer?: TargetProducerView;
  overridden: boolean;
}

/**
 * Подсказка строки: «≈ N шт/сут», а если модель посчитана в результате — «· <линия>: K линий, загрузка X %». Название линии — по
 * выбранному производителю line:k, K и X — по всему виду линии (узел line:k: все модели этой линии); несколько моделей на линии —
 * shared (подсказка «по всем моделям этой линии»). Неверный ввод — пусто.
 */
export function vehicleHint(
  input: VehicleTargetInput,
  result: Pick<ChainResult, "nodes" | "vehicles"> | null,
  labels: Record<string, Pick<BuildingLabel, "short">> | null,
  t: Dict,
  lang: Lang,
): { hint: string; shared: boolean } {
  // Режим «зданий» — завод: подсказку строит factoryHint.
  if (input.period === "buildings") return { hint: "", shared: false };
  const perDay = vehiclePerDay(input);
  if (perDay === null) return { hint: "", shared: false };
  const pd = vehicleRateText(formatUnitsPerDay(perDay, lang), "day", lang);
  const row = result?.vehicles?.find((v) => v.model === input.model);
  const node = row ? result?.nodes[lineResourceId(row.line)] : undefined;
  if (!row || !row.producerId || !node || node.built <= 0) return { hint: fill(t.vehRowPerDay, { perDay: pd }), shared: false };
  const line = labels?.[row.producerId]?.short ?? row.producerId;
  const shared = (result?.vehicles ?? []).filter((v) => v.line === row.line).length > 1;
  return { hint: fill(t.vehRowHint, { perDay: pd, line, lines: formatLines(node.built, lang), load: formatNonzeroPercent(node.load, lang) }), shared };
}

/**
 * Строки панели. catalog — загруженный vehicles.json (null — ещё нет или ошибка: название — id, иконка — заглушка);
 * errors — ошибки разбора (resolveVehicleTargets): notComputed даёт пометку в строке.
 */
export function vehicleRows(
  list: readonly (VehicleTargetInput & { key: number })[],
  catalog: VehiclesFile | null,
  errors: readonly VehicleTargetError[],
  result: Pick<ChainResult, "nodes" | "vehicles"> | null,
  labels: Record<string, Pick<BuildingLabel, "short">> | null,
  t: Dict,
  lang: Lang,
  factoryOf?: (v: VehicleTargetInput & { key: number }) => FactoryCtx | undefined,
  pendingModels: ReadonlySet<string> = new Set(),
): VehicleRowView[] {
  return list.map((v) => {
    if (v.period === "buildings") return factoryRow(v, catalog, errors, t, lang, factoryOf?.(v), pendingModels);
    const m = findModel(catalog, v.model);
    const err = errors.find((e) => e.model === v.model && e.reason === "notComputed");
    const notComputed = pendingModels.has(v.model) ? fill(t.warnVehiclePending, { model: pickName(m, v.model, lang) }) : err ? `${t.vehCostUnknown}: ${reasonText(t, err.codes)}` : undefined;
    const { hint, shared } = notComputed ? { hint: "", shared: false } : vehicleHint(v, result, labels, t, lang);
    const dlc = modelDlc(m?.src);
    return {
      key: v.key,
      input: { model: v.model, amount: v.amount, period: v.period },
      name: pickName(m, v.model, lang),
      ...(m?.icon ? { icon: m.icon } : {}),
      ...(dlc ? { dlc } : {}),
      hint,
      ...(shared ? { hintShared: t.vehRowHintShared } : {}),
      invalid: vehicleAmount(v) === null,
      ...(notComputed ? { notComputed } : {}),
      ...(pendingModels.has(v.model) ? { pendingMod: true } : {}),
    };
  });
}

/**
 * Строка завода (режим «зданий»): слоты ряда с долями, линия и подсказка. Одна модель: «≈ X шт/мес · <линия>: N, загрузка 100 %»;
 * несколько — «<линия>: N, загрузка X %», а по строке на модель — в подсказке (hintShared), не в самой панели.
 * Загрузка — доля мощности, которую занимают модели, расход которых известен (остальные в расчёт не входят).
 */
function factoryRow(v: VehicleTargetInput & { key: number }, catalog: VehiclesFile | null, errors: readonly VehicleTargetError[], t: Dict, lang: Lang, ctx: FactoryCtx | undefined, pendingModels: ReadonlySet<string>): VehicleRowView {
  const models = factoryModelsOf(v);
  const cycle = ctx?.cycle?.ok ? ctx.cycle.cycle : undefined;
  const shares = displayShares(cycle ? cycle.batches.map(b => b.workDays) : models.map((m) => m.weight));
  const failed = (id: string) => errors.find((e) => e.model === id && e.reason === "notComputed");
  const slots: FactorySlotView[] = models.map((m, i) => {
    const info = findModel(catalog, m.model);
    const err = failed(m.model);
    const dlc = modelDlc(info?.src);
    return {
      model: m.model,
      name: pickName(info, m.model, lang),
      ...(info?.icon ? { icon: info.icon } : {}),
      ...(dlc ? { dlc } : {}),
      share: shares[i]!,
      ...(pendingModels.has(m.model) ? { notComputed: fill(t.warnVehiclePending, { model: pickName(info, m.model, lang) }) } : {}),
      ...(!pendingModels.has(m.model) && err ? { notComputed: `${t.vehCostUnknown}: ${reasonText(t, err.codes)}` } : {}),
    };
  });
  const first = slots[0]!;
  const bad = slots.filter((s) => s.notComputed);
  const unavailable = [...new Set(slots.filter(s => pendingModels.has(s.model) || (catalog && !findModel(catalog, s.model))).map(s => s.name))];
  const notComputed = v.queue && unavailable.length ? fill(t.vehInactive, { names: unavailable.join(", ") })
    : v.queue && ctx?.cycle && !ctx.cycle.ok ? t.vehIncompatible
    : bad.length === 0 ? undefined : slots.length === 1 ? bad[0]!.notComputed : bad.map((s) => `${s.name} — ${s.notComputed}`).join("; ");
  const n = vehicleAmount(v);
  let hint = "";
  let hintShared: string | undefined;
  let cycleView: CycleView | undefined;
  if (v.queue && cycle?.days && ctx && n && !notComputed) {
    const days = cycle.days;
    const count = v.queue.reduce((sum, b) => sum + b.count, 0);
    hint = fill(t.vehCycle, { count, days: formatVehicleAmount(days, lang) });
    cycleView = {
      title: hint,
      models: cycle.demands.map(d => {
        const s = slots.find(s => s.model === d.model)!;
        return { model: d.model, name: s.name, ...(s.icon ? { icon: s.icon } : {}),
          count: cycle.batches.reduce((sum, b) => sum + (b.model === d.model ? b.count : 0), 0),
          day: formatVehicleDailyRate(d.unitsPerDay, lang), month: formatVehicleAmount(d.unitsPerDay * DAYS_PER_MONTH, lang),
          year: formatVehicleAmount(d.unitsPerDay * DAYS_PER_YEAR, lang) };
      }),
      materials: Object.entries(cycle.resources).filter(([, tons]) => tons > 0).sort((a,b) => b[1] - a[1]).map(([id, tons]) => {
        const icon = ctx.data?.resources[id]?.icon;
        const mass = (value: number) => smallMass(value, lang, false) ?? formatTons(value, lang) + " " + t.unitT;
        return { name: ctx.data ? resourceName(ctx.data, id, lang) : id, ...(icon ? { icon } : {}),
          cycle: mass(tons), day: mass(tons * n / days) };
      }),
    };
  } else if (!v.queue && n !== null && ctx && ctx.workers > 0 && catalog && !(bad.length === slots.length)) {
    const perDay = factoryTargets(catalog as VehicleCatalog, { lines: n, workers: ctx.workers, models });
    const load = slots.reduce((a, s, i) => a + ((perDay[i]?.unitsPerDay ?? 0) > 0 ? s.share / 100 : 0), 0);
    if (slots.length === 1) {
      hint = fill(t.vehRowHintBuildings, { amount: formatPace(perDay[0]?.unitsPerDay ?? 0, lang), line: ctx.lineName, lines: formatLines(n, lang) });
    } else {
      hint = fill(t.vehRowHintFactory, { line: ctx.lineName, lines: formatLines(n, lang), load: formatNonzeroPercent(load, lang) });
      hintShared = slots.map((s, i) => fill(t.vehFactoryTipRow, { model: s.name, amount: formatPace(perDay[i]?.unitsPerDay ?? 0, lang), share: formatPercent(s.share / 100, lang) })).join("\n");
    }
  }
  const factory: FactoryView = {
    slots,
    ...(cycleView ? { cycle: cycleView } : {}),
    full: slots.length >= (v.queue ? MAX_FACTORY_QUEUE : MAX_FACTORY_MODELS),
    kind: ctx?.kind ?? null,
    lineResource: ctx?.lineResource ?? null,
    ...(ctx?.producer ? { producer: ctx.producer } : {}),
    overridden: ctx?.overridden ?? false,
  };
  return {
    key: v.key,
    input: { model: first.model, amount: v.amount, period: v.period, ...(v.queue ? { queue: v.queue } : { models: models.map((m) => ({ ...m })) }) },
    name: first.name,
    ...(first.icon ? { icon: first.icon } : {}),
    ...(first.dlc ? { dlc: first.dlc } : {}),
    hint,
    ...(hintShared ? { hintShared } : {}),
    invalid: n === null,
    ...(notComputed ? { notComputed } : {}),
    ...(models.some(m => pendingModels.has(m.model)) ? { pendingMod: true } : {}),
    factory,
  };
}

/** Предупреждения сводки: модель «не считается» (vehicleNotComputed) и удалённые неизвестные модели (unknownVehicle). */
export function vehicleWarnings(
  catalog: VehiclesFile | null,
  errors: readonly VehicleTargetError[],
  removed: readonly string[],
  t: Dict,
  lang: Lang,
): { resource: string; name: string; icon?: string; text: string }[] {
  const out: { resource: string; name: string; icon?: string; text: string }[] = [];
  for (const e of errors) {
    if (e.reason !== "notComputed") continue;
    const m = findModel(catalog, e.model);
    const name = pickName(m, e.model, lang);
    out.push({ resource: e.model, name, ...(m?.icon ? { icon: m.icon } : {}), text: fill(t.warnVehicleNotComputed, { model: name, reason: reasonText(t, e.codes) }) });
  }
  for (const id of removed) out.push({ resource: id, name: id, text: fill(t.chainsWarnUnknownVehicle, { id }) });
  return out;
}
