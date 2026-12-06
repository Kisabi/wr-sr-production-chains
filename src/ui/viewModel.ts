// ChainResult → готовые к показу строки. Без DOM: используется сайтом и scripts/chain.ts.
import {
  buildingFlows,
  DRINKING_WATER,
  isWaterTreatment,
  outputWorkers,
  professorsOf,
  workshopItemId,
  resolveMachines,
  producersOf,
  restQuality,
  SEWAGE,
  TECH_WATER,
  vehiclesFor,
  type AutoPick,
  type Building,
  type ChainBuildingRow,
  type ChainBuildingTotals,
  type ChainResult,
  type ChainWarning,
  type Deposits,
  type GameData,
  type MachineChoice,
  type ResourcePerDay,
} from "../core";
import { dicts, fill, type DictKey, type Lang } from "../i18n";
import { DASH, formatInt, formatMW, formatMWh, formatNumber, formatPercent, formatTons, formatTonsCompact, formatWater, formatWaterOrDash } from "./format";
import { buildingLabels, type Dlc, isSelectable, perDayUnit, resourceName, shortUnit, vehicleName } from "./names";
import { buildingLevels } from "./levels";
import { depositBreakdown, depositLines, type DepositLine } from "./deposits";

export interface Cell {
  text: string;
  /** Подсказка (title); есть у оценочных значений. */
  title?: string;
}

/**
 * Не учтённое в цепочке потребление (S-35), содержимое карточки «!»: строка 1 — `text`, строка 2 — ресурс и т/день (`flows`).
 * `label` — то же одной фразой для скринридера.
 */
export interface SkipInfo {
  text: string;
  flows: CardFlow[];
  label: string;
}

export interface BuildingRow {
  /** id здания; у строки «Итого» — null. */
  id: string | null;
  name: string;
  /** DLC здания: метка рядом с названием. */
  dlc?: Dlc;
  horse?: boolean;
  /** Здание переработки отходов: значок «♻». */
  recycling?: boolean;
  /** Подсказка к названию: id здания. */
  title?: string;
  /** Путь иконки относительно public. */
  icon?: string;
  count: string;
  /** Выпуск; у строки «Итого» нет. */
  output?: OutputCell;
  /** Ресурс, для которого здание выбрано производителем (первый узел здания); у «Итого» нет. */
  resource?: string;
  /** Другие производители этого ресурса (видимые, ≥ 2 вместе с текущим); нет — выбирать не из чего. */
  producers?: ProducerPick[];
  /** Производитель переопределён для этой цепочки (есть что сбрасывать). */
  overridden?: boolean;
  /** Производитель выбран автоматически («меньше всего рабочих»): подсказка — почему. */
  auto?: string;
  /** «Без излишков» для ресурса строки (переключатель в строке); нет у водоочистной (она всегда по загрузке) и у «Итого». */
  exactLoad?: boolean;
  /** Работники: у здания — без людей с высшим образованием (они — в `professors`), у «Итого» — все люди. */
  workers: string;
  /**
   * Работники с высшим образованием ($PROFESORS_NEEDED), мелкой второй строкой в ячейке: у здания «+ 250», у «Итого» «в т. ч. 250»;
   * title — полной фразой («400 + 250 с высшим образованием», «из них с высшим образованием 250»). Нет таких людей — нет поля.
   */
  professors?: Cell;
  /** Питьевая вода (вода рабочим), м³/день; ноль — «—». */
  water: string;
  /** Техническая вода (вход water), м³/день; ноль — «—». */
  techWater: string;
  /** Стоки, м³/день (по гайду, не проверено в игре). */
  sewage: string;
  /** Загрязнённость стоков, «74 %»; нет — «—». */
  sewagePollution: string;
  processMW: string;
  totalMW: Cell;
  totalMWh: Cell;
  /** Только у «Итого»: сырьё исключено, его электричество (и погрузка) в итог не входит (S-31). */
  rawPowerExcluded?: boolean;
  /** Уровень (0 — цель; buildingLevels): порядок строк и разделители между уровнями; у «Итого» нет. */
  level?: number;
  /** Водоочистное здание: строки таких зданий идут последними в таблице. */
  treatment?: boolean;
  /** Химикаты станции не учтены в цепочке (S-35); учтены — нет поля. */
  skipped?: SkipInfo;
  /** Залежи шахты: «2 × 80 % · 1 × 40 % · +1 × 60 %» мелкой строкой под названием; нет залежей — нет поля. */
  deposits?: string;
  /** Карточка при наведении; есть, если в toViewModel передан ViewOptions.flow. */
  card?: BuildingCard;
}

/** Ресурс в карточке здания: «12,00 т» на одно здание в день. */
export interface CardFlow {
  resource: string;
  name: string;
  icon?: string;
  text: string;
}

/** Машины в карточке здания: группы по моделям (слоты с одной моделью — одна группа) и их число. */
export interface CardMachine {
  /** Занятых слотов. */
  count: number;
  noWorkers: boolean;
  groups: { card: MachineCard; count: number }[];
}

/** Карточка здания (наведение на иконку или название в таблице). */
export interface BuildingCard {
  id: string;
  name: string;
  icon?: string;
  dlc?: Dlc;
  horse?: boolean;
  recycling: boolean;
  /** Здание мода: «Мод: <ITEM_NAME> (<ITEM_ID>)»; не мод — нет поля. */
  mod?: string;
  /** Люди одного здания (из ini): «400» или «400 + 250 с высшим образованием». */
  workers: string;
  /** На одно здание в день при годе, качестве и технике расчёта. */
  outputs: CardFlow[];
  inputs: CardFlow[];
  /** Электричество процесса, «0,55 МВт»; «—» — нет. */
  processMW: string;
  /** Требуемое качество технической воды, «90 %»; нет требования — нет поля. */
  requiredQuality?: string;
  /** Техника карьера (как в расчёте); нет — не карьер. */
  machines?: CardMachine;
  /** Не учтённые химикаты станций этого id в цепочке (как BuildingRow.skipped); нет — учтены. */
  skipped?: SkipInfo;
  /** Залежи шахты в цепочке: группы и дополнительные шахты с выпуском в день; нет — залежи не заданы. */
  deposits?: DepositLine[];
}

/** Карточка машины. */
export interface MachineCard {
  id: string;
  name: string;
  icon?: string;
  /** Навык добычи, число. */
  skill: string;
  /** «1959–1982» / «с 1992»; нет $AVAILABLE — нет поля. */
  years?: string;
  /** Страна на языке интерфейса; нет — нет поля. */
  country?: string;
}

/** Один ресурс в колонке «Выпуск»: «210,00 т» или «200,00 из 210,00 т» (без излишков). */
export interface OutputItem {
  resource: string;
  name: string;
  icon?: string;
  text: string;
}

export interface OutputCell {
  /** Основной ресурс (ресурсы узлов, которые покрывает здание). */
  main: OutputItem[];
  /** Побочные выходы. */
  side: OutputItem[];
  /** Загрузка «95 %»; только в режиме «без излишков». */
  load?: string;
}

/** Вариант в выпадающем списке производителя. */
export interface ProducerPick {
  id: string;
  /** Название без различителя « · N раб.»: рабочие показаны рядом. */
  name: string;
  dlc?: Dlc;
  horse?: boolean;
  /** Переработка отходов: значок «♻». */
  recycling: boolean;
  /** id здания — подсказка. */
  title: string;
  icon?: string;
  /** Люди одного здания: «400» или «400 + 250 с высшим образованием». */
  workers: string;
  /** Карьер с «Без рабочих»: вместо рабочих — техника одного здания (число машин и модели, S-21). */
  machines?: { count: number; name: string; icon?: string };
  /** Характеристики здания для карточки рядом со списком (нет данных расчёта — нет карточки). */
  card?: BuildingCard;
}

/** Иконки заголовков колонок (пути относительно public); нет — пиктограмма SVG. */
export interface ColumnIcons {
  workers?: string;
  drinking?: string;
  technical?: string;
  sewage?: string;
  power?: string;
}

export interface FlowRow {
  resource: string;
  name: string;
  perDay: string;
  /** «т/день» или «м³/день» — по unit ресурса. */
  unit: string;
  icon?: string;
}

export interface WarningItem {
  resource: string;
  /** Название ресурса — alt иконки. */
  name: string;
  icon?: string;
  text: string;
}

/** Блок «Вода»: строки текста; resource — иконка строки. */
export interface WaterLine {
  resource: string;
  name: string;
  icon?: string;
  text: string;
}

export interface ViewModel {
  buildings: BuildingRow[];
  total: BuildingRow;
  icons: ColumnIcons;
  /** Сырьё на входе (исключённое из цепочки). */
  rawInputs: FlowRow[];
  imports: FlowRow[];
  surplus: FlowRow[];
  /** Тексты предупреждений; те же предупреждения с ресурсом — в warningItems. */
  warnings: string[];
  warningItems: WarningItem[];
  water: { lines: string[]; items: WaterLine[] };
  /** Карточка «Очищенная вода»: значение, «из них производству» (нет при 0) и подсказка (разбивка). */
  purified: { total: string; production?: string; hint: string };
  /** Химикаты очистки, не учтённые в цепочке (result.skippedConsumption): текст для «!» у переключателя; нет — всё учтено. */
  skippedChemicals?: SkipInfo;
}

/** Итог электричества — всегда нижняя граница (погрузка, освещение и прочее в игре сверху; S-46). */
/** Узкий неразрывный пробел (U+202F): «≥» не отрывается от числа и не растягивает колонку. */
const LOWER_BOUND_PREFIX = "≥ ";
/** Маркер сноски в подписи «Итого *» при исключённом сырье (S-31); расшифровка — rawPowerLegend под таблицей. */
export const RAW_POWER_MARK = " *";

const WARNING_KEY: Record<string, DictKey> = {
  cycle: "warnCycle",
  zeroOutput: "warnZeroOutput",
  unknownRecipe: "warnUnknownRecipe",
  unknownVehicle: "warnUnknownVehicle",
  defaultVehicleMissing: "warnDefaultVehicleMissing",
  lowWaterQuality: "warnLowWaterQuality",
  waterNotConverged: "warnWaterNotConverged",
  treatmentNotNeeded: "warnTreatmentNotNeeded",
};

type RowLabel = Pick<BuildingRow, "id" | "name" | "dlc" | "title" | "icon">;

const pollutionText = (p: number | null, lang: Lang) => (p === null ? DASH : formatPercent(p, lang));

/** Опции показа. */
export interface ViewOptions {
  /** Переопределения производителя для этой цепочки: ресурс → id здания. */
  overrides?: Record<string, string>;
  /** Год, качество месторождения, техника и качество воды расчёта — для карточек зданий; нет — карточек нет. */
  flow?: CardFlowOptions;
  /**
   * Выбор на зданиях модов, которых нет в данных («в ожидании»): ресурс → id здания (переопределение цепочки важнее
   * настроек); name — название здания мода (из хранилища модов, иначе id). Пометка — в предупреждениях у ресурсов цепочки.
   */
  pending?: { recipe: Record<string, string>; name: (id: string) => string };
}

export interface CardFlowOptions {
  year: number;
  /** Качество месторождения 0–1. */
  quality: number;
  machines?: Record<string, MachineChoice>;
  /** Качество воды скважин 0–1. */
  wellQuality?: number;
  /** Залежи по шахтам: выпуск одного здания типа с rest — по rest. */
  deposits?: Deposits;
}

/** Карточка машины: название, навык (по навыку здания или gravelMining), годы, страна. */
export function machineCard(data: GameData, vehicleId: string, lang: Lang): MachineCard {
  const t = dicts[lang];
  const v = data.vehicles?.[vehicleId];
  const years = v?.available
    ? v.available.to !== undefined
      ? fill(t.machineYears, { from: v.available.from, to: v.available.to })
      : fill(t.machineYearsOpen, { from: v.available.from })
    : undefined;
  const country = v?.country ? (v.country[lang] ?? v.country[lang === "ru" ? "en" : "ru"]) : undefined;
  return {
    id: vehicleId,
    name: vehicleName(data, vehicleId, lang),
    ...(v?.icon ? { icon: v.icon } : {}),
    skill: formatInt(v?.skills.gravelMining ?? 0, lang),
    ...(years ? { years } : {}),
    ...(country ? { country } : {}),
  };
}

/** Слоты техники → группы по моделям в порядке слотов: [Э-10011Д × 2, Т-815 УДС × 1]. Пустые слоты пропускаются. */
export function machineGroups(data: GameData, slots: string[], lang: Lang): { card: MachineCard; count: number }[] {
  const groups: { card: MachineCard; count: number }[] = [];
  for (const id of slots) {
    if (id === "") continue;
    const g = groups.find((x) => x.card.id === id);
    if (g) g.count++;
    else groups.push({ card: machineCard(data, id, lang), count: 1 });
  }
  return groups;
}

/** Люди одного здания: «400» или «400 + 250 с высшим образованием» ($PROFESORS_NEEDED, core/staff.ts). */
export function staffText(b: Pick<Building, "workers" | "professors">, lang: Lang): string {
  const prof = professorsOf(b);
  return prof > 0 ? fill(dicts[lang].staffProfessors, { workers: formatInt(outputWorkers(b), lang), professors: formatInt(prof, lang) }) : formatInt(b.workers, lang);
}

/** Строка карточки здания мода: «Мод: <ITEM_NAME> (<ITEM_ID>)»; не мод — undefined. */
export function modLine(b: Pick<Building, "source">, lang: Lang): string | undefined {
  return b.source.kind === "workshop" ? fill(dicts[lang].cardMod, { name: b.source.itemName ?? "", id: b.source.workshopId ?? "" }) : undefined;
}

/** Карточка здания: выпуск и входы одного здания в день при опциях расчёта. */
export function buildingCard(data: GameData, id: string, _result: ChainResult | undefined, opts: CardFlowOptions, lang: Lang): BuildingCard | undefined {
  const b = data.buildings[id];
  if (!b) return undefined;
  const l = buildingLabels(data, lang)[id];
  const m = resolveMachines(data, id, opts.machines?.[id]);
  const flows = buildingFlows(b, { year: opts.year, quality: restQuality(b, opts.quality, opts.deposits), machineSkill: m?.skillTotal ?? 0, noWorkers: m?.noWorkers ?? false, wellQuality: opts.wellQuality });
  const flow = ([resource, perDay]: [string, number]): CardFlow => ({
    resource, name: resourceName(data, resource, lang), icon: data.resources[resource]?.icon, text: `${formatTons(perDay, lang)} ${shortUnit(data, resource, lang)}`,
  });
  const rq = b.water?.requiredQuality;
  return {
    id,
    name: l?.short ?? id,
    ...(b.icon ? { icon: b.icon } : {}),
    dlc: l?.dlc, horse: l?.horse,
    recycling: b.recycling === true,
    ...(modLine(b, lang) ? { mod: modLine(b, lang) } : {}),
    workers: staffText(b, lang),
    outputs: [...flows.outputs].filter(([, v]) => v > 0).map(flow),
    inputs: [...flows.inputs].filter(([, v]) => v > 0).map(flow),
    processMW: formatMW(b.electricity.processMW, lang),
    ...(rq !== undefined && rq > 0 ? { requiredQuality: formatPercent(rq, lang) } : {}),
    ...(m ? { machines: { count: m.count, noWorkers: m.noWorkers, groups: machineGroups(data, m.slots, lang) } } : {}),
  };
}

/** «Сырьё на входе»: по убыванию объёма, вода (м³) — в конце. */
function rawOrder(data: GameData, rows: { resource: string; perDay: number }[]) {
  const m3 = (r: string) => (data.resources[r]?.unit === "m3" ? 1 : 0);
  return [...rows].sort((a, b) => m3(a.resource) - m3(b.resource) || b.perDay - a.perDay);
}

function row(label: RowLabel, t: ChainBuildingTotals, lang: Lang, isTotal = false): BuildingRow {
  const d = dicts[lang];
  const prof = t.professors;
  const professors: Cell | undefined =
    prof > 0
      ? isTotal
        ? { text: fill(d.totalProfessorsShort, { n: formatInt(prof, lang) }), title: fill(d.totalProfessors, { n: formatInt(prof, lang) }) }
        : { text: fill(d.staffProfessorsShort, { professors: formatInt(prof, lang) }), title: fill(d.staffProfessors, { workers: formatInt(t.workers - prof, lang), professors: formatInt(prof, lang) }) }
      : undefined;
  return {
    ...label,
    count: formatInt(t.count, lang),
    // У здания — работники без людей с высшим образованием («400 + 250»), у «Итого» — все люди и «в т. ч. N».
    workers: formatInt(isTotal ? t.workers : t.workers - prof, lang),
    ...(professors ? { professors } : {}),
    water: formatWaterOrDash(t.waterPerDay, lang),
    techWater: formatWaterOrDash(t.techWaterPerDay, lang),
    sewage: formatWater(t.sewagePerDay, lang),
    sewagePollution: pollutionText(t.sewagePollution, lang),
    processMW: formatMW(t.processMW, lang),
    totalMW: { text: formatMW(t.maxMW, lang) },
    totalMWh: { text: formatMWh(t.maxMWhPerDay, lang) },
  };
}

/** Предел полной записи «N из M»: сумма длин двух чисел (8 + 8 = «9 999,99» дважды); ширина колонки «Выпуск» в app.css рассчитана на неё. */
export const OUTPUT_FULL_CHARS = 16;

/**
 * Колонка «Выпуск»: основной ресурс — ресурсы узлов, которые покрывает здание; остальное из produced — побочные выходы.
 * Без излишков (nodes[r].exactLoad): «200,00 из 210,00 т», где 210 — ⌈n⌉ × выпуск одного здания, и загрузка здания.
 */
function outputCell(id: string, b: ChainBuildingRow, result: ChainResult, data: GameData, lang: Lang): OutputCell {
  const t = dicts[lang];
  const item = (resource: string, text: string): OutputItem => ({
    resource, name: resourceName(data, resource, lang), icon: data.resources[resource]?.icon, text: `${text} ${shortUnit(data, resource, lang)}`,
  });
  const mainIds = b.demand.map((d) => d.resource).filter((r) => result.nodes[r]?.producerId === id);
  const made = (r: string) => b.produced.find((p) => p.resource === r)?.perDay ?? 0;
  const main = mainIds.map((r) => {
    const value = formatTons(made(r), lang);
    const node = result.nodes[r]!;
    if (!node.exactLoad) return item(r, value);
    // Залежи: у шахт разное богатство — выпуск всех шахт узла, а не ⌈n⌉ × выпуск одной.
    const capacity = node.deposits ? node.deposits.capacity : node.built * node.outPerBuilding;
    const of = formatTons(capacity, lang);
    // Колонка рассчитана на «9 999,99 из 9 999,99 т»; длиннее — «375 / 480 т» без хвостовых нулей, но не обрезка многоточием.
    if (value.length + of.length > OUTPUT_FULL_CHARS) return item(r, `${formatTonsCompact(made(r), lang)} / ${formatTonsCompact(capacity, lang)}`);
    return item(r, fill(t.outputOf, { value, of }));
  });
  const side = b.produced.filter((p) => !mainIds.includes(p.resource)).map((p) => item(p.resource, formatTons(p.perDay, lang)));
  return mainIds.some((r) => result.nodes[r]!.exactLoad) ? { main, side, load: formatPercent(b.load, lang) } : { main, side };
}

/**
 * Подсказка к пометке «авто»: первый признак, по которому выбранное здание лучше следующего кандидата
 * (рабочие → машины → здания), или «равенство».
 */
export function autoReason(pick: AutoPick, data: GameData, lang: Lang): string {
  const t = dicts[lang];
  const [best, next] = pick.candidates;
  const other = buildingLabels(data, lang)[next!.buildingId]?.name ?? next!.buildingId;
  const vs = (key: "autoWorkers" | "autoMachines" | "autoBuildings", a: number, b: number) =>
    fill(t[key], { a: formatInt(a, lang), b: formatInt(b, lang), other });
  const reason =
    best!.workers !== next!.workers ? vs("autoWorkers", best!.workers, next!.workers)
    : best!.machines !== next!.machines ? vs("autoMachines", best!.machines, next!.machines)
    : best!.buildings !== next!.buildings ? vs("autoBuildings", best!.buildings, next!.buildings)
    : fill(t.autoTie, { other });
  return fill(t.autoTitle, { demand: formatTons(pick.demand, lang), reason });
}

/** Видимые производители ресурса (и текущий, если он скрыт) — по названию; меньше двух → undefined. */
function producerPicks(
  data: GameData,
  resource: string,
  currentId: string,
  labels: ReturnType<typeof buildingLabels>,
  lang: Lang,
  machines?: Record<string, MachineChoice>,
  flow?: CardFlowOptions,
): ProducerPick[] | undefined {
  const list = producersOf(data, resource, { includeObsolete: true }).filter((b) => isSelectable(b) || b.id === currentId);
  if (list.length < 2) return undefined;
  return list
    .map((b): ProducerPick => {
      const l = labels[b.id] ?? { name: b.id, title: b.id };
      const m = resolveMachines(data, b.id, machines?.[b.id]);
      const groups = m?.noWorkers ? machineGroups(data, m.slots, lang) : [];
      const icon = groups[0]?.card.icon;
      return {
        id: b.id, name: l.short, dlc: l.dlc, horse: l.horse, recycling: b.recycling === true, title: l.title, icon: b.icon, workers: staffText(b, lang),
        ...(m?.noWorkers ? { machines: { count: m.count, name: groups.map((g) => (groups.length > 1 ? `${g.card.name} ×${g.count}` : g.card.name)).join(", "), ...(icon ? { icon } : {}) } } : {}),
        ...(flow ? { card: buildingCard(data, b.id, undefined, flow, lang) } : {}),
      };
    })
    // Переработка отходов, затем здания модов — в конце списка, внутри групп по названию.
    .sort((x, y) => Number(x.dlc === "mod") - Number(y.dlc === "mod") || Number(x.recycling) - Number(y.recycling) || x.name.localeCompare(y.name, lang) || (x.id < y.id ? -1 : 1));
}

/** Здание, по которому посчитана цель «N зданий» (панель целей, S-30), и варианты выбора (меньше двух — нет). */
export interface TargetProducerView {
  id: string;
  name: string;
  title: string;
  dlc?: Dlc;
  horse?: boolean;
  recycling: boolean;
  icon?: string;
  producers?: ProducerPick[];
}

export function targetProducerView(
  data: GameData,
  resource: string,
  producerId: string,
  lang: Lang,
  machines?: Record<string, MachineChoice>,
  labels: ReturnType<typeof buildingLabels> = buildingLabels(data, lang),
  flow?: CardFlowOptions,
): TargetProducerView {
  const b = data.buildings[producerId];
  const l = labels[producerId] ?? { short: producerId, title: producerId };
  const producers = producerPicks(data, resource, producerId, labels, lang, machines, flow);
  return { id: producerId, name: l.short, title: l.title, ...(l.dlc ? { dlc: l.dlc } : {}), ...(l.horse ? { horse: true } : {}), recycling: b?.recycling === true, icon: b?.icon, ...(producers ? { producers } : {}) };
}

export function toViewModel(result: ChainResult, data: GameData, lang: Lang, opts: ViewOptions = {}): ViewModel {
  const t = dicts[lang];
  const rName = (id: string) => resourceName(data, id, lang);
  const overrides = opts.overrides ?? {};

  // Порядок зданий: по уровню иерархии (цели сверху), внутри уровня — «общие» последними, по убыванию числа зданий, по названию.
  const labels = buildingLabels(data, lang);
  const levels = buildingLevels(result, data);
  const unsorted = Object.entries(result.buildings).map(([id, totals]): BuildingRow => {
    // В таблице — название без « · N раб.»: рабочие есть в колонке.
    const l = labels[id];
    const label = l ? { name: l.short, dlc: l.dlc, horse: l.horse, title: l.title } : { name: id, title: id };
    const r = row({ id, ...label, icon: data.buildings[id]?.icon }, totals, lang);
    const resource = totals.demand.find((d) => result.nodes[d.resource]?.producerId === id)?.resource;
    const producers = resource !== undefined ? producerPicks(data, resource, id, labels, lang, opts.flow?.machines, opts.flow) : undefined;
    const pick = resource !== undefined && overrides[resource] === undefined ? result.autoProducers[resource] : undefined;
    const node = resource !== undefined ? result.nodes[resource] : undefined;
    const b = data.buildings[id];
    const skipped = skippedInfo(totals.skipped, data, lang);
    const card0 = opts.flow ? buildingCard(data, id, result, opts.flow, lang) : undefined;
    // Залежи: разбивка узла, который это здание покрывает (тип шахты с заданными залежами).
    const dep = node?.producerId === id ? node.deposits : undefined;
    const card = card0 && dep && resource !== undefined ? { ...card0, deposits: depositLines(dep, data, resource, lang) } : card0;
    return {
      ...r,
      output: outputCell(id, totals, result, data, lang),
      ...(pick ? { auto: autoReason(pick, data, lang) } : {}),
      ...(node && b && !isWaterTreatment(b) ? { exactLoad: node.exactLoad } : {}),
      ...(data.buildings[id]?.recycling ? { recycling: true } : {}),
      ...(resource !== undefined ? { resource, overridden: overrides[resource] !== undefined } : {}),
      ...(producers ? { producers } : {}),
      level: levels[id]?.level ?? 0,
      ...(b && isWaterTreatment(b) ? { treatment: true } : {}),
      ...(skipped ? { skipped } : {}),
      ...(dep ? { deposits: depositBreakdown(dep, lang) } : {}),
      ...(card ? { card: skipped ? { ...card, skipped } : card } : {}),
    };
  });
  const countOf = (id: string | null) => (id ? (result.buildings[id]?.count ?? 0) : 0);
  const commonOf = (id: string | null) => (id && levels[id]?.common ? 1 : 0);
  // Порядок: уровень от целей вниз, внутри уровня — по убыванию числа зданий; водоочистные — после всех уровней.
  const buildings = unsorted.sort(
    (a, b) => Number(a.treatment === true) - Number(b.treatment === true) || a.level! - b.level! || commonOf(a.id) - commonOf(b.id) || countOf(b.id) - countOf(a.id) || a.name.localeCompare(b.name, lang),
  );
  const total00 = row({ id: null, name: t.totalRow }, result.totals, lang, true);
  // Итог — всегда «≥»; ноль печатается числом («≥ 0,00»), а не «—».
  const lower = (text: string): Cell => ({ text: LOWER_BOUND_PREFIX + text });
  const total0: BuildingRow = { ...total00, totalMW: lower(formatNumber(result.totals.maxMW, 2, lang)), totalMWh: lower(formatNumber(result.totals.maxMWhPerDay, 1, lang)) };
  // Сырьё исключено: электричество сырья в итог не входит. Маркер сноски — в подписи строки «Итого *», не в числах
  // (звёздочка в числовой ячейке не помещалась в колонку); сам «≥» от этого не зависит (S-46, S-31).
  const rawNote = (c: Cell): Cell => ({ text: c.text, title: c.title ? `${c.title}
${t.rawPowerNote}` : t.rawPowerNote });
  const total: BuildingRow = result.rawInputs.length > 0
    ? { ...total0, name: t.totalRow + RAW_POWER_MARK, totalMW: rawNote(total0.totalMW), totalMWh: rawNote(total0.totalMWh), rawPowerExcluded: true }
    : total0;
  const rIcon = (id: string) => data.resources[id]?.icon;

  const flow = (f: { resource: string; perDay: number }): FlowRow => ({
    resource: f.resource,
    name: rName(f.resource),
    perDay: formatTons(f.perDay, lang),
    unit: perDayUnit(data, f.resource, lang),
    icon: rIcon(f.resource),
  });

  const item = (resource: string, key: DictKey): WarningItem => ({ resource, name: rName(resource), icon: rIcon(resource), text: fill(t[key], { resource: rName(resource) }) });
  const warningOf = (w: ChainWarning): WarningItem => {
    if (w.code === "treatmentNotNeeded") {
      const it = item(w.resource, "warnTreatmentNotNeeded");
      return { ...it, text: fill(t.warnTreatmentNotNeeded, { quality: formatPercent(w.wellQuality ?? 0, lang), out: formatPercent(w.outQuality ?? 0, lang) }) };
    }
    if (w.code !== "lowWaterQuality" || !w.buildingId) return item(w.resource, WARNING_KEY[w.code] ?? "warnZeroOutput");
    // Здание вместо ресурса: иконка и название завода, которому мало качества воды.
    const name = labels[w.buildingId]?.name ?? w.buildingId;
    return {
      resource: w.resource,
      name,
      icon: data.buildings[w.buildingId]?.icon,
      text: fill(t.warnLowWaterQuality, {
        building: name,
        required: formatPercent(w.requiredQuality ?? 0, lang),
        quality: formatPercent(w.wellQuality ?? 0, lang),
      }),
    };
  };
  const warningItems = result.warnings.map(warningOf);
  // Выбор на здании мода «в ожидании»: «Сталь: Выбрано: X (мод 123) — мод не загружен, используется Y».
  for (const [resource, id] of Object.entries(opts.pending?.recipe ?? {})) {
    const node = result.nodes[resource];
    if (!node) continue;
    const producer = node.producerId ? (labels[node.producerId]?.short ?? node.producerId) : t.pendingImport;
    const text = fill(t.pendingChoice, { building: opts.pending!.name(id), id: workshopItemId(id) ?? id, producer });
    warningItems.push({ resource, name: rName(resource), icon: rIcon(resource), text: `${rName(resource)}: ${text}` });
  }
  // «Нет производителя» ядро отдельным предупреждением не выдаёт: это узел-импорт без предупреждений,
  // который не попал в импорт по желанию пользователя (в M4 импорт не выбирается).
  for (const node of Object.values(result.nodes)) {
    if (node.isImport && node.producerId === null && node.warnings.length === 0 && node.importPerDay > 0) {
      warningItems.push(item(node.resource, "warnNoProducer"));
    }
  }

  const water = waterLines(result, data, lang);
  return {
    buildings,
    total,
    icons: {
      workers: data.uiIcons?.workers,
      drinking: rIcon(DRINKING_WATER),
      technical: rIcon(TECH_WATER),
      sewage: rIcon(SEWAGE),
      power: rIcon("eletric"),
    },
    rawInputs: rawOrder(data, result.rawInputs).map(flow),
    imports: result.imports.map(flow),
    surplus: result.surplus.map(flow),
    warnings: warningItems.map((w) => w.text),
    warningItems,
    water: { lines: water.map((l) => l.text), items: water },
    purified: purifiedCard(result, lang),
    ...(result.skippedConsumption.length > 0 ? { skippedChemicals: skippedInfo(result.skippedConsumption, data, lang) } : {}),
  };
}

/** Карточка «!»: «Химикаты очистки не учтены в цепочке» и под ней ресурс с количеством в день (3 знака при < 1). */
function skippedInfo(skipped: readonly ResourcePerDay[] | undefined, data: GameData, lang: Lang): SkipInfo | undefined {
  const list = (skipped ?? []).filter((r) => r.perDay > 0);
  if (list.length === 0) return undefined;
  const t = dicts[lang];
  const flows = list.map((r): CardFlow => ({
    resource: r.resource,
    name: resourceName(data, r.resource, lang),
    icon: data.resources[r.resource]?.icon,
    text: `${formatNumber(r.perDay, r.perDay < 1 ? 3 : 2, lang)} ${perDayUnit(data, r.resource, lang)}`,
  }));
  return { text: t.skippedWarn, flows, label: `${t.skippedWarn}: ${flows.map((f) => `${f.name} ${f.text}`).join(", ")}` };
}

/** Карточка «Очищенная вода»: сумма (рабочим + производству) и подсказка с разбивкой; станции — строками таблицы. */
function purifiedCard(result: ChainResult, lang: Lang): ViewModel["purified"] {
  const t = dicts[lang];
  const p = result.purifiedWater;
  const hint = [
    t.summaryPurifiedHint,
    fill(t.summaryPurifiedBreakdown, { workers: formatWater(p.workersPerDay, lang), production: formatWater(p.productionPerDay, lang) }),
  ];
  const notNeeded = result.warnings.find((w) => w.code === "treatmentNotNeeded");
  if (notNeeded) hint.push(fill(t.summaryPurifiedNoStations, { quality: formatPercent(notNeeded.wellQuality ?? 0, lang), out: formatPercent(notNeeded.outQuality ?? 0, lang) }));
  return {
    total: formatWater(p.totalPerDay, lang),
    ...(p.productionPerDay > 0 ? { production: fill(t.summaryPurifiedProduction, { value: formatWater(p.productionPerDay, lang) }) } : {}),
    hint: hint.join(" "),
  };
}

/** Блок «Вода»: вода рабочим (очищенная или нет), техническая вода на доочистку, мощность станции, стоки. Пусто, если зданий нет. */
function waterLines(result: ChainResult, data: GameData, lang: Lang): WaterLine[] {
  const t = dicts[lang];
  if (result.totals.count === 0) return [];
  const line = (resource: string, text: string): WaterLine => ({ resource, name: resourceName(data, resource, lang), icon: data.resources[resource]?.icon, text });
  const v = (x: number) => formatWater(x, lang);
  const dw = result.drinkingWater;
  const out: WaterLine[] = [];
  if (dw) {
    out.push(line(DRINKING_WATER, fill(t.waterWorkersTreated, { value: v(dw.workersPerDay) })));
    if (dw.technicalPerDay > 0) out.push(line(DRINKING_WATER, fill(t.waterTechnicalTreated, { value: v(dw.technicalPerDay) })));
    const p = dw.plant;
    if (p) {
      out.push(line(DRINKING_WATER, fill(t.waterTreatmentPlant, {
        from: formatPercent(p.wellQuality, lang),
        to: formatPercent(p.outQuality, lang),
        flow: v(p.flowPerPlant),
        limit: p.limitedBy === "flow" ? t.waterLimitFlow : t.waterLimitPollution,
      })));
    }
  } else {
    out.push(line("water", fill(t.waterWorkersUntreated, { value: v(result.totals.waterPerDay) })));
  }
  out.push(line(SEWAGE, fill(t.waterSewage, { value: v(result.totals.sewagePerDay), pollution: pollutionText(result.totals.sewagePollution, lang) })));
  return out;
}

// ---------------------------------------------------------------------------
// Техника в карьерах
// ---------------------------------------------------------------------------

export interface MachineOption {
  id: string;
  /** «Э-10011Д — навык 33»: для скринридера и подсказки. */
  label: string;
  /** Название по правилу локализации (нет числового $NAME — nameRaw, S-07). */
  name: string;
  icon?: string;
  /** «навык 33». */
  skill: string;
  /** Характеристики машины для карточки рядом со списком. */
  card: MachineCard;
  /** Годы выпуска: «1959–1982», «с 1992»; показываются под списком для выбранной машины. */
  years?: string;
}

export interface MachineRow {
  buildingId: string;
  buildingName: string;
  dlc?: Dlc;
  horse?: boolean;
  /** id здания — подсказка. */
  title: string;
  icon?: string;
  /** Модель в каждом слоте, "" — слот пуст (длина = max). */
  slots: string[];
  /** Без рабочих: только машины. */
  noWorkers: boolean;
  /** Мест для техники ($WORKING_VEHICLES_NEEDED): количество 0…max. */
  max: number;
  options: MachineOption[];
}

/** Варианты машин для здания: «Э-10011Д — навык 33» и отдельно годы. */
export function machineOptions(data: GameData, b: Building, lang: Lang): MachineOption[] {
  const t = dicts[lang];
  return vehiclesFor(data, b).map((v): MachineOption => {
    const name = vehicleName(data, v.id, lang);
    const skill = fill(t.machineSkill, { skill: v.skills[b.vehicles!.miningSkill!] });
    const base = { id: v.id, label: `${name} — ${skill}`, name, skill, card: machineCard(data, v.id, lang), ...(v.icon ? { icon: v.icon } : {}) };
    if (!v.available) return base;
    const years =
      v.available.to !== undefined
        ? fill(t.machineYears, { from: v.available.from, to: v.available.to })
        : fill(t.machineYearsOpen, { from: v.available.from });
    return { ...base, years };
  });
}

/** Строки блока «Техника»: здания цепочки с vehicles.miningSkill и техника, с которой они посчитаны. */
export function machinesViewModel(result: ChainResult, data: GameData, lang: Lang): MachineRow[] {
  const labels = buildingLabels(data, lang);
  return Object.entries(result.machines).map(([buildingId, m]) => {
    const b = data.buildings[buildingId]!;
    const options = machineOptions(data, b, lang);
    const l = labels[buildingId]!;
    return { buildingId, buildingName: l.name, dlc: l.dlc, horse: l.horse, title: l.title, icon: b.icon, slots: m.slots, noWorkers: m.noWorkers, max: m.max, options };
  });
}
