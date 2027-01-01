import { HintButton } from "./HoverCard";
// Окно выбора модели техники (план 2.2.0, п. 4.2): модальное, в <body>; поиск по всем вкладкам, вкладки по линии с числами, «Вид»,
// «Только модели <год> г.», сортировка, список (listbox, aria-activedescendant) и карточка модели справа (на узком экране — под списком).
// Логика фильтров и клавиатуры — чистые функции vehiclePicker.ts; здесь — разметка, фокус и обработчики.
import { createPortal } from "preact/compat";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { workshopItemId, type DlcId, type LineKind } from "../../core";
import { fill, type Dict, type Lang } from "../../i18n";
import { captureFocus, trapTab } from "../chainsView";
import { dlcName } from "../names";
import type { VehicleCostView } from "../storage";
import type { VehicleCard } from "../vehicleCard";
import { nextScrollTop, wheelDeltaY } from "../wheel";
import { CAT_ALL, DEFAULT_SORT, DEFAULT_SORT_DIR, filterPicker, initialTab, moveTab, pickerKey, PICKER_TABS, rememberTab, scrollToRow, QUICK_SORTS, quickSort, SORT_FIELDS, tabLabel, visibleRange, type PickerItem, type PickerSort, type SortDir } from "../vehiclePicker";
import { dlcShort } from "./Badges";
import { Icon } from "./Icon";
import { KindGrid } from "./KindGrid";
import { Select } from "./Select";
import { SettingSwitch } from "./SettingSwitch";
import { VehicleCardView } from "./VehicleCard";

/** Высота строки списка, px: та же, что в CSS (.vp-opt) — виртуализация, PgUp / PgDn. */
export const ROW_HEIGHT = 56;
/** Строк сверх видимых с каждой стороны (прокрутка без пустых полос). */
const OVERSCAN = 4;
/** Высота списка до первого замера (и в разметке без DOM), px. */
const DEFAULT_VIEWPORT = 600;

export interface VehiclePickerProps {
  t: Dict;
  lang: Lang;
  /** Пункты; null — каталог ещё не загружен (или не загрузился): вместо списка — empty. */
  items: PickerItem[] | null;
  /** Текст вместо списка, пока каталога нет: «Загрузка данных техники…» или ошибка. */
  empty: string;
  /** Год расчёта для «Только модели <год> г.»; null — год в панели неверен, флажок недоступен. */
  year: number | null;
  /** Модель строки, которую меняют; нет — новая цель («+ Техника»). */
  current?: string;
  /** Карточка модели по id; null — модели нет. */
  card: (id: string) => VehicleCard | null;
  /** Подпись группы фильтра игры («Вид») по ключу; нет — ключ. */
  catName?: (id: string) => string;
  /** Расход в карточке: на штуку / в сутки (глобальный выбор, хранится в localStorage). */
  costView?: VehicleCostView;
  onCostView?: (v: VehicleCostView) => void;
  /** Сортировка (поле и направление): начальное значение и уведомление об изменении — App хранит выбор в localStorage; нет — по названию, по возрастанию. */
  sort?: { field: PickerSort; dir: SortDir };
  onSort?: (s: { field: PickerSort; dir: SortDir }) => void;
  /** Ряд завода (итерация 3, п. 4): вкладка закреплена за видом линии ряда, остальные недоступны с пояснением; null — вида ещё нет. */
  lineName?: string;
  lockKind?: LineKind | null;
  /** Включённые DLC: модели выключенных не показываются (filterPicker). */
  dlcs?: readonly DlcId[];
  /** Модели, уже стоящие в ряду: в списке помечены и недоступны. */
  taken?: ReadonlySet<string>;
  /** Подпись кнопки выбора вместо «Добавить в цели» / «Заменить» («Добавить в ряд»). */
  pickLabel?: string;
  onPick: (id: string) => void;
  onClose: () => void;
  /** Кнопка, открывшая окно: на неё возвращается фокус при закрытии. */
  focusNewRow?: boolean;
  returnFocusTo?: { current: HTMLElement | null };
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Короткая метка DLC в строке: обычный текст с подсказкой (без Tip: 900 строк без лишних обработчиков). */
function RowBadge({ t, dlc }: { t: Dict; dlc: NonNullable<PickerItem["dlc"]> }) {
  return <span class="badge" title={dlcName(t, dlc)}>{dlcShort(t, dlc)}</span>;
}

export function VehiclePicker(p: VehiclePickerProps) {
  const { t, lang } = p;
  // Ряд завода: уже добавленные модели — недоступные строки с пометкой «Уже в ряду».
  const taken = p.taken;
  const items = useMemo(
    () => (p.items && taken && taken.size > 0 ? p.items.map((i) => (taken.has(i.id) ? { ...i, notComputed: t.vehInRow, inRow: true as const } : i)) : p.items),
    [p.items, taken, lang],
  );
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const added = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState("");
  const [tab, setTabState] = useState<LineKind>(() => p.lockKind ?? initialTab(items ?? [], p.current));
  const [cat, setCat] = useState(CAT_ALL);
  const [excludeMods, setExcludeMods] = useState(false);
  const [onlyYear, setOnlyYear] = useState(false);
  const [currency, setCurrency] = useState<PickerItem["currency"]>();
  const [ordinarySort, setSortState] = useState<{ field: PickerSort; dir: SortDir }>(p.sort ?? { field: DEFAULT_SORT, dir: DEFAULT_SORT_DIR });
  const [skillSort, setSkillSort] = useState<{ field: PickerSort; dir: SortDir } | null>(null);
  const sortState = skillSort ?? ordinarySort;
  const sort = sortState.field;
  const setSort = (s: { field: PickerSort; dir: SortDir }) => {
    if (s.field.startsWith("skill:")) {
      setSkillSort(s);
      return;
    }
    setSkillSort(null);
    setSortState(s);
    p.onSort?.(s);
  };
  /** Активная строка (карточка); null — не выбрана (на узком экране карточки нет). */
  const [active, setActive] = useState<string | null>(p.current ?? null);

  const catName = (id: string) => (id === CAT_ALL ? t.vehKindAll : (p.catName?.(id) ?? id));
  const view = useMemo(
    () => filterPicker(excludeMods ? (items ?? []).filter((item) => !workshopItemId(item.id)) : items ?? [], { tab, cat, query, currency, year: onlyYear ? p.year : null, sort, dir: sortState.dir, lang, catName, dlcs: p.dlcs }),
    [items, tab, cat, query, currency, excludeMods, onlyYear, p.year, sort, sortState.dir, lang, p.dlcs],
  );
  const list = view.list;
  const activeIndex = active === null ? -1 : list.findIndex((i) => i.id === active);
  const activeItem = activeIndex >= 0 ? list[activeIndex] : undefined;
  const card = activeItem ? p.card(activeItem.id) : null;

  // Каталог пришёл после открытия (загрузка): вкладка — по модели строки или последней выбранной.
  const hadItems = useRef(items !== null);
  useEffect(() => {
    if (items && !hadItems.current) {
      hadItems.current = true;
      setTabState(p.lockKind ?? initialTab(items, p.current));
    }
  }, [items]);

  useEffect(() => {
    const restore = captureFocus(document, p.returnFocusTo?.current);
    const raf = requestAnimationFrame(() => searchRef.current?.focus());
    return () => {
      cancelAnimationFrame(raf);
      if (!added.current) restore();
    };
  }, []);

  // Виртуализация: рисуются строки окна прокрутки (visibleRange); прокрутка и высота списка — состояние.
  // Начальная прокрутка — к модели строки (замена): её строка нарисована сразу, aria-activedescendant ссылается на неё.
  const [scroll, setScroll] = useState(() => ({ top: activeIndex >= 0 ? scrollToRow(Math.floor(activeIndex / 2), 0, DEFAULT_VIEWPORT, ROW_HEIGHT) : 0, height: DEFAULT_VIEWPORT }));
  const range = visibleRange(Math.ceil(list.length / 2), scroll.top, scroll.height, ROW_HEIGHT, OVERSCAN);
  const onScroll = () => {
    const el = listRef.current;
    if (el) setScroll((s) => (s.top === el.scrollTop && s.height === el.clientHeight ? s : { top: el.scrollTop, height: el.clientHeight }));
  };
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    onScroll();
    const ro = new ResizeObserver(onScroll);
    ro.observe(el);
    return () => ro.disconnect();
  }, [items === null]);
  // Новый список (поиск, вкладка, вид, год, сортировка) — с начала.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && activeIndex < 0) {
      el.scrollTop = 0;
      onScroll();
    }
  }, [view]);
  // Активная строка видна (фокус остаётся в списке или поиске): строка может быть ещё не нарисована — прокрутка по номеру.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el || activeIndex < 0) return;
    const top = scrollToRow(Math.floor(activeIndex / 2), el.scrollTop, el.clientHeight, ROW_HEIGHT);
    if (top !== el.scrollTop) {
      el.scrollTop = top;
      onScroll();
    }
  }, [active, view]);

  const setTab = (next: LineKind) => {
    if (p.lockKind && next !== p.lockKind) return;
    setTabState(next);
    setSkillSort(null);
    setCat(CAT_ALL);
    setActive(null);
  };
  const pick = (it: PickerItem | undefined) => {
    if (!it || it.notComputed) return;
    rememberTab(it.tab);
    added.current = !!p.focusNewRow;
    p.onPick(it.id);
    p.onClose();
  };

  const onDialogKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      p.onClose();
      return;
    }
    if (e.ctrlKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      const next = moveTab(e.key, tab);
      if (next) setTab(next);
      return;
    }
    if (e.key !== "Tab" || !root.current) return;
    const els = [...root.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const next = trapTab(els.length, els.indexOf(document.activeElement as HTMLElement), e.shiftKey);
    if (next !== null) {
      e.preventDefault();
      els[next]?.focus();
    }
  };

  const page = () => Math.max(1, Math.floor((listRef.current?.clientHeight ?? ROW_HEIGHT * 10) / ROW_HEIGHT) - 1);
  const onKey = (where: "search" | "list") => (e: KeyboardEvent) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    // В поле поиска Home / End — для текста.
    if (where === "search" && (e.key === "Home" || e.key === "End")) return;
    const step = where === "list" ? { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2 }[e.key] : undefined;
    if (step !== undefined && list.length > 0) {
      e.preventDefault();
      const index = activeIndex < 0 ? 0 : Math.max(0, Math.min(list.length - 1, activeIndex + step));
      setActive(list[index]!.id);
      return;
    }
    const a = pickerKey(e.key, where, list, active, page() * 2);
    if (!a || a.type === "close") return; // Esc — обработчик окна.
    e.preventDefault();
    if (a.type === "pick") pick(list.find((x) => x.id === a.id));
    else if (a.type === "active") {
      setActive(a.id);
      if (a.focusList) listRef.current?.focus();
    }
  };
  const onTabKey = (e: KeyboardEvent) => {
    const next = moveTab(e.key, tab);
    if (!next) return;
    e.preventDefault();
    if (p.lockKind && next !== p.lockKind) return;
    setTab(next);
    document.getElementById(`${uid}-tab-${next}`)?.focus();
  };

  // Колесо над шапкой карточки, её полями и кнопкой (не над телом) прокручивает тело (итерация 6, п. 1): иначе колесо там «молчит».
  const onCardWheel = (e: WheelEvent) => {
    if (e.ctrlKey || e.defaultPrevented) return;
    const body = (e.currentTarget as HTMLElement).querySelector<HTMLElement>(".veh-card-body");
    if (!body || (e.target instanceof Node && body.contains(e.target))) return;
    const next = nextScrollTop(body.scrollTop, body.clientHeight, body.scrollHeight, wheelDeltaY(e, window.innerHeight));
    if (next === null) return;
    body.scrollTop = next;
    e.preventDefault();
  };

  const titleId = `${uid}-title`;
  const listId = `${uid}-list`;
  const sortName: Record<PickerSort, string> = { name: t.vehSortName, cat: t.vehSortCat, from: t.vehSortFrom, to: t.vehSortTo, capacity: t.vehSortCapacity, power: t.vehSortPower, weight: t.vehSortWeight, speed: t.vehSortSpeed, length: t.vehSortLength, workDays: t.vehSortWorkDays, perDay: t.vehSortPerDay };
  const skills = useMemo(() => {
    const names = new Map<PickerSort, string>();
    if (cat !== CAT_ALL) {
      for (const item of items ?? []) {
        if (item.tab !== tab || !item.cats.includes(cat)) continue;
        if (p.dlcs && (item.dlc === "dlc3" || item.dlc === "dlc5") && !p.dlcs.includes(item.dlc)) continue;
        for (const [field, label] of Object.entries(item.skillNames ?? {})) {
          names.set(field as PickerSort, label);
        }
      }
    }
    return names;
  }, [items, tab, cat, p.dlcs]);
  for (const [field, name] of skills) sortName[field] = fill(t.vehSortSkill, { name });
  const fields = [...SORT_FIELDS, ...skills.keys()];
  const sortButtons = (keys: readonly PickerSort[], label: string) => (
    <span class="vp-quick" role="group" aria-label={label}>
      {keys.map(f => {
        const next = quickSort(f, sortState);
        const dir = sort === f ? sortState.dir : next.dir;
        return (
          <button key={f} type="button" class="vp-quick-btn" aria-pressed={sort === f}
            aria-label={sortName[f] + ", " + (dir === "asc" ? t.vehSortAsc : t.vehSortDesc)}
            onClick={() => setSort(next)}>
            {skills.get(f) ?? sortName[f]}
            <span class="vp-quick-arrow" aria-hidden="true">{dir === "asc" ? "↑" : "↓"}</span>
          </button>
        );
      })}
    </span>
  );
  const lockMessage = p.lockKind ? fill(t.vehTabLocked, { kind: p.lineName || tabLabel(t, p.lockKind) }) : "";
  const sortOptions = fields.map((f) => ({ id: f, name: sortName[f] }));
  const replace = p.current !== undefined;
  const onlyYearLabel = fill(t.vehOnlyYear, { year: p.year ?? "…" });

  const dialog = (
    <div class="modal-backdrop vp-backdrop" onPointerDown={(e) => e.target === e.currentTarget && p.onClose()}>
      <div ref={root} class="modal veh-picker" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={onDialogKey}>
        <div class="modal-head">
          <h2 id={titleId}>{t.vehPickerTitle}</h2>
          <button type="button" class="rail-btn modal-close" aria-label={t.vehPickerClose} title={t.vehPickerClose} onClick={p.onClose}>
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <div class="vp-controls">
          <input
            ref={searchRef}
            type="search"
            class="vp-search"
            value={query}
            aria-label={t.vehSearch}
            placeholder={t.vehSearch}
            aria-controls={listId}
            autoComplete="off"
            onInput={(e) => {
              setQuery((e.currentTarget as HTMLInputElement).value);
              setActive(null);
            }}
            onKeyDown={onKey("search")}
          />
          {/* Тот же переключатель, что «Покрывает нужды цепочки» в строке цели (SettingSwitch compact, с «i»; итерация 6, п. 2): год в панели неверен — недоступен. */}
          <SettingSwitch compact label={t.vehExcludeMods} hint={t.vehExcludeModsHint} checked={excludeMods} onChange={(on) => {
            setExcludeMods(on);
            setActive(null);
          }} />
          <span class="vp-year">
            <SettingSwitch
              compact
              label={onlyYearLabel}
              hint={t.vehOnlyYearHint}
              checked={onlyYear && p.year !== null}
              disabled={p.year === null}
              onChange={(on) => {
                setOnlyYear(on);
                setActive(null);
              }}
            />
          </span>
        </div>
        <div class="vp-categories">
          <div class="vp-tabs" role="tablist" aria-label={t.vehTabsLabel}>
            {PICKER_TABS.map((k) => (
              <HintButton
                key={k}
                hint={k !== p.lockKind ? lockMessage : ""}
                id={`${uid}-tab-${k}`}
                type="button"
                role="tab"
                class={view.tabCounts[k] === 0 ? "vp-tab vp-tab-empty" : "vp-tab"}
                aria-selected={k === tab}
                aria-controls={listId}
                tabIndex={k === tab ? 0 : -1}
                {...(p.lockKind && k !== p.lockKind ? { "aria-disabled": "true" as const, "aria-label": tabLabel(t, k) + ". " + lockMessage } : {})}
                onClick={() => k !== tab && setTab(k)}
                onKeyDown={onTabKey}
              >
                {tabLabel(t, k)} <span class="vp-tab-count">{view.tabCounts[k]}</span>
              </HintButton>
            ))}
          </div>
          <span class="vp-kind">
            <span class="vp-filter-label" aria-hidden="true">{t.vehKind}:</span>
            <KindGrid
              label={t.vehKind}
              options={view.cats.map((c) => ({ id: c.id, name: catName(c.id), count: c.count }))}
              value={cat}
              onPick={(c) => {
                if (c !== cat) setSkillSort(null);
                setCat(c);
                setActive(null);
              }}
            />
          </span>
        </div>
        <div class="vp-filters">
          <span class="vp-sort">
            <span class="vp-filter-label" aria-hidden="true">{t.vehSort}:</span>
            <Select options={sortOptions} value={sort} label={t.vehSort + ": " + sortName[sort]}
              class="vp-sort-sel" noIcons onPick={field => setSort({ field: field as PickerSort, dir: field.startsWith("skill:") ? "desc" : sortState.dir })}>
              <span class="vp-sort-face">{sortName[sort]}</span>
            </Select>
            <button type="button" class="vp-sort-dir"
              aria-label={t.vehSort + ": " + (sortState.dir === "asc" ? t.vehSortAsc : t.vehSortDesc)}
              title={sortState.dir === "asc" ? t.vehSortAsc : t.vehSortDesc}
              onClick={() => setSort({ field: sort, dir: sortState.dir === "asc" ? "desc" : "asc" })}>
              <span aria-hidden="true">{sortState.dir === "asc" ? "↑" : "↓"}</span>
            </button>
          </span>
          <span class="vp-currency" role="radiogroup" aria-label={t.vehCurrencyFilter}>
            <span class="vp-filter-label" aria-hidden="true">{t.vehCardCurrency}:</span>
            <span class="seg">
              {([undefined, "rub", "usd"] as const).map(value => {
                const label = value === "rub" ? t.vehCurrencyRub : value === "usd" ? t.vehCurrencyUsd : t.vehKindAll;
                return (
                  <label key={value ?? "all"} class="seg-item" title={label}>
                    <input type="radio" name={uid + "-currency"} value={value ?? "all"} aria-label={label}
                      checked={currency === value} onChange={() => { setCurrency(value); setActive(null); }} />
                    <span>{value === "rub" ? "₽" : value === "usd" ? "$" : label}</span>
                  </label>
                );
              })}
            </span>
          </span>
        </div>
        <div class="vp-shortcuts">
          {sortButtons(QUICK_SORTS, t.vehSort)}
          {skills.size > 0 && (
            <div class="vp-skills">
              <span class="vp-filter-label">{t.vehSkillsLabel}:</span>
              {sortButtons([...skills.keys()], t.vehSkillsLabel)}
            </div>
          )}
        </div>
        <div class={activeItem ? "vp-body vp-has-card" : "vp-body"}>
          <div class="vp-list-wrap" role="tabpanel" aria-labelledby={`${uid}-tab-${tab}`}>
            {items === null ? (
              <p class="muted vp-empty" role="status">{p.empty}</p>
            ) : (
              <>
                <p class="sr-only" role="status" aria-live="polite">{fill(t.vehPickerFound, { n: list.length })}</p>
                <ul
                  ref={listRef}
                  id={listId}
                  class="vp-list"
                  role="listbox"
                  tabIndex={0}
                  aria-label={`${t.vehPickerList}: ${tabLabel(t, tab)}`}
                  aria-activedescendant={activeItem ? `${uid}-o-${activeItem.id}` : undefined}
                  onKeyDown={onKey("list")}
                  onScroll={onScroll}
                >
                  {range.top > 0 && <li class="vp-spacer" role="presentation" style={{ height: `${range.top}px` }} />}
                  {list.slice(range.start * 2, range.end * 2).map((it, i) => (
                    <li
                      key={it.id}
                      id={`${uid}-o-${it.id}`}
                      role="option"
                      aria-setsize={list.length}
                      aria-posinset={range.start * 2 + i + 1}
                      aria-selected={it.id === active}
                      aria-disabled={it.notComputed ? "true" : undefined}
                      class={`vp-opt${it.id === active ? " active" : ""}${it.notComputed ? " vp-off" : ""}${it.id === p.current ? " vp-current" : ""}`}
                      title={it.id}
                      onClick={() => setActive(it.id)}
                      onDblClick={() => pick(it)}
                    >
                      {it.icon && <Icon icon={it.icon} alt="" size={40} />}
                      <span class="vp-opt-text">
                        <span class="vp-opt-name">
                          <span class="vp-opt-title">{it.name}</span>
                          {it.dlc && <RowBadge t={t} dlc={it.dlc} />}
                        </span>
                        {it.notComputed && <span class={it.inRow ? "vp-opt-sub muted" : "vp-opt-sub veh-unknown"}>{it.notComputed}</span>}
                        <span class="vp-opt-years num">{it.yearsText}</span>
                      </span>
                    </li>
                  ))}
                  {range.bottom > 0 && <li class="vp-spacer" role="presentation" style={{ height: `${range.bottom}px` }} />}
                  {list.length === 0 && (
                    <li class="sel-empty" role="presentation">
                      {cat !== CAT_ALL || currency || (onlyYear && p.year !== null) || excludeMods ? t.vehFilteredEmpty : t.vehNothing}
                    </li>
                  )}
                </ul>
              </>
            )}
          </div>
          <div class="vp-card" onWheel={onCardWheel}>
            {card && activeItem ? (
              <>
                {/* Шапка карточки видна всегда, прокручивается только тело (.veh-card-body); key — новая модель рисуется с начала тела. */}
                <VehicleCardView key={card.id} t={t} c={card} iconSize={96} interactive hideReason {...(p.costView ? { costView: p.costView } : {})} {...(p.onCostView ? { onCostView: p.onCostView } : {})} />
                <div class="vp-card-actions">
                  {activeItem.notComputed ? (
                    <p class={activeItem.inRow ? "muted vp-card-reason" : "veh-unknown vp-card-reason"}>{activeItem.notComputed}</p>
                  ) : (
                    <button type="button" class="btn vp-add" onClick={() => pick(activeItem)}>
                      {p.pickLabel ?? (replace ? t.vehReplace : t.vehAdd)}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <p class="muted vp-card-hint">{t.vehPickHint}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
  return createPortal(dialog, document.body);
}
