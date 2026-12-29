import type { DepositMachine } from "./deposits";
import { addServiceStaff, addStaffGroup, emptyStaffing, staffGroup, type Staffing } from "./staffing";
import { isWaterMine, hasDepositGroups, normalizeDeposits, restQuality, usesDepositQuality, type Deposits } from "./deposits";
import { buildingDlc, buildingDlcOn, dlcEnabled, type DlcId } from "./dlc";
import { buildingFlows, buildingOutput } from "./flows";
import { groupMachine, resolveMachines, type MachineChoice } from "./machines";
import { buildingPower, MWH_PER_MW_DAY, type Accuracy } from "./power";
import { professorsOf, staff } from "./staff";
import type { Building, GameData, LineKind } from "./types";
import { isLineResource, lineResourceId, type LineWasteModel } from "./vehicleLine";
import { lineTargets, usableDemands, withLineFlows, type VehicleDemand } from "./vehicleTarget";
import { addWaste, buildingWaste, lineWasteOf, NO_WASTE, splitWaste, type WasteAmounts } from "./waste";
import { utilities, type UtilitiesResult, type UtilityParams } from "./utilities";
import { wastePath, type WastePathParams, type WastePathResult } from "./wastePath";
import {
  addSewage,
  WATER_PER_WORKER_DAY,
  WORKERS_SEWAGE_POLLUTION,
  CHEMICALS,
  DRINKING_WATER,
  isWaterTreatment,
  needsTreatedWater,
  NO_SEWAGE,
  sewageOf,
  sewagePollution,
  TECH_WATER,
  treatmentCapacity,
  treatmentOutQuality,
  type Sewage,
} from "./water";

// ---------------------------------------------------------------------------
// Вход и результат (всё сериализуемо: без Map/Set)
// ---------------------------------------------------------------------------

/** Одна цель цепочки. */
export interface ChainTarget {
  resource: string;
  /** т/день; ≤ 0 (или не число) — цель игнорируется. */
  perDay: number;
  /**
   * «Покрывает нужды цепочки» (2.2.0, итерация 2): спрос узла = max(цель, внутренний спрос), а не их сумма. Внутренние потребители
   * (другие цели и их ветки) берут ресурс из выпуска цели, остаток — на вывоз. Нет поля / false — как раньше: цель + внутренний спрос.
   * «Уже есть» при этом покрывает только внутренний спрос: итог = max(цель, внутренний − have).
   */
  coversChain?: boolean;
}

export interface ChainInput {
  /**
   * Цели. Цели с perDay ≤ 0 игнорируются, цели с одним ресурсом складываются; нет ни одной валидной → пустой результат.
   * Спрос всех целей и внутренний спрос собираются вместе, округление — по суммарному спросу на ресурс.
   */
  targets: ChainTarget[];
  year: number;
  /** Качество месторождения 0–1, только для шахт. */
  quality: number;
  /** Выбор производителя: ресурс → id здания. */
  recipe: Record<string, string>;
  /**
   * Ресурсы, которые не производим, а ввозим («Импорт»): весь спрос узла — в result.imports (причина "user"), здания и входы не строятся.
   * Не то же, что existing: в экономике импорт будет стоить денег. recipe для такого ресурса не используется, но и не теряется.
   */
  imports: string[];
  /**
   * «Уже есть»: ресурс → число (т/день, м³/день для воды) или "all" (весь спрос). Свой ресурс игрока: излишек, уже построенная
   * инфраструктура, позже — «собственные ресурсы» из stats.ini (поле то же; ручное значение главнее автоматического).
   * В цикле расчёта have = min(спрос, N), net = спрос − have: здания, входы, автовыбор, сырьё и дефицит залежей — от net.
   * Запас сверх спроса — не излишек цепочки (result.existing: available > used). Цели: режим к цели не применяется — цель
   * строится целиком; если ресурс цели ещё и вход другого узла, «уже есть» покрывает только этот внутренний спрос
   * (have ≤ спрос − цель). Ресурс в imports — импорт сильнее, existing игнорируется. Неверное число (≤ 0, не число) — как нет записи.
   * Залежи с заданными шахтами остаются построенными, даже если запас покрывает весь спрос (лишнее — в излишки).
   */
  existing?: Record<string, number | "all">;
  /** Цена продажи за единицу (stats.ini); только для стоимости излишков. */
  prices?: Record<string, number>;
  /** Техника по id здания (только здания с vehicles.miningSkill); нет записи → defaultMachines. */
  machines?: Record<string, MachineChoice>;
  /** Вода (SPEC, «Вода — два ресурса»). Нет поля — как без очистки и без проверки качества. */
  water?: WaterOptions;
  /**
   * Исключить сырьё: вход, у выбранного производителя которого kind = mine (шахты, карьеры, вышки, скважины, водозаборы),
   * не строится — его спрос идёт в result.rawInputs (отдельно от imports). Цель, которая сама сырьё, строится.
   */
  excludeRaw?: boolean;
  /**
   * Без излишков: входы, мощность процесса и побочные выходы — от загрузки load = D / (⌈n⌉ × out);
   * штат и бытовые расходы — по плану. Возможен неизбежный излишек техники (S-128).
   */
  exactLoad?: boolean;
  /** «Без излишков» для отдельных ресурсов (узлов): ресурс → вкл/выкл поверх exactLoad. */
  exactLoadOverrides?: Record<string, boolean>;
  /**
   * Выбор производителя для ресурса без записи в recipe: "fixed" (нет поля) — defaultProducer;
   * "minWorkers" — здание с наименьшим числом работников при текущем спросе (см. pickMinWorkers).
   */
  producerMode?: ProducerMode;
  /**
   * Залежи по шахтам (только здания usesDepositQuality; см. core/deposits.ts): id → { groups: N шахт × богатство, rest }.
   * Заданные шахты построены всегда; недостающее покрывают дополнительные шахты с rest (нет rest — quality);
   * лишнее — в излишки. Тип с группами — производитель своего основного ресурса, если recipe не выбирает другое здание.
   */
  deposits?: Deposits;
  /**
   * Здания модов Workshop в автовыборе (настройка «Здания модов в автовыборе», по умолчанию выкл.): без неё ни выбор
   * по умолчанию, ни «меньше всего работников» здания модов не берут — только явный выбор (recipe).
   */
  modsInAuto?: boolean;
  /** Гужевые здания в автовыборе (настройка «Гужевые здания в автовыборе», по умолчанию выкл.): без неё их берёт только явный выбор (recipe). */
  horseInAuto?: boolean;
  /**
   * Какие DLC есть у игрока (настройка «Какие DLC есть», S-79): список включённых. Нет поля — все включены.
   * Автовыбор и правило шахт не берут здания выключенных DLC; ресурс, у которого не осталось производителя, — в импорт (dlc).
   * Явный выбор (recipe, залежи, линия, модель-цель) на выключенный DLC считается как задан, плюс предупреждение dlcRequired.
   */
  dlcs?: readonly DlcId[];
  /**
   * Цели-техника, уже разобранные по каталогу (vehicleTarget.ts, resolveVehicleTargets). По видам линий трудодни D_k = Σ шт/сут ×
   * трудодни на штуку становятся внутренними целями line:k (result.targets, internal: true); линии вида k расходуют средний расход
   * смеси на трудодень (withLineFlows) и всегда работают по загрузке. Нет поля или пусто — расчёт как без техники.
   * Цели, «Уже есть», «Импорт» и «Без излишков» по line:* из остального входа ядро игнорирует.
   */
  vehicles?: VehicleDemand[];
  /** Модель мусора линий (vehicles.json → lineWaste); нет — мусор производства линий 0, мусор работников линий — по data.wasteModel. */
  lineWaste?: LineWasteModel;
  /** Параметры пути переработки мусора (печь, свалка, первичная сортировка); нет поля — по умолчанию (DEFAULT_WASTE_PATH). */
  wastePath?: Partial<WastePathParams>;
  /** Здания раздела «Коммуникации» (электростанция, очистные стоков); нет поля — по умолчанию (DEFAULT_UTILITIES). */
  utilities?: Partial<UtilityParams>;
  /** Внутреннее: добавка к спросу ресурсов, т/день (итерация химикатов завода опасных; задаётся calculateMerged, снаружи не нужна). */
  extraDemand?: Record<string, number>;
}

export type ProducerMode = "fixed" | "minWorkers";

/**
 * Почему ресурс ввозится (result.imports): "user" — выбран пользователем (ChainInput.imports); "noProducer" — производителя нет
 * ("zeroOutput" — выпуск нулевой, "zeroExtraction" — нулевое богатство; "dlc" — производитель есть, но его DLC выключен, S-113); "cycle" — вход замыкает цикл; "deposits" — остальные шахты типа не дают выпуска, а заданных залежей мало.
 */
export type ImportReason = "user" | "zeroOutput" | "zeroExtraction" | "noProducer" | "cycle" | "deposits" | "dlc";

/** Здание мода Workshop (source.kind workshop). */
export const isWorkshopBuilding = (b: Pick<Building, "source">): boolean => b.source.kind === "workshop";

/** Опции автовыбора: mods — брать здания модов (ChainInput.modsInAuto), horse — гужевые (ChainInput.horseInAuto), dlcs — включённые DLC (ChainInput.dlcs). */
export interface AutoOptions {
  mods?: boolean;
  horse?: boolean;
  dlcs?: readonly DlcId[];
}

/**
 * Берётся ли здание в автовыбор (выбор по умолчанию, «меньше всего работников», пропуск зданий без выпуска) —
 * единое правило «только явный выбор»: здание мода — при auto.mods, гужевое — при auto.horse (оба признака — оба условия);
 * здание выключенного DLC (auto.dlcs) не берётся совсем — только явным выбором.
 * Явный выбор пользователя (recipe, залежи) этим правилом не ограничен.
 */
export const takenInAuto = (b: Pick<Building, "source" | "horse">, auto: AutoOptions = {}): boolean =>
  (auto.mods === true || !isWorkshopBuilding(b)) && (auto.horse === true || b.horse !== true) && buildingDlcOn(b, auto.dlcs);

/** Опции автовыбора из настроек цепочки. */
export const autoOf = (o: { modsInAuto?: boolean; horseInAuto?: boolean; dlcs?: readonly DlcId[] }): AutoOptions => ({ mods: o.modsInAuto, horse: o.horseInAuto, dlcs: o.dlcs });

/** Залежь в результате: count шахт с богатством quality, выпуск основного ресурса одной шахтой. */
export interface NodeDepositGroup {
  /** Тип шахты, к которому относится залежь (S-49: у узла могут быть залежи нескольких типов). */
  buildingId: string;
  count: number;
  quality: number;
  outPerBuilding: number;
  /** Своя машина группы (S-51); нет — техника из Настроек. */
  machine?: DepositMachine;
}

/** Разбивка узла, производитель которого — тип шахты с заданными залежами. */
export interface NodeDeposits {
  /** Заданные залежи всех типов узла (построены всегда). Пусто — у типа задано только rest. */
  groups: NodeDepositGroup[];
  /** Дополнительные шахты одного типа (buildingId — производитель узла): count = ⌈n⌉, n — дробное; богатство rest (или общее). */
  extra: NodeDepositGroup & { n: number };
  /** Выпуск основного ресурса всеми шахтами узла на полной мощности, т/день. */
  capacity: number;
  /** Машин в шахтах узла: сумма по группам и дополнительным шахтам (занятых слотов × шахт). Нет техники у типа — 0. */
  machines: number;
}

/** Типы шахт узла с залежами: производитель (дополнительные) и все типы с заданными залежами. */
export const nodeDepositTypes = (n: Pick<ChainNode, "producerId" | "deposits">): string[] =>
  [...new Set([...(n.producerId !== null ? [n.producerId] : []), ...(n.deposits?.groups.map((g) => g.buildingId) ?? [])])];

/** Построено ли здание buildingId узлом: он его производитель или у узла есть залежи этого типа (S-49). */
export const nodeUsesBuilding = (n: Pick<ChainNode, "producerId" | "deposits"> | undefined, buildingId: string): boolean =>
  n !== undefined && (n.producerId === buildingId || (n.deposits?.groups.some((g) => g.buildingId === buildingId) ?? false));

/** Выпуск основного ресурса шахтами типа buildingId в узле на полной мощности, т/день (S-49). */
export const depositTypeCapacity = (nd: NodeDeposits, buildingId: string): number =>
  nd.groups.reduce((s, g) => s + (g.buildingId === buildingId ? g.count * g.outPerBuilding : 0), 0) + (nd.extra.buildingId === buildingId ? nd.extra.count * nd.extra.outPerBuilding : 0);

/** Один кандидат автовыбора при спросе demand. */
export interface AutoCandidate {
  buildingId: string;
  /** ⌈D / out⌉. */
  buildings: number;
  /** Люди: buildings × (работники + профессора) (карьер без работников — 0). */
  workers: number;
  /** Из workers — с высшим образованием: buildings × professors (карьер без работников — 0). */
  professors: number;
  /** buildings × машин (только здания с vehicles.miningSkill). */
  machines: number;
}

/** Автоматически выбранный производитель ресурса ("minWorkers"). */
export interface AutoPick {
  /** Спрос, при котором сделан выбор. */
  demand: number;
  /** Кандидаты от лучшего к худшему; первый — выбранный. Всегда ≥ 2. */
  candidates: AutoCandidate[];
  /** Почему первый — выбранный: "mine" — умолчание для шахты (залежи ограничены), "people" — критерий людей с окном допуска. */
  rule: "people" | "mine";
}

export interface WaterOptions {
  /**
   * Очищать воду: вод работникам всей цепочки (workers × 0.02, кроме работников самих станций водоподготовки) — спрос на drinking_water,
   * а техническая вода заводов с требованием выше quality тоже идёт через станцию водоподготовки.
   * false — вод работникам только в м³, заводам с требованием выше quality — предупреждение.
   * Если quality не ниже качества на выходе станции (0.99), очистка не нужна: считается как false + treatmentNotNeeded.
   */
  treat: boolean;
  /** Качество воды скважин, 0–1. */
  quality: number;
  /**
   * Не учитывать расходные ресурсы станций водоподготовки (все входы, кроме воды на очистку, — химикаты): они не идут
   * в спрос цепочки и не тянут за собой своих производителей, а считаются отдельно (result.skippedConsumption,
   * buildings[id].skipped). Станции, их работники, электричество и вода считаются как обычно. Нет поля — false.
   */
  skipTreatmentConsumables?: boolean;
}

/**
 * Химикаты завода утилизации опасных отходов идут в спрос цепочки (решение автора 2026-12-15, пересмотр B2):
 * только при skipTreatmentConsumables === false (явно) и когда есть путь переработки мусора. Петля «химикаты → химзавод →
 * опасный мусор → химикаты» решается итерацией до сходимости (как «вода работникам ↔ станции»).
 */
export const CHEMICALS_MAX_ITERATIONS = 10;

/** Не больше шагов итерации «вода рабочим ↔ число водоочистных». */
export const WATER_MAX_ITERATIONS = 10;

export type ChainWarningCode =
  | "zeroOutput"
  | "zeroExtraction"
  | "depositShortfall"
  | "cycle"
  | "unknownRecipe"
  | "unknownVehicle"
  | "unknownDepositVehicle"
  | "defaultVehicleMissing"
  | "lowWaterQuality"
  | "waterNotConverged"
  | "chemicalsNotConverged"
  | "treatmentNotNeeded"
  | "dlcRequired"
  | "coversCycle";

export interface ChainWarning {
  code: ChainWarningCode;
  resource: string;
  message: string;
  /** dlcRequired: нужный DLC; здание (buildingId) или модель техники (model), выбранные явно при выключенном DLC. */
  dlc?: DlcId;
  model?: string;
  /** coversCycle: вторая цель пары (первая — resource). */
  other?: string;
  /** lowWaterQuality: здание, которому мало качества воды, его требование и качество скважин (0–1). */
  buildingId?: string;
  requiredQuality?: number;
  wellQuality?: number;
  /** treatmentNotNeeded: качество на выходе станции водоподготовки (0–1). */
  outQuality?: number;
}

/** Поток от зданий узла к одному из входов. */
export interface ChainEdge {
  resource: string;
  perDay: number;
  /** Вход замыкает цикл: не раскрывается, идёт в импорт. */
  cycle: boolean;
}

export interface ChainNode {
  resource: string;
  /** Спрос на ресурс (с целью), без цикловой части. Строится и ввозится demand − existing. */
  demand: number;
  /** null — производителя нет или ресурс импортируется. */
  producerId: string | null;
  /** Выпуск ресурса одним зданием, т/день (0 для импорта). */
  outPerBuilding: number;
  /** Дробное число зданий, для совместных продуктов НПЗ — общее по максимальной потребности. */
  n: number;
  /** ⌈n⌉ — реально построено. */
  built: number;
  /** Лист: весь спрос ввозится. */
  isImport: boolean;
  /** Лист-сырьё (excludeRaw): не строится, спрос — в rawInputs. */
  isRaw: boolean;
  /** Лист «Уже есть»: весь спрос покрыт запасом, ресурс не строится и его входы не раскрываются. */
  isStock: boolean;
  /** Покрыто запасом «Уже есть»: min(спрос, N), для "all" — внутренний спрос. Строится и ввозится остальное (demand − existing). */
  existing: number;
  /** Причина импорта (только isImport). */
  importReason?: ImportReason;
  /** Причина "dlc": нужный DLC (производитель есть, но его DLC выключен, ChainInput.dlcs). */
  importDlc?: DlcId;
  /** Доля мощности для спроса, у совместных выходов НПЗ — максимум по заказам. */
  load: number;
  /** Фактический режим узла. У совместных выходов НПЗ полная мощность имеет приоритет. */
  exactLoad: boolean;
  /** Сколько этого ресурса ввозится (лист — весь спрос; цикл — замыкающие потоки). */
  importPerDay: number;
  /** Входы производства. Общий расход НПЗ распределён по заказам пропорционально требуемой мощности. */
  inputs: ChainEdge[];
  warnings: ChainWarningCode[];
  /**
   * Производитель — тип шахты с записью в input.deposits, ресурс — его основной: разбивка по залежам.
   * built = Σ groups.count + extra.count; outPerBuilding — выпуск одной дополнительной шахты.
   */
  deposits?: NodeDeposits;
}

/** Дерево «кто кому поставляет»: доля спроса этой ветки, числа берутся из nodes. */
export interface ChainTreeNode {
  /** Ключ в ChainResult.nodes. */
  resource: string;
  /** Доля спроса этой ветки, т/день. */
  perDay: number;
  producerId: string | null;
  isImport: boolean;
  /** Лист-сырьё (excludeRaw). */
  isRaw: boolean;
  /** Лист «Уже есть». */
  isStock: boolean;
  /** Ветка замыкает цикл (ресурс есть выше по пути) — не раскрыта, импорт. */
  cycle: boolean;
  inputs: ChainTreeNode[];
}

export interface ChainBuildingTotals {
  count: number;
  /** Требуемый штат, включая специалистов. */
  workers: number;
  /** Из них с высшим образованием ($PROFESORS_NEEDED). */
  professors: number;
  /** Вода работникам, м³/день. */
  waterPerDay: number;
  /**
   * Техническая вода (вход water заводов), м³/день, от units (при exactLoad — по загрузке). Весь вход, в том числе
   * та часть, что при очистке идёт через станцию водоподготовки как drinking_water; у станции водоподготовки — 0 (её water — объём очистки).
   */
  techWaterPerDay: number;
  /** Сточные воды, м³/день (по гайду, не проверено в игре): вод работникам + техническая вода, см. core/water.ts. */
  sewagePerDay: number;
  /** Загрязненность сточных вод 0–1, средневзвешенная по объёму; null — нет сточных вод с известной загрязнённостью. */
  sewagePollution: number | null;
  processMW: number;
  maxMW: number;
  processMWhPerDay: number;
  maxMWhPerDay: number;
  accuracy: Accuracy;
}

/** Поток ресурса, т/день (м³/день для воды). */
export interface ResourcePerDay {
  resource: string;
  perDay: number;
}

/** Импорт с причиной; один ресурс может быть в списке несколько раз (разные причины). */
export interface ImportRow extends ResourcePerDay {
  reason: ImportReason;
  /** reason "dlc": нужный DLC. */
  dlc?: DlcId;
}

export interface ExistingRow {
  resource: string;
  /** Сколько есть (N; для "all" — столько, сколько нужно). */
  available: number;
  /** Сколько цепочка взяла из запаса. */
  used: number;
}

/** Итоги по одному id здания. */
export interface ChainBuildingRow extends ChainBuildingTotals {
  /** Загрузка: max по узлам здания D_r / (count × out_r), 0–1 (обычно узел один — совпадает с nodes[r].load). */
  load: number;
  /** Фактический выпуск всех ресурсов (с учётом загрузки при exactLoad), по порядку $PRODUCTION. */
  produced: ResourcePerDay[];
  /** Спрос на основной ресурс каждого узла, который покрывает это здание (обычно один). */
  demand: ResourcePerDay[];
  /** Одна загрузка и один переключатель для всех заказанных продуктов НПЗ. */
  jointRefinery?: true;
  /** Расходные ресурсы, не учтённые в цепочке (water.skipTreatmentConsumables, только станции водоподготовки); нет — не пропускалось. */
  skipped?: ResourcePerDay[];
  /**
   * Мусор всех зданий строки (SPEC, «Мусор»): производство — по той же загрузке, что техпроцесс (units: ⌈n⌉, при exactLoad — n),
   * у шахт — от фактического выпуска; работники — от требуемого штата. Нет модели в data — нет поля.
   */
  waste?: WasteAmounts;
}

/** Цель в результате (после слияния одинаковых ресурсов), для показа. */
export interface ChainResultTarget {
  resource: string;
  perDay: number;
  /** null — производителя нет или ресурс ввозится. */
  producerId: string | null;
  /** Выпуск ресурса одним зданием, т/день (0 для импорта). */
  outPerBuilding: number;
  /** Внутренняя цель line:* (трудодни линий от целей-техники): интерфейс её не показывает. */
  internal?: true;
  /** Цель «покрывает нужды цепочки» (см. ChainTarget.coversChain). */
  coversChain?: true;
  /** Внутренний спрос цепочки на этот ресурс за вычетом «Уже есть», т/день (у целей с coversChain; больше perDay — цепочке нужно больше цели). */
  chainNeed?: number;
}

/** Цель-техника в результате (ChainResult.vehicles): разбивка по моделям. */
export interface ChainVehicleRow {
  model: string;
  unitsPerDay: number;
  line: LineKind;
  /** Трудодни этой модели в сутки: шт/сут × трудодни на штуку. */
  workDaysPerDay: number;
  /** Линия, выбранная для вида (узел line:k); null — линии нет. */
  producerId: string | null;
  /** Материалы этой модели, т/сут: шт/сут × расход на штуку (сырые числа). */
  resources: Record<string, number>;
}

export interface ChainResult {
  /** План штата комплекса. totals.workers — требуемые люди основной цепочки. */
  staffing: Staffing;
  /** Объёмы служб, м³/сут. Станции и скважины уже входят в totals, остальные службы — только здесь. */
  waterServices?: {
    wells: number; treatment: number; sewage: number; waste: number;
    chainSewage: Sewage; buildingSewage: Sewage; directWorkers: number;
  };
  nodes: Record<string, ChainNode>;
  /** Цели в порядке ввода (одинаковые ресурсы слиты в первую по порядку). */
  targets: ChainResultTarget[];
  /** По дереву на цель, в порядке targets. */
  trees: ChainTreeNode[];
  buildings: Record<string, ChainBuildingRow>;
  totals: ChainBuildingTotals;
  imports: ImportRow[];
  /** «Уже есть»: сколько запаса есть и сколько использовано цепочкой (для "all" available = used). Запас сверх спроса — не излишек. */
  existing: ExistingRow[];
  /** Сырьё, исключённое из цепочки (excludeRaw): спрос на него, т/день. */
  rawInputs: ResourcePerDay[];
  surplus: { resource: string; perDay: number; valuePerDay?: number }[];
  warnings: ChainWarning[];
  /** Техника, с которой посчитаны выбранные производители (только здания с vehicles.miningSkill). */
  machines: Record<string, ChainMachines>;
  /** Очищенная вода; null — очистка выключена (или нет input.water). */
  drinkingWater: DrinkingWater | null;
  /** Очищенная вода цепочки: работникам + производству. Считается всегда, независимо от water.treat. */
  purifiedWater: PurifiedWater;
  /** Производители, выбранные автоматически (producerMode "minWorkers", кандидатов ≥ 2): ресурс → выбор. */
  autoProducers: Record<string, AutoPick>;
  /** Потребление станций водоподготовки, не учтённое в цепочке (water.skipTreatmentConsumables), т/день; пусто — всё учтено. */
  skippedConsumption: ResourcePerDay[];
  /** Мусор цепочки — сумма buildings[id].waste (только показ: не выход, не излишек); null — в data нет модели мусора. */
  waste: WasteAmounts | null;
  /**
   * Путь переработки мусора цепочки и нужды зданий переработки (core/wastePath.ts; только показ: в totals, спрос, излишки не входит — B2).
   * null — в data нет модели мусора или wasteInfra.
   */
  wastePath: WastePathResult | null;
  /**
   * Раздел «Коммуникации» и сводка «Что подключить»: N электростанций, очистных стоков, мусорная ЭС справочно (core/utilities.ts; только показ — в totals не входит;
   * химикаты очистных в спросе только при skipTreatmentConsumables === false). null — в data нет utilityInfra.
   */
  utilities: UtilitiesResult | null;
  /** Цели-техника по моделям (только если во входе есть vehicles). */
  vehicles?: ChainVehicleRow[];
}

/**
 * Очищенная вода (SPEC, «Очищенная вода»): вод работникам зданий цепочки (workers × 0.02, без $WATERSEWAGE_DISABLE
 * и без работников самих станций водоподготовки) + техническая вода зданий, которым мало качества скважин. м³/день.
 * Без input.water качество скважин неизвестно: производственная часть 0.
 */
export interface PurifiedWater {
  workersPerDay: number;
  productionPerDay: number;
  totalPerDay: number;
}

export const NO_PURIFIED_WATER: PurifiedWater = { workersPerDay: 0, productionPerDay: 0, totalPerDay: 0 };

export interface DrinkingWater {
  /** Вода работникам всей цепочки, кроме работников самих станций водоподготовки (пьют свою воду), м³/день. */
  workersPerDay: number;
  /** Техническая вода на доочистку (заводы с требованием выше качества скважин), м³/день. */
  technicalPerDay: number;
  /** Шагов итерации до стабильного числа станций водоподготовки. */
  iterations: number;
  /** Выбранная станция водоподготовки и её мощность при качестве скважин; null — станции нет (очищенная вода ввозится). */
  plant: TreatmentPlant | null;
}

export interface TreatmentPlant {
  buildingId: string;
  wellQuality: number;
  outQuality: number;
  /** ΔQ = outQuality − wellQuality. */
  deltaQ: number;
  /** Реальная мощность одной станции F = min(Fmax, Pmax / ΔQ), м³/день. */
  flowPerPlant: number;
  limitedBy: "flow" | "pollution";
}

export interface ChainMachines {
  vehicleId: string;
  count: number;
  /** Без работников: только машины. */
  noWorkers: boolean;
  /** Навык машины в первом занятом слоте. */
  skill: number;
  /** Модель в каждом слоте, "" — слот пуст. */
  slots: string[];
  /** Σ навыков по слотам. */
  skillTotal: number;
  /** Сколько машин нужно зданию ($WORKING_VEHICLES_NEEDED). */
  max: number;
}

// ---------------------------------------------------------------------------
// Производители
// ---------------------------------------------------------------------------

/**
 * Производит ли здание resource в цепочке: станция водоподготовки — только drinking_water (её $PRODUCTION water — объём очистки),
 * остальные — по $PRODUCTION.
 */
export function produces(b: Building, resource: string): boolean {
  if (isWaterTreatment(b)) return resource === DRINKING_WATER;
  return b.production.some((f) => f.resource === resource);
}

/**
 * Здания factory|mine|waterTreatment, которые производят resource (см. produces); по id.
 * Производственные линии (productionLine) — только для трудодней line:*: производителями обычных ресурсов они не бывают.
 */
export function producersOf(
  data: GameData,
  resource: string,
  opts: { includeObsolete?: boolean } = {},
): Building[] {
  const line = isLineResource(resource);
  return Object.values(data.buildings)
    .filter(
      (b) =>
        (line ? b.kind === "productionLine" : b.kind === "factory" || b.kind === "mine" || b.kind === "waterTreatment") &&
        (opts.includeObsolete || (!b.obsolete && !b.hidden)) &&
        produces(b, resource),
    )
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

// Один контекст на подготовленный каталог (включая линии техники). Между проходами
// меняются спрос и выбор зданий, поэтому сохраняем только исходные списки по ID.
interface CalculationContext {
  data: GameData;
  all: (resource: string) => readonly Building[];
  visible: (resource: string) => readonly Building[];
}

function calculationContext(data: GameData): CalculationContext {
  const lookup = (includeObsolete: boolean) => {
    const cache = new Map<string, readonly Building[]>();
    return (resource: string) => {
      let list = cache.get(resource);
      if (!list) {
        list = producersOf(data, resource, { includeObsolete });
        cache.set(resource, list);
      }
      return list;
    };
  };
  return { data, all: lookup(true), visible: lookup(false) };
}

/**
 * Поверхностный водозабор (TYPE_MINE_WATER_SURFACE, сейчас только vanilla:water_to_water) требует водоёма рядом:
 * ни выбор по умолчанию, ни автовыбор его не берут — только явный выбор пользователя (recipe).
 */
export const isSurfaceWater = (b: Pick<Building, "typeToken">): boolean => b.typeToken === "TYPE_MINE_WATER_SURFACE";

/**
 * Выбор по умолчанию. Здания переработки отходов (recycling) берутся, только если других видимых производителей нет.
 * Затем сначала берутся здания, где resource идёт первой строкой $PRODUCTION
 * (для остальных он побочный); если таких нет — все. Среди них: первое vanilla без obsolete → первое cwc без obsolete →
 * первое без obsolete → первое. Поверхностный водозабор (isSurfaceWater) не выбирается совсем: нет других — undefined.
 * hidden (дубли) исключаются так же, как obsolete.
 * outputOf — выпуск resource одним зданием при текущих настройках: здания с выпуском ≤ 0 пропускаются;
 * если выпуск ≤ 0 у всех — выбор как без outputOf (расчёт предупредит о нулевом выпуске или добыче).
 */
/**
 * Здание базовой игры: vanilla и cwc (добавленные здания с бесплатными обновлениями, не отдельное DLC).
 * Остальное (DLC Early Start, моды) — дополнения.
 */
export const isBaseGame = (b: Pick<Building, "source">): boolean => b.source.kind === "vanilla" || b.source.dlc === "cwc";

export function defaultProducer(
  producers: readonly Building[],
  resource: string,
  outputOf?: (b: Building) => number,
  auto: AutoOptions = {},
): Building | undefined {
  // Здания модов и гужевые — только по настройкам автовыбора, иначе только явным выбором (takenInAuto).
  const choosable = producers.filter((b) => !isSurfaceWater(b) && takenInAuto(b, auto));
  const working = outputOf ? choosable.filter((b) => outputOf(b) > 0) : [];
  const candidates0 = working.length > 0 ? working : choosable;
  const usable = (b: Building) => !b.obsolete && !b.hidden;
  // Переработка отходов — только если других видимых производителей нет.
  const notRecycling = candidates0.filter((b) => !b.recycling);
  const candidates = notRecycling.some(usable) ? notRecycling : candidates0;
  const primary = candidates.filter((b) => b.production[0]?.resource === resource);
  const pool = primary.length > 0 ? primary : candidates;
  return pool.find((b) => b.source.kind === "vanilla" && usable(b)) ?? pool.find((b) => isBaseGame(b) && usable(b)) ?? pool.find(usable) ?? pool[0];
}

/** Тип шахты (usesDepositQuality) с заданными группами, для которого resource — основной (первая строка $PRODUCTION). */
const isDepositType = (b: Building, resource: string, deposits?: Deposits): boolean =>
  usesDepositQuality(b) && hasDepositGroups(b.id, deposits) && b.production[0]?.resource === resource;

/** Все типы шахт с заданными залежами для resource (S-49: заданные шахты всех типов построены); по id. */
export function depositTypes(producers: readonly Building[], resource: string, deposits?: Deposits): Building[] {
  return deposits ? producers.filter((b) => isDepositType(b, resource, deposits)) : [];
}

/**
 * Производитель узла по залежам = тип дополнительных шахт (S-49, вариант (б)). Нет типов с группами — undefined.
 * Один тип с группами — он же (залежи заданы на конкретном типе — явный выбор: подходит и здание мода). Типов несколько:
 * defaultProducer среди всех производителей ресурса (outputOf, auto — как в расчёте), а не нашёлся шахтой — первый из типов с группами.
 * Применяется, только если recipe не выбирает для ресурса другое здание.
 */
export function depositProducer(producers: readonly Building[], resource: string, deposits?: Deposits, outputOf?: (b: Building) => number, auto?: AutoOptions): Building | undefined {
  const types = depositTypes(producers, resource, deposits);
  if (types.length <= 1) return types[0];
  const byDefault = defaultProducer(producers, resource, outputOf, auto);
  return byDefault && usesDepositQuality(byDefault) ? byDefault : defaultProducer(types, resource, undefined, { mods: true, horse: true });
}

// ---------------------------------------------------------------------------
// Расчёт
// ---------------------------------------------------------------------------

/** Погрешность float при округлении вверх: 2.0000000000000004 зданий → 2. */
const EPS = 1e-9;

// S-129. Только три штатных НПЗ. Многопродуктовые здания модов сохраняют прежнюю семантику.
const REFINERIES = new Set(["vanilla:oil_rafinery", "vanilla:oil_rafinery_v2", "dlc5:refinery"]);

/** Выходы одного НПЗ имеют одинаковые входы. К последнему выходу в топологическом
 * порядке собраны все заявки потребителей, а поставщики ещё не посчитаны. */
function refineryOrders(order: string[], nodes: Record<string, ChainNode>) {
  const groups = new Map<string, ChainNode[]>();
  for (const resource of order) {
    const node = nodes[resource]!;
    if (!node.producerId || !REFINERIES.has(node.producerId)) continue;
    const group = groups.get(node.producerId);
    if (group) group.push(node);
    else groups.set(node.producerId, [node]);
  }
  return groups;
}

function emptyTotals(): ChainBuildingTotals {
  return { count: 0, workers: 0, professors: 0, waterPerDay: 0, techWaterPerDay: 0, sewagePerDay: 0, sewagePollution: null, processMW: 0, maxMW: 0, processMWhPerDay: 0, maxMWhPerDay: 0, accuracy: "exact" };
}

export function emptyChainResult(): ChainResult {
  return { staffing: emptyStaffing(), nodes: {}, targets: [], trees: [], buildings: {}, totals: emptyTotals(), imports: [], existing: [], rawInputs: [], surplus: [], warnings: [], machines: {}, drinkingWater: null, purifiedWater: NO_PURIFIED_WATER, autoProducers: {}, skippedConsumption: [], waste: null, wastePath: null, utilities: null };
}

interface Expanded {
  producer: Building | null;
  restSkill?: number;
  outputs: Map<string, number>;
  inputs: Map<string, number>;
  /** Техническая вода на одно здание (до перевода на drinking_water) — для сточных вод. */
  techWater: number;
  /** Входы, не учтённые в цепочке (расходники станции водоподготовки при skipTreatmentConsumables), на одно здание. */
  skipped: Map<string, number>;
  /**
   * Производитель — тип шахты с записью в deposits, ресурс узла — его основной: заданные залежи с выходами одной шахты.
   * outputs/inputs выше — у одной дополнительной шахты (богатство restQuality).
   */
  deposit?: { groups: { buildingId: string; count: number; quality: number; machine?: DepositMachine; skill: number; noWorkers: boolean; outputs: Map<string, number> }[]; restQuality: number; restMachine?: DepositMachine };
}

/**
 * Расчёт цепочки. С input.water.treat вод работникам всех зданий цепочки — дополнительный спрос на drinking_water;
 * станции водоподготовки и их сырьё сами требуют вод работникам, поэтому спрос пересчитывается, пока он не перестанет
 * меняться (не больше WATER_MAX_ITERATIONS шагов, иначе предупреждение waterNotConverged).
 */
export function calculateChain(data: GameData, input: ChainInput): ChainResult {
  const demands = usableDemands(input.vehicles);
  const prepared = withVehicles(data, input, demands);
  const r = calculateMerged(prepared.data, prepared.input);
  addServiceStaff(r.staffing, prepared.data, r.wastePath, r.utilities);
  if (demands.length > 0) {
    for (const t of r.targets) if (isLineResource(t.resource)) t.internal = true;
    // Модель выключенного DLC остаётся целью и считается; предупреждение — как у здания (явный выбор, Q2).
    for (const d of demands) {
      if (d.dlc === undefined || dlcEnabled(d.dlc, input.dlcs)) continue;
      r.warnings.push({ code: "dlcRequired", resource: lineResourceId(d.line), model: d.model, dlc: d.dlc, message: `Vehicle ${d.model} needs DLC ${d.dlc}, which is turned off` });
    }
    r.vehicles = demands.map((d) => {
      const resources: Record<string, number> = {};
      for (const [res, x] of Object.entries(d.resources)) resources[res] = d.unitsPerDay * x;
      return { model: d.model, unitsPerDay: d.unitsPerDay, line: d.line, workDaysPerDay: d.unitsPerDay * d.workDays, producerId: r.nodes[`line:${d.line}`]?.producerId ?? null, resources };
    });
  }
  return r;
}

/**
 * Цели-техника → вход обычного расчёта: line:* из целей, «Импорта», «Уже есть» и «Без излишков» пользователя убираются
 * (трудодни — не ресурс игрока), трудодни D_k добавляются внутренними целями после целей-ресурсов, данные — копия с расходом линий
 * (withLineFlows). Ни техники, ни line:* во входе — data и input как есть (результат прежний).
 */
function withVehicles(data: GameData, input: ChainInput, demands: VehicleDemand[]): { data: GameData; input: ChainInput } {
  const keys = (o?: Record<string, unknown>) => Object.keys(o ?? {});
  const touchesLines =
    input.targets.some((t) => isLineResource(t.resource)) ||
    input.imports.some(isLineResource) ||
    keys(input.existing).some(isLineResource) ||
    keys(input.exactLoadOverrides).some(isLineResource);
  if (demands.length === 0 && !touchesLines) return { data, input };
  const drop = <T>(o: Record<string, T> | undefined) => (o ? Object.fromEntries(Object.entries(o).filter(([r]) => !isLineResource(r))) : o);
  return {
    data: withLineFlows(data, demands),
    input: {
      ...input,
      targets: [...input.targets.filter((t) => !isLineResource(t.resource)), ...lineTargets(demands)],
      imports: input.imports.filter((r) => !isLineResource(r)),
      existing: drop(input.existing),
      exactLoadOverrides: drop(input.exactLoadOverrides),
    },
  };
}

function calculateMerged(data: GameData, input: ChainInput): ChainResult {
  const ctx = calculationContext(data);
  const targets = mergeTargets(input.targets);
  if (targets.length === 0) return emptyChainResult();
  input = { ...input, targets, deposits: normalizeDeposits(data, input.deposits) };
  if (input.water?.skipTreatmentConsumables !== false) {
    const r = calculateWater(ctx, input);
    // Явное «не учитывать»: химикаты завода опасных и очистных стоков показаны, но в спрос не входят (значок «!» у кнопки).
    if (input.water?.skipTreatmentConsumables === true && r.wastePath) r.wastePath.processing.consumablesSkipped = true;
    if (input.water?.skipTreatmentConsumables === true && r.utilities?.sewage) r.utilities.sewage.chemicalsSkipped = true;
    return r;
  }

  // Химикаты завода опасных и очистных стоков — в спрос: итерация, пока спрос на химикаты не перестанет меняться
  // (химзавод сам даёт опасный мусор и стоки).
  let chemicals = 0;
  for (let i = 1; ; i++) {
    const r = calculateWater(ctx, chemicals > 0 ? { ...input, extraDemand: { [CHEMICALS]: chemicals } } : input);
    const proc = r.wastePath?.processing;
    const next = (proc?.consumables.find((c) => c.resource === CHEMICALS)?.perDay ?? 0) + (r.utilities?.sewage?.chemicalsPerDay ?? 0);
    const stable = Math.abs(next - chemicals) < EPS;
    if (stable || i >= CHEMICALS_MAX_ITERATIONS) {
      if (proc) proc.consumablesInDemand = true;
      if (r.utilities?.sewage) r.utilities.sewage.chemicalsInDemand = true;
      if (!stable) {
        r.warnings.push({
          code: "chemicalsNotConverged",
          resource: CHEMICALS,
          message: `Chemicals demand of the hazardous waste plant and sewage treatment did not settle in ${CHEMICALS_MAX_ITERATIONS} steps (${chemicals} → ${next} t/day)`,
        });
        r.nodes[CHEMICALS]?.warnings.push("chemicalsNotConverged");
      }
      return r;
    }
    chemicals = next;
  }
}

/** На каждом проходе заново подбираем здания. Внешний цикл химикатов использует уже уточнённые стоки. */
function calculateWater(ctx: CalculationContext, input: ChainInput): ChainResult {
  const { data } = ctx;
  const water = input.water;
  const outQuality = water?.treat ? treatmentOutQuality(selectTreatmentPlant(ctx.all(DRINKING_WATER), input)) : 0;
  const direct = !!water?.treat && water.quality >= outQuality - EPS;
  const options = direct ? { ...input, water: { ...water, treat: false } } : input;
  let workersWater = 0;
  let sewageStaffWater = 0;
  for (let i = 1; ; i++) {
    const r = solveAuto(ctx, options, workersWater);
    const service = r.waterServices!;
    service.directWorkers = direct ? workersWater : 0;
    service.waste = (r.wastePath?.processing.workers ?? 0) * WATER_PER_WORKER_DAY;
    // Очистным тоже нужны люди. Начинаем с нуля, чтобы не создавать лишнюю станцию на границе мощности.
    const extra = service.waste + sewageStaffWater;
    const flow = addSewage(service.buildingSewage, {
      perDay: extra, knownPerDay: extra, pollutant: extra * WORKERS_SEWAGE_POLLUTION,
    });
    r.utilities = utilities(data, {
      powerMWhPerDay: r.totals.maxMWhPerDay + (r.wastePath?.processing.maxMWhPerDay ?? 0),
      sewagePerDay: flow.perDay, sewagePollution: sewagePollution(flow),
      incinerator: r.wastePath?.incinerator ?? null,
    }, input.utilities);
    const needs = r.utilities?.sewage?.needs;
    service.sewage = needs ? (needs.workers + needs.professors) * WATER_PER_WORKER_DAY : 0;
    // S-37. Водоподготовка снабжает собственных работников без дополнительного забора.
    const added = service.waste + service.sewage;
    const next = water?.treat ? r.purifiedWater.workersPerDay + added : 0;
    const stable = Math.abs(next - workersWater) < EPS && Math.abs(service.sewage - sewageStaffWater) < EPS;
    if (stable || i >= WATER_MAX_ITERATIONS) {
      if (r.drinkingWater) {
        r.drinkingWater.iterations = i;
        r.purifiedWater.workersPerDay += added;
        r.purifiedWater.totalPerDay += added;
      }
      if (direct) r.warnings.push({
        code: "treatmentNotNeeded", resource: DRINKING_WATER, wellQuality: water.quality, outQuality,
        message: `Wells give water quality ${water.quality}, not below treated water ${outQuality}; no treatment plants needed`,
      });
      if (!stable) {
        const resource = direct ? TECH_WATER : DRINKING_WATER;
        r.warnings.push({ code: "waterNotConverged", resource,
          message: `Water and sewage demand did not settle in ${WATER_MAX_ITERATIONS} steps` });
        r.nodes[resource]?.warnings.push("waterNotConverged");
      }
      return r;
    }
    workersWater = next;
    sewageStaffWater = service.sewage;
  }
}

/** Цели с perDay > 0; одинаковые ресурсы складываются (место — первой по порядку). */
export function mergeTargets(targets: readonly ChainTarget[]): ChainTarget[] {
  const out: ChainTarget[] = [];
  for (const t of targets) {
    if (!(t.perDay > 0)) continue;
    const same = out.find((o) => o.resource === t.resource);
    if (same) {
      same.perDay += t.perDay;
      if (t.coversChain) same.coversChain = true;
    } else out.push({ resource: t.resource, perDay: t.perDay, ...(t.coversChain ? { coversChain: true } : {}) });
  }
  return out;
}

/** Станция водоподготовки, которую выберет расчёт: recipe[drinking_water] или по умолчанию. */
export function treatmentPlant(data: GameData, input: ChainInput): Building | undefined {
  return selectTreatmentPlant(producersOf(data, DRINKING_WATER, { includeObsolete: true }), input);
}

function selectTreatmentPlant(all: readonly Building[], input: ChainInput): Building | undefined {
  const wanted = input.recipe[DRINKING_WATER];
  return (wanted !== undefined ? all.find((b) => b.id === wanted) : undefined) ?? defaultProducer(all, DRINKING_WATER, undefined, autoOf(input));
}

// ---------------------------------------------------------------------------
// Автовыбор производителя ("minWorkers")
// ---------------------------------------------------------------------------

/**
 * Окно допуска критерия «люди» в автовыборе (SPEC, «Автовыбор производителя»): кандидаты с P ≤ minP × (1 + ε) считаются равными.
 * Именованная константа, не настройка (решение автора 2026-12-07).
 */
export const AUTO_PEOPLE_TOLERANCE = 0.05;

/** Здание под правилом шахт: залежь, а не завод — kind = mine, кроме водозаборов (usesDepositQuality). */
export const isDepositMine = (b: Pick<Building, "kind" | "typeToken">): boolean => usesDepositQuality(b);

/**
 * Кандидаты автовыбора для спроса demand: producersOf без obsolete, hidden, recycling и поверхностного водозабора, с выпуском > 0 (outputOf).
 * Для каждого: buildings = ⌈D / out⌉, workers = buildings × людей (работники + профессора; карьер без работников — 0), machines = buildings × машин.
 * Порядок (SPEC, «Автовыбор производителя»):
 *  1. Шахты-залежи (isDepositMine, не водозаборы): первым — defaultProducer среди них (залежи ограничены, берётся лучшая базовая шахта).
 *  2. Остальные: окно допуска — кандидаты с P ≤ minP × (1 + AUTO_PEOPLE_TOLERANCE) равны; внутри окна меньше машин → меньше зданий →
 *     базовая игра → id; вне окна — по P, затем тот же порядок. minP — по кандидатам без шахты-залежи, взятой в п. 1.
 * Выбор локальный: входы кандидатов не сравниваются.
 */
export function rankCandidates(
  data: GameData,
  resource: string,
  demand: number,
  outputOf: (b: Building) => number,
  machines?: Record<string, MachineChoice>,
  auto: AutoOptions = {},
): AutoCandidate[] {
  return rankWithRule(data, resource, demand, outputOf, machines, auto).candidates;
}

function slotCount(base: { count: number } | null | undefined, choice?: DepositMachine) {
  return Array.isArray(choice) ? choice.filter(Boolean).length : base?.count ?? 0;
}

function rankWithRule(
  data: GameData,
  resource: string,
  demand: number,
  outputOf: (b: Building) => number,
  machines: Record<string, MachineChoice> | undefined,
  auto: AutoOptions,
  visible: readonly Building[] = producersOf(data, resource),
  deposits?: Deposits,
): { candidates: AutoCandidate[]; rule: AutoPick["rule"] } {
  const out: (AutoCandidate & { vanilla: boolean; b: Building })[] = [];
  for (const b of visible) {
    if (b.recycling || isSurfaceWater(b) || !takenInAuto(b, auto)) continue;
    const perBuilding = outputOf(b);
    if (!(perBuilding > 0)) continue;
    const m = resolveMachines(data, b.id, machines?.[b.id]);
    const buildings = Math.max(1, Math.ceil(demand / perBuilding - EPS));
    const noStaff = deposits?.[b.id]?.restNoWorkers ?? m?.noWorkers ?? false;
    out.push({
      buildingId: b.id,
      buildings,
      workers: buildings * (noStaff ? 0 : staff(b)),
      professors: buildings * (noStaff ? 0 : professorsOf(b)),
      machines: buildings * slotCount(m, groupMachine(data, b.id, m, deposits?.[b.id]?.restMachine).machine),
      vanilla: isBaseGame(b),
      b,
    });
  }
  // Шахты-залежи: фиксированное умолчание — первым.
  const mines = out.filter((c) => isDepositMine(c.b));
  const fixedPick = mines.length > 0 ? defaultProducer(mines.map((c) => c.b), resource, outputOf, auto) : undefined;
  const rest = out.filter((c) => c.b !== fixedPick);
  const minP = Math.min(...rest.map((c) => c.workers));
  const limit = minP * (1 + AUTO_PEOPLE_TOLERANCE) + EPS;
  // Внутри окна людей считаем равными (ключ 0), вне окна — по P.
  const key = (c: { workers: number }) => (c.workers <= limit ? 0 : c.workers);
  rest.sort(
    (x, y) =>
      key(x) - key(y) ||
      x.machines - y.machines ||
      x.buildings - y.buildings ||
      Number(y.vanilla) - Number(x.vanilla) ||
      (x.buildingId < y.buildingId ? -1 : x.buildingId > y.buildingId ? 1 : 0),
  );
  const ordered = [...out.filter((c) => c.b === fixedPick), ...rest];
  return { candidates: ordered.map(({ vanilla: _v, b: _b, ...c }) => c), rule: fixedPick ? "mine" : "people" };
}

/**
 * Проход с автовыбором. "fixed" — один проход. "minWorkers": проход → в топологическом порядке (потребители раньше
 * поставщиков) первый ещё не решённый ресурс без recipe получает лучшего кандидата при своём текущем спросе;
 * если выбор отличается от посчитанного — новый проход с этим выбором. Решённый ресурс больше не пересматривается,
 * поэтому проходов не больше, чем ресурсов в цепочке. Импорт, сырьё (excludeRaw) и ресурсы без спроса не выбираются.
 */
function solveAuto(ctx: CalculationContext, input: ChainInput, workersWater: number): ChainResult {
  const { data } = ctx;
  if (input.producerMode !== "minWorkers") return solveStocked(ctx, input, workersWater).result;
  const picks: Record<string, string> = {};
  const auto: Record<string, AutoPick> = {};
  const decided = new Set<string>();
  const importSet = new Set(input.imports);
  const outOpts = { year: input.year, quality: input.quality, machines: input.machines, wellQuality: input.water?.quality, deposits: input.deposits };
  // Тип шахты с заданными залежами — производитель своего ресурса: автовыбор его не заменяет.
  const byDeposits = (resource: string) => depositTypes(ctx.all(resource), resource, input.deposits).length > 0;
  for (;;) {
    const { result, order } = solveStocked(ctx, { ...input, recipe: { ...input.recipe, ...picks } }, workersWater);
    let again = false;
    for (const resource of order) {
      if (decided.has(resource) || input.recipe[resource] !== undefined || importSet.has(resource) || byDeposits(resource)) continue;
      decided.add(resource);
      const node = result.nodes[resource]!;
      // Выбор — по тому, что строится: спрос за вычетом «Уже есть» (запас покрывает всё — выбирать нечего).
      const net = node.demand - node.existing;
      if (node.isRaw || node.isStock || !(net > 0)) continue;
      const { candidates: ranked, rule } = rankWithRule(data, resource, net, (b) => buildingOutput(data, b, resource, outOpts), input.machines, autoOf(input), ctx.visible(resource), input.deposits);
      const best = ranked[0];
      if (!best) continue;
      if (ranked.length >= 2) auto[resource] = { demand: net, candidates: ranked, rule };
      if (best.buildingId !== node.producerId) {
        picks[resource] = best.buildingId;
        again = true;
        break;
      }
    }
    if (again) continue;
    // Ветки, которые исчезли после смены производителя выше, из autoProducers убираются.
    result.autoProducers = Object.fromEntries(
      Object.entries(auto).filter(([r, p]) => result.nodes[r]?.producerId === p.candidates[0]!.buildingId),
    );
    return result;
  }
}

/** Запас ресурса из ChainInput.existing: "all" → Infinity, число > 0 → оно, остальное (≤ 0, NaN, не число) → 0 (записи нет). */
function stockOf(existing: ChainInput["existing"], resource: string): number {
  const v = existing?.[resource];
  if (v === "all") return Infinity;
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;
}

/**
 * Проход с «Уже есть»: ресурсы с "all" (не цели) — листья-запас с самого начала (их ветка не раскрывается, шахты и входы под ними
 * не строятся). Ресурс, у которого запас N покрыл весь спрос, тоже становится листом, и проход повторяется: иначе ветка под ним
 * осталась бы в графе без спроса (лишние предупреждения). Спрос при этом только убывает, поэтому множество листьев растёт и
 * цикл конечен (не больше числа ресурсов).
 * stock в solve — ресурсы, целиком покрытые «Уже есть» (не раскрываются).
 */
function solveStocked(ctx: CalculationContext, input: ChainInput, workersWater: number): { result: ChainResult; order: string[] } {
  const stock = new Set<string>();
  if (!input.existing) return solve(ctx, input, workersWater, stock);
  const targetSet = new Set(input.targets.map((t) => t.resource));
  for (const r of Object.keys(input.existing)) if (input.existing[r] === "all" && !targetSet.has(r)) stock.add(r);
  for (;;) {
    const out = solve(ctx, input, workersWater, stock);
    let grown = false;
    for (const n of Object.values(out.result.nodes)) {
      if (n.isStock || n.isImport || stock.has(n.resource) || !(n.existing > 0)) continue;
      // Заданные залежи остаются построенными даже при полном покрытии запасом.
      if (n.deposits && n.deposits.groups.length > 0) continue;
      if (n.demand - n.existing <= EPS) {
        stock.add(n.resource);
        grown = true;
      }
    }
    if (!grown) return out;
  }
}

/** Один проход (цели уже слиты): цели + workersWater м³/день drinking_water на вод работникам (только при water.treat). */
function solve(ctx: CalculationContext, input: ChainInput, workersWater: number, stock: ReadonlySet<string>): { result: ChainResult; order: string[] } {
  const { data } = ctx;
  const treat = input.water?.treat === true;
  const wellQuality = input.water?.quality;
  const skipConsumables = input.water?.skipTreatmentConsumables === true;

  const flowOpts = { year: input.year, quality: input.quality, wellQuality };
  const deposits = input.deposits;
  const outOpts = { ...flowOpts, machines: input.machines, deposits };
  const machines: Record<string, ChainMachines> = {};
  const importSet = new Set(input.imports);
  const warnings: ChainWarning[] = [];
  const nodes: Record<string, ChainNode> = {};
  const expanded = new Map<string, Expanded>();
  /** Входы, замыкающие цикл: "потребитель\0вход". */
  const backEdges = new Set<string>();
  const postorder: string[] = [];
  /** Здания, о качестве воды которых уже предупредили. */
  const qualityWarned = new Set<string>();
  /** Здания выключенных DLC, о которых уже предупредили (dlcRequired). */
  const dlcWarned = new Set<string>();
  let technicalTreated = 0;

  const warn = (node: ChainNode, code: ChainWarningCode, message: string) => {
    node.warnings.push(code);
    warnings.push({ code, resource: node.resource, message });
  };

  // a) Граф «ресурс → производитель → входы»: DFS от каждой цели, серые = текущий путь от корня.
  const onPath = new Set<string>();
  const targetSet = new Set(input.targets.map((t) => t.resource));
  const visit = (resource: string) => {
    const node: ChainNode = {
      resource,
      demand: 0,
      producerId: null,
      outPerBuilding: 0,
      n: 0,
      built: 0,
      isImport: true,
      isRaw: false,
      isStock: false,
      existing: 0,
      importReason: importSet.has(resource) ? "user" : "noProducer",
      load: 0,
      // Трудодни линий — всегда по загрузке: переключатели «Без излишков» на них не действуют.
      exactLoad: isLineResource(resource) || (input.exactLoadOverrides?.[resource] ?? input.exactLoad === true),
      importPerDay: 0,
      inputs: [],
      warnings: [],
    };
    nodes[resource] = node;
    let exp: Expanded = { producer: null, outputs: new Map(), inputs: new Map(), techWater: 0, skipped: new Map() };

    if (!importSet.has(resource)) {
      const all = ctx.all(resource);
      const wanted = input.recipe[resource];
      let producer = wanted !== undefined ? all.find((b) => b.id === wanted) : undefined;
      if (wanted !== undefined && !producer && all.length > 0) {
        warn(node, "unknownRecipe", `Building ${wanted} does not produce ${resource}; using default`);
      }
      // Явный выбор (recipe) — только этот тип: залежи других типов не используются (S-49).
      const explicit = producer !== undefined;
      const outputOf = (b: Building) => buildingOutput(data, b, resource, outOpts);
      producer ??= depositProducer(all, resource, deposits, outputOf, autoOf(input));
      producer ??= defaultProducer(all, resource, outputOf, autoOf(input));
      if (!producer && all.length > 0) {
        // Производителя нет только из-за выключенного DLC: причина импорта «нужен DLC …», а не «нет в игре».
        const would = defaultProducer(all, resource, undefined, { ...autoOf(input), dlcs: undefined });
        const dlc = would ? buildingDlc(would) : undefined;
        if (dlc !== undefined && !dlcEnabled(dlc, input.dlcs)) {
          node.importReason = "dlc";
          node.importDlc = dlc;
        }
      }

      // Типы шахт с заданными залежами (S-49): при явном выборе — только он; иначе все типы ресурса, производитель узла (тип дополнительных) первым.
      const groupTypes: Building[] = !producer
        ? []
        : explicit
          ? isDepositType(producer, resource, deposits) ? [producer] : []
          : depositTypes(all, resource, deposits).sort((x, y) => Number(y === producer) - Number(x === producer));
      // Тип с заданными залежами строится всегда: запас его не отменяет.
      const hasGroups = groupTypes.length > 0;

      if (stock.has(resource) && !hasGroups) {
        // «Уже есть» покрывает весь спрос: лист, не строится и не раскрывается.
        node.isImport = false;
        node.isStock = true;
      } else if (producer && input.excludeRaw && producer.kind === "mine" && !targetSet.has(resource)) {
        // Сырьё исключено: не строится и не раскрывается; спрос — в rawInputs.
        node.isImport = false;
        node.isRaw = true;
      } else if (producer) {
        // Одно здание может производить несколько ресурсов цепочки: технику и предупреждения пишем один раз.
        const machinesOf = (b: Building) => {
          const m = resolveMachines(data, b.id, input.machines?.[b.id]);
          if (m && !machines[b.id]) {
            machines[b.id] = { vehicleId: m.vehicleId, count: m.count, noWorkers: m.noWorkers, skill: m.skill, slots: m.slots, skillTotal: m.skillTotal, max: m.max };
            for (const code of m.warnings) {
              const text =
                code === "unknownVehicle"
                  ? `Vehicle ${input.machines?.[b.id]?.vehicleId} is unknown for ${b.id}; using default`
                  : `Default vehicle ${data.defaultVehicle ?? "(none)"} not found; using ${m.vehicleId}`;
              warn(node, code, text);
            }
          }
          return m;
        };
        const m = machinesOf(producer);
        const noWorkers = deposits?.[producer.id]?.restNoWorkers ?? m?.noWorkers ?? false;
        // Техника по группам (S-51): своя машина группы и «остальных»; нет — из Настроек. Предупреждение об неизвестной — один раз на тип и машину.
        const depOf = deposits?.[producer.id];
        const unknownMachines = new Map<string, [string, string]>();
        const skillOfMachine = (b: Building, mb: ReturnType<typeof resolveMachines>, id?: DepositMachine) => {
          const gm = groupMachine(data, b.id, mb, id);
          if (gm.unknown !== undefined) unknownMachines.set(`${b.id}\0${gm.unknown}`, [b.id, gm.unknown]);
          return gm;
        };
        // Одна шахта «остальных» — с богатством rest (нет rest или не шахта — общее quality).
        const q = restQuality(producer, input.quality, deposits);
        const restM = skillOfMachine(producer, m, depOf?.restMachine);
        const flows = buildingFlows(producer, { ...flowOpts, machineSkill: restM.skillTotal, noWorkers, quality: q });
        const out = flows.outputs.get(resource) ?? 0;
        // Залежи: у типа с записью в deposits (или любого типа с группами) и только для основного ресурса типа.
        const deposit =
          usesDepositQuality(producer) && producer.production[0]?.resource === resource && (depOf || groupTypes.length > 0)
            ? {
                restQuality: q,
                ...(restM.machine !== undefined ? { restMachine: restM.machine } : {}),
                groups: groupTypes.flatMap((t) => {
                  const mt = t === producer ? m : machinesOf(t);
                  return (deposits?.[t.id]?.groups ?? []).map((g) => {
                    const gm = skillOfMachine(t, mt, g.machine);
                    return {
                      buildingId: t.id,
                      count: g.count,
                      quality: g.quality,
                      ...(gm.machine !== undefined ? { machine: gm.machine } : {}),
                      skill: gm.skillTotal,
                      noWorkers: g.noWorkers ?? mt?.noWorkers ?? false,
                      outputs: buildingFlows(t, { ...flowOpts, machineSkill: gm.skillTotal, noWorkers: g.noWorkers ?? mt?.noWorkers ?? false, quality: g.quality }).outputs,
                    };
                  });
                }),
              }
            : undefined;
        for (const [bid, mid] of unknownMachines.values()) warn(node, "unknownDepositVehicle", `Vehicle ${mid} is unknown for ${bid}; settings machines are used`);
        const supply = deposit ? deposit.groups.reduce((s, g) => s + g.count * (g.outputs.get(resource) ?? 0), 0) : 0;
        if (out > 0 || supply > 0) {
          // Техническая вода: у станции водоподготовки это вход на очистку, не потребление.
          const techWater = isWaterTreatment(producer) ? 0 : (flows.inputs.get(TECH_WATER) ?? 0);
          if (techWater > 0 && wellQuality !== undefined && needsTreatedWater(producer, wellQuality)) {
            if (treat) {
              // Воде скважин не хватает качества: весь вход воды завода идёт через станцию водоподготовки.
              flows.inputs.delete(TECH_WATER);
              flows.inputs.set(DRINKING_WATER, (flows.inputs.get(DRINKING_WATER) ?? 0) + techWater);
            } else if (!qualityWarned.has(producer.id)) {
              qualityWarned.add(producer.id);
              const required = producer.water!.requiredQuality!;
              node.warnings.push("lowWaterQuality");
              warnings.push({
                code: "lowWaterQuality",
                resource: TECH_WATER,
                buildingId: producer.id,
                requiredQuality: required,
                wellQuality,
                message: `${producer.id} requires water quality ${required}, wells give ${wellQuality}`,
              });
            }
          }
          // Расходники станции водоподготовки (всё, кроме воды на очистку) при skipTreatmentConsumables — не в спрос, а отдельно.
          const skipped = new Map<string, number>();
          if (skipConsumables && isWaterTreatment(producer)) {
            for (const [c, v] of flows.inputs) if (c !== TECH_WATER && v > 0) skipped.set(c, v);
            for (const c of skipped.keys()) flows.inputs.delete(c);
          }
          exp = { producer, restSkill: restM.skillTotal, ...flows, techWater, skipped, ...(deposit ? { deposit } : {}) };
          // Явный выбор (recipe, залежи) на здание выключенного DLC: считается как задано, плюс предупреждение. Автовыбор таких зданий не берёт.
          for (const b of new Set([producer, ...groupTypes])) {
            const dlc = buildingDlc(b);
            if (dlc === undefined || dlcEnabled(dlc, input.dlcs) || dlcWarned.has(b.id)) continue;
            dlcWarned.add(b.id);
            node.warnings.push("dlcRequired");
            warnings.push({ code: "dlcRequired", resource, buildingId: b.id, dlc, message: `${b.id} needs DLC ${dlc}, which is turned off` });
          }
          node.producerId = producer.id;
          node.outPerBuilding = out;
          node.isImport = false;
        } else {
          node.importReason = usesDepositQuality(producer) && q === 0 ? "zeroExtraction" : "zeroOutput";
        }
      }
    }
    expanded.set(resource, exp);

    if (exp.producer) {
      onPath.add(resource);
      for (const c of exp.inputs.keys()) {
        if (onPath.has(c)) {
          backEdges.add(`${resource}\0${c}`);
          warn(nodes[c]!, "cycle", `${c} is consumed further down its own chain (via ${resource}); that part is imported`);
        } else if (!nodes[c]) {
          visit(c);
        }
      }
      onPath.delete(resource);
    }
    postorder.push(resource);
  };
  for (const t of input.targets) if (!nodes[t.resource]) visit(t.resource);
  const staffResource = treat ? DRINKING_WATER : TECH_WATER;
  if (workersWater > 0 && !nodes[staffResource]) visit(staffResource);
  for (const r of Object.keys(input.extraDemand ?? {})) if (!nodes[r]) visit(r);

  // b) Топологический порядок: потребители раньше поставщиков.
  const order = postorder.reverse();
  const refineries = refineryOrders(order, nodes);

  // S-88: у двух целей с «Покрывает нужды цепочки» внутренний спрос взаимозависим (каждая лежит в ветке другой): цикл разрывается
  // обходом по порядку целей, и порядок влияет на результат — предупреждение.
  const covering = input.targets.filter((t) => t.coversChain === true).map((t) => t.resource);
  if (covering.length > 1) {
    const reach = (from: string): Set<string> => {
      const seen = new Set<string>();
      const stack = [from];
      while (stack.length > 0) {
        const r = stack.pop()!;
        for (const c of expanded.get(r)?.inputs.keys() ?? []) if (!seen.has(c)) { seen.add(c); stack.push(c); }
      }
      return seen;
    };
    const closure = new Map(covering.map((r) => [r, reach(r)]));
    for (let i = 0; i < covering.length; i++) {
      for (let j = i + 1; j < covering.length; j++) {
        const a = covering[i]!;
        const b = covering[j]!;
        if (closure.get(a)!.has(b) && closure.get(b)!.has(a)) {
          nodes[a]!.warnings.push("coversCycle");
          warnings.push({ code: "coversCycle", resource: a, other: b, message: `Targets ${a} and ${b} both cover the chain's needs and need each other; the result depends on the target order` });
        }
      }
    }
  }
  /** Импорт по ресурсу и причине: "ресурс\0причина". */
  const importTotals = new Map<string, ImportRow>();
  const addImport = (node: ChainNode, reason: ImportReason, perDay: number, dlc?: DlcId) => {
    node.importPerDay += perDay;
    const key = `${node.resource}\0${reason}`;
    const cur = importTotals.get(key);
    if (cur) cur.perDay += perDay;
    else importTotals.set(key, { resource: node.resource, reason, perDay, ...(dlc ? { dlc } : {}) });
  };
  /** Спрос целей по ресурсу: цель строится целиком, «Уже есть» покрывает только внутренний спрос. */
  const targetDemand = new Map<string, number>(input.targets.map((t) => [t.resource, t.perDay]));
  /** Цели «покрывает нужды цепочки»: спрос узла — max(цель, внутренний), цель к узлу не прибавляется. */
  const coverSet = new Set(input.targets.filter((t) => t.coversChain === true).map((t) => t.resource));
  /** Внутренний спрос узла до вычета «Уже есть» и та его часть, что остаётся на производство (за вычетом have): для дерева и ChainResult.targets. */
  const internalDemand = new Map<string, number>();
  const internalNet = new Map<string, number>();
  const rawTotals = new Map<string, number>();
  const surplusTotals = new Map<string, number>();
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  const minePeople = new Map<string, number>();
  const mineProfessors = new Map<string, number>();
  const buildingCounts = new Map<string, number>();
  /** Техническая вода по id здания, м³/день (от units) — для сточных вод. */
  const techWaterTotals = new Map<string, number>();
  /** Загрузка техпроцесса в «зданиях на полной мощности» (units): ⌈n⌉, при exactLoad и у станции водоподготовки — n = D / out. */
  const processUnits = new Map<string, number>();
  const staffing = emptyStaffing();
  /** Фактический выпуск по id здания: ресурс → т/день. */
  const producedTotals = new Map<string, Map<string, number>>();
  /** Узлы, которые покрывает здание: спрос и загрузка — для buildings[id].demand и load. */
  const nodesOf = new Map<string, ChainNode[]>();
  /** Не учтённые расходники по id здания: ресурс → т/день (от units). */
  const skippedTotals = new Map<string, Map<string, number>>();
  const skippedAll = new Map<string, number>();

  // Спрос целей добавляется к узлу (цель может быть и входом другой цели — один узел, одно округление).
  for (const t of input.targets) if (!coverSet.has(t.resource)) nodes[t.resource]!.demand += t.perDay;
  if (workersWater > 0) nodes[staffResource]!.demand += workersWater;
  for (const [r, v] of Object.entries(input.extraDemand ?? {})) if (v > 0) nodes[r]!.demand += v;

  for (const resource of order) {
    const node = nodes[resource]!;
    const exp = expanded.get(resource)!;

    // «Уже есть»: have = min(внутренний спрос, N), net = спрос − have — от него строится всё остальное. Цель строится целиком:
    // запас покрывает только спрос других узлов. Импорт пользователя сильнее запаса.
    const covers = coverSet.has(resource);
    const target = targetDemand.get(resource) ?? 0;
    const internal = node.demand - (covers ? 0 : target);
    const have = node.isStock ? node.demand : importSet.has(resource) ? 0 : Math.max(0, Math.min(internal, stockOf(input.existing, resource)));
    node.existing = have;
    internalDemand.set(resource, internal);
    internalNet.set(resource, Math.max(0, internal - have));
    // «Покрывает нужды цепочки»: внутренние потребители берут из выпуска цели; строится max(цель, внутренний − have).
    if (covers && !node.isStock) node.demand = Math.max(target, internal - have) + have;
    const net = node.demand - have;

    if (!exp.producer) {
      if (node.isStock) {
        // Весь спрос — из запаса; ничего не строится и не ввозится.
      } else if (node.isRaw) {
        add(rawTotals, resource, net);
      } else {
        const reason = node.importReason ?? "noProducer";
        addImport(node, reason, net, node.importDlc);
        if (net > EPS && (reason === "zeroExtraction" || reason === "zeroOutput")) {
          warn(node, reason, `Zero output for ${resource}; ${net} per day imported`);
        }
      }
      continue;
    }

    // Станция водоподготовки и производственная линия всегда, а при exactLoad и остальные здания работают ровно на спрос:
    // входы, мощность процесса и побочные выходы — от units = ⌈n⌉ × load, а не от ⌈n⌉. У линии материалы — по выпущенным штукам.
    const treatment = isWaterTreatment(exp.producer);
    const id = exp.producer.id;
    const orders = refineries.get(id);
    let joint: ChainNode[] | undefined;
    const neededUnits = (n: ChainNode) => (n.demand - n.existing) / n.outPerBuilding;
    if (orders && orders.length > 1) {
      if (orders[orders.length - 1] !== node) continue;
      // Порядок выходов берём из рецепта, независимо от порядка добавления целей.
      joint = exp.producer.production.map(p => nodes[p.resource])
        .filter((n): n is ChainNode => n?.producerId === id && n.demand > n.existing);
      if (!joint.length) continue;
    }
    const byLoad = joint ? joint.every(n => n.exactLoad) : treatment || exp.producer.kind === "productionLine" || node.exactLoad;
    /** Выпуск ресурса r всеми зданиями узла на полной мощности. */
    let capacityOf: (r: string, perBuilding: number) => number;
    /** Спрос, покрытый производством (остальное — импорт, только у залежей без выпуска остальных шахт). */
    let covered = net;
    /** Здания узла по типам: число и загрузка (units); у залежей нескольких типов (S-49) — по каждому типу. */
    const types = new Map<string, { built: number; units: number }>();
    /** Выпуск ресурса r одним типом узла на полной мощности (по типам — для доли выпуска и мусора). */
    let typeCapacity: ((typeId: string, r: string, perBuilding: number) => number) | undefined;
    let units: number;
    if (joint) {
      const required = Math.max(...joint.map(neededUnits));
      const count = Math.max(0, Math.ceil(required - EPS));
      units = byLoad ? required : count;
      for (const n of joint) {
        n.n = required;
        n.built = count;
        n.load = count ? Math.min(1, required / count) : 0;
        n.exactLoad = byLoad;
      }
      capacityOf = (_r, perBuilding) => count * perBuilding;
      types.set(id, { built: count, units });
    } else if (exp.deposit && exp.deposit.groups.length > 0) {
      // Залежи: заданные шахты всех типов построены всегда; недостающее — дополнительные шахты одного типа с rest; лишнее — в излишки.
      const dep = exp.deposit;
      const fixed = dep.groups.reduce((s, g) => s + g.count, 0);
      const supplyOf = (r: string, typeId?: string) => dep.groups.reduce((s, g) => s + (typeId === undefined || g.buildingId === typeId ? g.count * (g.outputs.get(r) ?? 0) : 0), 0);
      const deficit = net - supplyOf(resource);
      let extraN = 0;
      if (deficit > EPS && node.outPerBuilding > 0) extraN = deficit / node.outPerBuilding;
      else if (deficit > EPS) {
        // Остальные шахты типа не дают выпуска (богатство 0): недостающее ввозится.
        covered = net - deficit;
        addImport(node, "deposits", deficit);
        warn(node, "depositShortfall", `${id}: other mines produce 0 of ${resource}; ${deficit} per day imported`);
      }
      const extra = Math.max(0, Math.ceil(extraN - EPS));
      capacityOf = (r, perBuilding) => supplyOf(r) + extra * perBuilding;
      typeCapacity = (typeId, r, perBuilding) => supplyOf(r, typeId) + (typeId === id ? extra * perBuilding : 0);
      const capacity = capacityOf(resource, node.outPerBuilding);
      node.built = fixed + extra;
      node.n = fixed + extraN;
      node.load = capacity > 0 ? Math.min(1, covered / capacity) : 0;
      for (const g of dep.groups) types.set(g.buildingId, { built: (types.get(g.buildingId)?.built ?? 0) + g.count, units: 0 });
      if (extra > 0) types.set(id, { built: (types.get(id)?.built ?? 0) + extra, units: 0 });
      node.deposits = {
        groups: dep.groups.map((g) => ({ buildingId: g.buildingId, count: g.count, quality: g.quality, outPerBuilding: g.outputs.get(resource) ?? 0, ...(g.machine !== undefined ? { machine: g.machine } : {}) })),
        extra: { buildingId: id, count: extra, n: extraN, quality: dep.restQuality, outPerBuilding: node.outPerBuilding, ...(dep.restMachine !== undefined ? { machine: dep.restMachine } : {}) },
        capacity,
        machines: dep.groups.reduce((sum, g) => sum + g.count * slotCount(machines[g.buildingId], g.machine), extra * slotCount(machines[id], dep.restMachine)),
      };
      // Входы шахт и мощность процесса — по фактической загрузке (exactLoad) или от всех шахт.
      for (const t of types.values()) t.units = byLoad ? t.built * node.load : t.built;
      units = byLoad ? node.built * node.load : node.built;
    } else {
      node.n = net / node.outPerBuilding;
      node.built = Math.max(0, Math.ceil(node.n - EPS));
      node.load = node.built > 0 ? Math.min(1, node.n / node.built) : 0;
      units = byLoad ? node.n : node.built;
      capacityOf = (_r, perBuilding) => node.built * perBuilding;
      types.set(id, { built: node.built, units });
      // Только rest: прежний расчёт с богатством rest; разбивка — все шахты как «остальные».
      if (exp.deposit) {
        node.deposits = {
          groups: [],
          extra: { buildingId: id, count: node.built, n: node.n, quality: exp.deposit.restQuality, outPerBuilding: node.outPerBuilding, ...(exp.deposit.restMachine !== undefined ? { machine: exp.deposit.restMachine } : {}) },
          capacity: node.built * node.outPerBuilding,
          machines: node.built * slotCount(machines[id], exp.deposit.restMachine),
        };
      }
    }
    // S-128. От спроса вычитается вся работа техники, а загрузка людей
    // применяется только к оставшейся мощности. Доля спроса node.load не меняется.
    let mineOutput: Map<string, Map<string, number>> | undefined;
    if (node.built > 0 && usesDepositQuality(exp.producer)) {
      const groups = (exp.deposit?.groups ?? []).map(g => ({ ...g, b: data.buildings[g.buildingId]! }));
      const extra = node.deposits?.extra.count ?? node.built;
      if (extra) groups.push({
        b: exp.producer, buildingId: id, count: extra, quality: exp.deposit?.restQuality ?? input.quality,
        skill: exp.restSkill ?? 0, noWorkers: deposits?.[id]?.restNoWorkers ?? machines[id]?.noWorkers ?? false, outputs: exp.outputs,
      });
      const mines = groups.map(g => {
        const capacity = (g.outputs.get(resource) ?? 0) * g.count;
        const people = g.noWorkers ? 0 : g.b.workers;
        const fixed = g.skill > 0 && g.b.workers > 0 ? g.skill / (people + g.skill) : 0;
        return { ...g, capacity, fixed };
      });
      const minimum = mines.reduce((s, g) => s + g.fixed * g.capacity, 0);
      const variable = mines.reduce((s, g) => s + (1 - g.fixed) * g.capacity, 0);
      const fraction = !byLoad ? 1 : variable > 0 ? Math.max(0, Math.min(1, (covered - minimum) / variable)) : 0;
      if (byLoad && minimum > 0) {
        mineOutput = new Map();
        units = 0;
        for (const t of types.values()) t.units = 0;
      }
      for (const g of mines) {
        const load = g.capacity > 0 ? fraction : 0;
        const group = staffGroup(g.buildingId, g.count, g.noWorkers ? 0 : g.b.workers,
          g.noWorkers ? 0 : professorsOf(g.b), g.noWorkers ? 0 : g.count * load);
        group.deposit = { quality: g.quality, skill: g.skill, noWorkers: g.noWorkers };
        addStaffGroup(staffing, "chain", group);
        add(minePeople, g.buildingId, group.required.total);
        add(mineProfessors, g.buildingId, group.required.professors);
        if (mineOutput) {
          const work = g.count * (g.fixed + (1 - g.fixed) * load);
          units += work;
          types.get(g.buildingId)!.units += work;
          const output = mineOutput.get(g.buildingId) ?? new Map<string, number>();
          for (const [r, value] of g.outputs) add(output, r, value * work);
          mineOutput.set(g.buildingId, output);
        }
      }
    }
    for (const [tid, t] of types) {
      if (t.built <= 0) continue;
      add(buildingCounts, tid, t.built);
      add(processUnits, tid, t.units);
      nodesOf.set(tid, [...(nodesOf.get(tid) ?? []), ...(joint ?? [node])]);
    }
    if (exp.techWater > 0) add(techWaterTotals, id, (types.get(id)?.units ?? 0) * exp.techWater);

    // c) Излишек — выпуск сверх заказов, закреплённых именно за этим производителем.
    // При работе по спросу возможен неизбежный излишек добычи (S-128).
    const producedOf = (tid: string) => {
      const m = producedTotals.get(tid) ?? new Map<string, number>();
      producedTotals.set(tid, m);
      return m;
    };
    for (const [r, out] of exp.outputs) {
      if (mineOutput) {
        let made = 0;
        for (const [tid, output] of mineOutput) {
          const amount = output.get(r) ?? 0;
          if (amount > 0) add(producedOf(tid), r, amount);
          made += amount;
        }
        const surplus = made - (r === resource ? covered : 0);
        if (surplus > EPS) add(surplusTotals, r, surplus);
        continue;
      }
      if (joint) {
        const made = units * out;
        const orderForOutput = joint.find(n => n.resource === r);
        const surplus = made - (orderForOutput ? orderForOutput.demand - orderForOutput.existing : 0);
        if (made > 0) add(producedOf(id), r, made);
        if (surplus > EPS) add(surplusTotals, r, surplus);
        continue;
      }
      const full = capacityOf(r, out);
      const made = r === resource ? (byLoad ? covered : full) : byLoad ? full * node.load : full;
      // Выпуск делится между типами узла пропорционально их выпуску на полной мощности (у одного типа — весь).
      if (made > 0 && typeCapacity && full > 0) for (const tid of types.keys()) add(producedOf(tid), r, (made * typeCapacity(tid, r, out)) / full);
      else if (made > 0) add(producedOf(id), r, made);
      const extra = r === resource ? made - covered : made;
      if (extra > EPS) add(surplusTotals, r, extra);
    }

    for (const [c, perBuilding] of exp.skipped) {
      const perDay = units * perBuilding;
      if (!(perDay > 0)) continue;
      const m = skippedTotals.get(id) ?? new Map<string, number>();
      skippedTotals.set(id, m);
      add(m, c, perDay);
      add(skippedAll, c, perDay);
    }

    for (const [c, perBuilding] of exp.inputs) {
      const perDay = units * perBuilding;
      const cycle = backEdges.has(`${resource}\0${c}`);
      if (joint) {
        // Доли нужны только для деревьев целей и лент. Поставщику передаём весь расход один раз.
        const weights = joint.map(neededUnits);
        const sum = weights.reduce((s, value) => s + value, 0);
        joint.forEach((n, i) => n.inputs.push({ resource: c, perDay: perDay * weights[i]! / sum, cycle }));
      } else node.inputs.push({ resource: c, perDay, cycle });
      if (c === DRINKING_WATER) technicalTreated += perDay;
      if (cycle) {
        addImport(nodes[c]!, "cycle", perDay);
      } else {
        nodes[c]!.demand += perDay;
      }
    }
  }

  // Здания, электричество, вода.
  const buildings: Record<string, ChainBuildingRow> = {};
  const totals = emptyTotals();
  let totalSewage: Sewage = NO_SEWAGE;
  const waterServices = { wells: 0, treatment: 0, sewage: 0, waste: 0, directWorkers: 0, chainSewage: NO_SEWAGE, buildingSewage: NO_SEWAGE };
  const wasteModel = data.wasteModel;
  let totalWaste: WasteAmounts = NO_WASTE;
  for (const [id, count] of buildingCounts) {
    const b = data.buildings[id]!;
    let people = minePeople.get(id) ?? 0;
    let professors = mineProfessors.get(id) ?? 0;
    const units = processUnits.get(id) ?? count;
    if (!usesDepositQuality(b)) {
      // S-129. НПЗ учитывается один раз. Станции воды — полный резерв.
      const work = isWaterMine(b) || isWaterTreatment(b) ? count : units;
      const group = staffGroup(id, count, b.workers, professorsOf(b), work);
      addStaffGroup(staffing, "chain", group);
      people = group.required.total;
      professors = group.required.professors;
    }
    const p = buildingPower(b, people);
    const sewage = sewageOf(b, count, techWaterTotals.get(id) ?? 0, people);
    totalSewage = addSewage(totalSewage, sewage);
    if (isWaterTreatment(b)) waterServices.treatment += p.waterPerDay;
    else if (isWaterMine(b)) waterServices.wells += p.waterPerDay;
    else waterServices.chainSewage = addSewage(waterServices.chainSewage, sewage);
    const processMW = units * p.processMW;
    const maxMW = processMW + p.baseMW + count * p.loadingMW;
    const served = nodesOf.get(id) ?? [];
    // Загрузка здания, покрывающего несколько узлов: насколько нужно самому требуемому выходу,
    // max по узлам D_r / (⌈n⌉ × out_r), где ⌈n⌉ — все здания этого id (S-16).
    // Залежи: вместо ⌈n⌉ × out — выпуск всех шахт узла (у групп своё богатство).
    const load = Math.min(1, served.reduce((m, n) => {
      const capacity = n.deposits ? n.deposits.capacity : count * n.outPerBuilding;
      return capacity > 0 ? Math.max(m, (n.demand - n.existing) / capacity) : m;
    }, 0));
    const t: ChainBuildingRow = {
      count,
      workers: people,
      professors,
      waterPerDay: p.waterPerDay,
      techWaterPerDay: techWaterTotals.get(id) ?? 0,
      sewagePerDay: sewage.perDay,
      sewagePollution: sewagePollution(sewage),
      processMW,
      maxMW,
      processMWhPerDay: units * p.processMWhPerDay,
      maxMWhPerDay: maxMW * MWH_PER_MW_DAY,
      accuracy: p.accuracy,
      load,
      produced: [...(producedTotals.get(id) ?? [])].map(([resource, perDay]) => ({ resource, perDay })),
      demand: served.map((n) => ({ resource: n.resource, perDay: n.demand - n.existing })),
      ...(served.length > 1 && REFINERIES.has(id) ? { jointRefinery: true } : {}),
    };
    const sk = skippedTotals.get(id);
    if (sk) t.skipped = [...sk].map(([resource, perDay]) => ({ resource, perDay }));
    if (wasteModel) {
      // Мусор: производство — units × мусор здания при полном выпуске (шахта — rateMine × фактический выпуск), работники — от целого штата.
      const w = buildingWaste(b, wasteModel, people);
      let production = w.form === "mine" ? w.production * t.produced.reduce((s, p) => s + p.perDay, 0) : w.production * units;
      let shares = w.shares;
      if (b.kind === "productionLine") {
        // Линия: мусор производства — rate × материалы, израсходованные за сутки (входы её узлов, по загрузке), профиль вида линии.
        const materials = served.reduce((s, n) => s + n.inputs.reduce((x, e) => x + e.perDay, 0), 0);
        ({ production, shares } = lineWasteOf(b, input.lineWaste, materials));
      }
      t.waste = splitWaste(production, shares, w.workers, wasteModel, count * w.livestockCapacity, w.workerShares);
      totalWaste = addWaste(totalWaste, t.waste);
    }
    buildings[id] = t;
    totals.count += t.count;
    totals.workers += t.workers;
    totals.professors += t.professors;
    totals.waterPerDay += t.waterPerDay;
    totals.techWaterPerDay += t.techWaterPerDay;
    totals.sewagePerDay += t.sewagePerDay;
    totals.processMW += t.processMW;
    totals.maxMW += t.maxMW;
    totals.processMWhPerDay += t.processMWhPerDay;
    totals.maxMWhPerDay += t.maxMWhPerDay;
    if (t.accuracy === "estimate") totals.accuracy = "estimate";
  }
  waterServices.buildingSewage = totalSewage;
  totals.sewagePollution = sewagePollution(totalSewage);

  const imports: ImportRow[] = [...importTotals.values()].filter((i) => i.perDay > EPS);
  const existing: ExistingRow[] = Object.values(nodes)
    .filter((n) => n.existing > EPS)
    .map((n) => {
      const v = input.existing?.[n.resource];
      return { resource: n.resource, available: v === "all" ? n.existing : Math.max(n.existing, stockOf(input.existing, n.resource)), used: n.existing };
    });
  const rawInputs = [...rawTotals]
    .filter(([, perDay]) => perDay > EPS)
    .map(([resource, perDay]) => ({ resource, perDay }));

  const skippedConsumption = [...skippedAll]
    .filter(([, perDay]) => perDay > EPS)
    .map(([resource, perDay]) => ({ resource, perDay }));

  const surplus = [...surplusTotals].map(([resource, perDay]) => {
    const price = input.prices?.[resource];
    return price !== undefined ? { resource, perDay, valuePerDay: perDay * price } : { resource, perDay };
  });

  let purWorkers = 0;
  let purProduction = 0;
  for (const [id, row] of Object.entries(buildings)) {
    const b = data.buildings[id]!;
    if (!isWaterTreatment(b)) purWorkers += row.waterPerDay;
    if (wellQuality !== undefined && needsTreatedWater(b, wellQuality)) purProduction += row.techWaterPerDay;
  }
  const purifiedWater: PurifiedWater = { workersPerDay: purWorkers, productionPerDay: purProduction, totalPerDay: purWorkers + purProduction };

  let drinkingWater: DrinkingWater | null = null;
  if (treat) {
    const plantId = nodes[DRINKING_WATER]?.producerId ?? null;
    // Станции нет и при «Уже есть» на всю воду: ничего не строится.
    const plantB = plantId !== null && nodes[DRINKING_WATER]!.built > 0 ? data.buildings[plantId] : undefined;
    let plant: TreatmentPlant | null = null;
    if (plantB && wellQuality !== undefined) {
      const cap = treatmentCapacity(plantB, wellQuality);
      plant = { buildingId: plantB.id, wellQuality, outQuality: cap.outQuality, deltaQ: cap.deltaQ, flowPerPlant: cap.flow, limitedBy: cap.limitedBy };
    }
    drinkingWater = { workersPerDay: workersWater, technicalPerDay: technicalTreated, iterations: 1, plant };
  }
  const targets = input.targets.map((t): ChainResultTarget => {
    const node = nodes[t.resource]!;
    return {
      resource: t.resource,
      perDay: t.perDay,
      producerId: node.producerId,
      outPerBuilding: node.outPerBuilding,
      ...(coverSet.has(t.resource) ? { coversChain: true as const, chainNeed: internalNet.get(t.resource) ?? 0 } : {}),
    };
  });
  const treeInfo: TreeInfo = { target: targetDemand, internal: internalDemand };
  const trees = input.targets.map((t) => buildTree(nodes, t.resource, t.perDay, false, true, treeInfo));
  return { result: { staffing, nodes, targets, trees, waterServices, buildings, totals, imports, existing, rawInputs, surplus, warnings, machines, drinkingWater, purifiedWater, autoProducers: {}, skippedConsumption, waste: wasteModel ? totalWaste : null, wastePath: wasteModel && data.wasteInfra ? wastePath(totalWaste, data.wasteInfra, wasteModel, input.wastePath, data.utilityInfra?.find(x => x.role === "wastePower")?.id) : null, utilities: null }, order };
}

/**
 * Дерево показа. Доля входа ветки = поток к входу узла × (доля производства для ветки / производство узла),
 * то есть надбавка от округления ⌈n⌉ делится между ветками пропорционально.
 * «Уже есть» покрывает только внутренний спрос (спрос − цель): ветка-цель берёт производство целиком, остальные — свою
 * долю производства perDay × (внутренний спрос − запас) / внутренний спрос; сумма долей = производство (net), потоки сходятся.
 * Рекурсия идёт только по рёбрам без цикла (они образуют DAG), поэтому конечна.
 */
interface TreeInfo {
  /** Цель по ресурсу, т/день. */
  target: ReadonlyMap<string, number>;
  /** Внутренний спрос узла до вычета «Уже есть». */
  internal: ReadonlyMap<string, number>;
}

function buildTree(nodes: Record<string, ChainNode>, resource: string, perDay: number, cycle: boolean, root: boolean, info: TreeInfo): ChainTreeNode {
  const node = nodes[resource]!;
  const tree: ChainTreeNode = {
    resource,
    perDay,
    producerId: cycle ? null : node.producerId,
    isImport: cycle || node.isImport,
    isRaw: !cycle && node.isRaw,
    isStock: !cycle && node.isStock,
    cycle,
    inputs: [],
  };
  if (cycle || node.isImport || node.isRaw || node.isStock || node.demand <= 0) return tree;
  const net = node.demand - node.existing;
  const internal = info.internal.get(resource) ?? node.demand - (info.target.get(resource) ?? 0);
  // Заявки на производство: цель + внутренний спрос за вычетом запаса. Без «покрывает нужды цепочки» их сумма = net (scale = 1);
  // с ним net = max(цель, внутренний − have) меньше суммы, и каждая заявка берёт свою долю net.
  const claim = (info.target.get(resource) ?? 0) + Math.max(0, internal - node.existing);
  const scale = claim > 0 ? net / claim : 1;
  const produced = (root ? perDay : internal > 0 ? (perDay * (internal - node.existing)) / internal : 0) * scale;
  const share = net > 0 ? produced / net : 0;
  for (const e of node.inputs) tree.inputs.push(buildTree(nodes, e.resource, e.perDay * share, e.cycle, false, info));
  return tree;
}
