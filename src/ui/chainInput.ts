// Вход расчёта цепочки из состояния интерфейса. Общий для сайта (App) и консоли (scripts/chain.ts):
// умолчания живут в storage.ts (DEFAULT_*) и settings.ts (emptySettings), здесь их нет.
import type { ChainInput, ChainResult, Deposits, LineWasteModel, VehicleDemand } from "../core";
import { DEFAULT_EXACT_LOAD, DEFAULT_EXCLUDE_RAW, DEFAULT_EXCLUDE_TREATMENT_CHEMICALS } from "./storage";
import { waterOptions, type Settings } from "./settings";
import { modesToInput, type ResourceModes } from "./targets";
import type { UtilityOptions } from "./utilityOptions";
import type { WasteOptions } from "./wasteOptions";

export interface ChainInputState {
  targets: ChainInput["targets"];
  year: number;
  /** Богатство залежей, 0–1. */
  quality: number;
  settings: Settings;
  /** Выбор здания по ресурсу (из настроек и строк таблицы). */
  recipe?: Record<string, string>;
  excludeRaw?: boolean;
  exactLoad?: boolean;
  exactLoadOverrides?: Record<string, boolean>;
  excludeTreatmentChemicals?: boolean;
  deposits?: Deposits;
  /** «Уже есть», «Импорт» и явное «Производить» по ресурсам (нет записи — статистика или «Производить»). */
  modes?: ResourceModes;
  /** «Уже есть» из статистики сохранения (statsLayer): действует под ручными записями; нет — автозаполнение выключено. */
  stats?: Readonly<Record<string, number>>;
  /** Цели-техника, уже разобранные по каталогу (resolveVehicleTargets); нет — без техники. Сайт пока не передаёт (этап 3). */
  vehicles?: VehicleDemand[];
  /** Модель мусора линий (vehicles.json → lineWaste). */
  lineWaste?: LineWasteModel;
  /** Путь переработки мусора (вкладка «Мусор»); нет — по умолчанию ядра. Только показ: на цепочку не влияет. */
  wastePath?: WasteOptions;
  /** Здания сводки «Что подключить»; нет — по умолчанию ядра. Только показ, кроме химикатов очистных при выключенной кнопке. */
  utilities?: UtilityOptions;
}

/** Нет поля — умолчание сайта. */
export function buildChainInput(s: ChainInputState): ChainInput {
  const { imports, existing } = modesToInput(s.modes ?? {}, s.stats ?? {});
  return {
    targets: s.targets,
    year: s.year,
    quality: s.quality,
    recipe: s.recipe ?? {},
    imports,
    existing,
    machines: s.settings.machines,
    water: waterOptions(s.settings.water, s.excludeTreatmentChemicals ?? DEFAULT_EXCLUDE_TREATMENT_CHEMICALS),
    excludeRaw: s.excludeRaw ?? DEFAULT_EXCLUDE_RAW,
    exactLoad: s.exactLoad ?? DEFAULT_EXACT_LOAD,
    exactLoadOverrides: s.exactLoadOverrides,
    producerMode: s.settings.producerMode,
    deposits: s.deposits,
    modsInAuto: s.settings.modsInAuto,
    horseInAuto: s.settings.horseInAuto,
    dlcs: s.settings.dlcs,
    ...(s.vehicles ? { vehicles: s.vehicles } : {}),
    ...(s.lineWaste ? { lineWaste: s.lineWaste } : {}),
    ...(s.wastePath ? { wastePath: s.wastePath } : {}),
    ...(s.utilities ? { utilities: s.utilities } : {}),
  };
}

/**
 * Вход расчёта для «Не учтено × N»: те же параметры без режимов и статистики (у всех ресурсов «Производить»), а производители
 * закреплены такими, какими их выбрал основной расчёт. Иначе автовыбор при другом спросе мог бы взять другое здание, и замена
 * здания выглядела бы как выпадение. Ресурсы, которых в основном расчёте нет (их ветка не строится), выбираются как обычно.
 * Цели-техника (vehicles) остаются те же: линии и их материалы в «Не строятся» не попадают.
 */
export function baselineInput(s: ChainInputState, result: ChainResult): ChainInput {
  const pinned: Record<string, string> = {};
  // Узел с заданными залежами не закрепляется: явный выбор означал бы «только этот тип» и отключил бы залежи других типов (S-49).
  for (const n of Object.values(result.nodes)) if (n.producerId !== null && !n.isImport && !(n.deposits && n.deposits.groups.length > 0)) pinned[n.resource] = n.producerId;
  const { modes: _m, stats: _s, ...rest } = s;
  return buildChainInput({ ...rest, recipe: { ...(s.recipe ?? {}), ...pinned } });
}
