// ChainResult → готовые к показу строки. Без DOM: используется сайтом и scripts/chain.ts.
import {
  buildingDlc,
  buildingFlows,
  depositTypeCapacity,
  isDepositMine,
  nodeUsesBuilding,
  CHEMICALS,
  buildingPower,
  dlcEnabled,
  DRINKING_WATER,
  isLineResource,
  isWaterTreatment,
  isWaterMine,
  outputWorkers,
  professorsOf,
  workshopItemId,
  groupMachine,
  resolveMachines,
  producersOf,
  restQuality,
  SEWAGE,
  TECH_WATER,
  WASTE_KIND_RESOURCE,
  WASTE_KINDS,
  WASTE_MIXED,
  WASTE_TOXIC,
  WASTE_UNKNOWN,
  type AutoCandidate,
  type AutoPick,
  AUTO_PEOPLE_TOLERANCE,
  type Building,
  type ChainBuildingRow,
  type ChainBuildingTotals,
  type ChainResult,
  type ChainWarning,
  type Deposits,
  type DlcId,
  type ImportReason,
  type GameData,
  type MachineChoice,
  type ResourcePerDay,
  type WasteAmounts,
  type WasteComposition,
  type WasteShareKey,
} from "../core";
import { staffView } from "./staffView";
import { dicts, fill, type Dict, type DictKey, type Lang } from "../i18n";
import { connectView, type ConnectView } from "./connectView";
import { utilitiesView, type UtilitiesView } from "./utilityView";
import { wastePathView, type WastePathView } from "./wastePathView";
import { wasteSchemeModel, type WasteSchemeModel } from "./wasteScheme";
import { machineGroups, machineOptions, type MachineCard, type MachineOption } from "./machineCards";
import { TABLE_ROUND_FROM, DASH, formatBuildings, formatInt, formatMW, formatMWh, formatQuantity, formatNonzeroPercent, formatPercent, formatTons, formatTonsCompact, smallMass, formatWasteTons, formatWastePercent, formatWater, formatWaterOrDash } from "./format";
import { splitWater, waterEstimate, type WaterEstimates } from "./waterEstimate";
import { buildingLabels, dailyFlow, dlcName, type Dlc, isSelectable, perDayUnit, resourceName, shortUnit } from "./names";
import type { ResourceModes } from "./targets";
import { buildingLevels } from "./levels";
import { depositBreakdown, depositLines, type DepositLine } from "./deposits";
import { lineOutput, type LineOutputItem, type LineTipRow, type VehicleShow } from "./vehicleOutput";
export { machineCard, machineGroups, machineOptions, type MachineCard, type MachineOption } from "./machineCards";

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
  staffTip?: string[];
  staffBreakdown?: ReturnType<typeof staffView>["chainBreakdown"];
  staffNotes?: string[];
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
  /** Название ресурса строки (подпись выбора производителя: у линии — «Трудодни: Автозавод»). */
  resourceName?: string;
  /** Другие производители этого ресурса (видимые, ≥ 2 вместе с текущим); нет — выбирать не из чего. */
  producers?: ProducerPick[];
  /** Производитель переопределён для этой цепочки (есть что сбрасывать). */
  overridden?: boolean;
  /** Производитель выбран автоматически («меньше всего рабочих»): подсказка — почему. */
  auto?: string;
  /** «Без излишков» для ресурса строки (переключатель в строке); нет у водоочистной (она всегда по загрузке) и у «Итого». */
  exactLoad?: boolean;
  jointRefinery?: boolean;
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
  /** Вода всего (питьевая + техническая), м³/день; ноль — «—». Колонка таблицы «Кратко». */
  waterTotal: string;
  /** Подсказка ячейки «вода» («Кратко»): «питьевая X + техн. Y м³/сут.»; воды нет — нет поля (2.2c, итерация 4). */
  waterTotalTitle?: string;
  /** Стоки, м³/день (по гайду, не проверено в игре). */
  sewage: string;
  /** Подсказка ячейки стоков: загрязнённость; стоков нет — нет поля (2.2c, итерация 4). */
  sewageTitle?: string;
  /** Загрязнённость стоков, «74 %»; нет — «—». */
  sewagePollution: string;
  processMW: string;
  totalMW: Cell;
  totalMWh: Cell;
  /** Только у «Итого»: сырьё исключено, его электричество (и погрузка) в итог не входит (S-31). */
  rawPowerExcluded?: boolean;
  /** Уровень (0 — цель; buildingLevels): порядок строк и разделители между уровнями; у «Итого» нет. */
  level?: number;
  /** Служебная водоподготовка в «Коммуникациях». Целевое производство остаётся в таблице. */
  treatment?: boolean;
  /** Служебный водозабор в «Коммуникациях». */
  well?: boolean;
  /** Химикаты станции не учтены в цепочке (S-35); учтены — нет поля. */
  skipped?: SkipInfo;
  /** Залежи шахты: «2 × 80 % · 1 × 40 % · +1 × 60 %» мелкой строкой под названием; нет залежей — нет поля. */
  deposits?: string;
  /** Карточка при наведении; есть, если в toViewModel передан ViewOptions.flow. */
  card?: BuildingCard;
  /** Ресурс строки частично покрыт «Уже есть»: сколько и откуда (метка в ячейке «Выпуск»). */
  existingTag?: { value: string; src: "stats" | "manual" };
}

/** Строка состава контейнера: вид мусора (название и иконка — ресурса игры) или «не определён». */
export interface WasteKindRow {
  kind: WasteShareKey;
  name: string;
  icon?: string;
  /** т/день с полной записью малых долей. */
  text: string;
  /** Доля в этом контейнере, «50 %». */
  share: string;
}

/** Мусор одного контейнера (смешанный или опасный): т/день и состав только этого контейнера (сумма = значение). */
export interface WasteAmountView {
  /** т/день; ноль — «—». */
  text: string;
  value: number;
  /** Пусто — мусора нет. */
  composition: WasteKindRow[];
}

/** Строка таблицы панели «Мусор»: здание цепочки (метки — как в основной таблице). */
export interface WasteRow {
  id: string;
  name: string;
  title?: string;
  icon?: string;
  dlc?: Dlc;
  horse?: boolean;
  recycling?: boolean;
  count: string;
  mixed: WasteAmountView;
  hazardous: WasteAmountView;
  /** Смешанные + опасные, т/день. */
  total: string;
  totalValue: number;
  /** Доля здания в мусоре цепочки (смешанные + опасные), «45,5 %»; мусора в цепочке нет — «—». */
  share: string;
  /** Доля от общего количества отходов цепочки. */
  bar: WasteBar;
}

/**
 * Полоса «Доля» во вкладке «Мусор»: части длины полосы (0–1) — смешанные и опасные. Сумма равна доле здания в общем объёме.
 */
export interface WasteBar {
  mixed: number;
  hazardous: number;
}

/** Строка группы «Хранение скота»: ресурс и максимум в день («до 0,11»). */
export interface LivestockRow {
  resource: string;
  name: string;
  icon?: string;
  text: string;
}

/** Панель «Мусор»: две итоговые карточки (по всей цепочке) и таблица по зданиям. */
export interface WasteView {
  unit: string;
  mixedName: string;
  mixedIcon?: string;
  hazardousName: string;
  hazardousIcon?: string;
  /** Итог цепочки по контейнерам (состав — по всей цепочке). */
  mixed: WasteAmountView;
  hazardous: WasteAmountView;
  /** Здания по убыванию «Итого»; нулевые — тоже (скрываются в интерфейсе, visibleWasteRows). */
  rows: WasteRow[];
  /** Строка «Итого»: полоса итога — части смешанных и опасных, вместе 100 %. */
  total: { count: string; mixed: string; hazardous: string; total: string; bar: WasteBar };
  /** От хранения скота (максимум при полном складе; уже входит в смешанный и итог, B12); нет скота в цепочке — нет поля. */
  livestock?: { bio: string; bioName: string; bioIcon?: string; fertiliser: string; fertiliserName: string; fertiliserIcon?: string; rows: LivestockRow[] };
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
  lineNeeds?: CardFlow[];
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
  /** Работники без людей с высшим образованием, «400» (2.2c: высшее образование — отдельной строкой). */
  workersPlain: string;
  /** Люди с высшим образованием, «250»; нет — нет поля. */
  professors?: string;
  /** Вода работникам одного здания, «1,60 м³/сут.»; 0 — нет поля. */
  workersWater?: string;
  /** Электричество всего (процесс + базовое) одного здания, «0,75 МВт». */
  totalMW: string;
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

/** Один ресурс в колонке «Выпуск»: «210,00 т» или «200,00 из 210,00 т» (без излишков). */
export interface OutputItem {
  fullText?: string;
  daily?: [string, string][];
  dailyNote?: string;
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
  /** Загрузка «95 %»: в режиме «без излишков» и всегда у линии (линия всегда по загрузке; S-86). */
  load?: string;
  /**
   * Линия (kind productionLine): выпуск — техника, по строке на модель «<модель> — 30 шт/мес» (S-73) и загрузка (S-86);
   * трудодни — только в подсказке.
   * Нет поля — не линия.
   */
  vehicles?: LineOutputItem[];
  /** Подсказка ячейки линии: «310 из 400 трудодней в сутки, загрузка 78 %» и по строке на модель. */
  /** Мини-таблица подсказки линии (п. 5): шапка «Загрузка линии: …» и строки по моделям; vehiclesTip — то же текстом для скринридера. */
  vehiclesHead?: string;
  vehiclesTable?: LineTipRow[];
  cycle?: import("./vehicleRows").CycleView;
  vehiclesTip?: string[];
  /** Суточные входы всей линии, независимо от способа поставки. */
  lineNeeds?: CardFlow[];
}

/** Вариант в выпадающем списке производителя. */
export interface ProducerPick {
  id: string;
  /** Название без различителя « · N раб.»: рабочие показаны рядом. */
  name: string;
  dlc?: Dlc;
  horse?: boolean;
  /** Здание выключенного DLC, оставленное выбором: серый пункт с меткой «Нужен DLC …» (S-79). */
  needsDlc?: DlcId;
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
  /** Справа в пункте (2.2c): работники числом, «+ 250» с высшим образованием, выпуск ресурса одним зданием в день. */
  side?: PickSide;
}

/** Правая часть пункта списка зданий: работники и выпуск в день (2.2c). */
export interface PickSide {
  workers: string;
  professors?: string;
  output?: { resource: string; name: string; icon?: string; text: string };
}

/**
 * Работники и выпуск ресурса одним зданием в день — для любого списка выбора здания (производитель, «Добавить шахту…»).
 * resource — какой выход показывать (нет — первый выход здания); flow нет (год не введён) — без выпуска.
 */
export function pickSide(data: GameData, id: string, resource: string | undefined, flow: CardFlowOptions | undefined, lang: Lang): PickSide | undefined {
  const b = data.buildings[id];
  if (!b) return undefined;
  const prof = professorsOf(b);
  const r = resource ?? b.production[0]?.resource;
  let output: PickSide["output"];
  if (flow && r !== undefined) {
    const m = resolveMachines(data, id, flow.machines?.[id]);
    const v = buildingFlows(b, { year: flow.year, quality: restQuality(b, flow.quality, flow.deposits), machineSkill: groupMachine(data, id, m, flow.deposits?.[id]?.restMachine).skillTotal, noWorkers: flow.deposits?.[id]?.restNoWorkers ?? m?.noWorkers ?? false, wellQuality: flow.wellQuality }).outputs.get(r) ?? 0;
    if (v > 0) output = { resource: r, name: resourceName(data, r, lang), icon: data.resources[r]?.icon, text: amountText(data, r, v, lang) };
  }
  return { workers: formatInt(outputWorkers(b), lang), ...(prof > 0 ? { professors: formatInt(prof, lang) } : {}), ...(output ? { output } : {}) };
}

/** Количество с короткой единицей: «210,00 т», «12,00 м³»; трудодни линий — целые: «400 трудодней» (карточка линии, выбор производителя). */
function amountText(data: GameData, resource: string, v: number, lang: Lang): string {
  if (data.resources[resource]?.unit === "t") {
    const mass = smallMass(v, lang, false);
    if (mass) return mass;
  }
  return data.resources[resource]?.unit === "workday" ? `${formatInt(v, lang)} ${shortUnit(data, resource, lang)}` : `${formatTons(v, lang)} ${shortUnit(data, resource, lang)}`;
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
  /** Импорт: причина и её текст («выбрано», «нет производителя», …). */
  reason?: ImportReason;
  reasonText?: string;
}

/** Строка блока «Уже есть»: сколько в наличии и сколько использовано (для «весь спрос» available = used). */
export interface ExistingFlowRow {
  resource: string;
  name: string;
  icon?: string;
  unit: string;
  available: string;
  used: string;
  /** «в наличии 50, использовано 30» / «использовано 30»; all — режим «весь спрос». */
  text: string;
  all: boolean;
}

/**
 * «Уже есть» в строке ресурса (вкладка «Ресурсы»): источник, число и вторая строка.
 * src "stats" — остаток из статистики (автозаполнение), "manual" — запись пользователя.
 */
export interface ExistingCell {
  src: "stats" | "manual";
  /** Покрыто запасом («взято»); при all — пусто, показывается метка «своё, ветка не строится». */
  used: string;
  /** Режим «Всё: ветка не строится». */
  all: boolean;
  /** «свободно 5,81, взято 1,50» / «есть 3,00, взято 1,50»; при all — нет. */
  sub?: string;
  /** Короткая подпись под числом («своб. 5,81 · взято 1,50»); полная — sub (подсказка). */
  subShort?: string;
}

/** Строка вкладки «Ресурсы»: один ресурс цепочки (SPEC, «Вкладка «Ресурсы»»). */
export interface ResourceRow {
  resource: string;
  name: string;
  icon?: string;
  /** «т/день» или «м³/сут.». */
  unit: string;
  /** chain — ресурсы цепочки (т), water — ресурсы в м³, outside — ручная запись режима, а ресурса в цепочке сейчас нет. */
  group: "chain" | "water" | "outside";
  /** Ресурс цели: режим к нему не применяется. */
  goal: boolean;
  /** Спрос цепочки вместе с целью; 0 — «—». */
  need: string;
  /** Выпуск построенных зданий (все выходы, с загрузкой при «Без излишков»); 0 — «—». */
  produced: string;
  producedFull?: string;
  /** Сырьё исключено («Исключить сырьё»): ресурс на входе, здания не строятся. */
  rawInput: boolean;
  existing?: ExistingCell;
  /** Ввоз; 0 — «—». */
  importText: string;
  /** Причины ввоза через запятую («выбрано», «нет производителя», …). */
  importReason?: string;
  /** Короткая подпись под числом («Нет в расчёте»); полный текст — importReason (подсказка и aria-label). */
  importShort?: string;
  /** Излишек; 0 — «—». */
  surplus: string;
  /** Весь спрос покрыт запасом: ресурс и ветка его входов не строятся. */
  branchOff: boolean;
  /** У ресурса ручная запись, а в статистике есть остаток: значение для «↺ из статистики». */
  statsValue?: string;
  /** Полоса баланса (2.2c): «нужно», разбитое на уже есть / сырьё / производим / импорт, и излишек сверх «нужно». */
  bar: ResourceBar;
}

/** Числа полосы баланса, в единицах ресурса в день; produced — производство под спрос (без излишка). */
export interface ResourceBar {
  /** Покрытие спроса, без излишка и округления крупных чисел в колонках. */
  producedText: string;
  existingText: string;
  need: number;
  existing: number;
  raw: number;
  produced: number;
  imported: number;
  surplus: number;
  /** «Сырьё на входе», т/день текстом; 0 — нет поля. */
  rawText?: string;
}

/** Здание, которое выпало из цепочки из-за режимов «Уже есть» / «Импорт» (строка «Не учтено × N»). */
export interface NotCountedItem {
  id: string;
  name: string;
  icon?: string;
  /** Сколько зданий не учтено: разница с расчётом, где у всех ресурсов «Производить». */
  count: string;
}

export interface NotCounted {
  /** Всего зданий с формой слова: «12 зданий» / «12 buildings». */
  count: string;
  items: NotCountedItem[];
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
  staffing: ReturnType<typeof staffView>["summary"];
  buildings: BuildingRow[];
  total: BuildingRow;
  waterEstimates?: WaterEstimates;
  icons: ColumnIcons;
  /** Сырьё на входе (исключённое из цепочки). */
  rawInputs: FlowRow[];
  /** «Уже есть»: в наличии / использовано (result.existing). */
  existing: ExistingFlowRow[];
  /** Ресурсы целей: режим «Уже есть» / «Импорт» к ним не применяется. */
  goals: string[];
  /** Единица ресурсов цепочки («т/день», «м³/сут.») — для поля «Сколько есть». */
  units: Record<string, string>;
  imports: FlowRow[];
  surplus: FlowRow[];
  /** Вкладка «Ресурсы»: цели, ресурсы цепочки по уровню, побочные выходы, вода, записи вне цепочки. */
  resources: ResourceRow[];
  /** Здания, не учтённые из-за режимов ресурсов; нет — режимы ничего не убрали (или нет ViewOptions.baseline). */
  notCounted?: NotCounted;
  /** Тексты предупреждений; те же предупреждения с ресурсом — в warningItems. */
  warnings: string[];
  warningItems: WarningItem[];
  water: { lines: string[]; items: WaterLine[] };
  /** Карточка «Очищенная вода»: значение, «из них производству» (нет при 0) и подсказка (разбивка). */
  purified: { total: string; production?: string; hint: string };
  /** Химикаты очистки, не учтённые в цепочке (result.skippedConsumption): текст для «!» у переключателя; нет — всё учтено. */
  skippedChemicals?: SkipInfo;
  /** Мусор цепочки (только показ); нет модели мусора в данных — нет поля. */
  waste?: WasteView;
  /** Путь переработки мусора и нужды переработки (вкладка «Утилизация»); нет мусора или данных пути — нет поля. */
  wastePath?: WastePathView;
  /** Схема пути мусора (вкладка «Утилизация», шаг 3б): узлы и ленты в формате схемы ресурсов; есть вместе с wastePath. */
  wasteScheme?: WasteSchemeModel;
  /** Сводка «Что подключить» (шаг 4): электричество, вода и стоки, мусор. */
  connect: ConnectView;
  /** Разделы «Электричество» и «Вода и стоки» вкладки «Коммуникации» (шаг 6б); нет utilityInfra в данных — нет поля. */
  utilities?: UtilitiesView;
}

/** Итог электричества — всегда нижняя граница (погрузка, освещение и прочее в игре сверху; S-46). */
/** Узкий неразрывный пробел (U+202F): «≥» не отрывается от числа и не растягивает колонку. */
const LOWER_BOUND_PREFIX = "≥ ";
/** Маркер сноски в подписи «Итого *» при исключённом сырье (S-31); расшифровка — rawPowerLegend под таблицей. */
export const RAW_POWER_MARK = " *";

const IMPORT_REASON_KEY: Record<ImportReason, DictKey> = {
  zeroExtraction: "importReasonZeroExtraction",
  zeroOutput: "importReasonZeroOutput",
  user: "importReasonUser",
  noProducer: "importReasonNoProducer",
  cycle: "importReasonCycle",
  deposits: "importReasonDeposits",
  dlc: "importReasonDlc",
};

const IMPORT_SHORT_KEY: Record<ImportReason, DictKey> = {
  zeroExtraction: "importShortZeroExtraction",
  zeroOutput: "importShortZeroOutput",
  user: "importShortUser",
  noProducer: "importShortNoProducer",
  cycle: "importShortCycle",
  deposits: "importShortDeposits",
  dlc: "importShortDlc",
};

/** Подпись причины импорта; «нужен DLC <название>» — с названием DLC (S-113). */
function importText(t: Dict, x: { reason: ImportReason; dlc?: DlcId }, kind: "reason" | "short"): string {
  return fill(t[(kind === "reason" ? IMPORT_REASON_KEY : IMPORT_SHORT_KEY)[x.reason]], { dlc: x.dlc ? dlcName(t, x.dlc) : "" });
}

const WARNING_KEY: Record<string, DictKey> = {
  cycle: "warnCycle",
  zeroOutput: "warnZeroOutput",
  zeroExtraction: "warnZeroExtraction",
  depositShortfall: "warnDepositShortfall",
  unknownRecipe: "warnUnknownRecipe",
  unknownVehicle: "warnUnknownVehicle",
  unknownDepositVehicle: "warnUnknownDepositVehicle",
  defaultVehicleMissing: "warnDefaultVehicleMissing",
  lowWaterQuality: "warnLowWaterQuality",
  waterNotConverged: "warnWaterNotConverged",
  chemicalsNotConverged: "warnChemicalsNotConverged",
  treatmentNotNeeded: "warnTreatmentNotNeeded",
  dlcRequired: "warnDlcRequired",
  coversCycle: "warnCoversCycle",
};

type RowLabel = Pick<BuildingRow, "id" | "name" | "dlc" | "title" | "icon">;

const pollutionText = (p: number | null, lang: Lang) => (p === null ? DASH : formatPercent(p, lang));

/** Опции показа. */
export interface ViewOptions {
  /** Ручные записи режима ресурсов (источник «вручную», режим «Всё»). */
  modes?: ResourceModes;
  /** «Уже есть» из статистики (statsLayer), если автозаполнение включено: источник «стат.» и «свободно X». */
  stats?: Readonly<Record<string, number>>;
  /** Расчёт с «Производить» у всех ресурсов (без режимов и статистики): разница — строка «Не учтено × N». */
  baseline?: ChainResult;
  /** Переопределения производителя для этой цепочки: ресурс → id здания. */
  overrides?: Record<string, string>;
  /** Год, качество месторождения, техника и качество воды расчёта — для карточек зданий; нет — карточек нет. */
  flow?: CardFlowOptions;
  /**
   * Выбор на зданиях модов, которых нет в данных («в ожидании»): ресурс → id здания (переопределение цепочки важнее
   * настроек); name — название здания мода (из хранилища модов, иначе id). Пометка — в предупреждениях у ресурсов цепочки.
   */
  pending?: { recipe: Record<string, string>; name: (id: string) => string };
  /** Модели целей-техники (название, иконка, период цели) — для «Выпуска» линий; нет — название — id, период — месяц. */
  vehicles?: readonly VehicleShow[];
  /** Включённые DLC (ChainInput.dlcs): списки производителей без зданий выключенных DLC; нет — все. */
  dlcs?: readonly DlcId[];
}

function previewSlots(base: ReturnType<typeof resolveMachines>, choice: ReturnType<typeof groupMachine>["machine"]) {
  if (Array.isArray(choice)) return choice.filter(Boolean);
  return (base?.slots ?? []).filter(Boolean).map(id => choice ?? id);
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
export function buildingCard(data: GameData, id: string, _result: ChainResult | undefined, opts: CardFlowOptions, lang: Lang, labels?: ReturnType<typeof buildingLabels>): BuildingCard | undefined {
  const b = data.buildings[id];
  if (!b) return undefined;
  const l = (labels ?? buildingLabels(data, lang))[id];
  const m = resolveMachines(data, id, opts.machines?.[id]);
  const rest = groupMachine(data, id, m, opts.deposits?.[id]?.restMachine);
  const slots = previewSlots(m, rest.machine);
  const flows = buildingFlows(b, { year: opts.year, quality: restQuality(b, opts.quality, opts.deposits), machineSkill: rest.skillTotal, noWorkers: opts.deposits?.[id]?.restNoWorkers ?? m?.noWorkers ?? false, wellQuality: opts.wellQuality });
  const flow = ([resource, perDay]: [string, number]): CardFlow => ({
    resource, name: resourceName(data, resource, lang), icon: data.resources[resource]?.icon, text: amountText(data, resource, perDay, lang),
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
    workersPlain: formatInt(outputWorkers(b), lang),
    ...(professorsOf(b) > 0 ? { professors: formatInt(professorsOf(b), lang) } : {}),
    ...(buildingPower(b).waterPerDay > 0 ? { workersWater: `${formatWater(buildingPower(b).waterPerDay, lang)} ${dicts[lang].colPerDayM3}` } : {}),
    totalMW: `${formatMW(buildingPower(b).maxMW, lang)} ${dicts[lang].unitMW}`,
    outputs: [...flows.outputs].filter(([, v]) => v > 0).map(flow),
    inputs: [...flows.inputs].filter(([, v]) => v > 0).map(flow),
    processMW: formatMW(b.electricity.processMW, lang),
    ...(rq !== undefined && rq > 0 ? { requiredQuality: formatPercent(rq, lang) } : {}),
    ...(m ? { machines: { count: slots.length, noWorkers: opts.deposits?.[id]?.restNoWorkers ?? m.noWorkers, groups: machineGroups(data, slots, lang) } } : {}),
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
    waterTotal: formatWaterOrDash(t.waterPerDay + t.techWaterPerDay, lang),
    ...(t.waterPerDay + t.techWaterPerDay > 0
      ? { waterTotalTitle: fill(d.cellWaterTotalHint, { drinking: formatWater(t.waterPerDay, lang), technical: formatWater(t.techWaterPerDay, lang) }) }
      : {}),
    sewage: formatWater(t.sewagePerDay, lang),
    ...(t.sewagePerDay > 0 && t.sewagePollution !== null && t.sewagePollution > 0 ? { sewageTitle: fill(d.cellSewageHint, { value: pollutionText(t.sewagePollution, lang) }) } : {}),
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
function outputCell(id: string, b: ChainBuildingRow, result: ChainResult, data: GameData, lang: Lang, vehicles: readonly VehicleShow[] = []): OutputCell {
  const t = dicts[lang];
  const item = (resource: string, text: string): OutputItem => ({
    resource, name: resourceName(data, resource, lang), icon: data.resources[resource]?.icon, text: `${text} ${shortUnit(data, resource, lang)}`,
  });
  // Линия (этап «Техника», шаг 4, этап 5; S-73, S-86): трудодни line:* — не ресурс, в «Выпуске» — модели в шт/период и загрузка,
  // как у зданий «без излишков»; трудодни и разбивка по моделям — в подсказке ячейки.
  if (data.buildings[id]?.kind === "productionLine") {
    const lo = lineOutput(result, id, vehicles, lang);
    // Несколько разных планов одного завода не имеют общего цикла.
    const shown = vehicles.filter(v => lo?.items.some(item => item.model === v.model));
    const cycle = shown.length && shown.every(v => v.cycle === shown[0]!.cycle) ? shown[0]!.cycle : undefined;
    // В resources уже учтён темп каждой модели. Округляем только сумму.
    const inputs = new Map<string, number>();
    for (const model of result.vehicles ?? []) {
      if (model.producerId !== id) continue;
      for (const [resource, value] of Object.entries(model.resources)) {
        if (value > 0) inputs.set(resource, (inputs.get(resource) ?? 0) + value);
      }
    }
    const lineNeeds = [...inputs].sort((a, b) => b[1] - a[1]).map(([resource, value]) => ({
      resource, name: resourceName(data, resource, lang), icon: data.resources[resource]?.icon,
      text: dailyFlow(data, resource, value, lang),
    }));
    return {
      ...(cycle ? { cycle } : {}),
      main: [], side: [], vehicles: lo?.items ?? [], vehiclesTip: lo?.tip ?? [],
      ...(lo ? { vehiclesHead: lo.head, vehiclesTable: lo.rows, load: formatNonzeroPercent(b.load, lang), lineNeeds } : {}),
    };
  }
  const mainIds = b.demand.map((d) => d.resource).filter((r) => nodeUsesBuilding(result.nodes[r], id));
  const made = (r: string) => b.produced.find((p) => p.resource === r)?.perDay ?? 0;
  const main = mainIds.map((r) => {
    const node = result.nodes[r]!;
    const actual = made(r);
    const value = formatTons(actual, lang);
    const net = node.demand - node.existing;
    const mine = data.buildings[id] && isDepositMine(data.buildings[id]!);
    const shared = node.deposits && [...node.deposits.groups, node.deposits.extra].some(g => g.count > 0 && g.buildingId !== id);
    const info = shared ? { dailyNote: t.tipMineShared } : {};
    const day = (v: number) => dailyFlow(data, r, v, lang);
    const daily: [string, string][] = [
      ...(node.existing > EPS ? [[t.resColNeed, day(node.demand)], [t.resBarExisting, day(node.existing)]] as [string, string][] : []),
      [mine ? t.tipAllMines : t.tipNetDemand, day(net)],
      [mine ? t.tipMineOutput : t.colOutputShort, day(actual)],
    ];
    // У разных типов шахт общий спрос. Излишек узла нельзя приписать конкретному типу.
    if (!shared) daily.push([t.resColSurplus, day(actual - net > EPS ? actual - net : 0)]);
    const compact = (v: number) => v >= TABLE_ROUND_FROM ? formatInt(v, lang) : formatTonsCompact(v, lang);
    if (!node.exactLoad) return actual >= TABLE_ROUND_FROM
      ? { ...item(r, compact(actual)), ...info, daily, fullText: item(r, value).text }
      : { ...item(r, value), ...info, daily };
    // Залежи: у шахт разное богатство — выпуск всех шахт узла, а не ⌈n⌉ × выпуск одной.
    const capacity = node.deposits ? depositTypeCapacity(node.deposits, id) : node.built * node.outPerBuilding;
    const of = formatTons(capacity, lang);
    daily.push([mine ? t.tipMineMax : t.tipCapacity, day(capacity)]);
    // Колонка рассчитана на «9 999,99 из 9 999,99 т»; длиннее — «375 / 480 т» без хвостовых нулей, но не обрезка многоточием.
    if (Math.max(actual, capacity) >= TABLE_ROUND_FROM || value.length + of.length > OUTPUT_FULL_CHARS) {
      return { ...item(r, compact(actual) + " / " + compact(capacity)), ...info, daily, fullText: item(r, fill(t.outputOf, { value, of })).text };
    }
    return { ...item(r, fill(t.outputOf, { value, of })), ...info, daily };
  });
  const side = b.produced.filter((p) => !mainIds.includes(p.resource)).map((p) => item(p.resource, formatTons(p.perDay, lang)));
  return mainIds.some((r) => result.nodes[r]!.exactLoad) ? { main, side, load: formatPercent(b.load, lang) } : { main, side };
}

/**
 * Подсказка к пометке «авто»: по какому правилу выбрано здание и чем лучше следующего кандидата.
 * Шахта-залежь — «основная шахта по умолчанию»; иначе первый различающий признак: люди (вне окна допуска ε), машины, здания,
 * или «равенство». Люди — вместе с теми, у кого высшее образование («в т. ч.», как в таблице).
 */
export function autoReason(pick: AutoPick, data: GameData, lang: Lang, resource?: string, labels?: ReturnType<typeof buildingLabels>): string {
  const t = dicts[lang];
  const [best, next] = pick.candidates;
  const other = (labels ?? buildingLabels(data, lang))[next!.buildingId]?.name ?? next!.buildingId;
  const people = (c: AutoCandidate) =>
    c.professors > 0 ? `${formatInt(c.workers, lang)} (${fill(t.totalProfessors, { n: formatInt(c.professors, lang) })})` : formatInt(c.workers, lang);
  const vs = (key: "autoWorkers" | "autoWorkersMine" | "autoWorkersWindow" | "autoMachines" | "autoBuildings", a: string, b: string) => fill(t[key], { a, b, other });
  const num = (a: number, b: number) => [formatInt(a, lang), formatInt(b, lang)] as const;
  const outside = next!.workers > best!.workers * (1 + AUTO_PEOPLE_TOLERANCE) + 1e-9;
  const reason =
    pick.rule === "mine" ? vs("autoWorkersMine", people(best!), people(next!))
    : outside ? vs("autoWorkers", people(best!), people(next!))
    : best!.machines !== next!.machines ? vs("autoMachines", ...num(best!.machines, next!.machines))
    : best!.buildings !== next!.buildings ? vs("autoBuildings", ...num(best!.buildings, next!.buildings))
    : best!.workers !== next!.workers ? vs("autoWorkersWindow", people(best!), people(next!))
    : fill(t.autoTie, { other });
  // Трудодни линии — с единицей («86,80 трудодней/сут»): иначе число читается как тонны.
  const demand = resource !== undefined && isLineResource(resource) ? `${formatTons(pick.demand, lang)} ${perDayUnit(data, resource, lang)}` : formatTons(pick.demand, lang);
  return fill(t.autoTitle, { demand, reason });
}

/** DLC линии того же вида, которую выключенный DLC убрал из выбора (при выбранной линии без DLC); нет такой — undefined. */
function skippedDlcLine(data: GameData, resource: string, chosenId: string, dlcs?: readonly DlcId[]): DlcId | undefined {
  if (dlcEnabled(buildingDlc(data.buildings[chosenId]!), dlcs) === false) return undefined;
  for (const b of producersOf(data, resource)) {
    const dlc = buildingDlc(b);
    if (b.id !== chosenId && dlc !== undefined && !dlcEnabled(dlc, dlcs)) return dlc;
  }
  return undefined;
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
  dlcs?: readonly DlcId[],
): ProducerPick[] | undefined {
  // Здания выключенных DLC скрыты; выбранное (currentId) остаётся серым, с меткой «Нужен DLC …» (S-79).
  const list = producersOf(data, resource, { includeObsolete: true }).filter((b) => (isSelectable(b) && dlcEnabled(buildingDlc(b), dlcs)) || b.id === currentId);
  if (list.length < 2) return undefined;
  return list
    .map((b): ProducerPick => {
      const l = labels[b.id] ?? { name: b.id, title: b.id };
      const m = resolveMachines(data, b.id, machines?.[b.id]);
      const slots = previewSlots(m, groupMachine(data, b.id, m, flow?.deposits?.[b.id]?.restMachine).machine);
      const noWorkers = flow?.deposits?.[b.id]?.restNoWorkers ?? m?.noWorkers;
      const groups = noWorkers ? machineGroups(data, slots, lang) : [];
      const icon = groups[0]?.card.icon;
      return {
        id: b.id, name: l.short, dlc: l.dlc, horse: l.horse, recycling: b.recycling === true, title: l.title, icon: b.icon, workers: staffText(b, lang),
        ...(!dlcEnabled(buildingDlc(b), dlcs) ? { needsDlc: buildingDlc(b)! } : {}),
        ...(noWorkers ? { machines: { count: slots.length, name: groups.map((g) => (groups.length > 1 ? `${g.card.name} ×${g.count}` : g.card.name)).join(", "), ...(icon ? { icon } : {}) } } : {}),
        ...(flow ? { card: buildingCard(data, b.id, undefined, flow, lang, labels) } : {}),
        side: pickSide(data, b.id, resource, flow, lang),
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
  dlcs?: readonly DlcId[],
): TargetProducerView {
  const b = data.buildings[producerId];
  const l = labels[producerId] ?? { short: producerId, title: producerId };
  const producers = producerPicks(data, resource, producerId, labels, lang, machines, flow, dlcs);
  return { id: producerId, name: l.short, title: l.title, ...(l.dlc ? { dlc: l.dlc } : {}), ...(l.horse ? { horse: true } : {}), recycling: b?.recycling === true, icon: b?.icon, ...(producers ? { producers } : {}) };
}

export function toViewModel(result: ChainResult, data: GameData, lang: Lang, opts: ViewOptions = {}): ViewModel {
  const t = dicts[lang];
  const rName = (id: string) => resourceName(data, id, lang);
  const overrides = opts.overrides ?? {};

  // Порядок зданий: по уровню иерархии (цели сверху), внутри уровня — «общие» последними, по убыванию числа зданий, по названию.
  const labels = buildingLabels(data, lang);
  const split = splitWater(result);
  const service = (id: string) => {
    const b = data.buildings[id];
    if (b && !split.ownTreatment && isWaterTreatment(b)) return "treatment";
    if (b?.typeToken && !split.ownWells && isWaterMine(b)) return "well";
  };
  const services = new Set(Object.keys(result.buildings).filter(service));
  const supply = { count: 0, maxMW: 0, maxMWhPerDay: 0 };
  const industry = { ...result.totals };
  if (services.size) {
    const keys = ["count", "workers", "professors", "processMW", "processMWhPerDay", "maxMW", "maxMWhPerDay"] as const;
    for (const key of keys) industry[key] = 0;
    for (const [id, b] of Object.entries(result.buildings)) {
      if (services.has(id)) {
        supply.count += b.count;
        supply.maxMW += b.maxMW;
        supply.maxMWhPerDay += b.maxMWhPerDay;
      } else {
        for (const key of keys) industry[key] += b[key];
      }
    }
  }
  const staff = staffView(result.staffing, lang, services);
  const levels = buildingLevels(result, data);
  const unsorted = Object.entries(result.buildings).map(([id, totals]): BuildingRow => {
    // В таблице — название без « · N раб.»: рабочие есть в колонке.
    const l = labels[id];
    const label = l ? { name: l.short, dlc: l.dlc, horse: l.horse, title: l.title } : { name: id, title: id };
    const r = row({ id, ...label, icon: data.buildings[id]?.icon }, totals, lang);
    const resource = totals.demand.find((d) => nodeUsesBuilding(result.nodes[d.resource], id))?.resource;
    const producers = resource !== undefined ? producerPicks(data, resource, id, labels, lang, opts.flow?.machines, opts.flow, opts.dlcs) : undefined;
    const pick = resource !== undefined && overrides[resource] === undefined ? result.autoProducers[resource] : undefined;
    // Линия техники: линия выключенного DLC (Early Start) не берётся — подсказка у строки, как у автовыбора (Q3б, S-79).
    const lineSkipped = !pick && resource !== undefined && overrides[resource] === undefined && data.buildings[id]?.kind === "productionLine" ? skippedDlcLine(data, resource, id, opts.dlcs) : undefined;
    const node = resource !== undefined ? result.nodes[resource] : undefined;
    const b = data.buildings[id];
    const skipped = skippedInfo(totals.skipped, data, lang);
    const output = outputCell(id, totals, result, data, lang, opts.vehicles);
    const card0 = opts.flow ? buildingCard(data, id, result, opts.flow, lang, labels) : undefined;
    if (card0 && output.lineNeeds?.length) card0.lineNeeds = output.lineNeeds;
    // Залежи: разбивка узла, который это здание покрывает (тип шахты с заданными залежами).
    const dep = nodeUsesBuilding(node, id) ? node?.deposits : undefined;
    const card = card0 && dep && resource !== undefined ? { ...card0, deposits: depositLines(dep, data, resource, lang, id) } : card0;
    const reserve = !!b && (isWaterTreatment(b) || (!!b.typeToken && isWaterMine(b)));
    const tip = staff.buildingTip(id, reserve);
    const staffNotes = tip?.notes;
    if (staffNotes && !reserve && !tip?.machinesOnly && node) staffNotes.unshift(node.exactLoad || b?.kind === "productionLine" ? t.staffByDemand : t.staffFull);
    return {
      ...r,
      staffTip: tip?.lines,
      staffNotes,
      staffBreakdown: staff.buildingBreakdown(id),
      ...(totals.jointRefinery ? { jointRefinery: true } : {}),
      output,
      ...(pick ? { auto: autoReason(pick, data, lang, resource, labels) } : lineSkipped ? { auto: fill(t.autoDlcSkipped, { dlc: dlcName(t, lineSkipped) }) } : {}),
      // «Без излишков» нет у водоочистной и у линии: обе всегда по загрузке.
      ...(node && b && !isWaterTreatment(b) && b.kind !== "productionLine" ? { exactLoad: node.exactLoad } : {}),
      ...(data.buildings[id]?.recycling ? { recycling: true } : {}),
      ...(resource !== undefined ? { resource, resourceName: rName(resource), overridden: overrides[resource] !== undefined } : {}),
      ...(producers ? { producers } : {}),
      level: levels[id]?.level ?? 0,
      ...(service(id) === "treatment" ? { treatment: true } : {}),
      ...(service(id) === "well" ? { well: true } : {}),
      ...(skipped ? { skipped } : {}),
      ...(dep ? { deposits: depositBreakdown(dep, lang, id) } : {}),
      ...(card ? { card: skipped ? { ...card, skipped } : card } : {}),
      ...(node && node.producerId === id && node.existing > 1e-9 && !node.isStock
        ? { existingTag: { value: formatTons(node.existing, lang), src: opts.modes?.[node.resource] ? ("manual" as const) : ("stats" as const) } }
        : {}),
    };
  });
  const countOf = (id: string | null) => (id ? (result.buildings[id]?.count ?? 0) : 0);
  const commonOf = (id: string | null) => (id && levels[id]?.common ? 1 : 0);
  // Порядок: уровень от целей вниз, внутри уровня — по убыванию числа зданий; водоочистные — после всех уровней.
  const buildings = unsorted.sort(
    (a, b) => Number(a.treatment === true) - Number(b.treatment === true) || a.level! - b.level! || commonOf(a.id) - commonOf(b.id) || countOf(b.id) - countOf(a.id) || a.name.localeCompare(b.name, lang),
  );
  const total00 = row({ id: null, name: t.totalRow }, {
    ...industry,
    waterPerDay: split.drinking, sewagePerDay: split.flow, sewagePollution: split.pollution,
  }, lang, true);
  // Итог — всегда «≥»; ноль печатается числом («≥ 0,00»), а не «—».
  const lower = (text: string): Cell => ({ text: LOWER_BOUND_PREFIX + text, title: t.powerMinNote });
  const total0: BuildingRow = { ...total00, staffTip: staff.chainTip, staffBreakdown: staff.chainBreakdown,
    totalMW: lower(formatQuantity(industry.maxMW, 2, lang)), totalMWh: lower(formatQuantity(industry.maxMWhPerDay, 1, lang)) };
  // Сырьё исключено: электричество сырья в итог не входит. Маркер сноски — в подписи строки «Итого *», не в числах
  // (звёздочка в числовой ячейке не помещалась в колонку); сам «≥» от этого не зависит (S-46, S-31).
  const rawNote = (c: Cell): Cell => ({ text: c.text, title: c.title ? `${c.title}
${t.rawPowerNote}` : t.rawPowerNote });
  const total1: BuildingRow = result.rawInputs.length > 0
    ? { ...total0, name: t.totalRow + RAW_POWER_MARK, totalMW: rawNote(total0.totalMW), totalMWh: rawNote(total0.totalMWh), rawPowerExcluded: true }
    : total0;
  const total: BuildingRow = total1;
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
    if (w.code === "coversCycle" && w.other) {
      return { ...item(w.resource, "warnCoversCycle"), text: fill(t.warnCoversCycle, { a: rName(w.resource), b: rName(w.other) }) };
    }
    if (w.code === "dlcRequired" && w.dlc) {
      // Здание (явный выбор) или модель цели-техники: «Название: нужен DLC …».
      const dlc = dlcName(t, w.dlc);
      const show = w.model !== undefined ? opts.vehicles?.find((v) => v.model === w.model) : undefined;
      const name = w.buildingId ? (labels[w.buildingId]?.name ?? w.buildingId) : (show?.name ?? w.model ?? w.resource);
      const icon = w.buildingId ? data.buildings[w.buildingId]?.icon : show?.icon;
      return { resource: w.resource, name, icon, text: fill(t.warnDlcRequired, { name, dlc }) };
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
  // «Нет производителя» — не предупреждение (2.2c, итерация 3): у такого ресурса режим по умолчанию «Импорт», во вкладке
  // «Ресурсы» — причина ввоза «нет производителя в игре» как справка.

  const water = waterLines(result, data, lang);
  const purified = purifiedCard(result, lang);
  const own = (result.waterServices?.treatment ?? 0) > 0 ? t.estimateOwn : "";
  const showEstimates = (split.ownTreatment && !!own) || Object.values(split.services).some((v) => v > 0);
  const waterEstimates = showEstimates ? {
    drinking: waterEstimate(lang, t.estimateDrinking, { ...split.services, chain: split.drinking }, own),
    consumption: waterEstimate(lang, t.estimateConsumption, { ...split.services, chain: split.consumption },
      [total.waterTotalTitle, own].filter(Boolean).join(" ")),
    sewage: waterEstimate(lang, t.connectSewage, { ...split.services, chain: split.flow },
      [total.sewageTitle, t.summarySewageHint].filter(Boolean).join(". ")),
    purified: waterEstimate(lang, t.connectWaterPurified, { ...split.services, treatment: 0, chain: split.purified },
      [t.summaryPurifiedHint, own].filter(Boolean).join(" ")),
  } : undefined;
  const wasteV = result.waste ? wasteView(result, buildings, formatInt(result.totals.count, lang), data, lang) : undefined;
  const pathV = result.waste && result.wastePath && result.waste.mixed + result.waste.hazardous > 0 ? wastePathView(result.wastePath, data, lang) : undefined;
  return {
    ...(utilitiesView(result, data, lang, buildings) ? { utilities: utilitiesView(result, data, lang, buildings)! } : {}),
    staffing: staff.summary,
    connect: connectView({ supply, result, data, lang, total, purified, buildings, waterItems: water, waterEstimates, ...(wasteV ? { waste: wasteV } : {}), ...(pathV ? { wastePath: pathV } : {}) }),
    waterEstimates,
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
    goals: result.targets.map((g) => g.resource),
    units: Object.fromEntries(Object.keys(result.nodes).map((r) => [r, perDayUnit(data, r, lang)])),
    existing: result.existing.map((e): ExistingFlowRow => {
      const m = opts.modes?.[e.resource];
      const all = m?.mode === "existing" && m.all;
      const vals = { available: formatTons(e.available, lang), used: formatTons(e.used, lang) };
      return {
        resource: e.resource,
        name: rName(e.resource),
        icon: rIcon(e.resource),
        unit: perDayUnit(data, e.resource, lang),
        ...vals,
        text: fill(all ? t.existingRowAll : t.existingRow, vals),
        all,
      };
    }),
    imports: result.imports.map((i) => ({ ...flow(i), reason: i.reason, reasonText: importText(t, i, "reason") })),
    surplus: result.surplus.map(flow),
    resources: resourceRows(result, data, lang, opts),
    ...notCountedOf(service, result, opts.baseline, labels, data, lang),
    warnings: warningItems.map((w) => w.text),
    warningItems,
    water: { lines: water.map((l) => l.text), items: water },
    purified,
    ...(skippedChemicalsInfo(result, data, lang) ? { skippedChemicals: skippedChemicalsInfo(result, data, lang)! } : {}),
    ...(wasteV ? { waste: wasteV } : {}),
    // Путь переработки — только если в цепочке есть мусор (вкладка «Утилизация»).
    ...(pathV && result.wastePath && result.waste ? { wastePath: pathV, wasteScheme: wasteSchemeModel(result.wastePath, result.waste) } : {}),
  };
}

// ---------------------------------------------------------------------------
// Вкладка «Ресурсы» и «Не учтено × N» (2.2c)
// ---------------------------------------------------------------------------

const EPS = 1e-9;

/**
 * Глубина ресурса от целей по входам узлов (цели — 0): порядок строк «Ресурсов», как уровни зданий. Ресурсы вне дерева
 * (побочные выходы без спроса) — Infinity.
 */
function resourceDepth(result: ChainResult): Map<string, number> {
  const depth = new Map<string, number>();
  const queue: string[] = [];
  for (const g of result.targets) if (!depth.has(g.resource)) (depth.set(g.resource, 0), queue.push(g.resource));
  while (queue.length > 0) {
    const r = queue.shift()!;
    for (const e of result.nodes[r]?.inputs ?? []) {
      if (depth.has(e.resource)) continue;
      depth.set(e.resource, depth.get(r)! + 1);
      queue.push(e.resource);
    }
  }
  return depth;
}

export function resourceRows(result: ChainResult, data: GameData, lang: Lang, opts: ViewOptions = {}): ResourceRow[] {
  const t = dicts[lang];
  const modes = opts.modes ?? {};
  const stats = opts.stats ?? {};
  const num = (v: number) => (v > EPS ? formatTons(v, lang) : DASH);
  const sum = (rows: readonly ResourcePerDay[], r: string) => rows.reduce((a, x) => a + (x.resource === r ? x.perDay : 0), 0);
  const produced = new Map<string, number>();
  for (const b of Object.values(result.buildings)) for (const p of b.produced) produced.set(p.resource, (produced.get(p.resource) ?? 0) + p.perDay);
  const goals = new Set(result.targets.map((g) => g.resource));
  // Трудодни линий (line:*) — не ресурс: строк нет (план 2.2.0, п. 4.6).
  const ids = new Set<string>(
    [...Object.keys(result.nodes), ...result.rawInputs.map((x) => x.resource), ...result.imports.map((x) => x.resource), ...result.surplus.map((x) => x.resource)].filter((r) => !isLineResource(r)),
  );
  const depth = resourceDepth(result);

  const row = (r: string, group: ResourceRow["group"]): ResourceRow => {
    const node = result.nodes[r];
    const m = modes[r];
    const ex = result.existing.find((x) => x.resource === r);
    const imp = result.imports.filter((x) => x.resource === r);
    const all = m?.mode === "existing" && m.all;
    let existing: ExistingCell | undefined;
    if (ex && ex.used > EPS) {
      const used = formatTons(ex.used, lang);
      if (m?.mode === "existing") existing = { src: "manual", used: all ? "" : used, all, ...(all ? {} : { sub: fill(t.resHaveTaken, { have: formatTons(ex.available, lang), used }), subShort: fill(t.resHaveTakenShort, { have: formatTons(ex.available, lang), used }) }) };
      else if (m === undefined && stats[r] !== undefined) existing = { src: "stats", used, all: false, sub: fill(t.resFreeTaken, { free: formatTons(stats[r]!, lang), used }), subShort: fill(t.resFreeTakenShort, { free: formatTons(stats[r]!, lang), used }) };
    } else if (m?.mode === "existing" && group === "outside") {
      existing = { src: "manual", used: all ? "" : m.amount, all };
    }
    const reasons = [...new Set(imp.map((x) => importText(t, x, "reason")))];
    const shorts = [...new Set(imp.map((x) => importText(t, x, "short")))];
    const output = produced.get(r) ?? 0;
    const surplus = sum(result.surplus, r);
    const raw = sum(result.rawInputs, r);
    const usedOutput = Math.max(0, output - surplus);
    const bar: ResourceBar = {
      producedText: num(usedOutput),
      existingText: num(ex?.used ?? 0),
      need: node?.demand ?? 0,
      existing: ex?.used ?? 0,
      raw,
      produced: usedOutput,
      imported: sum(imp, r),
      surplus,
      ...(raw > EPS ? { rawText: formatTons(raw, lang) } : {}),
    };
    return {
      resource: r,
      name: resourceName(data, r, lang),
      icon: data.resources[r]?.icon,
      unit: perDayUnit(data, r, lang),
      group,
      goal: goals.has(r),
      need: num(node?.demand ?? 0),
      produced: output >= TABLE_ROUND_FROM ? formatInt(output, lang) : num(output),
      ...(output >= TABLE_ROUND_FROM ? { producedFull: num(output) } : {}),
      rawInput: node?.isRaw === true || result.rawInputs.some((x) => x.resource === r),
      ...(existing ? { existing } : {}),
      importText: num(sum(imp, r)),
      ...(reasons.length > 0 ? { importReason: reasons.join(", ") } : {}),
      ...(shorts.length > 0 ? { importShort: shorts.join(", ") } : {}),
      surplus: num(sum(result.surplus, r)),
      branchOff: node?.isStock === true,
      ...(m !== undefined && stats[r] !== undefined ? { statsValue: formatTons(stats[r]!, lang) } : {}),
      bar,
    };
  };

  const isWater = (r: string) => data.resources[r]?.unit === "m3";
  const order = (a: string, b: string) =>
    Number(!goals.has(a)) - Number(!goals.has(b)) || (depth.get(a) ?? Infinity) - (depth.get(b) ?? Infinity) || resourceName(data, a, lang).localeCompare(resourceName(data, b, lang), lang);
  const chain = [...ids].filter((r) => !isWater(r)).sort(order).map((r) => row(r, "chain"));
  const water = [...ids].filter(isWater).sort(order).map((r) => row(r, "water"));
  const outside = Object.keys(modes).filter((r) => !ids.has(r) && data.resources[r] && !isLineResource(r)).sort((a, b) => resourceName(data, a, lang).localeCompare(resourceName(data, b, lang), lang)).map((r) => row(r, "outside"));
  return [...chain, ...water, ...outside];
}

/** «Не строятся (своё или импорт): N зданий»: здания расчёта baseline (у всех ресурсов «Производить»), которых в текущем расчёте меньше. */
function notCountedOf(service: (id: string) => string | undefined, result: ChainResult, baseline: ChainResult | undefined, labels: ReturnType<typeof buildingLabels>, data: GameData, lang: Lang): { notCounted?: NotCounted } {
  if (!baseline) return {};
  const items: (NotCountedItem & { n: number })[] = [];
  for (const [id, b] of Object.entries(baseline.buildings)) {
    if (service(id)) continue;
    const n = b.count - (result.buildings[id]?.count ?? 0);
    if (n <= EPS) continue;
    items.push({ id, name: labels[id]?.short ?? id, icon: data.buildings[id]?.icon, count: formatInt(n, lang), n });
  }
  if (items.length === 0) return {};
  items.sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, lang));
  const total = items.reduce((a, x) => a + x.n, 0);
  return { notCounted: { count: formatBuildings(total, lang), items: items.map(({ n: _n, ...x }) => x) } };
}

// ---------------------------------------------------------------------------
// Мусор (только показ; SPEC, «Мусор»)
// ---------------------------------------------------------------------------

/**
 * Состав одного контейнера: виды по порядку WASTE_KINDS, затем «не определён»; только ненулевые; доля — от суммы
 * контейнера. Мусор работников уже разложен по видам в comp (core: splitWaste).
 */
export function wasteComposition(comp: WasteComposition, data: GameData, lang: Lang): WasteKindRow[] {
  const t = dicts[lang];
  const keys: WasteShareKey[] = [...WASTE_KINDS, WASTE_UNKNOWN];
  const total = keys.reduce((s, k) => s + (comp[k] ?? 0), 0);
  const share = (v: number) => formatWastePercent(total > 0 ? v / total : 0, lang);
  const rows = keys
    .filter((k) => (comp[k] ?? 0) > 0)
    .map((k): WasteKindRow => {
      const v = comp[k]!;
      const res = k === WASTE_UNKNOWN ? undefined : WASTE_KIND_RESOURCE[k];
      return {
        kind: k,
        name: res ? resourceName(data, res, lang) : t.wasteUnknown,
        ...(res && data.resources[res]?.icon ? { icon: data.resources[res]!.icon } : {}),
        text: formatWasteTons(v, lang),
        share: share(v),
      };
    });
  return rows;
}

function amountViews(w: WasteAmounts, data: GameData, lang: Lang): { mixed: WasteAmountView; hazardous: WasteAmountView } {
  return {
    mixed: { text: formatWasteTons(w.mixed, lang), value: w.mixed, composition: wasteComposition(w.mixedComposition, data, lang) },
    hazardous: { text: formatWasteTons(w.hazardous, lang), value: w.hazardous, composition: wasteComposition(w.hazardousComposition, data, lang) },
  };
}

/**
 * Панель «Мусор»: карточки по всей цепочке и строки зданий (метки и порядок имён — из строк основной таблицы),
 * по убыванию «Итого» (смешанные + опасные), при равенстве — по названию.
 */
function wasteView(result: ChainResult, buildings: readonly BuildingRow[], count: string, data: GameData, lang: Lang): WasteView {
  const w = result.waste!;
  const icon = (r: string) => data.resources[r]?.icon;
  const chainTotal = w.mixed + w.hazardous;
  const part = (v: number) => (chainTotal > 0 ? v / chainTotal : 0);
  const maxRow = buildings.reduce((max, b) => {
    const bw = b.id === null ? undefined : result.buildings[b.id]?.waste;
    return bw ? Math.max(max, bw.mixed + bw.hazardous) : max;
  }, 0);
  const rowBar = (bw: { mixed: number; hazardous: number }): WasteBar => {
    const total = bw.mixed + bw.hazardous;
    if (!(total > 0) || !(maxRow > 0)) return { mixed: 0, hazardous: 0 };
    // Корень делает малые потоки заметнее. Процент рядом считается от всей цепочки.
    const length = Math.sqrt(total / maxRow);
    return { mixed: length * bw.mixed / total, hazardous: length * bw.hazardous / total };
  };
  const rows = buildings
    .filter((b) => b.id !== null && result.buildings[b.id]?.waste)
    .map((b): WasteRow => {
      const bw = result.buildings[b.id!]!.waste!;
      const totalValue = bw.mixed + bw.hazardous;
      return {
        id: b.id!,
        name: b.name,
        ...(b.title ? { title: b.title } : {}),
        ...(b.icon ? { icon: b.icon } : {}),
        ...(b.dlc ? { dlc: b.dlc } : {}),
        ...(b.horse ? { horse: true } : {}),
        ...(b.recycling ? { recycling: true } : {}),
        count: b.count,
        ...amountViews(bw, data, lang),
        total: formatWasteTons(totalValue, lang),
        totalValue,
        share: chainTotal > 0 && totalValue > 0 ? formatWastePercent(part(totalValue), lang) : DASH,
        bar: rowBar(bw),
      };
    })
    .sort((a, b) => b.totalValue - a.totalValue || a.name.localeCompare(b.name, lang));
  return {
    unit: dicts[lang].colPerDay,
    mixedName: resourceName(data, WASTE_MIXED, lang),
    ...(icon(WASTE_MIXED) ? { mixedIcon: icon(WASTE_MIXED) } : {}),
    hazardousName: resourceName(data, WASTE_TOXIC, lang),
    ...(icon(WASTE_TOXIC) ? { hazardousIcon: icon(WASTE_TOXIC) } : {}),
    ...amountViews(w, data, lang),
    rows,
    ...(w.livestock.bio > 0
      ? {
          livestock: {
            bio: formatWasteTons(w.livestock.bio, lang),
            bioName: resourceName(data, "waste_bio", lang),
            ...(icon("waste_bio") ? { bioIcon: icon("waste_bio") } : {}),
            fertiliser: formatWasteTons(w.livestock.fertiliser, lang),
            fertiliserName: resourceName(data, "fertiliser", lang),
            ...(icon("fertiliser") ? { fertiliserIcon: icon("fertiliser") } : {}),
            rows: (["waste_bio", "fertiliser"] as const).map((r): LivestockRow => ({
              resource: r,
              name: resourceName(data, r, lang),
              ...(icon(r) ? { icon: icon(r) } : {}),
              text: fill(dicts[lang].wasteUpTo, { value: formatWasteTons(r === "waste_bio" ? w.livestock.bio : w.livestock.fertiliser, lang) }),
            })),
          },
        }
      : {}),
    total: { count, mixed: formatWasteTons(w.mixed, lang), hazardous: formatWasteTons(w.hazardous, lang), total: formatWasteTons(chainTotal, lang), bar: { mixed: part(w.mixed), hazardous: part(w.hazardous) } },
  };
}

/** Строки таблицы «Мусор»: без «показать все» — только здания с мусором > 0. */
export const visibleWasteRows = (rows: readonly WasteRow[], showAll: boolean): WasteRow[] => (showAll ? [...rows] : rows.filter((r) => r.totalValue > 0));

/** Карточка «!»: «Химикаты очистки не учтены в цепочке» и под ней ресурс с количеством в день (3 знака при < 1). */
/**
 * «!» у кнопки химикатов: каждое потребление отдельной строкой с подписью источника — водоочистные станции (skippedConsumption)
 * и завод утилизации опасных отходов (wastePath.processing, пока кнопка включена: показано в «Нуждах переработки», в спрос не входит),
 * очистные стоков из сводки «Что подключить» (utilities.sewage: химикаты не в спросе).
 */
function skippedChemicalsInfo(result: ChainResult, data: GameData, lang: Lang): SkipInfo | undefined {
  const t = dicts[lang];
  const rows: { resource: string; perDay: number; source: string }[] = [];
  for (const r of result.skippedConsumption) rows.push({ ...r, source: t.skippedSourceWater });
  const proc = result.wastePath?.processing;
  if (proc?.consumablesSkipped) for (const c of proc.consumables) rows.push({ ...c, source: t.skippedSourceWaste });
  // Химикаты очистных стоков (шаг 6): кнопка включена — не в спросе, строкой у «!».
  const sw = result.utilities?.sewage;
  if (sw?.chemicalsSkipped && sw.chemicalsPerDay > 0) rows.push({ resource: CHEMICALS, perDay: sw.chemicalsPerDay, source: t.skippedSourceSewage });
  const flows = rows
    .filter((r) => r.perDay > 0)
    .map((r): CardFlow => ({
      resource: r.resource,
      name: r.source,
      icon: data.resources[r.resource]?.icon,
      text: dailyFlow(data, r.resource, r.perDay, lang, r.perDay < 1 ? 3 : 2),
    }));
  if (flows.length === 0) return undefined;
  return { text: t.skippedWarnButton, flows, label: `${t.skippedWarnButton}: ${flows.map((f) => `${f.name} ${f.text}`).join(", ")}` };
}

function skippedInfo(skipped: readonly ResourcePerDay[] | undefined, data: GameData, lang: Lang): SkipInfo | undefined {
  const list = (skipped ?? []).filter((r) => r.perDay > 0);
  if (list.length === 0) return undefined;
  const t = dicts[lang];
  const flows = list.map((r): CardFlow => ({
    resource: r.resource,
    name: resourceName(data, r.resource, lang),
    icon: data.resources[r.resource]?.icon,
    text: dailyFlow(data, r.resource, r.perDay, lang, r.perDay < 1 ? 3 : 2),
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
    out.push(line("water", fill(t.waterWorkersUntreated, { value: v(result.totals.waterPerDay + (result.waterServices?.waste ?? 0) + (result.waterServices?.sewage ?? 0)) })));
  }
  const sw = result.utilities?.sewage;
  out.push(line(SEWAGE, fill(t.waterSewage, { value: v(sw?.flowPerDay ?? result.totals.sewagePerDay), pollution: pollutionText(sw ? sw.pollution : result.totals.sewagePollution, lang) })));
  return out;
}

// ---------------------------------------------------------------------------
// Техника в карьерах
// ---------------------------------------------------------------------------

export interface MachineRow {
  buildingId: string;
  buildingName: string;
  dlc?: Dlc;
  horse?: boolean;
  /** id здания — подсказка. */
  title: string;
  /** Выбранная, но отсутствующая Workshop-машина: расчёт использует доступную технику по умолчанию. */
  warning?: string;
  icon?: string;
  /** Работники одного здания числом, «100» (значок рядом, не « · N раб.» в названии). */
  workers: string;
  /** Модель в каждом слоте, "" — слот пуст (длина = max). */
  slots: string[];
  /** Без рабочих: только машины. */
  noWorkers: boolean;
  /** Мест для техники ($WORKING_VEHICLES_NEEDED): количество 0…max. */
  max: number;
  options: MachineOption[];
}

/** Строки блока «Техника»: здания цепочки с vehicles.miningSkill и техника, с которой они посчитаны. */
export function machinesViewModel(result: ChainResult, data: GameData, lang: Lang): MachineRow[] {
  const labels = buildingLabels(data, lang);
  return Object.entries(result.machines).map(([buildingId, m]) => {
    const b = data.buildings[buildingId]!;
    const options = machineOptions(data, b, lang);
    const l = labels[buildingId]!;
    return { buildingId, buildingName: l.name, dlc: l.dlc, horse: l.horse, title: l.title, icon: b.icon, workers: formatInt(outputWorkers(b), lang), slots: m.slots, noWorkers: m.noWorkers, max: m.max, options };
  });
}
