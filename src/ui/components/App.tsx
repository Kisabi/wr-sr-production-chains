import { baselineInput, buildChainInput } from "../chainInput";
import { useEffect, useId, useMemo, useRef, useState } from "preact/hooks";
import { calculateChain, factoryCycle, factoryLineKind, factoryTargets, hasDepositGroups, lineResourceId, modelLinePace, outputPerBuilding, resolveVehicleTargets, selectedProducer, withoutDepositGroups, type ChainInput, type DlcId, type ChainResult, type GameData, type MachineChoice, type LineKind, type VehicleDemand, type VehicleTargetError, type VehicleTargetMode } from "../../core";
import { dicts, fill, type Dict, type Lang } from "../../i18n";
import { loadData, SCHEMA_VERSION, type LoadResult } from "../data";
import { buildingTargetResources, depositsFromSaved, depositsToSaved, depositsView, isDepositBuilding, pruneDepositsInput, resolveDeposits, withoutDepositResources, type DepositsInput } from "../deposits";
import { indexFileList, nextFrame, sourcesFromEntries, sourcesFromIndex, type ModSource } from "../mods/files";
import { makeModIcon, makeVehicleModIcon } from "../mods/icon";
import { loadErrorReport, loadMods, type ModLoadReport } from "../mods/load";
import { mergeMods, storedBuildingName } from "../mods/merge";
import { effectiveStock, freezeStock, stockConditions, stockWarnings } from "../fixedStock";
import { useChainLibrary } from "../useChainLibrary";
import { activeChoices, isPendingVehicleModel, pendingChoices } from "../mods/pending";
import { ModStore, type StoredMod } from "../mods/store";
import { modViews, reportView } from "../mods/view";
import { statsLayer } from "../stats/fill";
import { readStatsBlob, statsResources } from "../stats/load";
import { loadStatsState, saveStatsState, type StatsState } from "../stats/store";
import { statsDateText, statsView } from "../stats/view";
import { formatBuildings, formatTons } from "../format";
import { buildingLabels, dlcName, defaultLang, perDayUnit, pickName, resourceName, shortUnit } from "../names";
import type { VehiclesFile } from "../vehiclesData";
import { findModel, vehicleRows, vehicleWarnings } from "../vehicleRows";
import { vehicleOutputs, vehicleShows } from "../vehicleOutput";
import { useVehicleCatalog } from "../useVehicleCatalog";
import { catLabel, DEFAULT_SORT, DEFAULT_SORT_DIR, type PickerSort, type SortDir } from "../vehiclePicker";
import { pickerGroups } from "../resourceGroups";
import {
  emptySettings,
  loadSettings,
  machineSettingsRows,
  producerChoices,
  setDlc,
  sanitizeSettings,
  saveSettings,
  setProducerMode,
  setRecipe,
  settingsChanged,
  type Settings as SettingsState,
} from "../settings";
import {
  DEFAULT_EXACT_LOAD,
  DEFAULT_EXCLUDE_RAW,
  DEFAULT_EXCLUDE_TREATMENT_CHEMICALS,
  DEFAULT_QUALITY as DEFAULT_QUALITY_FIELD,
  DEFAULT_SCHEME_PANEL_COLLAPSED,
  DEFAULT_SHOW_WATER,
  DEFAULT_YEAR as DEFAULT_YEAR_FIELD,
  save,
  type Saved,
  type Tab,
  type UtilitiesSection,
  type TargetMode,
  type VehicleCostView,
} from "../storage";
import { chainStateOf, type ChainSnapshotState } from "../savedChains";
import {
  chainRecipe,
  changeResource,
  defaultVehicleTarget,
  loadChain,
  MAX_VEHICLE_TARGETS,
  mergeDuplicateTargets,
  mergeVehicleTargets,
  factoryModelsOf,
  pruneUnknownVehicles,
  vehicleAmount,
  vehiclePerDay,
  newTarget,
  noProducerResources,
  pruneExactOverrides,
  pruneOverrides,
  resolveInput,
  saveChain,
  setExactOverride,
  resetModes,
  setMode,
  setOverride,
  switchMode,
  targetRaw,
  totalBuilt,
  type ModeEntry,
  type ResolvedTarget,
  type ResourceModes,
  type TargetInput,
  type VehicleTargetInput,
} from "../targets";
import { applyTheme, type Theme } from "../theme";
import { buildingCard, pickSide, targetProducerView, toViewModel } from "../viewModel";
import { Header, type Section } from "./Header";
import { ChainsDialog } from "./Chains";
import { InputPanel, PanelRail, type Inputs, type Invalid, type TargetRowView } from "./InputPanel";
import type { ResourceGroupView } from "./ResourcePicker";
import { ModelCardContext } from "./ModelIcon";
import { factoryMode, factoryMove, dropForeignKinds, factoryAdd, factoryRemove, factoryReplace, factoryShare, switchVehicleMode } from "../factory";
import { checkUtilityOptions, DEFAULT_UTILITY_OPTIONS, type UtilityOptions } from "../utilityOptions";
import { checkWasteOptions, DEFAULT_WASTE_OPTIONS, type WasteOptions } from "../wasteOptions";
import { Help, HelpLink } from "./Help";
import { BuildingsTable, ResourcesTab, Summary, TableOptions, TableView, Tabs, WarningsList, WasteTab, type StatsLineView, type StatsMark } from "./Results";
import { Scheme } from "./Scheme";
import { UtilitiesTab } from "./Utilities";
import { Settings, SETTINGS_ANCHORS } from "./Settings";
import { STATS_ANCHOR } from "./SaveStats";

const STEAM_URL = "https://store.steampowered.com/app/784150";
const DEFAULT_YEAR = Number(DEFAULT_YEAR_FIELD);
/** Качество месторождения по умолчанию, %; сохранённое значение пользователя не меняется. */
const DEFAULT_QUALITY = Number(DEFAULT_QUALITY_FIELD);

type LoadFailure = Exclude<LoadResult, { ok: true }>;

/** Число из поля или null, если ввод некорректен. */
function parseField(raw: string, ok: (v: number) => boolean): number | null {
  const v = raw.trim() === "" ? NaN : Number(raw);
  return Number.isFinite(v) && ok(v) ? v : null;
}

/** Группы сетки ресурсов; внутри группы — по названию на текущем языке. */
function groupViews(d: GameData, lang: Lang, t: Dict): ResourceGroupView[] {
  return pickerGroups(d).map(({ key, ids }) => ({
    key,
    title: t[key],
    options: ids
      .map((id) => ({ id, name: resourceName(d, id, lang), otherName: resourceName(d, id, lang === "ru" ? "en" : "ru"), icon: d.resources[id]?.icon }))
      .sort((a, b) => a.name.localeCompare(b.name, lang)),
  })).filter((v) => v.options.length > 0);
}

const sectionOf = (hash: string): Section =>
  hash.startsWith("#settings") ? "settings" : hash === "#help" || hash.startsWith("#help-") ? "help" : "calc";

/** Настройки из settings.v1; если их ещё нет — техника из старого ключа (до M5b.2). */
function initialSettings(saved: Saved): SettingsState {
  const s = loadSettings();
  return Object.keys(s.machines).length === 0 && saved.machines ? { ...s, machines: saved.machines } : s;
}

/** Строка цели в состоянии: ввод + стабильный ключ для списка (общий счётчик для целей-ресурсов и целей-техники). */
type TargetState = TargetInput & { key: number };
type VehicleState = VehicleTargetInput & { key: number };
let nextKey = 1;
/** Ряд строки завода одной строкой: подсказка о снятой модели живёт, пока ряд не изменён. */
const rowSig = (v: VehicleTargetInput): string => `${v.period}:${factoryModelsOf(v).map((m) => m.model).join("|")}`;
const withKey = <T extends object>(t: T): T & { key: number } => ({ ...t, key: nextKey++ });

const NO_VEHICLES: { demands: VehicleDemand[]; errors: VehicleTargetError[] } = { demands: [], errors: [] };

export function App({ saved }: { saved: Saved }) {
  const [lang, setLang] = useState<Lang>(saved.lang ?? defaultLang(navigator.language));
  const [theme, setTheme] = useState<Theme>(saved.theme ?? "system");
  const [tab, setTab] = useState<Tab>(saved.tab ?? "buildings");
  const [hash, setHash] = useState(location.hash);
  const section = sectionOf(hash);
  const [inputs, setInputs] = useState<Inputs>({
    year: saved.year ?? DEFAULT_YEAR_FIELD,
    quality: saved.quality ?? DEFAULT_QUALITY_FIELD,
  });
  // Цели, переопределения производителя и «без излишков» хранятся вместе (targets.v2).
  const [initialChain] = useState(() => loadChain(saved));
  const [draftDamaged, setDraftDamaged] = useState(initialChain.damaged ?? false);
  const [targets, setTargets] = useState<TargetState[]>(() => initialChain.targets.map(withKey));
  const [overrides, setOverrides] = useState<Record<string, string>>(initialChain.recipe);
  const [exactOverrides, setExactOverrides] = useState<Record<string, boolean>>(initialChain.exactLoad);
  // Ручные записи режима: «Уже есть», «Импорт», «Производить» поверх статистики; нет записи — статистика или «Производить».
  const [modes, setModes] = useState<ResourceModes>(initialChain.modes);
  // Цели-техника (этап «Техника», шаг 4, этап 3): каталог vehicles.json грузится лениво — по «+ Техника» и при старте с целями-техникой.
  const [vehTargets, setVehTargets] = useState<VehicleState[]>(() => (initialChain.vehicles ?? []).map(withKey));
  /** Модели, удалённые из целей при сверке с каталогом (нет в данных): предупреждение unknownVehicle до сброса цепочки. */
  const [vehRemoved, setVehRemoved] = useState<string[]>([]);
  /** Одноразовые подсказки под строками завода: модель другого вида линии убрана при загрузке (S-91). sig — ряд на момент подсказки: ряд изменили — подсказка пропадает. */
  const [vehNotes, setVehNotes] = useState<Record<number, { sig: string; texts: string[] }>>({});
  // Статистика сохранения (2.2b): итог в wrsr-chains:stats.v1; «Уже есть» из неё накладывается при расчёте (statsLayer, S-62).
  const [statsState, setStatsState] = useState<StatsState>(() => loadStatsState());
  // Предложение относится только к явной загрузке файла и текущему черновику.
  const [statsYear, setStatsYear] = useState<number | null>(null);
  const yearRevision = useRef(0);
  const dismissStatsYear = () => {
    yearRevision.current++;
    setStatsYear(null);
  };
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState("");
  const [excludeRaw, setExcludeRaw] = useState(saved.excludeRaw ?? DEFAULT_EXCLUDE_RAW);
  const [exactLoad, setExactLoad] = useState(saved.exactLoad ?? DEFAULT_EXACT_LOAD);
  const [excludeTreatmentChemicals, setExcludeTreatmentChemicals] = useState(saved.excludeTreatmentChemicals ?? DEFAULT_EXCLUDE_TREATMENT_CHEMICALS);
  // Путь переработки мусора (вкладка «Мусор»): часть состояния цепочки, хранится в wrsr-chains:v1 и в сохранённой цепочке.
  const [wasteOpts, setWasteOpts] = useState<WasteOptions>(saved.wastePath ?? DEFAULT_WASTE_OPTIONS);
  // Здания сводки «Что подключить» (шаг 6): электростанция, очистные, скважина — тоже часть состояния цепочки.
  const [utilOpts, setUtilOpts] = useState<UtilityOptions>(saved.utilities ?? DEFAULT_UTILITY_OPTIONS);
  const [showWater, setShowWater] = useState(saved.showWater ?? DEFAULT_SHOW_WATER);
  const [warningsOpen, setWarningsOpen] = useState(saved.warningsOpen ?? false);
  // Раздел вкладки «Коммуникации» (шаг 6б): настройка вида, как другие настройки вида.
  const [utilSection, setUtilSection] = useState<UtilitiesSection>(saved.utilitiesSection ?? "power");
  const [vehCostView, setVehCostView] = useState<VehicleCostView>(saved.vehCostView ?? "unit");
  const [vehSort, setVehSortState] = useState<{ field: PickerSort; dir: SortDir }>({ field: saved.vehSort ?? DEFAULT_SORT, dir: saved.vehSortDir ?? DEFAULT_SORT_DIR });
  const warningsId = useId();
  // Вкладка «Схема» (M6.3): панель свёрнута в полосу (хранится) и открыта поверх схемы (не хранится).
  const [schemePanelCollapsed, setSchemePanelCollapsed] = useState(saved.schemePanelCollapsed ?? DEFAULT_SCHEME_PANEL_COLLAPSED);
  const [panelOverlay, setPanelOverlay] = useState(false);
  const panelId = useId();
  const railOpenRef = useRef<HTMLButtonElement>(null);
  const collapseRef = useRef<HTMLButtonElement>(null);
  const sideRef = useRef<HTMLDivElement>(null);
  const [settings, setSettings] = useState<SettingsState>(() => initialSettings(saved));
  // Залежи по шахтам: поля как ввёл пользователь; в хранилище — только верные значения (wrsr-chains:v1, deposits).
  const [depositsInput, setDepositsInput] = useState<DepositsInput>(() => depositsFromSaved(saved.deposits));
  // Данные data.json без модов; data — с включёнными модами (в памяти, SPEC «Моды в браузере»).
  const [base, setBase] = useState<GameData | null>(null);
  const storeRef = useRef<ModStore | null>(null);
  const [mods, setMods] = useState<StoredMod[]>([]);
  const [modsFailed, setModsFailed] = useState(false);
  const [modsLoading, setModsLoading] = useState(false);
  const [modReport, setModReport] = useState<ModLoadReport | null>(null);
  const data = useMemo(() => (base ? mergeMods(base, mods) : null), [base, mods]);
  const labels = useMemo(() => (data ? buildingLabels(data, lang) : null), [data, lang]);
  const {
    vehicleCatalog, vehStatus, ensureVehicles, onRequestVehicles, vehPickItems, vehCardOf, vehPickEmpty, vehFailureText,
  } = useVehicleCatalog(data, mods, lang, labels);
  const [failure, setFailure] = useState<LoadFailure | null>(null);
  const [fixedStock, setStock] = useState(saved.fixedStock);
  const t = useMemo(() => {
    const d = dicts[lang];
    return fixedStock ? {
      ...d, resSrcStats: d.stockSource, resSrcStatsMark: d.stockMark, resSrcStatsHint: d.stockFixed,
      resFromStats: d.stockRestore, resFromStatsHint: d.stockRestoreHint, statsChipOn: d.stockSource,
      modeSrcStats: d.stockAmount, modeSrcManual: d.stockManual, modeBuildManual: d.stockBuild,
    } : d;
  }, [lang, fixedStock]);

  useEffect(() => {
    void Promise.all([loadData(), ModStore.open().catch(() => ModStore.memory())]).then(([r, store]) => {
      storeRef.current = store;
      const list = store.list();
      setMods(list);
      setModsFailed(store.failed);
      if (!r.ok) return setFailure(r);
      // Здания и машины, которых нет в новых данных, молча отбрасываются; здания модов — «в ожидании» (mods/pending.ts).
      const d = mergeMods(r.data, list);
      setSettings((s) => sanitizeSettings(d, s));
      setDepositsInput((x) => pruneDepositsInput(d, x));
      setBase(r.data);
    });
  }, []);

  // Раздел — из адреса (#calc, #settings, #settings-<раздел>, #help-<тема>): работают «назад» и прямые ссылки.
  useEffect(() => {
    const onHash = () => setHash(location.hash);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    const anchor = location.hash.slice(1);
    const el = (SETTINGS_ANCHORS as readonly string[]).includes(anchor) ? document.getElementById(anchor) : null;
    if (el) {
      el.scrollIntoView({ block: "start" });
      el.focus({ preventScroll: true });
    } else window.scrollTo(0, 0);
  }, [section, base]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t.title;
  }, [lang]);
  useEffect(() => applyTheme(theme), [theme]);

  /** Модели другого вида линии убираются из рядов завода (S-91); подсказки — по ключу строки. */
  const reconcileKinds = (list: VehicleState[], catalog: VehiclesFile) => {
    const notes: Record<number, { sig: string; texts: string[] }> = {};
    let changed = false;
    const out = list.map((v) => {
      if (v.queue) return v;
      const all = factoryModelsOf(v);
      const known = all.filter((m) => !isPendingVehicleModel(catalog, m.model));
      if (known.length < 2) return v;
      const checked = dropForeignKinds({ ...v, model: known[0]!.model, models: known }, catalog);
      if (checked.dropped.length === 0) return v;
      const dropped = new Set(checked.dropped);
      const kept = all.filter((m) => !dropped.has(m.model));
      const r = { v: { ...v, model: kept[0]!.model, models: kept }, dropped: checked.dropped };
      changed = true;
      notes[v.key] = { sig: rowSig(r.v), texts: r.dropped.map((id) => fill(t.vehForeignKindRemoved, { model: pickName(findModel(catalog, id), id, lang) })) };
      return r.v;
    });
    return { list: changed ? out : list, notes };
  };
  // Сверка с каталогом: модели нет — строка удаляется с предупреждением; «не считается» — остаётся (пометка в строке).
  // Модель другого вида линии в ряду завода (сохранение) — убирается из ряда с подсказкой под строкой.
  useEffect(() => {
    if (!vehicleCatalog) return;
    const k = reconcileKinds(vehTargets, vehicleCatalog);
    if (k.list !== vehTargets) {
      setVehTargets(k.list);
      setVehNotes((n) => ({ ...n, ...k.notes }));
    }
    const ids = new Set(vehicleCatalog.vehicles.map((v) => v.id));
    const r = pruneUnknownVehicles(k.list, (id) => ids.has(id) || isPendingVehicleModel(vehicleCatalog, id));
    if (r.unknown.length === 0) return;
    setVehRemoved((x) => [...x, ...r.unknown]);
    setVehTargets(r.list);
    if (!r.list.length && !targets.length) setDraftDamaged(true);
  }, [vehicleCatalog]);
  // Пока данные не загружены, настройки не сверены — не перезаписываем ими хранилище.
  useEffect(() => {
    if (data) saveSettings(settings);
  }, [data, settings]);

  const groups = useMemo(() => (data ? groupViews(data, lang, t) : []), [data, lang]);
  const allResources = useMemo(() => groups.flatMap((g) => g.options), [groups]);
  // Отсутствующий в каталоге ресурс нельзя молча заменить первой позицией списка.
  useEffect(() => {
    if (data && targets.some(tg => !data.resources[tg.resource])) {
      setTargets(ts => ts.filter(tg => data.resources[tg.resource]));
      setDraftDamaged(true);
    }
  }, [data]);
  const known = (r: string) => allResources.length === 0 || allResources.some((o) => o.id === r);

  const year = parseField(inputs.year, Number.isInteger);
  const quality = parseField(inputs.quality, (v) => v >= 0 && v <= 100);

  // Залежи для расчёта: только здания из данных; неверные поля подсвечиваются, расчёт держит прошлый результат.
  const dep = useMemo(() => (data ? resolveDeposits(data, depositsInput) : { deposits: {}, errors: {}, invalid: false }), [data, depositsInput]);
  // Цель «N зданий» у ресурса: залежи этого ресурса не используются во всей цепочке (S-50, вариант (г)); «остальные» и их техника остаются.
  const buildingResKey = [...buildingTargetResources(targets.map((tg) => ({ resource: tg.resource, targetMode: tg.targetMode })))].sort().join(",");
  const buildingRes = useMemo(() => new Set(buildingResKey === "" ? [] : buildingResKey.split(",")), [buildingResKey]);
  const chainDeposits = useMemo(() => (data ? withoutDepositGroups(data, dep.deposits, buildingRes) : dep.deposits), [data, dep.deposits, buildingRes]);
  /** Рецепт настроек для цепочки: тип шахты с заданными залежами важнее умолчания из настроек. */
  // Выбор на здании мода, которого нет в данных, — «в ожидании»: хранится, в расчёт не идёт (mods/pending.ts).
  const baseRecipe = useMemo(() => (data ? withoutDepositResources(data, activeChoices(data, settings.recipe), chainDeposits) : settings.recipe), [data, settings.recipe, chainDeposits]);
  const activeOverrides = useMemo(() => (data ? activeChoices(data, overrides) : overrides), [data, overrides]);
  /** Выборы «в ожидании» для пометки: переопределение цепочки важнее записи настроек. */
  const pending = useMemo(() => {
    if (!data) return {};
    const out: Record<string, string> = {};
    for (const [r, id] of Object.entries(pendingChoices(data, settings.recipe))) if (overrides[r] === undefined) out[r] = id;
    return { ...out, ...pendingChoices(data, overrides) };
  }, [data, settings.recipe, overrides]);

  /** Год, качество, техника и залежи для выбора производителя по умолчанию (как в расчёте); null — ввод некорректен. */
  const outOpts = year !== null && quality !== null ? { year, quality: quality / 100, machines: settings.machines, deposits: chainDeposits, modsInAuto: settings.modsInAuto, horseInAuto: settings.horseInAuto, dlcs: settings.dlcs } : null;
  const outKey = outOpts ? JSON.stringify(outOpts) : null;
  const mode = settings.producerMode;
  /**
   * Производитель в расчёте: умолчание из настроек, поверх — переопределения этой цепочки;
   * в режиме «меньше всего рабочих» цель «N зданий» закреплена за фиксированным умолчанием (chainRecipe).
   */
  const targetModesKey = JSON.stringify(targets.map((tg) => [tg.resource, tg.targetMode]));
  // Завод (режим «зданий» цели-техники) считает мощность по штату выбранной линии, поэтому в режиме «меньше всего рабочих»
  // линия вида завода, как и здание цели «N зданий», закреплена за фиксированным умолчанием: автовыбор не подменит её (загрузка 100 %).
  const factoryKinds = useMemo(() => {
    const kinds = new Set<LineKind>();
    if (vehicleCatalog) for (const v of vehTargets) {
      if (v.period !== "buildings") continue;
      // Не фиксировать производителя других целей из-за неактивной очереди.
      if (v.queue?.some(b => !vehicleCatalog.vehicles.some(m => m.id === b.model && m.status === "ok"))) continue;
      const kind = factoryLineKind(vehicleCatalog, factoryModelsOf(v));
      if (kind) kinds.add(kind);
    }
    return [...kinds].sort();
  }, [vehicleCatalog, vehTargets]);
  const factoryKindsKey = factoryKinds.join(",");
  const recipe = useMemo(() => {
    const plain = { ...baseRecipe, ...activeOverrides };
    if (!data || !outOpts) return plain;
    const r = chainRecipe(data, baseRecipe, activeOverrides, targets.map((tg) => ({ resource: tg.resource, targetMode: tg.targetMode })), outOpts, mode);
    if (mode === "minWorkers") {
      for (const k of factoryKindsKey === "" ? [] : (factoryKindsKey.split(",") as LineKind[])) {
        const res = lineResourceId(k);
        if (r[res] !== undefined) continue;
        const p = selectedProducer(data, res, r, outOpts);
        if (p) r[res] = p.id;
      }
    }
    return r;
  }, [data, baseRecipe, activeOverrides, targetModesKey, outKey, mode, factoryKindsKey]);

  // Переопределение, совпавшее с умолчанием (или здание пропало из данных), удаляется.
  useEffect(() => {
    if (data && outOpts) setOverrides((o) => pruneOverrides(data, o, baseRecipe, outOpts, mode));
  }, [data, baseRecipe, outKey, mode]);

  /** Выпуск одного здания выбранного производителя (0 — производителя нет или ввод некорректен). */
  const outOf = (r: string): number => {
    if (!data || !outOpts) return 0;
    const p = selectedProducer(data, r, recipe, outOpts);
    return p ? outputPerBuilding(data, p.id, r, outOpts) : 0;
  };

  // Повторы ресурса из старого сохранения сливаются в одну строку, когда известен выпуск одного здания (S-15).
  useEffect(() => {
    if (data && outOpts) setTargets((ts) => mergeDuplicateTargets(ts, outOf));
  }, [data]);

  const rows: TargetRowView[] = [];
  /** Цели для расчёта; null — хоть одна строка некорректна (расчёт держит прошлый результат). */
  let resolved: ResolvedTarget[] | null = [];
  const shortParts: string[] = [];
  for (const tg of targets) {
    const resource = tg.resource;
    const out = outOf(resource);
    const target = resolveInput(tg, out);
    const name = data ? resourceName(data, resource, lang) : resource;
    const unitPerDay = data ? perDayUnit(data, resource, lang) : t.modePerDay;
    let hint = "";
    if (data && year !== null && quality !== null && out <= 0) hint = t.targetNoProducer;
    else if (tg.targetMode === "buildings" && target.perDay !== null) hint = fill(t.targetPerDay, { value: formatTons(target.perDay, lang), unit: unitPerDay });
    else if (tg.targetMode === "perDay" && target.buildings !== null) hint = fill(t.targetBuildings, { value: formatBuildings(target.buildings, lang, 2) });
    // Цель «N зданий»: здание, по которому посчитано N (то же, что в расчёте), с выбором прямо в панели (S-30).
    const producerId = data && outOpts && tg.targetMode === "buildings" && out > 0 ? selectedProducer(data, resource, recipe, outOpts)?.id : undefined;
    const producer = producerId && data ? targetProducerView(data, resource, producerId, lang, settings.machines, labels ?? undefined, { ...outOpts!, wellQuality: settings.water.quality / 100 }, settings.dlcs) : undefined;
    rows.push({
      key: tg.key, input: { ...tg, resource }, name, icon: data?.resources[resource]?.icon, hint, invalid: target.perDay === null, unitPerDay, unitShort: data ? shortUnit(data, resource, lang) : t.unitT,
      ...(producer ? { producer, overridden: overrides[resource] !== undefined } : {}),
    });
    shortParts.push(
      `${name} ${tg.targetMode === "buildings" && target.buildings !== null ? formatBuildings(target.buildings, lang) : `${targetRaw(tg)} ${tg.targetMode === "buildings" ? t.modeBuildings : unitPerDay}`}`,
    );
    if (target.perDay === null) resolved = null;
    else resolved?.push({ resource, perDay: target.perDay, mode: tg.targetMode, buildings: target.buildings, ...(tg.coversChain ? { coversChain: true } : {}) });
  }
  const invalid: Invalid = { year: year === null, quality: quality === null };

  // Цели-техника: шт/сут по строкам (null — ввод неверен: расчёт держит прошлый результат); разбор по каталогу — спрос и ошибки.
  // Режим «зданий»: N линий на полную мощность → N × темп одной линии выбранного вида (штат — у производителя line:<вид> в цепочке).
  const lineBuilding = (kind: LineKind) => (data && outOpts ? selectedProducer(data, lineResourceId(kind), recipe, outOpts) : undefined);
  const paceOf = (model: string): number | null => (vehicleCatalog ? modelLinePace(vehicleCatalog, model, (k) => lineBuilding(k)?.workers) : null);
  // Режим «зданий» — завод (итерация 3, п. 4): N линий выбранного в recipe здания (то же, что в расчёте цепочки: выбор не зависит от
  // результата, цикла нет). В очереди доли следуют из партий. В режиме долей каждая модель — шт/сут = доля × W / трудодни на штуку.
  const factoryKind = (v: VehicleState): LineKind | null => (vehicleCatalog ? factoryLineKind(vehicleCatalog, factoryModelsOf(v)) : null);
  const factoryWorkers = (v: VehicleState): number => {
    const k = factoryKind(v);
    return k ? (lineBuilding(k)?.workers ?? 0) : 0;
  };
  const pendingVehicleModels = useMemo(
    () => new Set(vehicleCatalog ? vehTargets.flatMap((v) => factoryModelsOf(v).map((m) => m.model)).filter((id) => isPendingVehicleModel(vehicleCatalog, id)) : []),
    [vehicleCatalog, vehTargets],
  );
  const cycles = useMemo(() => {
    const results = new Map<number, ReturnType<typeof factoryCycle>>();
    if (vehicleCatalog) for (const v of vehTargets) {
      if (!v.queue || v.queue.some(b => pendingVehicleModels.has(b.model))) continue;
      results.set(v.key, factoryCycle(vehicleCatalog, { queue: v.queue, lines: vehicleAmount(v) ?? 0, workers: factoryWorkers(v) }));
    }
    return results;
  }, [vehicleCatalog, vehTargets, pendingVehicleModels, data, recipe, outOpts]);
  const vehPerDay = vehTargets.flatMap((v): { model: string; unitsPerDay: number | null }[] => {
    if (v.period !== "buildings") return pendingVehicleModels.has(v.model) ? [] : [{ model: v.model, unitsPerDay: vehiclePerDay(v) }];
    const n = vehicleAmount(v);
    const models = factoryModelsOf(v);
    if (n === null) return models.filter((m) => !pendingVehicleModels.has(m.model)).map((m) => ({ model: m.model, unitsPerDay: null }));
    if (!vehicleCatalog) return models.map((m) => ({ model: m.model, unitsPerDay: 0 }));
    if (v.queue) {
      const result = cycles.get(v.key);
      return result?.ok ? result.cycle.demands : [];
    }
    return factoryTargets(vehicleCatalog, { lines: n, workers: factoryWorkers(v), models });
  });
  const vehInvalid = vehPerDay.some((v) => v.unitsPerDay === null);
  /** Каталог ещё грузится (или загрузка не началась): расчёт ждёт, чтобы цепочка без техники не мелькнула. */
  const vehWaiting = vehTargets.length > 0 && (vehStatus === "idle" || vehStatus === "loading");
  const vehKey = JSON.stringify(vehPerDay);
  const vehResolved = useMemo(() => {
    if (!vehicleCatalog) return NO_VEHICLES;
    const ids = new Set(vehicleCatalog.vehicles.map((v) => v.id));
    const availableTargets = vehTargets.flatMap((v) => factoryModelsOf(v).map((m) => m.model)).filter((id) => ids.has(id) && !pendingVehicleModels.has(id)).map((model) => ({ model, unitsPerDay: 1 }));
    const valid = vehPerDay.filter((v): v is { model: string; unitsPerDay: number } => v.unitsPerDay !== null && ids.has(v.model) && !pendingVehicleModels.has(v.model));
    // Пометка «не считается» не зависит от количества: ошибки — по всем моделям строк.
    const errors = resolveVehicleTargets(vehicleCatalog, availableTargets).errors;
    return { demands: resolveVehicleTargets(vehicleCatalog, valid).demands, errors };
  }, [vehicleCatalog, vehKey, pendingVehicleModels]);
  const vehDemands = vehStatus === "ok" ? vehResolved.demands : [];
  const vehDemandsKey = JSON.stringify(vehDemands);

  // «Покрывает нужды цепочки»: строка цели (панель) и колонка «Режим» вкладки «Ресурсы» меняют одно и то же поле цели.
  const setCovers = (match: (tg: TargetState) => boolean, on: boolean) =>
    setTargets((ts) => ts.map((tg) => {
      if (!match(tg)) return tg;
      const { coversChain: _c, ...rest } = tg;
      return on ? { ...rest, coversChain: true } : rest;
    }));
  const onTargetCovers = (key: number, on: boolean) => setCovers((tg) => tg.key === key, on);
  const patchTarget = (key: number, f: (tg: TargetState) => TargetState) => setTargets((ts) => ts.map((tg) => (tg.key === key ? f(tg) : tg)));
  const onTargetValue = (key: number, v: string) =>
    patchTarget(key, (tg) => (tg.targetMode === "buildings" ? { ...tg, buildings: v } : { ...tg, perDay: v }));
  // Смена режима сохраняет цель: «3 здания» → «3 × выпуск т/день», «10 т/день» → ⌈10 / выпуск⌉ зданий.
  const onTargetMode = (key: number, mode: TargetMode) =>
    patchTarget(key, (tg) => ({ ...switchMode({ ...tg, resource: tg.resource }, mode, outOf(tg.resource)), key }));
  // Ресурс, который уже есть в другой строке: строки сливаются в эту (сумма), повтор удаляется (S-15).
  const onTargetResource = (key: number, r: string) =>
    setTargets((ts) => mergeDuplicateTargets(ts.map((tg) => (tg.key === key ? { ...changeResource(tg, r, outOf(r)), key } : tg)), outOf, key));
  // Всего целей ≥ 1: единственную строку (любого вида) не удалить.
  const onRemoveTarget = (key: number) => setTargets((ts) => ts.filter((tg) => tg.key !== key));
  const patchVehicle = (key: number, f: (v: VehicleState) => VehicleState) => setVehTargets((vs) => vs.map((v) => (v.key === key ? f(v) : v)));
  const onVehAmount = (key: number, amount: string) => patchVehicle(key, (v) => ({ ...v, amount }));
  // Смена периода не пересчитывает число: «12» остаётся «12 в год» (журнал SPEC, 2026-12-10).
  // В «зданий» дробное или нулевое число (линий — целое ≥ 1) заменяется на «1».
  // Из «зданий» в период — только при одной модели, число пересчитывается в эквивалент; в «зданий» — один слот, N = ⌈нужное число линий⌉.
  const onVehPeriod = (key: number, period: VehicleTargetMode) =>
    patchVehicle(key, (v) => switchVehicleMode(v, period, paceOf(v.model)).v);
  // Ряд завода: добавить, заменить, убрать модель, ввести долю. Недопустимое действие (повтор, переполнение) ничего не меняет.
  const patchFactory = (key: number, f: (v: VehicleState) => VehicleState | null) => setVehTargets((vs) => vs.map((v) => (v.key === key ? (f(v) ?? v) : v)));
  const onFactoryMode = (key: number, queued: boolean) => patchFactory(key, v => factoryMode(v, queued));
  const onFactoryMove = (key: number, index: number, delta: number) => patchFactory(key, v => factoryMove(v, index, delta));
  const onFactoryAdd = (key: number, model: string) => patchFactory(key, (v) => factoryAdd(v, model));
  const onFactoryReplace = (key: number, index: number, model: string) => patchFactory(key, (v) => factoryReplace(v, index, model));
  const onFactoryRemove = (key: number, index: number) => patchFactory(key, (v) => factoryRemove(v, index));
  /** Доля из поля: false — ввод недопустим (панель показывает подсказку), строка не меняется. */
  const onFactoryShare = (key: number, index: number, text: string): boolean => {
    const row = vehTargets.find((v) => v.key === key);
    if (!row || factoryShare(row, index, text) === null) return false;
    patchFactory(key, (v) => factoryShare(v, index, text));
    return true;
  };
  // Модель, которая уже есть в другой строке: строки сливаются в первую по порядку (сумма в шт/сут, её период).
  const onVehModel = (key: number, model: string) => setVehTargets((vs) => mergeVehicleTargets(vs.map((v) => (v.key === key ? { ...v, model } : v)), paceOf));
  const onVehRemove = (key: number) => setVehTargets((vs) => vs.filter((v) => v.key !== key));
  const empty = targets.length === 0 && vehTargets.length === 0;
  const startTarget = () => {
    setDraftDamaged(false);
    // В свёрнутой схеме оставляем поле новой цели видимым, не меняя сохранённый режим панели.
    if (empty && tab === "scheme" && schemePanelCollapsed) setPanelOverlay(true);
  };
  const onVehAdd = (model: string): number | null => {
    if (vehTargets.length >= MAX_VEHICLE_TARGETS) return null;
    startTarget();
    const row = withKey(defaultVehicleTarget(model));
    const merged = mergeVehicleTargets([...vehTargets, row], paceOf);
    setVehTargets(merged);
    return merged.includes(row) ? row.key : (merged.find((v) => v.model === model)?.key ?? null);
  };
  const onAddTarget = (resource: string): number | null => {
    if (!known(resource) || targets.some((target) => target.resource === resource)) return null;
    const tg = newTarget(targets, [resource]);
    if (!tg) return null;
    startTarget();
    const row = withKey(tg);
    setTargets((ts) => [...ts, row]);
    return row.key;
  };

  /** Последний верный результат: остаётся на экране при некорректном вводе. */
  const last = useRef<{ result: ChainResult; baseline?: ChainResult; targets: ResolvedTarget[] } | null>(null);
  const resolvedKey = resolved ? JSON.stringify(resolved) : null;
  /** «Уже есть» из статистики (автозаполнение вкл.): ресурс → остаток; накладывается под ручные записи. */
  const localStats = useMemo(
    () => (statsState.autofill && statsState.stats ? statsLayer(statsState.stats.summary, statsState.exportFree) : {}),
    [statsState],
  );
  const stats = effectiveStock(fixedStock, localStats);
  const calc = useMemo(() => {
    if (!data || resolved === null || year === null || quality === null || dep.invalid || vehInvalid || vehWaiting) return null;
    // Цепочка только из техники считается и тогда, когда техника не учтена (ошибка загрузки, «не считается»): видны предупреждения.
    if (resolved.length === 0 && vehTargets.length === 0) return null;
    const chainTargets = resolved.map(({ resource, perDay, coversChain }) => ({ resource, perDay, ...(coversChain ? { coversChain } : {}) }));
    const vehicles = vehDemands.length > 0 ? { vehicles: vehDemands, ...(vehicleCatalog?.lineWaste ? { lineWaste: vehicleCatalog.lineWaste } : {}) } : {};
    const state = { targets: chainTargets, year, quality: quality / 100, settings, recipe, excludeRaw, exactLoad, exactLoadOverrides: exactOverrides, excludeTreatmentChemicals, deposits: chainDeposits, wastePath: checkWasteOptions(data, wasteOpts).options, utilities: checkUtilityOptions(data, utilOpts).options, ...vehicles };
    const input: ChainInput = buildChainInput({ ...state, modes, stats });
    const result = calculateChain(data, input);
    // «Не учтено × N»: тот же расчёт с «Производить» у всех ресурсов; без режимов и статистики он совпадает с основным.
    const anyMode = Object.keys(modes).length > 0 || Object.keys(stats).length > 0;
    const baseline = anyMode ? calculateChain(data, baselineInput(state, result)) : undefined;
    return { result, baseline, targets: resolved, state };
  }, [data, resolvedKey, year, quality, settings, recipe, excludeRaw, exactLoad, exactOverrides, excludeTreatmentChemicals, wasteOpts, utilOpts, dep, modes, stats, vehInvalid, vehWaiting, vehDemandsKey, vehicleCatalog, vehTargets.length > 0]);
  if (empty || calc) last.current = calc;
  const shownCalc = calc ?? last.current;
  const result = shownCalc?.result ?? null;
  const shown = result;
  // «всего M зданий»: внутренний спрос цепочки добавил здания ресурса цели сверх N (S-14: N — здания на вывоз).
  for (const row of rows) {
    const n = Number(row.input.buildings);
    const built = row.producer && Number.isInteger(n) ? totalBuilt(result, row.input.resource, row.producer.id, n) : undefined;
    if (built !== undefined) row.total = fill(t.targetTotal, { value: formatBuildings(built, lang) });
    // «Покрывает нужды цепочки»: цепочке нужно больше цели — строится по внутреннему спросу.
    const rt = row.input.coversChain ? result?.targets.find((x) => x.resource === row.input.resource) : undefined;
    const nd = result?.nodes[row.input.resource];
    if (nd?.isImport && nd.importReason === "dlc" && nd.importDlc) row.coversDlc = fill(t.targetCoversDlc, { dlc: dlcName(t, nd.importDlc) });
    if (rt?.chainNeed !== undefined && rt.chainNeed > rt.perDay * (1 + 1e-9) + 1e-9) row.needMore = fill(t.targetCoversMore, { value: formatTons(rt.chainNeed, lang), unit: row.unitPerDay });
  }
  const vehRows = vehicleRows(vehTargets, vehicleCatalog, vehResolved.errors, result, labels, t, lang, (v) => {
    const kind = factoryKind(v);
    const b = kind ? lineBuilding(kind) : undefined;
    const lineResource = kind ? lineResourceId(kind) : null;
    const producer = data && outOpts && b && lineResource ? targetProducerView(data, lineResource, b.id, lang, settings.machines, labels ?? undefined, { ...outOpts, wellQuality: settings.water.quality / 100 }, settings.dlcs) : undefined;
    return { data, cycle: cycles.get(v.key), workers: b?.workers ?? 0, lineName: b ? (labels?.[b.id]?.short ?? b.id) : "", kind, lineResource, ...(producer ? { producer } : {}), overridden: lineResource !== null && overrides[lineResource] !== undefined };
  }, pendingVehicleModels);
  for (const v of vehRows) {
    const n = vehNotes[v.key];
    if (n && n.sig === rowSig(v.input)) v.notes = n.texts;
  }
  for (const v of vehRows) shortParts.push(`${v.name} ${v.input.amount} ${v.input.period === "buildings" ? t.modeBuildings : v.input.period === "month" ? t.vehPeriodMonth : t.vehPeriodYear}`);
  const flow = useMemo(
    () => (year !== null && quality !== null ? { year, quality: quality / 100, machines: settings.machines, wellQuality: settings.water.quality / 100, deposits: chainDeposits } : undefined),
    [year, quality, settings.machines, settings.water, chainDeposits],
  );
  const baseline = shownCalc?.baseline;
  // Модели целей-техники для «Выпуска» линий и узлов схемы: название, иконка, период цели (этап 5).
  const vehShowTargets = vehRows.flatMap(row => {
    const cycle = row.factory?.cycle;
    if (row.input.queue && !cycle) return [];
    return factoryModelsOf(row.input).map(m => ({ model: m.model, period: row.input.period, cycle }));
  });
  const vehShowsKey = JSON.stringify(vehShowTargets.map(({ model, period }) => [model, period]));
  const vehShows = useMemo(() => vehicleShows(vehicleCatalog, vehShowTargets, lang)
    .map((show, i) => ({ ...show, cycle: vehShowTargets[i]!.cycle })), [vehicleCatalog, vehShowsKey, lang, cycles]);
  const vm0 = useMemo(
    () => (shown && data ? toViewModel(shown, data, lang, { overrides: activeOverrides, flow, modes, stats, ...(baseline ? { baseline } : {}), pending: { recipe: pending, name: (id) => storedBuildingName(mods, id, lang) }, vehicles: vehShows, dlcs: settings.dlcs }) : null),
    [shown, baseline, data, lang, activeOverrides, flow, modes, stats, pending, mods, vehShows],
  );
  const schemeVehicles = useMemo(() => (shown?.vehicles ? { outputs: vehicleOutputs(shown, vehShows, lang), card: vehCardOf } : undefined), [shown, vehShows, lang, vehCardOf]);
  // Предупреждения целей-техника: модель «не считается» (vehicleNotComputed) и удалённые неизвестные модели (unknownVehicle).
  const vehErrorsKey = JSON.stringify(vehResolved.errors);
  const vm = useMemo(() => {
    const extra = vehicleWarnings(vehicleCatalog, vehResolved.errors, vehRemoved, t, lang);
    if (!vm0 || extra.length === 0) return vm0;
    const warningItems = [...vm0.warningItems, ...extra];
    return { ...vm0, warningItems, warnings: warningItems.map((w) => w.text) };
  }, [vm0, vehicleCatalog, vehErrorsKey, vehRemoved, lang]);
  const onProducer = (r: string, id: string) => {
    if (data && outOpts) setOverrides((o) => setOverride(data, o, r, id, baseRecipe, outOpts, mode));
  };
  const onMode = (r: string, e: ModeEntry | null) => setModes((m) => setMode(m, r, e));
  const noProducer = useMemo(() => (data ? noProducerResources(data, settings.dlcs, recipe) : new Set<string>()), [data, settings.dlcs, recipe]);
  const coversKey = JSON.stringify(targets.filter((tg) => tg.coversChain).map(tg => tg.resource));
  const coversDlcKey = JSON.stringify(Object.values(result?.nodes ?? {}).filter((n) => n.isImport && n.importReason === "dlc" && n.importDlc).map((n) => [n.resource, n.importDlc]));
  const modeActions = useMemo(
    () => ({
      modes, stats, format: (v: number) => formatTons(v, lang), goals: new Set(vm?.goals ?? []), noProducer, onMode,
      covers: new Set<string>(JSON.parse(coversKey) as string[]),
      coversDlc: new Map((JSON.parse(coversDlcKey) as [string, DlcId][]).map(([r, d]) => [r, fill(t.targetCoversDlc, { dlc: dlcName(t, d) })])),
      onCovers: (r: string, on: boolean) => setCovers((tg) => tg.resource === r, on),
      onResetOutside: (list: string[]) => setModes((m) => resetModes(m, list)),
    }),
    [modes, stats, lang, vm, noProducer, coversKey, coversDlcKey],
  );
  /** Кнопки сводки и ссылки: вкладка «Коммуникации», нужный раздел. */
  const openSection = (section: UtilitiesSection) => {
    setUtilSection(section);
    setTab("utilities");
  };
  const onExactRow = (r: string, v: boolean) => {
    const id = result?.nodes[r]?.producerId;
    const row = id ? result?.buildings[id] : undefined;
    const resources = row?.jointRefinery ? row.demand.map(d => d.resource) : [r];
    setExactOverrides(o => resources.reduce((next, key) => setExactOverride(next, key, v, exactLoad), o));
  };
  // Общий переключатель: переопределения строк, совпавшие с новым значением, больше не нужны.
  const onExactLoad = (v: boolean) => {
    setExactLoad(v);
    setExactOverrides((o) => pruneExactOverrides(o, v));
  };
  const onResetProducer = (r: string) =>
    setOverrides((o) => {
      const { [r]: _drop, ...rest } = o;
      return rest;
    });
  const cards = useMemo(() => Object.fromEntries((vm?.buildings ?? []).map((r) => [r.id!, r.card])), [vm]);

  // ---- Моды Workshop (v2, этапы 3+4) ----
  const refreshMods = (store: ModStore) => {
    setMods(store.list());
    setModsFailed(store.failed);
  };
  /** Загрузка папки: найденные моды разбираются и пишутся в хранилище; тот же ITEM_ID заменяет прежний. */
  const onLoadMods = async (find: () => Promise<ModSource[]>) => {
    const store = storeRef.current;
    if (!store || !base || modsLoading) return;
    setModsLoading(true);
    try {
      // «Читаю моды…» должно появиться до тяжёлой работы: один кадр интерфейсу.
      await nextFrame();
      const { mods: loaded, report } = await loadMods(await find(), { data: base, previous: (id) => store.get(id), makeIcon: makeModIcon, makeVehicleIcon: makeVehicleModIcon });
      for (const m of loaded) await store.put(m);
      setModReport(report);
    } catch (e) {
      setModReport(loadErrorReport(e));
    } finally {
      refreshMods(store);
      setModsLoading(false);
    }
  };
  const onToggleMod = async (itemId: string, enabled: boolean) => {
    const store = storeRef.current;
    const m = store?.get(itemId);
    if (!store || !m) return;
    await store.put({ ...m, enabled });
    refreshMods(store);
  };
  const onRemoveMod = async (itemId: string) => {
    const store = storeRef.current;
    if (!store) return;
    await store.remove(itemId);
    refreshMods(store);
  };

  // ---- Статистика сохранения (2.2b) ----
  useEffect(() => saveStatsState(statsState), [statsState]);
  const onStatsFile = async (file: File) => {
    if (!data || statsLoading) return;
    dismissStatsYear();
    const revision = yearRevision.current;
    setStatsLoading(true);
    setStatsError("");
    try {
      await nextFrame();
      const r = await readStatsBlob(file, statsResources(data));
      if (r.kind === "ok") {
        setStatsState((s) => ({ ...s, stats: { fileName: file.name, summary: r.summary } }));
        const savedYear = r.summary.last.year;
        if (revision === yearRevision.current && year !== null && savedYear !== year) setStatsYear(savedYear);
      } else setStatsError(r.kind === "empty" ? t.statsErrEmpty : t.statsErrNotStats);
    } catch {
      setStatsError(t.statsErrRead);
    } finally {
      setStatsLoading(false);
    }
  };
  // Значения из статистики не хранятся в modes: смена файла, экспорта или автозаполнения пересчитывает слой сама.
  const onStatsExportFree = (on: boolean) => setStatsState((s) => ({ ...s, exportFree: on }));
  const onStatsAutofill = (on: boolean) => setStatsState((s) => ({ ...s, autofill: on }));
  const onStatsForget = () => {
    dismissStatsYear();
    setStatsState((s) => ({ ...s, stats: null }));
  };
  const statsDate = statsState.stats ? statsDateText(statsState.stats.summary.last, lang) : "";
  const statsLine: StatsLineView | null = statsState.stats
    ? {
        text: fill(t.statsLine, { date: statsDate, file: statsState.stats.fileName, days: statsState.stats.summary.days }),
        ...(statsState.stats.summary.short ? { short: fill(t.statsStatusShort, { days: statsState.stats.summary.days }) } : {}),
        autofill: statsState.autofill,
        onAutofill: onStatsAutofill,
        exportFree: statsState.exportFree,
        onExportFree: onStatsExportFree,
      }
    : null;
  const statsMark: StatsMark | undefined = fixedStock ? { kind: "on", text: t.stockFixed } : !statsState.stats
    ? undefined
    : statsState.stats.summary.short
      ? { kind: "short", text: fill(t.statsStatusShort, { days: statsState.stats.summary.days }) }
      : statsState.autofill
        ? { kind: "on", text: fill(t.statsStatusOn, { date: statsDate }) }
        : { kind: "off", text: fill(t.statsStatusOff, { date: statsDate }) };
  const statsShown = useMemo(
    () => (data && statsState.stats && section === "settings" ? statsView(data, statsState.stats, statsState.exportFree, lang) : null),
    [data, statsState, section, lang],
  );

  // ---- Сохранённые цепочки (v2, этап 2) ----
  /** Текущее состояние цепочки в формах хранилища (как в снимке). */
  const localActive = !!(statsState.stats && statsState.autofill);
  const canFreeze = !!calc && localActive && (!vehTargets.length || !!vehicleCatalog);
  const conditions = useMemo(() => data && (fixedStock || canFreeze)
    ? stockConditions(data, settings, vehTargets.length ? vehicleCatalog ?? undefined : undefined) : undefined,
    [data, fixedStock, canFreeze, settings, vehTargets.length, vehicleCatalog]);
  const stockWarning = fixedStock && conditions ? stockWarnings(t, fixedStock, conditions) : "";
  const availableStock = !fixedStock && canFreeze && calc && conditions
    ? freezeStock(calc.result, localStats, conditions) : undefined;
  const [stockStatus, setStockStatus] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!stockStatus) return;
    const timer = setTimeout(() => setStockStatus(null), 5500);
    return () => clearTimeout(timer);
  }, [stockStatus]);
  const refreshStock = () => {
    if (!data || !calc || !conditions || !canFreeze || !fixedStock) return;
    // Новые остатки могут изменить набор участвующих ресурсов.
    const local = calculateChain(data, buildChainInput({ ...calc.state, modes, stats: localStats }));
    const next = freezeStock(local, localStats, conditions);
    const ids = new Set([...Object.keys(next.amounts), ...Object.keys(fixedStock.amounts)]);
    const changed = [...ids].filter(id => next.amounts[id] !== fixedStock.amounts[id]).length;
    if (changed || stockWarning) setStock(next);
    setStockStatus({ text: changed ? fill(t.stockChanged, { n: changed }) : stockWarning ? t.stockConditions : t.stockSame });
  };
  const chainState: ChainSnapshotState = chainStateOf(
    { ...inputs, fixedStock, excludeRaw, exactLoad, excludeTreatmentChemicals, wastePath: wasteOpts, utilities: utilOpts, deposits: depositsToSaved(depositsInput) },
    { targets, recipe: overrides, exactLoad: exactOverrides, modes, vehicles: vehTargets },
  );
  /** Переопределение, совпавшее с умолчанием при текущих настройках, не делает цепочку изменённой. */
  const pruneRecipe = data && outOpts ? (r: Record<string, string>) => pruneOverrides(data, r, baseRecipe, outOpts, mode) : undefined;
  /** Состояние цепочки целиком из снимка; остальные поля wrsr-chains:v1 не трогаются (их пишет тот же эффект из своих состояний). */
  const applySnapshot = (st: ChainSnapshotState) => {
    dismissStatsYear();
    setDraftDamaged(false);
    setTargets(mergeDuplicateTargets(st.targets.map(withKey), outOf));
    // Цели-техника — из снимка («Новая цепочка» — пусто); повтор модели сливается в первую строку, как в панели.
    // Каталог не загружен — записи «в ожидании»: загрузка начнётся сама (needVehicles), сверка — эффектом каталога.
    const merged = mergeVehicleTargets(st.vehicleTargets).map(withKey);
    const k = vehicleCatalog ? reconcileKinds(merged, vehicleCatalog) : { list: merged, notes: {} };
    setVehTargets(k.list);
    setVehNotes(k.notes);
    setVehRemoved([]);
    setOverrides(st.recipe);
    setExactOverrides(st.exactLoadByResource);
    setStockStatus(null);
    setStock(st.fixedStock);
    setModes(st.modeByResource);
    setExcludeRaw(st.excludeRaw);
    setExactLoad(st.exactLoad);
    setExcludeTreatmentChemicals(st.excludeTreatmentChemicals);
    setWasteOpts(st.wastePath);
    setUtilOpts(st.utilities);
    setInputs({ year: st.year, quality: st.quality });
    setDepositsInput(depositsFromSaved(st.deposits));
  };
  const library = useChainLibrary({
    data, lang, mods, onToggleMod, vehicleCatalog, ensureVehicles, initialId: saved.currentChainId,
    chainState, availableStock, setStock, pruneRecipe, applySnapshot,
  });
  const { currentChainId, listNeedsVehicles } = library;
  const needVehicles = vehTargets.length > 0 || listNeedsVehicles;
  useEffect(() => {
    if (needVehicles && vehStatus === "idle") onRequestVehicles();
  }, [needVehicles, vehStatus]);
  useEffect(
    () => save({ lang, theme, tab, ...inputs, excludeRaw, exactLoad, excludeTreatmentChemicals, wastePath: wasteOpts, utilities: utilOpts, showWater, schemePanelCollapsed, warningsOpen, utilitiesSection: utilSection, deposits: depositsToSaved(depositsInput), currentChainId, fixedStock, vehCostView, vehSort: vehSort.field, vehSortDir: vehSort.dir }),
    [lang, theme, tab, inputs, excludeRaw, exactLoad, excludeTreatmentChemicals, wasteOpts, utilOpts, showWater, schemePanelCollapsed, warningsOpen, utilSection, depositsInput, currentChainId, fixedStock, vehCostView, vehSort],
  );
  // Пока данные не загружены, переопределения не сверены — цели пишем, а переопределения берём как прочитали.
  useEffect(() => {
    // Не затираем повреждённую запись пустым состоянием при запуске.
    if (draftDamaged && empty) return;
    saveChain(targets, overrides, exactOverrides, modes, vehTargets);
  }, [targets, overrides, exactOverrides, modes, vehTargets, draftDamaged, empty]);

  // «Залежи по шахтам»: шахты цепочки (производители узлов; у исключённого сырья — здание, которое строилось бы)
  // и типы с залежами, которые не используются (для их ресурса в цепочке выбрано другое здание).
  const depositChain = useMemo(() => {
    if (!data || !result) return { chainIds: [] as string[], unused: {} as Record<string, string>, byTarget: new Set<string>() };
    const producerOf: Record<string, string> = {};
    for (const node of Object.values(result.nodes)) {
      const id = node.producerId ?? (node.isRaw && outOpts ? selectedProducer(data, node.resource, recipe, outOpts)?.id : undefined);
      if (id !== undefined) producerOf[node.resource] = id;
    }
    // Типы с залежами в узле (S-49) — тоже шахты цепочки, даже если узел посчитан другим типом (дополнительные шахты).
    const groupTypesOf = (r: string) => result.nodes[r]?.deposits?.groups.map((g) => g.buildingId) ?? [];
    const chainIds = [...new Set([...Object.values(producerOf), ...Object.keys(producerOf).flatMap(groupTypesOf)])].filter((id) => isDepositBuilding(data, id));
    const unused: Record<string, string> = {};
    const byTarget = new Set<string>();
    for (const id of Object.keys(dep.deposits)) {
      const r = data.buildings[id]?.production[0]?.resource;
      const p = r !== undefined ? producerOf[r] : undefined;
      if (!hasDepositGroups(id, dep.deposits) || r === undefined) continue;
      // Залежи типа не используются, если узел его не строит: выбрано другое здание (S-49: типы с залежами работают вместе).
      if (p !== undefined && p !== id && !groupTypesOf(r).includes(id)) unused[id] = r;
      else if (buildingRes.has(r)) {
        unused[id] = r;
        byTarget.add(id);
      }
    }
    return { chainIds, unused, byTarget };
  }, [data, result, recipe, outKey, dep.deposits, buildingRes]);
  // «Добавить шахту…»: справа работники и выпуск, рядом карточка здания — как в списке производителей (2.2c).
  const depositPick = (id: string) =>
    data ? { side: pickSide(data, id, undefined, flow, lang), ...(flow ? { card: buildingCard(data, id, undefined, flow, lang, labels ?? undefined) } : {}) } : {};
  const depositsBlock = useMemo(
    () => (data ? depositsView(data, depositsInput, depositChain.chainIds, inputs.quality, dep.errors, depositChain.unused, lang, settings.dlcs, depositChain.byTarget, settings.machines) : null),
    [data, depositsInput, depositChain, inputs.quality, dep, lang, settings.dlcs, settings.machines],
  );

  // Вкладка «Схема»: панель свёрнута в полосу, результаты — на всю ширину окна (M6.3); на «Таблице» — как раньше.
  const rail = !empty && section === "calc" && tab === "scheme" && schemePanelCollapsed;
  const overlay = rail && panelOverlay;
  useEffect(() => {
    if (!rail) setPanelOverlay(false);
  }, [rail]);
  // Панель поверх схемы: фокус — на «Свернуть»; Esc (если его не забрал список внутри) и щелчок по результатам закрывают.
  useEffect(() => {
    if (!overlay) return;
    if (!sideRef.current?.contains(document.activeElement)) collapseRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      setPanelOverlay(false);
      railOpenRef.current?.focus({ preventScroll: true });
    };
    // Списки и карточки рисуются в <body> (портал): закрываем только по щелчку в области результатов.
    const onDown = (e: PointerEvent) => {
      const el = e.target as Element | null;
      if (el?.closest?.(".results") && !sideRef.current?.contains(el)) setPanelOverlay(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [overlay]);
  const onCollapsePanel = () => {
    setSchemePanelCollapsed(true);
    setPanelOverlay(false);
    // После свёртки кнопка «Свернуть» исчезает: фокус — на «Параметры» в полосе (она появится после отрисовки).
    requestAnimationFrame(() => railOpenRef.current?.focus({ preventScroll: true }));
  };
  const onPinPanel = () => {
    setSchemePanelCollapsed(false);
    setPanelOverlay(false);
  };

  const settingsYear = year ?? DEFAULT_YEAR;
  const settingsQuality = (quality ?? DEFAULT_QUALITY) / 100;
  const machineRows = useMemo(() => (data ? machineSettingsRows(data, settings.machines, lang, mods) : []), [data, settings, lang, mods]);
  const producers = useMemo(
    () => (data && section === "settings" ? producerChoices(data, settings, { year: settingsYear, quality: settingsQuality }, lang, (id) => storedBuildingName(mods, id, lang), true) : []),
    [data, settings, settingsYear, settingsQuality, lang, section, mods],
  );
  const modList = useMemo(() => (base ? modViews(mods, base, lang) : []), [mods, base, lang]);
  const modReportView = useMemo(() => (modReport ? reportView(modReport, lang) : undefined), [modReport, lang]);
  const changed = settingsChanged(settings);

  const status = data ? fill(t.status, { build: data.gameBuild || "?", date: data.generatedAt }) : undefined;

  let notReady;
  if (failure) {
    const text = failure.error === "fetch" ? fill(t.loadFailed, { detail: failure.detail })
      : failure.error === "structure" ? t.dataErrStructure
      : fill(t.badSchema, { got: failure.got, expected: SCHEMA_VERSION });
    notReady = <p class="error" role="alert">{text}</p>;
  } else if (!data) {
    notReady = <p class="muted" role="status">{t.loading}</p>;
  }

  let main;
  if (section === "help") {
    main = <Help t={t} hash={hash} />;
  } else if (section === "settings") {
    main = (
      <main class="settings-layout">
        {notReady ?? (
          <Settings
            t={t}
            year={settingsYear}
            water={settings.water}
            onWater={(w) => setSettings((s) => ({ ...s, water: w }))}
            table={settings.table}
            onTable={(tb) => setSettings((s) => ({ ...s, table: tb }))}
            machineRows={machineRows}
            producers={producers}
            producerMode={settings.producerMode}
            onProducerMode={(m) => setSettings((s) => setProducerMode(data!, s, m, { year: settingsYear, quality: settingsQuality }))}
            changed={changed}
            onMachine={(id: string, choice: MachineChoice) => setSettings((s) => ({ ...s, machines: { ...s.machines, [id]: choice } }))}
            onProducer={(r, id) => setSettings((s) => setRecipe(data!, s, r, id, { year: settingsYear, quality: settingsQuality }))}
            onClearProducer={(r) => setSettings((s) => ({ ...s, recipe: Object.fromEntries(Object.entries(s.recipe).filter(([k]) => k !== r)) }))}
            onReset={() => setSettings(emptySettings())}
            modsInAuto={settings.modsInAuto}
            onModsInAuto={(on) => setSettings((s) => ({ ...s, modsInAuto: on }))}
            horseInAuto={settings.horseInAuto}
            onHorseInAuto={(on) => setSettings((s) => ({ ...s, horseInAuto: on }))}
            dlcs={settings.dlcs}
            onDlc={(dlc, on) => setSettings((s) => setDlc(s, dlc, on))}
            mods={{
              mods: modList, notPersistent: modsFailed, loading: modsLoading, report: modReportView,
              onEntries: (entries) => void onLoadMods(() => sourcesFromEntries(entries)),
              onFiles: (files) => void onLoadMods(async () => sourcesFromIndex(indexFileList(files))),
              onToggle: (id, on) => void onToggleMod(id, on),
              onRemove: (id) => void onRemoveMod(id),
            }}
            stats={{
              view: statsShown,
              yearChoice: statsYear !== null && year !== null ? {
                current: year, saved: statsYear,
                onChoose: (accept) => {
                  if (accept) setInputs((s) => ({ ...s, year: String(statsYear) }));
                  dismissStatsYear();
                },
              } : undefined,
              loading: statsLoading,
              ...(statsError ? { error: statsError } : {}),
              autofill: statsState.autofill,
              onAutofill: onStatsAutofill,
              onFile: (f) => void onStatsFile(f),
              onForget: onStatsForget,
            }}
          />
        )}
      </main>
    );
  } else {
    const vehNotice = (
      <>
        {vehStatus === "error" && vehTargets.length > 0 && (
          <div class="veh-error" role="alert">
            <p class="error">{fill(t.vehiclesLoadFailed, { reason: vehFailureText })}</p>
            <button type="button" class="btn btn-sm" onClick={onRequestVehicles}>{t.retry}</button>
          </div>
        )}
        {vehWaiting && vm && <p class="muted" role="status">{t.vehiclesLoading}</p>}
      </>
    );
    const body = notReady ?? (empty ? (
      <div class="chain-start" role="status">
        <h2>{t.firstTarget}</h2>
        <p>{fill(t.firstTargetHint, { resource: t.addResourceTarget, vehicle: t.addVehicleTarget, panel: t.panelTitle })}</p>
      </div>
    ) : !vm ? <p class="muted" role="status">{vehWaiting ? t.vehiclesLoading : t.loading}</p> : (
      <>
        {fixedStock && (
          <section class="stock-notice" aria-label={t.stockFixed}>
            <strong>{t.stockFixed}</strong> {t.stockNotice} {!localActive && t.stockInactive}
            {stockWarning && <div class="warn" role="alert">{stockWarning}</div>}
            <div class="stock-actions">
              <button type="button" class="btn btn-sm" onClick={() => { setStockStatus(null); setStock(undefined); }}>{t.stockLocal}</button>
              {canFreeze && <button type="button" class="btn btn-sm" onClick={refreshStock}>{t.stockRefresh}</button>}
              <HelpLink t={t} topic="stats" />
            </div>
            <div role="status" aria-live="polite">{stockStatus?.text}</div>
          </section>
        )}
        {vehNotice}
        <Summary t={t} vm={vm} warnings={{ open: warningsOpen, onToggle: setWarningsOpen, id: warningsId }} connect={{ onSection: openSection }} />
        {warningsOpen && vm.warningItems.length > 0 && <WarningsList t={t} items={vm.warningItems} id={warningsId} />}
        <TableOptions t={t} excludeRaw={excludeRaw} exactLoad={exactLoad} excludeTreatmentChemicals={excludeTreatmentChemicals} skippedChemicals={vm.skippedChemicals} onExcludeRaw={setExcludeRaw} onExactLoad={onExactLoad} onExcludeTreatmentChemicals={setExcludeTreatmentChemicals} />
        <Tabs
          t={t}
          tab={tab}
          onTab={setTab}
          statsMark={statsMark}
          extra={{ buildings: <TableView t={t} detail={settings.table.detail} onDetail={(d) => setSettings((s) => ({ ...s, table: { ...s.table, detail: d } }))} /> }}
        >
          {{
            scheme: shown && data ? (
              <Scheme t={t} lang={lang} data={data} result={shown} cards={cards} nameMode={settings.table.buildingName} showWater={showWater} onShowWater={setShowWater} {...(schemeVehicles ? { vehicles: schemeVehicles } : {})} />
            ) : null,
            buildings: (
              <ModelCardContext.Provider value={vehCardOf}>
                <BuildingsTable t={t} vm={vm} nameMode={settings.table.buildingName} detail={settings.table.detail} onProducer={onProducer} onResetProducer={onResetProducer} onExactRow={onExactRow} mode={modeActions} onWater={() => openSection("water")} />
              </ModelCardContext.Provider>
            ),
            resources: <ResourcesTab frozen={!!fixedStock} t={t} rows={vm.resources} mode={modeActions} stats={statsLine} settingsHref={`#${STATS_ANCHOR}`} />,
            waste: vm.waste ? <WasteTab t={t} w={vm.waste} {...(vm.wastePath ? { onPath: () => openSection("waste") } : {})} /> : <p class="muted">{t.wasteNone}</p>,
            utilities: data ? (
              <UtilitiesTab
                t={t}
                lang={lang}
                data={data}
                section={utilSection}
                onSection={setUtilSection}
                {...(vm.utilities ? { view: vm.utilities } : {})}
                utilityOptions={utilOpts}
                onUtilityOptions={setUtilOpts}
                path={vm.wastePath}
                scheme={vm.wasteScheme}
                wasteOptions={wasteOpts}
                onWasteOptions={setWasteOpts}
                onByBuildings={() => setTab("waste")}
                icons={{ power: vm.icons.power, workers: vm.icons.workers, drinking: vm.icons.drinking, sewage: vm.icons.sewage }}
                {...(vm.waste ? { waste: vm.waste } : {})}
                treatment={vm.buildings.some(r => r.treatment) ?
                  <ModelCardContext.Provider value={vehCardOf}>
                    <BuildingsTable t={t} vm={vm} only="treatment" nameMode={settings.table.buildingName} detail={settings.table.detail} onProducer={onProducer} onResetProducer={onResetProducer} onExactRow={onExactRow} mode={modeActions} />
                  </ModelCardContext.Provider>
                : undefined}
                wells={vm.buildings.some(r => r.well) ?
                  <ModelCardContext.Provider value={vehCardOf}>
                    <BuildingsTable t={t} vm={vm} only="wells" nameMode={settings.table.buildingName} detail={settings.table.detail} onProducer={onProducer} onResetProducer={onResetProducer} onExactRow={onExactRow} mode={modeActions} />
                  </ModelCardContext.Provider>
                : undefined}
              />
            ) : null,
          }}
        </Tabs>
      </>
    ));
    const layoutClass = rail ? `layout layout-rail${overlay ? " panel-open" : ""}` : "layout";
    main = (
      <main class={layoutClass}>
        <div class="side" ref={sideRef}>
          {rail && (
            <PanelRail t={t} rows={rows} labels={shortParts} vehicles={vehRows.map((v, i) => ({ key: v.key, icon: v.icon, label: shortParts[rows.length + i] ?? v.name }))} open={overlay} controls={panelId} openRef={railOpenRef} onOpen={() => setPanelOverlay((o) => !o)}
              chains={data ? library.rail : undefined} />
          )}
          <InputPanel
            id={panelId}
            collapseRef={collapseRef}
            dock={!empty && section === "calc" && tab === "scheme" ? { overlay, onPin: onPinPanel, onCollapse: onCollapsePanel } : undefined}
            t={t}
            inputs={inputs}
            invalid={invalid}
            rows={rows}
            groups={groups}
            targetsShort={shortParts.join(" · ")}
            status={status}
            onInputs={(patch) => {
              if (patch.year !== undefined) dismissStatsYear();
              setInputs((s) => ({ ...s, ...patch }));
            }}
            onTargetValue={onTargetValue}
            onTargetMode={onTargetMode}
            onTargetCovers={onTargetCovers}
            onTargetResource={onTargetResource}
            onRemoveTarget={onRemoveTarget}
            onAddTarget={onAddTarget}
            onProducer={onProducer}
            onResetProducer={onResetProducer}
            vehicles={{
              rows: vehRows,
              picker: { items: vehPickItems, empty: vehPickEmpty, lang, card: vehCardOf, catName: (id: string) => catLabel(t, lang, vehicleCatalog?.cats, id), costView: vehCostView, onCostView: setVehCostView, sort: vehSort, onSort: setVehSortState, dlcs: settings.dlcs },
              onRequest: onRequestVehicles,
              onAmount: onVehAmount,
              onPeriod: onVehPeriod,
              onModel: onVehModel,
              onFactoryMode,
              onFactoryMove,
              onFactoryAdd,
              onFactoryReplace,
              onFactoryRemove,
              onFactoryShare,
              onRemove: onVehRemove,
              onAdd: onVehAdd,
            }}
            chain={data ? library.bar : undefined}
            deposits={
              depositsBlock
                ? { view: depositsBlock, general: inputs.quality, rawExcluded: excludeRaw && depositsBlock.setCount > 0, onChange: setDepositsInput, pick: depositPick }
                : undefined
            }
          />
        </div>
        <div class="results" aria-busy={!empty && !vm && !failure}>
          {draftDamaged && <p class="error" role="alert">{t.draftDamaged}</p>}
          {body}
        </div>
      </main>
    );
  }

  return (
    <>
      <Header t={t} section={section} theme={theme} onToggleLang={() => setLang((l) => (l === "ru" ? "en" : "ru"))} onTheme={setTheme} />
      {main}
      {library.dialog && <ChainsDialog {...library.dialog} />}
      <footer class="app-footer">
        <p>
          {t.footer} <a href={STEAM_URL} target="_blank" rel="noopener">{t.steam}</a>
        </p>
        <p>{t.iconsCredit}</p>
        <p>{t.takedown}</p>
      </footer>
    </>
  );
}
