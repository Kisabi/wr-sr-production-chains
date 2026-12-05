import { useEffect, useId, useMemo, useRef, useState } from "preact/hooks";
import { calculateChain, outputPerBuilding, selectedProducer, type ChainInput, type ChainResult, type GameData, type MachineChoice } from "../../core";
import { dicts, fill, type Dict, type Lang } from "../../i18n";
import { loadData, SCHEMA_VERSION, type LoadResult } from "../data";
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
import { DEFAULT_EXACT_LOAD, DEFAULT_EXCLUDE_RAW, DEFAULT_EXCLUDE_TREATMENT_CHEMICALS, DEFAULT_SCHEME_PANEL_COLLAPSED, DEFAULT_SHOW_WATER, save, type Saved, type Tab, type TargetMode } from "../storage";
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
import { InputPanel, PanelRail, type Inputs, type Invalid, type TargetRowView } from "./InputPanel";
import type { ResourceGroupView } from "./ResourcePicker";
import { BuildingsTable, Extras, RawInputs, Summary, TableOptions, Tabs } from "./Results";
import { Scheme } from "./Scheme";
import { MACHINES_ANCHOR, Settings } from "./Settings";

const STEAM_URL = "https://store.steampowered.com/app/784150";
const DEFAULT_YEAR = 1960;
/** Качество месторождения по умолчанию, %; сохранённое значение пользователя не меняется. */
export const DEFAULT_QUALITY = 60;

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
    year: saved.year ?? String(DEFAULT_YEAR),
    quality: saved.quality ?? String(DEFAULT_QUALITY),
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
  const [data, setData] = useState<GameData | null>(null);
  const [failure, setFailure] = useState<LoadFailure | null>(null);
  const t = dicts[lang];

  useEffect(() => {
    void loadData().then((r) => {
      if (!r.ok) return setFailure(r);
      // Здания и машины, которых нет в новых данных, молча отбрасываются.
      setSettings((s) => sanitizeSettings(r.data, s));
      setData(r.data);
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
  }, [section, data]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t.title;
  }, [lang]);
  useEffect(() => applyTheme(theme), [theme]);
  useEffect(() => save({ lang, theme, tab, ...inputs, excludeRaw, exactLoad, excludeTreatmentChemicals, showWater, schemePanelCollapsed }), [lang, theme, tab, inputs, excludeRaw, exactLoad, excludeTreatmentChemicals, showWater, schemePanelCollapsed]);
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

  /** Год, качество и техника для выбора производителя по умолчанию (как в расчёте); null — ввод некорректен. */
  const outOpts = year !== null && quality !== null ? { year, quality: quality / 100, machines: settings.machines } : null;
  const outKey = outOpts ? JSON.stringify(outOpts) : null;
  const mode = settings.producerMode;
  /**
   * Производитель в расчёте: умолчание из настроек, поверх — переопределения этой цепочки;
   * в режиме «меньше всего рабочих» цель «N зданий» закреплена за фиксированным умолчанием (chainRecipe).
   */
  const targetModesKey = JSON.stringify(targets.map((tg) => [resourceOf(tg), tg.targetMode]));
  const recipe = useMemo(() => {
    const base = { ...settings.recipe, ...overrides };
    if (!data || !outOpts) return base;
    return chainRecipe(data, settings.recipe, overrides, targets.map((tg) => ({ resource: resourceOf(tg), targetMode: tg.targetMode })), outOpts, mode);
  }, [data, settings.recipe, overrides, targetModesKey, outKey, mode]);

  // Переопределение, совпавшее с умолчанием (или здание пропало из данных), удаляется.
  useEffect(() => {
    if (data && outOpts) setOverrides((o) => pruneOverrides(data, o, settings.recipe, outOpts, mode));
  }, [data, settings.recipe, outKey, mode]);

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
    if (!data || resolved === null || resolved.length === 0 || year === null || quality === null) return null;
    const chainTargets = resolved.map(({ resource, perDay }) => ({ resource, perDay }));
    const input: ChainInput = {
      targets: chainTargets, year, quality: quality / 100, recipe, imports: [], machines: settings.machines, water: waterOptions(settings.water, excludeTreatmentChemicals),
      excludeRaw, exactLoad, exactLoadOverrides: exactOverrides, producerMode: settings.producerMode,
    };
    return { result: calculateChain(data, input), targets: resolved };
  }, [data, resolvedKey, year, quality, settings, recipe, excludeRaw, exactLoad, exactOverrides, excludeTreatmentChemicals]);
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
    () => (year !== null && quality !== null ? { year, quality: quality / 100, machines: settings.machines, wellQuality: settings.water.quality / 100 } : undefined),
    [year, quality, settings.machines, settings.water],
  );
  const vm = useMemo(() => (shown && data ? toViewModel(shown, data, lang, { overrides, flow }) : null), [shown, data, lang, overrides, flow]);
  const onProducer = (r: string, id: string) => {
    if (data && outOpts) setOverrides((o) => setOverride(data, o, r, id, settings.recipe, outOpts, mode));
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
    () => (data && section === "settings" ? producerChoices(data, settings, { year: settingsYear, quality: settingsQuality }, lang) : []),
    [data, settings, settingsYear, settingsQuality, lang, section],
  );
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
            onReset={() => setSettings(emptySettings())}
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
          <ul>{[t.how1, t.how2, t.how3, t.how10, t.how9, t.how4, t.how5, t.how11, t.how8, t.how7, t.how6, t.how12].map((s) => <li key={s}>{s}</li>)}</ul>
        </details>
      </>
    ));
    const layoutClass = rail ? `layout layout-rail${overlay ? " panel-open" : ""}` : "layout";
    main = (
      <main class={layoutClass}>
        <div class="side" ref={sideRef}>
          {rail && (
            <PanelRail t={t} rows={rows} labels={shortParts} open={overlay} controls={panelId} openRef={railOpenRef} onOpen={() => setPanelOverlay((o) => !o)} />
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
