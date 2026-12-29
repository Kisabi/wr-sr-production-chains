// Интерфейсы выходного JSON — дословно по notes/SPEC.md, раздел «Схема выходного JSON».

export interface GameData {
  schemaVersion: 1;
  generatedAt: string;          // ISO-дата сборки
  gameBuild?: string;           // если удастся вытащить версию
  resources: Record<string, Resource>;   // ключ = игровой id: "plastics", "eletric"
  buildings: Record<string, Building>;   // ключ = "vanilla:...", "dlc3:...", "workshop:..."
  /** Техника с навыком добычи; ключ = "vanilla:<папка>", "dlc3:<папка>". Нет в старых data.json. */
  vehicles?: Record<string, Vehicle>;
  /** Машина по умолчанию для зданий с vehicles.miningSkill (scripts/config/vehicle-mining.json). */
  defaultVehicle?: string;
  /** Иконки интерфейса из папки игры (не ресурсы): workers — заголовок колонки «Рабочие»; wasteSite — площадка для больших контейнеров (узел первичной сортировки на схеме пути мусора). Нет — пиктограмма SVG. */
  uiIcons?: { workers?: string; wasteSite?: string };
  /** Модель мусора производства (scripts/config/waste-model.json, core/waste.ts); нет — мусор не считается. */
  wasteModel?: WasteModel;
  /** Здания пути переработки мусора (сортировки, завод опасных отходов, печи, свалки; scripts/config/waste-infra.json, core/wasteInfra.ts). Нет в старых data.json. */
  wasteInfra?: WasteInfraBuilding[];
  /** Электростанции, очистные стоков и скважины для сводки «Что подключить» (scripts/config/utility-infra.json, core/utilityInfra.ts). Нет в старых data.json. */
  utilityInfra?: UtilityBuilding[];
}

/**
 * Роль здания раздела «Коммуникации» (этап 2.4.0, шаги 6, 6б): электростанция, очистные стоков, мусорная электростанция
 * (справочно, не в выборе: wastePower). Скважины убраны в шаге 6б — они в цепочке как здания.
 */
export type UtilityRole = "power" | "sewage" | "wastePower";

/**
 * Здание сводки «Что подключить» по ini (замеры C4, C5). Все числа — из файлов игры, «на здание» = норма × $WORKERS_NEEDED
 * (у зданий без работников — норма). В граф цепочек не входит; нужды (штат, топливо, химикаты, электричество) в итоги не идут.
 */
export interface UtilityBuilding {
  id: string;
  role: UtilityRole;
  dlc?: "dlc3" | "dlc5";
  names: { en?: string; ru?: string };
  icon?: string;
  workers: number;
  /** $PROFESORS_NEEDED (АЭС): в штате, в выработке не участвуют. */
  professors?: number;
  /**
   * Выработка одного здания: power и wastePower — МВт·ч/сут ($PRODUCTION eletric × штат, C4); sewage — Fmax, м³/сут
   * ($PRODUCTION water × штат).
   */
  outputPerDay: number;
  /** Очистные: Pmax = $CONSUMPTION usagewater × штат, м³ загрязнений/сут. */
  maxPollutionPerDay?: number;
  /** Очистные: $OUTWATER_MAX_QUALITY (0.85). */
  outQuality?: number;
  /** Входы при полной выработке, на здание в сутки: топливо станций, химикаты очистных (D). */
  consumables?: { resource: string; perDay: number }[];
  /** Мощность процесса, МВт ($CONSUMPTION_PER_SECOND eletric). */
  processMW: number;
  /** Множитель базовой мощности работников (living), как у зданий цепочек (core/power.ts). */
  living: number;
}

/** Роль здания в пути переработки (решения автора 2026-12-12, notes/docs/spec/scope.md): общая сортировка → печь; опасный → завод утилизации; частные сортировки только читаются. */
export type WasteInfraRole = "sorting" | "partialSorting" | "hazardousPlant" | "incinerator" | "dump";

/**
 * Здание пути переработки мусора по ini. Все числа — из файлов игры; пропускная — норма входа × $WORKERS_NEEDED.
 * В граф цепочек не входит (нет $PRODUCTION); нужды (штат, электричество, химикаты) в спрос цепочки не идут.
 */
export interface WasteInfraBuilding {
  id: string;
  role: WasteInfraRole;
  /** DLC здания: dlc3 или dlc5; нет — vanilla / cwc. */
  dlc?: "dlc3" | "dlc5";
  names: { en?: string; ru?: string };
  /** Иконка (public/icons/buildings; папка игры, как у зданий цепочек). */
  icon?: string;
  workers: number;
  /** Вход переработки: ресурс-отход ($CONSUMPTION waste_mixed / waste / waste_toxic); у свалок нет. */
  input?: string;
  /** Пропускная способность по входу, т/сут (норма × штат). */
  throughputPerDay?: number;
  /** $WASTE_EXTRACTION: ресурс-отход → доля извлечения (0–1). */
  extraction?: Record<string, number>;
  /** $WASTE_CONSUMPTION (и первое число $WASTE_CONSUMPTION_RATIO): вид отхода → доля, которая уничтожается (остаток у печи — зола). */
  destruction?: Record<string, number>;
  /** Второе число $WASTE_CONSUMPTION_RATIO по ресурсам. Только для оценки выработки энергии. */
  calorificValue?: Record<string, number>;
  /** $WASTE_PRODUCTION_ASH: у остатка появляется зола (печи). */
  ash?: true;
  /** Прочие входы (химикаты), т/сут при полной загрузке: норма × штат. */
  consumables?: { resource: string; perDay: number }[];
  /** Мощность процесса, МВт ($CONSUMPTION_PER_SECOND eletric; у печей, мусорной ЭС и теплостанции токена нет — 0, считается только база работников; S-119). */
  processMW: number;
  /** Вместимость свалки, т ($STORAGE RESOURCE_TRANSPORT_WASTE). */
  capacity?: number;
  /** Свалка: средняя потеря золы от ветра, т/сут (замер C2, waste-infra.json → ashLossPerDay; от заполнения не зависит). */
  ashLossPerDay?: number;
  /** $WASTE_DISABLE: нет мусора производства, мусор работников остаётся (B11, сверка C9). */
  wasteDisabled?: true;
  /** $WASTE_WORKERS_DISABLE: нет мусора работников (B11, сверка C9). */
  workersWasteDisabled?: true;
}

/** Виды мусора в составе (таблица сообщества, SPEC «Мусор»); ресурс игры каждого вида — core/waste.ts, WASTE_KIND_RESOURCE. */
export type WasteKind = "construction" | "metal" | "aluminium" | "plastic" | "bio" | "fertiliser" | "burnable" | "hazardous" | "other" | "ash";

/** Профиль состава: доли видов, в сумме 1. */
export type WasteProfile = Partial<Record<WasteKind, number>>;

/**
 * Модель мусора производства (SPEC «Мусор»). Формулы игры нет: модель по карточкам автора и таблице сообщества.
 * Все числа — из scripts/config/waste-model.json; форма A/B вычисляется по порогу thresholdA (core/waste.ts).
 */
export interface WasteModel {
  /** Форма A, B и шахты: доля. */
  rateA: number;
  rateB: number;
  rateMine: number;
  /** Порог формы: rateA × D ≥ thresholdA → A, иначе B (порог игры лежит в (0.24; 0.25]). */
  thresholdA: number;
  /** Мусор работников, кг/сут на человека (работники + с высшим образованием): заводы и водоподготовка; добыча (kind mine) — workerKgMining, водяные скважины — workerKgWell. */
  workerKg: number;
  workerKgMining: number;
  workerKgWell: number;
  /** Мусор работников по видам, кг/чел/сут (сумма = workerKg / workerKgMining / workerKgWell); только для состава в показе. */
  workerKinds: Record<"factory" | "mining" | "well", WasteProfile>;
  /** $TYPE_MINE_* водяных скважин и водозаборов (workerKgWell). */
  wellMineTypes: string[];
  /** Доля не-опасной части, уходящая в опасный мусор, если в составе есть опасный. */
  hazardShare: number;
  /** Вес ресурса w; нет записи — 1. */
  weights: Record<string, number>;
  /** Профиль состава входного ресурса; нет — «не определён». */
  profiles: Record<string, WasteProfile>;
  /** Здания без производственного мусора, у которых нет $WASTE_PRODUCTION_DISABLE (скважины, водозабор, лесопункты). */
  noProduction: string[];
  /** Хранение скота: полный склад = fullStockShare × ёмкость ini (M-52); доля запаса в сутки → био и удобрения. */
  livestockStorage: { fullStockShare: number; bioPerDay: number; fertiliserPerDay: number };
  /** Мусор шахт-залежей: $TYPE_* → состав. Других шахт (скважины, водозаборы, лесопункты, вышки) нет — без производственного мусора. */
  mines: Record<string, WasteProfile>;
}

/** Навыки машин, которые участвуют в расчёте. */
export type VehicleSkill = "gravelMining";

export interface Vehicle {
  id: string;
  source:
    | { kind: "vanilla" | "dlc"; path: string; dlc?: "dlc3" | "cwc" }
    | { kind: "workshop"; path: string; workshopId: string; folder: string; itemName?: string };
  nameRaw?: string;             // $NAME_STR
  names: { en?: string; ru?: string };   // по $NAME через .btf
  skills: Record<VehicleSkill, number>;  // $SKILL_GRAVELMINING
  /** $AVAILABLE; to ≥ 3000 → без to. Только для показа. */
  available?: { from: number; to?: number };
  /** Путь относительно public ("icons/vehicles/vanilla-<папка>.webp"): png из папки машины, иначе preview.dds; нет → нет поля. */
  icon?: string;
  /** Страна: $COUNTRY — номер строки .btf (как localize_country в wr-sr-wagons); нет токена → нет поля. Только для показа. */
  country?: { en?: string; ru?: string };
}

/** Вид производственной линии техники: автозавод, ж/д завод, авиазавод, сухой док (scripts/config/vehicle-lines.json). */
export type LineKind = "vehicle" | "rail" | "air" | "dock";

export interface Resource {
  id: string;
  names: { en?: string; ru?: string };
  /** workday — трудодни линии (условный ресурс line:<вид>, только у ресурсов с полем line). */
  unit: "t" | "m3" | "MWh" | "other" | "workday";
  icon?: string;
  /** Условный ресурс «трудодни линии» (`line:<вид>`): вид линии. В интерфейсе не показывается (isLineResource). */
  line?: LineKind;
}

export interface Building {
  id: string;
  /** workshop: path = "<ITEM_ID>/<папка>/building.ini", folder — папка из $OBJECT_BUILDING, itemName — $ITEM_NAME. */
  source: { kind: "vanilla" | "dlc" | "workshop"; path: string; dlc?: "dlc3" | "cwc" | "dlc5"; workshopId?: string; folder?: string; itemName?: string };
  /**
   * waterTreatment — станция водоподготовки ($TYPE_WATER_TREATMENT): в цепочке производит drinking_water (core/water.ts).
   * productionLine — производственная линия техники ($TYPE_PRODUCTION_LINE в охвате vehicle-lines.json): производит line:<вид>.
   */
  kind: "factory" | "mine" | "waterTreatment" | "productionLine" | "storage" | "station" | "other";
  /** Только у kind productionLine: вид линии. */
  line?: { kind: LineKind };
  typeToken: string;            // "TYPE_FACTORY", "TYPE_MINE_COAL", ...
  obsolete: boolean;
  nameId?: number;              // $NAME, только vanilla/DLC
  nameRaw?: string;             // $NAME_STR или $ITEM_NAME
  names: { en?: string; ru?: string };
  icon?: string;
  workers: number;
  /** $PROFESORS_NEEDED: работники с высшим образованием — часть полного штата, в выпуске не участвуют (core/staff.ts). Нет токена → нет поля. */
  professors?: number;
  production: Flow[];
  consumption: Flow[];
  yearFactors?: {
    production?: { p1: number; p2: number; min: number };
    consumption?: { p1: number; p2: number; cap: number };
  };
  electricity: {
    processMW: number;          // $CONSUMPTION_PER_SECOND eletric, 0 если нет
    workerFactors: { living: number; lighting?: number; heating?: number; withoutWorking?: number; withoutLighting?: number };
    loading?: { loadingFixedMW?: number; unloadingFixedMW?: number; loadingFactor?: number; unloadingFactor?: number; maxWagons?: number };
    totalAccuracy: "exact" | "estimate";   // estimate, если есть loading
  };
  /** Скрыто как дубль (scripts/config/hidden-buildings.json): в выборе ведёт себя как obsolete. */
  hidden?: boolean;
  /** Гужевое здание ($HORSE_WORKPLACE или префикс h_, scripts/config/horse-buildings.json): в автовыбор не берётся, пока не включена настройка. */
  horse?: true;
  /** Переработка отходов: хоть один вход из scripts/config/waste-resources.json. В выборе по умолчанию — последним. */
  recycling?: true;
  /** workingNeeded — $WORKING_VEHICLES_NEEDED; miningSkill — навык машин, который добавляется к выпуску. */
  vehicles?: { workingNeeded?: number; miningSkill?: VehicleSkill };
  storage?: { kind: string; capacity: number; resource?: string }[];
  /** $WASTE_PRODUCTION_DISABLE: здание без мусора производства (мусор работников остаётся). */
  wasteProductionDisabled?: true;
  /** $WASTE_DISABLE: нет мусора производства, мусор работников остаётся (B11, сверка C9 2026-12-13). Токен остаётся и в raw. */
  wasteDisabled?: true;
  /** $WASTE_WORKERS_DISABLE: нет мусора работников (B11). Токен остаётся и в raw. */
  workersWasteDisabled?: true;
  /**
   * Норма служебного ресурса vehicles на рабочего в день: $CONSUMPTION vehicles / $PRODUCTION vehicles (контейнеры).
   * Не поток цепочки (NON_FLOW_RESOURCES); нужна только мусору: X = норма × $WORKERS_NEEDED (SPEC, «Мусор»). Нет строк — нет поля.
   */
  vehicleFlows?: { consumption?: number; production?: number };
  /** Водные токены; нет ни одного → нет поля. */
  water?: BuildingWater;
  raw?: Record<string, (string | number)[][]>;   // неизвестные токены, для отладки
}

export interface BuildingWater {
  /** $CONSUMPTION_WATER_REQUIRED_QUALITY: требуемое качество технической воды, 0–1. */
  requiredQuality?: number;
  /** $OUTWATER_MAX_QUALITY: качество воды на выходе очистной, 0–1. */
  outMaxQuality?: number;
  /** $PRODUCTION_SEWAGE_POLLUTION: загрязненность сточных вод от технической воды, 0–1 (по гайду). */
  sewagePollution?: number;
  /** $WATER_NOT_PRODUCE_SEWAGE_FROM_PRODUCTION: техническая вода не уходит в сточные воды (бетонные заводы). */
  noSewageFromProduction?: true;
  /** $WATERSEWAGE_DISABLE: здание без воды и канализации (работникам вода не нужна). */
  disabled?: true;
}

export interface Flow { resource: string; perWorkerDay: number }
