// Выпуск линий техникой (этап «Техника», шаг 4, этап 5; план 2.2.0, п. 4.4; S-73): строки моделей в колонке «Выпуск»
// вкладки «Здания», подсказка с трудоднями и загрузкой, подписи узла цели-техники и ленты «линия → техника» на схеме.
// Чистые функции, без DOM: на входе результат расчёта (result.vehicles) и сведения о моделях из каталога.
import { DAYS_PER_MONTH, DAYS_PER_YEAR, lineResourceId, unitsPerDay, type ChainResult, type ChainVehicleRow, type LineKind, type VehiclePeriod, type VehicleTargetMode } from "../core";
import { dicts, fill, type Lang } from "../i18n";
import { formatNumber, formatPace, formatPercent, formatSignificant, formatTons, formatUnitsPerDay, formatVehicleAmount } from "./format";
import { pickName, type Dlc } from "./names";
import { findModel, modelDlc } from "./vehicleRows";
import type { VehiclesFile } from "./vehiclesData";

/** Модель цели-техники для показа: название, иконка, метка DLC (из каталога) и период цели. */
export interface VehicleShow {
  model: string;
  name: string;
  icon?: string;
  dlc?: Dlc;
  /** Режим цели; «зданий» — штуки показываются в периоде по правилу formatPace. */
  period: VehicleTargetMode;
}

/** Сведения о моделях целей: каталог не загружен — название — id, иконки нет. */
export function vehicleShows(catalog: Pick<VehiclesFile, "vehicles"> | null, targets: readonly { model: string; period: VehicleTargetMode }[], lang: Lang): VehicleShow[] {
  return targets.map((v) => {
    const m = findModel(catalog, v.model);
    const dlc = modelDlc(m?.src);
    return { model: v.model, name: pickName(m, v.model, lang), ...(m?.icon ? { icon: m.icon } : {}), ...(dlc ? { dlc } : {}), period: v.period };
  });
}

/** Модель в выпуске линии. */
export interface VehicleOutput {
  model: string;
  name: string;
  icon?: string;
  dlc?: Dlc;
  line: LineKind;
  producerId: string | null;
  unitsPerDay: number;
  workDaysPerDay: number;
  /** Масса материалов модели, т/сут (толщина ленты на схеме, S-72). */
  massPerDay: number;
  /** Период (режим) цели этой модели. */
  period: VehicleTargetMode;
  /** «30 шт/мес» — в периоде цели (узел цели на схеме). */
  amount: string;
  /** «30 шт/мес» — в периоде линии (колонка «Выпуск»: разные периоды моделей линии → шт/мес). */
  lineAmount: string;
  /** «≈ 0,99 шт/сут (30 шт/мес)» — подпись и карточка ленты «линия → техника». */
  linkText: string;
}

export { formatVehicleAmount };

const unitOf = (period: VehiclePeriod, lang: Lang) => (period === "month" ? dicts[lang].vehUnitMonth : dicts[lang].vehUnitYear);
/** «30 шт/мес». */
export const amountText = (perDay: number, period: VehicleTargetMode, lang: Lang): string =>
  period === "buildings" ? formatPace(perDay, lang) : `${formatVehicleAmount(perDay / unitsPerDay(1, period), lang)} ${unitOf(period, lang)}`;

const WORKDAYS_KEY = { one: "workdaysOne", few: "workdaysFew", many: "workdaysMany", other: "workdaysOther" } as const;
/** «87 трудодней», «1 трудодень», «2,5 трудодня»: от 10 — целые, меньше — 1 знак. */
export function formatWorkdays(n: number, lang: Lang): string {
  const digits = n >= 10 ? 0 : 1;
  const locale = lang === "ru" ? "ru-RU" : "en-US";
  const cat = new Intl.PluralRules(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).select(n);
  const key = cat === "one" || cat === "few" || cat === "many" ? WORKDAYS_KEY[cat] : WORKDAYS_KEY.other;
  return fill(dicts[lang][key], { n: formatNumber(n, digits, lang) });
}

/**
 * Модели результата в порядке result.vehicles. Период линии: у всех моделей этой линии один период — он, иначе месяц (S-73).
 * Модели нет в shows — название — id, период — месяц.
 */
export function vehicleOutputs(result: Pick<ChainResult, "vehicles">, shows: readonly VehicleShow[], lang: Lang): VehicleOutput[] {
  const rows = result.vehicles ?? [];
  const showOf = (m: string) => shows.find((s) => s.model === m);
  const periodOf = (r: ChainVehicleRow): VehicleTargetMode => showOf(r.model)?.period ?? "month";
  const linePeriod = (k: LineKind): VehicleTargetMode => {
    const ps = new Set(rows.filter((r) => r.line === k).map(periodOf));
    return ps.size === 1 ? [...ps][0]! : "month";
  };
  return rows.map((r): VehicleOutput => {
    const s = showOf(r.model);
    const period = periodOf(r);
    const amount = amountText(r.unitsPerDay, period, lang);
    return {
      model: r.model,
      name: s?.name ?? r.model,
      ...(s?.icon ? { icon: s.icon } : {}),
      ...(s?.dlc ? { dlc: s.dlc } : {}),
      line: r.line,
      producerId: r.producerId,
      unitsPerDay: r.unitsPerDay,
      workDaysPerDay: r.workDaysPerDay,
      massPerDay: Object.values(r.resources).reduce((a, v) => a + v, 0),
      period,
      amount,
      lineAmount: amountText(r.unitsPerDay, linePeriod(r.line), lang),
      linkText: fill(dicts[lang].lineLinkText, { perDay: formatUnitsPerDay(r.unitsPerDay, lang), amount }),
    };
  });
}

/** Модель в колонке «Выпуск»: иконка (карточка модели при наведении) и количество. */
export interface LineOutputItem {
  model: string;
  name: string;
  icon?: string;
  /** «30 шт/мес» — в периоде линии (несколько моделей). */
  amount: string;
  /** «0,66 шт/год» — в периоде строки цели (одна модель показывает его рядом с иконкой). */
  ownAmount: string;
  /** «Ф-125П — 30 шт/мес» — целиком (скринридер). */
  text: string;
}

/** Строка мини-таблицы подсказки: модель и её выпуск в сутки / месяц / год и доля трудодней линии. */
export interface LineTipRow {
  model: string;
  name: string;
  icon?: string;
  perDay: string;
  perMonth: string;
  perYear: string;
  /** Доля трудодней модели от занятых трудодней линии («60 %»); сумма долей — 100 %, загрузка линии — в шапке. */
  share: string;
}

/** Колонка «Выпуск» линии: иконки моделей, итог линии и мини-таблица подсказки. */
export interface LineOutput {
  items: LineOutputItem[];
  /** «Загрузка линии: 400 из 400 трудодней в сутки (100 %)». */
  head: string;
  rows: LineTipRow[];
  /** Всё то же одной строкой — подпись ячейки для скринридера. */
  tip: string[];
}

/** Выпуск линии buildingId: модели, для которых она выбрана (узел line:k). Моделей нет — undefined. */
export function lineOutput(result: Pick<ChainResult, "vehicles" | "nodes" | "buildings">, buildingId: string, shows: readonly VehicleShow[], lang: Lang): LineOutput | undefined {
  const t = dicts[lang];
  const list = vehicleOutputs(result, shows, lang).filter((v) => v.producerId === buildingId);
  if (list.length === 0) return undefined;
  const node = result.nodes[lineResourceId(list[0]!.line)];
  const used = list.reduce((a, v) => a + v.workDaysPerDay, 0);
  const max = node ? node.built * node.outPerBuilding : used;
  const load = result.buildings[buildingId]?.load ?? (max > 0 ? used / max : 0);
  const head = fill(t.lineLoadHead, { used: formatNumber(used, used >= 10 ? 0 : 1, lang), max: formatNumber(max, 0, lang), load: formatPercent(load, lang) });
  // Числа — по правилу значащих цифр сайта (formatVehicleAmount): без хвостовых нулей, малые — 2 значащие цифры; период — 365/12 суток.
  const rows = list.map((v): LineTipRow => ({
    model: v.model,
    name: v.name,
    ...(v.icon ? { icon: v.icon } : {}),
    perDay: v.unitsPerDay > 0 && v.unitsPerDay < 1 ? formatSignificant(v.unitsPerDay, 2, lang) : formatVehicleAmount(v.unitsPerDay, lang),
    perMonth: formatVehicleAmount(v.unitsPerDay * DAYS_PER_MONTH, lang),
    perYear: formatVehicleAmount(v.unitsPerDay * DAYS_PER_YEAR, lang),
    share: formatPercent(used > 0 ? v.workDaysPerDay / used : 0, lang),
  }));
  return {
    items: list.map((v) => ({
      model: v.model,
      name: v.name,
      ...(v.icon ? { icon: v.icon } : {}),
      amount: v.lineAmount,
      ownAmount: v.amount,
      text: fill(t.lineOutputRow, { model: v.name, amount: list.length === 1 ? v.amount : v.lineAmount }),
    })),
    head,
    rows,
    tip: [head, ...rows.map((r) => `${r.name}: ${r.perDay} ${t.lineColDay}, ${r.perMonth} ${t.lineColMonth}, ${r.perYear} ${t.lineColYear}, ${r.share} ${t.lineColShare}`)],
  };
}

/** Масса материалов модели в сутки текстом — для карточки ленты на схеме. */
export const massText = (v: number, lang: Lang): string => formatTons(v, lang);
