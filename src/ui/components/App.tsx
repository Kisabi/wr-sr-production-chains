import { useEffect, useId, useMemo, useRef, useState } from "preact/hooks";
import { calculateChain, hasDepositGroups, outputPerBuilding, selectedProducer, type ChainInput, type ChainResult, type GameData, type MachineChoice } from "../../core";
import { dicts, fill, type Dict, type Lang } from "../../i18n";
import { loadData, SCHEMA_VERSION, type LoadResult } from "../data";
import { depositsFromSaved, depositsToSaved, depositsView, isDepositBuilding, pruneDepositsInput, resolveDeposits, withoutDepositResources, type DepositsInput } from "../deposits";
import { indexFileList, nextFrame, sourcesFromEntries, sourcesFromIndex, type ModSource } from "../mods/files";
import { makeModIcon } from "../mods/icon";
import { loadErrorReport, loadMods, type ModLoadReport } from "../mods/load";
import { mergeMods, storedBuildingName } from "../mods/merge";
import { activeChoices, pendingChoices } from "../mods/pending";
import { ModStore, type StoredMod } from "../mods/store";
import { modViews, neededModsNotice, reportView } from "../mods/view";
import { formatBuildings, formatTons } from "../format";
import { buildingLabels, defaultLang, perDayUnit, resourceName } from "../names";
import { RESOURCE_GROUPS, resourceGroups, type ResourceGroup } from "../resourceGroups";
import {
  emptySettings,
  loadSettings,
  machineSettingsRows,
  producerChoices,
  sanitizeSettings,
  saveSettings,
  setProducerMode,
  setRecipe,
  settingsChanged,
  waterOptions,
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
  type TargetMode,
} from "../storage";
import { chainRows, chainSlot, newChainOutcome } from "../chainsView";
import { downloadText } from "../download";
import {
  bundleFileName,
  chainFileName,
  chainStateOf,
  defaultChainName,
  exportBundleText,
  exportChainText,
  emptyChainState,
  importChains,
  isChainModified,
  newChainId,
  overwriteChain,
  parseErrorText,
  parseImportText,
  readSavedChains,
  removeChain,
  renameChain,
  resolveSnapshot,
  saveAsNew,
  warningText,
  writeSavedChains,
  type ChainSnapshot,
  type ChainSnapshotState,
  type ChainWarning,
} from "../savedChains";
import {
  chainRecipe,
  changeResource,
  loadChain,
  mergeDuplicateTargets,
  newTarget,
  pruneExactOverrides,
  pruneOverrides,
  resolveInput,
  saveChain,
  setExactOverride,
  setOverride,
  switchMode,
  targetRaw,
  totalBuilt,
  type ResolvedTarget,
  type TargetInput,
} from "../targets";
import { applyTheme, type Theme } from "../theme";
import { targetProducerView, toViewModel } from "../viewModel";
import { Header, type Section } from "./Header";
import { ChainsDialog, type DialogMessage } from "./Chains";
import { InputPanel, PanelRail, type Inputs, type Invalid, type TargetRowView } from "./InputPanel";
import type { ResourceGroupView } from "./ResourcePicker";
import { BuildingsTable, Extras, RawInputs, Summary, TableOptions, Tabs } from "./Results";
import { Scheme } from "./Scheme";
import { MACHINES_ANCHOR, Settings } from "./Settings";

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

const GROUP_TITLE: Record<ResourceGroup, "groupRaw" | "groupIntermediate" | "groupProduct"> = {
  raw: "groupRaw",
  intermediate: "groupIntermediate",
  product: "groupProduct",
};

/** Группы сетки ресурсов; внутри группы — по названию на текущем языке. */
function groupViews(d: GameData, lang: Lang, t: Dict): ResourceGroupView[] {
  const g = resourceGroups(d);
  return RESOURCE_GROUPS.map((key) => ({
    key,
    title: t[GROUP_TITLE[key]],
    options: g[key]
      .map((id) => ({ id, name: resourceName(d, id, lang), icon: d.resources[id]?.icon }))
      .sort((a, b) => a.name.localeCompare(b.name, lang)),
  })).filter((v) => v.options.length > 0);
}

const sectionOf = (hash: string): Section => (hash.startsWith("#settings") ? "settings" : "calc");

/** Настройки из settings.v1; если их ещё нет — техника из старого ключа (до M5b.2). */
function initialSettings(saved: Saved): SettingsState {
  const s = loadSettings();
  return Object.keys(s.machines).length === 0 && saved.machines ? { ...s, machines: saved.machines } : s;
}

/** Строка цели в состоянии: ввод + стабильный ключ для списка. */
type TargetState = TargetInput & { key: number };
let nextKey = 1;
const withKey = (t: TargetInput): TargetState => ({ ...t, key: nextKey++ });

export function App({ saved }: { saved: Saved }) {
  const [lang, setLang] = useState<Lang>(saved.lang ?? defaultLang(navigator.language));
  const [theme, setTheme] = useState<Theme>(saved.theme ?? "system");
  const [tab, setTab] = useState<Tab>(saved.tab ?? "table");
  const [section, setSection] = useState<Section>(sectionOf(location.hash));
  const [inputs, setInputs] = useState<Inputs>({
    year: saved.year ?? DEFAULT_YEAR_FIELD,
    quality: saved.quality ?? DEFAULT_QUALITY_FIELD,
  });
  // Цели, переопределения производителя и «без излишков» хранятся вместе (targets.v2).
  const [initialChain] = useState(() => loadChain(saved));
  const [targets, setTargets] = useState<TargetState[]>(() => initialChain.targets.map(withKey));
  const [overrides, setOverrides] = useState<Record<string, string>>(initialChain.recipe);
  const [exactOverrides, setExactOverrides] = useState<Record<string, boolean>>(initialChain.exactLoad);
  const [excludeRaw, setExcludeRaw] = useState(saved.excludeRaw ?? DEFAULT_EXCLUDE_RAW);
  const [exactLoad, setExactLoad] = useState(saved.exactLoad ?? DEFAULT_EXACT_LOAD);
  const [excludeTreatmentChemicals, setExcludeTreatmentChemicals] = useState(saved.excludeTreatmentChemicals ?? DEFAULT_EXCLUDE_TREATMENT_CHEMICALS);
  const [showWater, setShowWater] = useState(saved.showWater ?? DEFAULT_SHOW_WATER);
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
  // Сохранённые цепочки (v2, этап 2): список (wrsr-chains:saved.v1) пишется только по действию пользователя.
  const [savedChains, setSavedChains] = useState(() => readSavedChains());
  const [currentChainId, setCurrentChainId] = useState<string | undefined>(saved.currentChainId);
  const [chainsDialog, setChainsDialog] = useState<{ focus?: "saveAs"; opener: { current: HTMLElement | null } } | null>(null);
  const [chainMessages, setChainMessages] = useState<DialogMessage[]>([]);
  const [chainStatus, setChainStatus] = useState("");
  /** «Сохранить и продолжить» у «Новой цепочки» открыл «Сохранить как…»: после сохранения — сброс. */
  const [newAfterSave, setNewAfterSave] = useState(false);
  const [chainError, setChainError] = useState("");
  const chainsBtnRef = useRef<HTMLButtonElement>(null);
  const chainSaveRef = useRef<HTMLButtonElement>(null);
  const railChainsRef = useRef<HTMLButtonElement>(null);
  // Данные data.json без модов; data — с включёнными модами (в памяти, SPEC «Моды в браузере»).
  const [base, setBase] = useState<GameData | null>(null);
  const storeRef = useRef<ModStore | null>(null);
  const [mods, setMods] = useState<StoredMod[]>([]);
  const [modsFailed, setModsFailed] = useState(false);
  const [modsLoading, setModsLoading] = useState(false);
  const [modReport, setModReport] = useState<ModLoadReport | null>(null);
  const data = useMemo(() => (base ? mergeMods(base, mods) : null), [base, mods]);
  const [failure, setFailure] = useState<LoadFailure | null>(null);
  const t = dicts[lang];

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

  // Раздел — из адреса (#calc, #settings, #settings-machines): работают «назад» и прямые ссылки.
  useEffect(() => {
    const onHash = () => setSection(sectionOf(location.hash));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    const anchor = location.hash.slice(1);
    const el = anchor === MACHINES_ANCHOR ? document.getElementById(anchor) : null;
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
  useEffect(
    () => save({ lang, theme, tab, ...inputs, excludeRaw, exactLoad, excludeTreatmentChemicals, showWater, schemePanelCollapsed, deposits: depositsToSaved(depositsInput), currentChainId }),
    [lang, theme, tab, inputs, excludeRaw, exactLoad, excludeTreatmentChemicals, showWater, schemePanelCollapsed, depositsInput, currentChainId],
  );
  // Пока данные не загружены, переопределения не сверены — цели пишем, а переопределения берём как прочитали.
  useEffect(() => saveChain(targets, overrides, exactOverrides), [targets, overrides, exactOverrides]);
  // Пока данные не загружены, настройки не сверены — не перезаписываем ими хранилище.
  useEffect(() => {
    if (data) saveSettings(settings);
  }, [data, settings]);

  const groups = useMemo(() => (data ? groupViews(data, lang, t) : []), [data, lang]);
  const labels = useMemo(() => (data ? buildingLabels(data, lang) : null), [data, lang]);
  const allResources = useMemo(() => groups.flatMap((g) => g.options), [groups]);
  // Сохранённого ресурса может не оказаться в новых данных — берём первый из списка (только для показа и расчёта).
  const known = (r: string) => allResources.length === 0 || allResources.some((o) => o.id === r);
  const resourceOf = (tg: TargetInput) => (known(tg.resource) ? tg.resource : (allResources[0]?.id ?? tg.resource));

  const year = parseField(inputs.year, Number.isInteger);
  const quality = parseField(inputs.quality, (v) => v >= 0 && v <= 100);

  // Залежи для расчёта: только здания из данных; неверные поля подсвечиваются, расчёт держит прошлый результат.
  const dep = useMemo(() => (data ? resolveDeposits(data, depositsInput) : { deposits: {}, errors: {}, invalid: false }), [data, depositsInput]);
  const chainDeposits = dep.deposits;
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
  const outOpts = year !== null && quality !== null ? { year, quality: quality / 100, machines: settings.machines, deposits: chainDeposits, modsInAuto: settings.modsInAuto, horseInAuto: settings.horseInAuto } : null;
  const outKey = outOpts ? JSON.stringify(outOpts) : null;
  const mode = settings.producerMode;
  /**
   * Производитель в расчёте: умолчание из настроек, поверх — переопределения этой цепочки;
   * в режиме «меньше всего рабочих» цель «N зданий» закреплена за фиксированным умолчанием (chainRecipe).
   */
  const targetModesKey = JSON.stringify(targets.map((tg) => [resourceOf(tg), tg.targetMode]));
  const recipe = useMemo(() => {
    const plain = { ...baseRecipe, ...activeOverrides };
    if (!data || !outOpts) return plain;
    return chainRecipe(data, baseRecipe, activeOverrides, targets.map((tg) => ({ resource: resourceOf(tg), targetMode: tg.targetMode })), outOpts, mode);
  }, [data, baseRecipe, activeOverrides, targetModesKey, outKey, mode]);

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
    const resource = resourceOf(tg);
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
    const producer = producerId && data ? targetProducerView(data, resource, producerId, lang, settings.machines, labels ?? undefined, { ...outOpts!, wellQuality: settings.water.quality / 100 }) : undefined;
    rows.push({
      key: tg.key, input: { ...tg, resource }, name, icon: data?.resources[resource]?.icon, hint, invalid: target.perDay === null, unitPerDay,
      ...(producer ? { producer, overridden: overrides[resource] !== undefined } : {}),
    });
    shortParts.push(
      `${name} ${tg.targetMode === "buildings" && target.buildings !== null ? formatBuildings(target.buildings, lang) : `${targetRaw(tg)} ${tg.targetMode === "buildings" ? t.modeBuildings : unitPerDay}`}`,
    );
    if (target.perDay === null) resolved = null;
    else resolved?.push({ resource, perDay: target.perDay, mode: tg.targetMode, buildings: target.buildings });
  }
  const invalid: Invalid = { year: year === null, quality: quality === null };

  const patchTarget = (key: number, f: (tg: TargetState) => TargetState) => setTargets((ts) => ts.map((tg) => (tg.key === key ? f(tg) : tg)));
  const onTargetValue = (key: number, v: string) =>
    patchTarget(key, (tg) => (tg.targetMode === "buildings" ? { ...tg, buildings: v } : { ...tg, perDay: v }));
  // Смена режима сохраняет цель: «3 здания» → «3 × выпуск т/день», «10 т/день» → ⌈10 / выпуск⌉ зданий.
  const onTargetMode = (key: number, mode: TargetMode) =>
    patchTarget(key, (tg) => ({ ...switchMode({ ...tg, resource: resourceOf(tg) }, mode, outOf(resourceOf(tg))), key }));
  // Ресурс, который уже есть в другой строке: строки сливаются в эту (сумма), повтор удаляется (S-15).
  const onTargetResource = (key: number, r: string) =>
    setTargets((ts) => mergeDuplicateTargets(ts.map((tg) => (tg.key === key ? { ...changeResource(tg, r, outOf(r)), key } : tg)), outOf, key));
  const onRemoveTarget = (key: number) => setTargets((ts) => (ts.length > 1 ? ts.filter((tg) => tg.key !== key) : ts));
  const onAddTarget = (): number | null => {
    const tg = newTarget(targets.map((x) => ({ ...x, resource: resourceOf(x) })), allResources.map((o) => o.id));
    if (!tg) return null;
    const row = withKey(tg);
    setTargets((ts) => [...ts, row]);
    return row.key;
  };

  /** Последний верный результат: остаётся на экране при некорректном вводе. */
  const last = useRef<{ result: ChainResult; targets: ResolvedTarget[] } | null>(null);
  const resolvedKey = resolved ? JSON.stringify(resolved) : null;
  const calc = useMemo(() => {
    if (!data || resolved === null || resolved.length === 0 || year === null || quality === null || dep.invalid) return null;
    const chainTargets = resolved.map(({ resource, perDay }) => ({ resource, perDay }));
    const input: ChainInput = {
      targets: chainTargets, year, quality: quality / 100, recipe, imports: [], machines: settings.machines, water: waterOptions(settings.water, excludeTreatmentChemicals),
      excludeRaw, exactLoad, exactLoadOverrides: exactOverrides, producerMode: settings.producerMode, deposits: chainDeposits, modsInAuto: settings.modsInAuto, horseInAuto: settings.horseInAuto,
    };
    return { result: calculateChain(data, input), targets: resolved };
  }, [data, resolvedKey, year, quality, settings, recipe, excludeRaw, exactLoad, exactOverrides, excludeTreatmentChemicals, dep]);
  if (calc) last.current = calc;
  const shownCalc = calc ?? last.current;
  const result = shownCalc?.result ?? null;
  const shown = result;
  // «всего M зданий»: внутренний спрос цепочки добавил здания ресурса цели сверх N (S-14: N — здания на вывоз).
  for (const row of rows) {
    const n = Number(row.input.buildings);
    const built = row.producer && Number.isInteger(n) ? totalBuilt(result, row.input.resource, row.producer.id, n) : undefined;
    if (built !== undefined) row.total = fill(t.targetTotal, { value: formatBuildings(built, lang) });
  }
  const flow = useMemo(
    () => (year !== null && quality !== null ? { year, quality: quality / 100, machines: settings.machines, wellQuality: settings.water.quality / 100, deposits: chainDeposits } : undefined),
    [year, quality, settings.machines, settings.water, chainDeposits],
  );
  const vm = useMemo(
    () => (shown && data ? toViewModel(shown, data, lang, { overrides: activeOverrides, flow, pending: { recipe: pending, name: (id) => storedBuildingName(mods, id, lang) } }) : null),
    [shown, data, lang, activeOverrides, flow, pending, mods],
  );
  const onProducer = (r: string, id: string) => {
    if (data && outOpts) setOverrides((o) => setOverride(data, o, r, id, baseRecipe, outOpts, mode));
  };
  const onExactRow = (r: string, v: boolean) => setExactOverrides((o) => setExactOverride(o, r, v, exactLoad));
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
      const { mods: loaded, report } = await loadMods(await find(), { data: base, previous: (id) => store.get(id), makeIcon: makeModIcon });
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

  // ---- Сохранённые цепочки (v2, этап 2) ----
  /** Текущее состояние цепочки в формах хранилища (как в снимке). */
  const chainState: ChainSnapshotState = chainStateOf(
    { ...inputs, excludeRaw, exactLoad, excludeTreatmentChemicals, deposits: depositsToSaved(depositsInput) },
    { targets, recipe: overrides, exactLoad: exactOverrides },
  );
  const currentChain = currentChainId !== undefined ? savedChains.chains.find((c) => c.id === currentChainId) : undefined;
  /** Переопределение, совпавшее с умолчанием при текущих настройках, не делает цепочку изменённой. */
  const pruneRecipe = data && outOpts ? (r: Record<string, string>) => pruneOverrides(data, r, baseRecipe, outOpts, mode) : undefined;
  // Без текущей цепочки состояние сравнивается с пустым («Новая цепочка»): точка «изменено» горит, только если есть что терять.
  const chainModified = isChainModified(chainState, currentChain ? currentChain.state : emptyChainState(), pruneRecipe);
  const chainSlotNow = chainSlot(currentChain, chainModified);
  const chainDefaultName = defaultChainName(data, chainState.targets, lang);
  // «Сохранено: …» для скринридера — до следующей правки.
  useEffect(() => {
    if (chainModified) setChainStatus("");
  }, [chainModified]);
  const saveCtx = () => ({ now: new Date(), newId: newChainId, ...(data?.gameBuild ? { dataBuild: data.gameBuild } : {}) });

  /** Запись списка по действию пользователя; ошибка — сообщение, список в памяти остаётся. */
  const persistChains = (chains: ChainSnapshot[]): boolean => {
    setSavedChains({ chains, unreadable: false });
    const ok = writeSavedChains(chains);
    setChainError(ok ? "" : t.chainsWriteFailed);
    return ok;
  };
  const warnItems = (ws: ChainWarning[]) => ws.map((w) => warningText(w, data, lang));
  const writeFailedMsg = (): DialogMessage => ({ tone: "error", text: t.chainsWriteFailed });
  /** Цепочке нужны моды, которых нет или они выключены: «нужны моды: …» и «Включить» у сохранённых. */
  const neededMods = (st: ChainSnapshotState): DialogMessage | undefined => {
    const n = neededModsNotice(st, mods, lang);
    if (!n) return undefined;
    return {
      tone: "warn",
      text: n.text,
      actions: n.enable.map(({ itemId, label }) => ({
        label,
        onClick: () => {
          void onToggleMod(itemId, true);
          // Мод включён — его кнопка больше не нужна.
          setChainMessages((ms) => ms.map((x) => (x.actions ? { ...x, actions: x.actions.filter((a) => a.label !== label) } : x)));
        },
      })),
    };
  };

  /** Состояние цепочки целиком из снимка; остальные поля wrsr-chains:v1 не трогаются (их пишет тот же эффект из своих состояний). */
  const applyChainState = (st: ChainSnapshotState, id: string | undefined) => {
    setTargets(mergeDuplicateTargets(st.targets.map(withKey), outOf));
    setOverrides(st.recipe);
    setExactOverrides(st.exactLoadByResource);
    setExcludeRaw(st.excludeRaw);
    setExactLoad(st.exactLoad);
    setExcludeTreatmentChemicals(st.excludeTreatmentChemicals);
    setInputs({ year: st.year, quality: st.quality });
    setDepositsInput(depositsFromSaved(st.deposits));
    setCurrentChainId(id);
  };

  const openChains = (opener: { current: HTMLElement | null }, focus?: "saveAs") => {
    setChainMessages([]);
    setChainsDialog({ opener, ...(focus ? { focus } : {}) });
  };
  /** «Новая цепочка»: состояние как при первом запуске; настройки, моды и сохранённые цепочки не трогаются. */
  const resetChain = () => {
    applyChainState(emptyChainState(), undefined);
    setChainStatus("");
  };
  const onSaveAsChain = (name: string): ChainSnapshot[] => {
    const { chains, snapshot } = saveAsNew(savedChains.chains, chainState, name, saveCtx());
    const ok = persistChains(chains);
    if (ok && newAfterSave) {
      // «Сохранить и продолжить» у «Новой цепочки» без текущей: после сохранения — пустой лист.
      setNewAfterSave(false);
      resetChain();
      setChainsDialog(null);
    } else {
      setCurrentChainId(snapshot.id);
      setChainMessages([ok ? { tone: "ok", text: fill(t.chainSaved, { name: snapshot.name || t.chainUntitled }) } : writeFailedMsg()]);
    }
    return chains;
  };
  /** Перезапись текущей цепочки без вопроса: снимок меняется только явным действием («Обновить», «Сохранить и продолжить»). Возвращает, записано ли. */
  const overwriteCurrent = (): boolean => {
    if (!currentChain) return false;
    const ok = persistChains(overwriteChain(savedChains.chains, currentChain.id, chainState, saveCtx()));
    setChainStatus(ok ? fill(t.chainSaved, { name: currentChain.name || t.chainUntitled }) : "");
    return ok;
  };
  /** «Обновить»; текущей цепочки нет («Сохранить») — открыть «Сохранить как…». */
  const onBarUpdate = () => {
    if (currentChain) overwriteCurrent();
    else openChains(chainSaveRef, "saveAs");
  };
  /** «Сохранить и продолжить» у «Новой цепочки»: перезапись текущей и сброс; текущей нет — «Сохранить как…», сброс после сохранения. */
  const onSaveAndNew = () => {
    const r = newChainOutcome("saveContinue", { currentId: currentChain?.id, chains: savedChains.chains, state: chainState, ctx: saveCtx() });
    if (r.saveAsFirst) {
      setNewAfterSave(true);
      openChains(chainSaveRef, "saveAs");
    } else if (persistChains([...r.chains])) {
      setChainStatus("");
      resetChain();
    }
  };
  const onLoadChain = (id: string, { saveFirst }: { saveFirst: boolean }) => {
    if (!data) return;
    let chains = savedChains.chains;
    const msgs: DialogMessage[] = [];
    if (saveFirst) {
      // «Сохранить и продолжить» — перезаписывает текущую (подтверждение бывает только при текущей цепочке).
      chains = currentChain ? overwriteChain(chains, currentChain.id, chainState, saveCtx()) : saveAsNew(chains, chainState, chainDefaultName, saveCtx()).chains;
      if (!persistChains(chains)) msgs.push(writeFailedMsg());
    }
    const snap = chains.find((c) => c.id === id);
    if (!snap) return;
    const { snapshot, warnings } = resolveSnapshot(data, snap);
    applyChainState(snapshot.state, snapshot.id);
    msgs.push({ tone: warnings.length > 0 ? "warn" : "ok", text: fill(t.chainsLoaded, { name: snapshot.name || t.chainUntitled }), ...(warnings.length > 0 ? { items: [t.chainsWarnTitle, ...warnItems(warnings)] } : {}) });
    const need = neededMods(snapshot.state);
    if (need) msgs.push(need);
    setChainMessages(msgs);
  };
  const onRenameChain = (id: string, name: string) => {
    if (!persistChains(renameChain(savedChains.chains, id, name))) setChainMessages([writeFailedMsg()]);
  };
  const onDeleteChain = (id: string) => {
    if (!persistChains(removeChain(savedChains.chains, id))) setChainMessages([writeFailedMsg()]);
    if (id === currentChainId) setCurrentChainId(undefined);
  };
  const onExportChain = (id: string) => {
    const c = savedChains.chains.find((x) => x.id === id);
    if (c) downloadText(chainFileName(c.name || t.chainUntitled), exportChainText(c));
  };
  const onExportAll = () => downloadText(bundleFileName(new Date()), exportBundleText(savedChains.chains));
  const onImportChains = async (files: File[]) => {
    if (!data) return;
    const msgs: DialogMessage[] = [];
    let chains = savedChains.chains;
    let added = 0;
    for (const f of files) {
      let text: string;
      try {
        text = await f.text();
      } catch {
        msgs.push({ tone: "error", text: fill(t.chainsFileError, { file: f.name, reason: t.chainsErrNotJson }) });
        continue;
      }
      const r = parseImportText(text, data, { newId: newChainId, now: new Date() });
      if (!r.ok) {
        msgs.push({ tone: "error", text: fill(t.chainsFileError, { file: f.name, reason: parseErrorText(r.error, lang) }) });
        continue;
      }
      const res = importChains(chains, r.value, newChainId);
      chains = res.chains;
      added += res.added.length;
      if (r.warnings.length > 0) msgs.push({ tone: "warn", text: `${f.name}: ${t.chainsWarnTitle}`, items: warnItems(r.warnings) });
    }
    if (added > 0) {
      msgs.unshift({ tone: "ok", text: fill(t.chainsImported, { n: added }) });
      if (!persistChains(chains)) msgs.unshift(writeFailedMsg());
    }
    setChainMessages(msgs);
  };
  const chainListRows = useMemo(
    () => chainRows(data, savedChains.chains, currentChain?.id, chainModified, lang),
    [data, savedChains, currentChain, chainModified, lang],
  );

  // «Залежи по шахтам»: шахты цепочки (производители узлов; у исключённого сырья — здание, которое строилось бы)
  // и типы с залежами, которые не используются (для их ресурса в цепочке выбрано другое здание).
  const depositChain = useMemo(() => {
    if (!data || !result) return { chainIds: [] as string[], unused: {} as Record<string, string> };
    const producerOf: Record<string, string> = {};
    for (const node of Object.values(result.nodes)) {
      const id = node.producerId ?? (node.isRaw && outOpts ? selectedProducer(data, node.resource, recipe, outOpts)?.id : undefined);
      if (id !== undefined) producerOf[node.resource] = id;
    }
    const chainIds = [...new Set(Object.values(producerOf))].filter((id) => isDepositBuilding(data, id));
    const unused: Record<string, string> = {};
    for (const id of Object.keys(chainDeposits)) {
      const r = data.buildings[id]?.production[0]?.resource;
      const p = r !== undefined ? producerOf[r] : undefined;
      if (hasDepositGroups(id, chainDeposits) && r !== undefined && p !== undefined && p !== id) unused[id] = r;
    }
    return { chainIds, unused };
  }, [data, result, recipe, outKey, chainDeposits]);
  const depositsBlock = useMemo(
    () => (data ? depositsView(data, depositsInput, depositChain.chainIds, inputs.quality, dep.errors, depositChain.unused, lang) : null),
    [data, depositsInput, depositChain, inputs.quality, dep, lang],
  );

  // Вкладка «Схема»: панель свёрнута в полосу, результаты — на всю ширину окна (M6.3); на «Таблице» — как раньше.
  const rail = section === "calc" && tab === "scheme" && schemePanelCollapsed;
  const overlay = rail && panelOverlay;
  useEffect(() => {
    if (!rail) setPanelOverlay(false);
  }, [rail]);
  // Панель поверх схемы: фокус — на «Свернуть»; Esc (если его не забрал список внутри) и щелчок по результатам закрывают.
  useEffect(() => {
    if (!overlay) return;
    collapseRef.current?.focus({ preventScroll: true });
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
  const machineRows = useMemo(() => (data ? machineSettingsRows(data, settings.machines, lang) : []), [data, settings, lang]);
  const producers = useMemo(
    () => (data && section === "settings" ? producerChoices(data, settings, { year: settingsYear, quality: settingsQuality }, lang, (id) => storedBuildingName(mods, id, lang)) : []),
    [data, settings, settingsYear, settingsQuality, lang, section, mods],
  );
  const modList = useMemo(() => (base ? modViews(mods, base, lang) : []), [mods, base, lang]);
  const modReportView = useMemo(() => (modReport ? reportView(modReport, lang) : undefined), [modReport, lang]);
  const changed = settingsChanged(settings);

  const status = data ? fill(t.status, { build: data.gameBuild || "?", date: data.generatedAt }) : undefined;

  let notReady;
  if (failure) {
    const text = failure.error === "fetch" ? fill(t.loadFailed, { detail: failure.detail }) : fill(t.badSchema, { got: failure.got, expected: SCHEMA_VERSION });
    notReady = <p class="error" role="alert">{text}</p>;
  } else if (!data) {
    notReady = <p class="muted" role="status">{t.loading}</p>;
  }

  let main;
  if (section === "settings") {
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
            mods={{
              mods: modList, notPersistent: modsFailed, loading: modsLoading, report: modReportView, modsInAuto: settings.modsInAuto, horseInAuto: settings.horseInAuto,
              onModsInAuto: (on) => setSettings((s) => ({ ...s, modsInAuto: on })),
              onHorseInAuto: (on) => setSettings((s) => ({ ...s, horseInAuto: on })),
              onEntries: (entries) => void onLoadMods(() => sourcesFromEntries(entries)),
              onFiles: (files) => void onLoadMods(async () => sourcesFromIndex(indexFileList(files))),
              onToggle: (id, on) => void onToggleMod(id, on),
              onRemove: (id) => void onRemoveMod(id),
            }}
          />
        )}
      </main>
    );
  } else {
    const body = notReady ?? (!vm ? <p class="muted" role="status">{t.loading}</p> : (
      <>
        <Summary t={t} vm={vm} />
        <TableOptions t={t} excludeRaw={excludeRaw} exactLoad={exactLoad} excludeTreatmentChemicals={excludeTreatmentChemicals} skippedChemicals={vm.skippedChemicals} onExcludeRaw={setExcludeRaw} onExactLoad={onExactLoad} onExcludeTreatmentChemicals={setExcludeTreatmentChemicals} />
        <Tabs t={t} tab={tab} onTab={setTab}>
          {{
            scheme: shown && data ? (
              <Scheme t={t} lang={lang} data={data} result={shown} cards={cards} nameMode={settings.table.buildingName} showWater={showWater} onShowWater={setShowWater} />
            ) : null,
            table: (
              <>
                <BuildingsTable t={t} vm={vm} nameMode={settings.table.buildingName} onProducer={onProducer} onResetProducer={onResetProducer} onExactRow={onExactRow} />
                {excludeRaw && <RawInputs t={t} vm={vm} />}
              </>
            ),
          }}
        </Tabs>
        <Extras t={t} vm={vm} />
        <details class="how">
          <summary>{t.howTitle}</summary>
          <ul>{[t.how1, t.how2, t.howProfessors, t.how3, t.how10, t.how9, t.how4, t.how5, t.how11, t.how8, t.how7, t.how6, t.how13, t.howForestry, t.how12, t.how14, t.howMods].map((s) => <li key={s}>{s}</li>)}</ul>
        </details>
      </>
    ));
    const layoutClass = rail ? `layout layout-rail${overlay ? " panel-open" : ""}` : "layout";
    main = (
      <main class={layoutClass}>
        <div class="side" ref={sideRef}>
          {rail && (
            <PanelRail t={t} rows={rows} labels={shortParts} open={overlay} controls={panelId} openRef={railOpenRef} onOpen={() => setPanelOverlay((o) => !o)}
              chains={data ? { slot: chainSlotNow, onOpen: () => openChains(railChainsRef), openRef: railChainsRef } : undefined} />
          )}
          <InputPanel
            id={panelId}
            collapseRef={collapseRef}
            dock={section === "calc" && tab === "scheme" ? { overlay, onPin: onPinPanel, onCollapse: onCollapsePanel } : undefined}
            t={t}
            inputs={inputs}
            invalid={invalid}
            rows={rows}
            groups={groups}
            targetsShort={shortParts.join(" · ")}
            status={status}
            onInputs={(patch) => setInputs((s) => ({ ...s, ...patch }))}
            onTargetValue={onTargetValue}
            onTargetMode={onTargetMode}
            onTargetResource={onTargetResource}
            onRemoveTarget={onRemoveTarget}
            onAddTarget={onAddTarget}
            onProducer={onProducer}
            onResetProducer={onResetProducer}
            chain={
              data
                ? {
                    slot: chainSlotNow, status: chainStatus, error: chainError,
                    onSaveAs: () => openChains(chainSaveRef, "saveAs"), onUpdate: onBarUpdate, onNew: resetChain, onSaveAndNew, onOpen: () => openChains(chainsBtnRef), openRef: chainsBtnRef, saveRef: chainSaveRef,
                  }
                : undefined
            }
            deposits={
              depositsBlock
                ? { view: depositsBlock, general: inputs.quality, rawExcluded: excludeRaw && depositsBlock.setCount > 0, onChange: setDepositsInput }
                : undefined
            }
          />
        </div>
        <div class="results" aria-busy={!vm && !failure}>
          {body}
        </div>
      </main>
    );
  }

  return (
    <>
      <Header t={t} section={section} theme={theme} onToggleLang={() => setLang((l) => (l === "ru" ? "en" : "ru"))} onTheme={setTheme} />
      {main}
      {chainsDialog && (
        <ChainsDialog
          t={t}
          rows={chainListRows}
          currentId={currentChain?.id}
          modified={chainModified}
          unreadable={savedChains.unreadable}
          messages={chainMessages}
          defaultName={chainDefaultName}
          initialFocus={chainsDialog.focus}
          returnFocusTo={chainsDialog.opener}
          onClose={() => { setNewAfterSave(false); setChainsDialog(null); }}
          onLoad={onLoadChain}
          onRename={onRenameChain}
          onDelete={onDeleteChain}
          onExport={onExportChain}
          onExportAll={onExportAll}
          onSaveAs={onSaveAsChain}
          onImport={(files) => void onImportChains(files)}
        />
      )}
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
