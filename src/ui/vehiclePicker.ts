import { searchKey } from "./names";
export { searchKey } from "./names";
// Окно выбора модели техники (этап «Техника», шаг 4, этап 4; план 2.2.0, п. 4.2): пункты списка, поиск, вкладки по линии, «вид»,
// «только модели <год> г.», сортировка, клавиатура. Чистые функции без DOM: компонент VehiclePicker только рисует их результат.
import { dlcEnabled, resolveVehicleTargets, workshopItemId, type DlcId, type LineKind } from "../core";
import { unitWeight, vehicleCost } from "../core/vehicleCost";
import { linePace, lineKindOfGroup, linesOfKind } from "../core/vehicleLine";
import { type Dict, type Lang } from "../i18n";
import { pickName, type Dlc } from "./names";
import { modelDlc, reasonText, yearsText } from "./vehicleRows";
import type { VehicleModel, VehiclesFile } from "./vehiclesData";
import type { PickerSort, SortDir } from "./vehicleSort";
export * from "./vehicleSort";

/** Вкладки окна — виды линий, в порядке «Дорожная / Ж/д / Авиация / Суда». */
export const PICKER_TABS: readonly LineKind[] = ["vehicle", "rail", "air", "dock"];

/** Пункт «Все» списка «Вид». Группы «Вида» — группы фильтра игры из каталога (vehicles.json → cats, итерация 6, п. 4). */
export const CAT_ALL = "";

/** Кнопки быстрой сортировки окна (как в игре: название, вместимость, скорость). */
export const QUICK_SORTS: readonly PickerSort[] = ["name", "capacity", "speed"];
/** Щелчок по кнопке: активное поле — меняет направление; другое — название ↑, числовое (вместимость, скорость) ↓: сначала большие. */
export function quickSort(field: PickerSort, cur: { field: PickerSort; dir: SortDir }): { field: PickerSort; dir: SortDir } {
  if (cur.field === field) return { field, dir: cur.dir === "asc" ? "desc" : "asc" };
  return { field, dir: field === "name" ? "asc" : "desc" };
}

/** Числовые значения сортировки модели; нет поля — значения нет (модель всегда в конце). */
export type SortValues = Partial<Record<Exclude<PickerSort, "name" | "cat">, number>>;

/** Строка списка: всё, что нужно для показа, фильтра и сортировки (считается один раз на каталог и язык). */
export interface PickerItem {
  id: string;
  currency?: VehicleModel["currency"];
  name: string;
  icon?: string;
  dlc?: Dlc;
  tab: LineKind;
  /** Группы фильтра игры (ключи каталога cats); модель видна в каждой своей группе. */
  cats: readonly string[];
  /** «1967–1983», «с 1967», «—». */
  yearsText: string;
  years: VehicleModel["years"];
  /** Значения для сортировки (считаются вместе с пунктом); нет — ни одного. */
  sortVals?: SortValues;
  skillNames?: Record<string, string>;
  /** Строка поиска: русское и английское название, nameRaw и id, нормализованные (searchKey). */
  search: string;
  /** «Расход не известен: <причина>» — модель «не считается», выбрать нельзя. */
  notComputed?: string;
  /** Коды причин «не считается» (для карточки). */
  reasons?: string[];
  /** Модель уже в ряду завода: выбрать нельзя (notComputed — пометка «Уже в ряду», без предупреждения о расходе). */
  inRow?: true;
}

/** Вкладка модели: по группе формул (lineKinds каталога); группы нет ни у одной линии — по вкладке первой группы фильтра; иначе «Дорожная». */
export function tabOf(catalog: Pick<VehiclesFile, "lineKinds" | "cats">, m: Pick<VehicleModel, "group" | "cats">): LineKind {
  const k = lineKindOfGroup(catalog.lineKinds, m.group);
  if (k) return k;
  const first = m.cats[0];
  return (first !== undefined ? catalog.cats?.[first]?.tab : undefined) ?? "vehicle";
}

/** Подпись группы фильтра: строка игры на языке сайта → на другом языке → ключ группы; CAT_ALL — «Все». */
export function catLabel(t: Dict, lang: Lang, cats: VehiclesFile["cats"], id: string): string {
  if (id === CAT_ALL) return t.vehKindAll;
  const n = cats?.[id]?.names;
  return n?.[lang] ?? n?.[lang === "ru" ? "en" : "ru"] ?? id;
}

/**
 * Суффикс у одинаковых названий моделей: модели игры сохраняют правило группы «Вида»; Workshop-модели различаются именем мода,
 * папкой при дублях внутри пакета. Для пакетов с одинаковым именем workshopModLabels добавляет ITEM_ID.
 */
export function duplicateSuffixes(catalog: VehiclesFile, t: Dict, lang: Lang, modNames: ReadonlyMap<string, string> = new Map()): Map<string, string> {
  const byName = new Map<string, VehicleModel[]>();
  for (const v of catalog.vehicles) {
    const n = pickName(v, v.id, lang);
    const list = byName.get(n);
    if (list) list.push(v);
    else byName.set(n, [v]);
  }
  const out = new Map<string, string>();
  for (const set of byName.values()) {
    if (set.length < 2) continue;
    const workshop = set.filter((v) => workshopItemId(v.id) !== undefined);
    for (const v of workshop) {
      const itemId = workshopItemId(v.id)!;
      const sameMod = workshop.filter((other) => workshopItemId(other.id) === itemId);
      const rest = v.id.slice("workshop:".length);
      const folder = rest.slice(rest.indexOf("/") + 1);
      const mod = modNames.get(itemId) ?? itemId;
      out.set(v.id, sameMod.length > 1 ? `${mod} · ${folder}` : mod);
    }
    const nonWorkshop = set.filter((v) => workshopItemId(v.id) === undefined);
    if (nonWorkshop.length < 2) continue;
    const label = (v: VehicleModel) => (v.cats[0] === undefined ? "" : catLabel(t, lang, catalog.cats, v.cats[0]));
    if (new Set(nonWorkshop.map(label)).size < 2) continue;
    for (const v of nonWorkshop) if (label(v) !== "") out.set(v.id, label(v));
  }
  return out;
}

/**
 * Пункты окна по каталогу. Модель «не считается», если её цель дала бы ошибку разбора (resolveVehicleTargets → notComputed):
 * то же правило, что у строки цели, поэтому окно и расчёт не расходятся.
 */
export function pickerItems(catalog: VehiclesFile, t: Dict, lang: Lang, modNames: ReadonlyMap<string, string> = new Map()): PickerItem[] {
  const suffixes = duplicateSuffixes(catalog, t, lang, modNames);
  const { errors } = resolveVehicleTargets(catalog, catalog.vehicles.map((v) => ({ model: v.id, unitsPerDay: 1 })));
  const bad = new Map(errors.map((e) => [e.model, e]));
  return catalog.vehicles.map((v) => {
    const err = bad.get(v.id);
    const sortVals = sortValuesOf(v, catalog);
    const skillNames: Record<string, string> = {};
    for (const field of Object.keys(sortVals)) {
      if (!field.startsWith("skill:")) continue;
      const token = field.slice(6);
      skillNames[field] = catalog.skills?.[token]?.names?.[lang] ?? token;
    }
    const dlc = modelDlc(v.src);
    const base = pickName(v, v.id, lang);
    const name = suffixes.has(v.id) ? (workshopItemId(v.id) ? `${base} · ${suffixes.get(v.id)}` : `${base} (${suffixes.get(v.id)})`) : base;
    return {
      id: v.id,
      ...(Object.keys(skillNames).length ? { skillNames } : {}),
      name,
      ...(v.icon ? { icon: v.icon } : {}),
      ...(dlc ? { dlc } : {}),
      tab: tabOf(catalog, v),
      cats: v.cats ?? [],
      currency: v.currency,
      yearsText: yearsText(t, v.years),
      years: v.years,
      ...(Object.keys(sortVals).length > 0 ? { sortVals } : {}),
      // Поиск — по исходным названиям, id и имени мода; локальный различитель в name в ключ не входит.
      search: searchKey([v.names.ru ?? "", v.names.en ?? "", v.nameRaw ?? "", v.id, ...(workshopItemId(v.id) ? [modNames.get(workshopItemId(v.id)!) ?? ""] : [])].join("\n")),
      ...(err ? { notComputed: `${t.vehCostUnknown}: ${reasonText(t, err.codes)}`, reasons: err.codes ?? [] } : {}),
    };
  });
}

/**
 * Числа для сортировки: годы ($AVAILABLE; конец «всегда» — +∞, «выпускается» в конце при ↑), вместимость и мощность — суммы по единицам состава,
 * масса — как на карточке (⌊ΣW⌋, не читается — нет), скорость — токен головы. Трудодни и шт/сут — расход модели (vehicleCost) и линия
 * первого вида (vanilla), только у модели, которая считается; стоимость в рублях игры не берётся (зависит от цен ресурсов).
 */
export function sortValuesOf(m: VehicleModel, catalog: Pick<VehiclesFile, "costModel" | "lines" | "lineKinds" | "cats" | "skills">): SortValues {
  const out: SortValues = {};
  for (const skill of m.skills ?? []) {
    const info = catalog.skills?.[skill.token];
    if (info?.valueArg == null || info.hidden) continue;
    const level = skill.args[info.valueArg];
    if (typeof level !== "number" || !Number.isFinite(level)) continue;
    // У трёх вариантов путеукладчика одна игровая характеристика.
    const token = ["SKILL_CONSTRUCTION_RAIL_CRANE2", "SKILL_CONSTRUCTION_RAIL_TRACK_LAYER"].includes(skill.token)
      ? "SKILL_CONSTRUCTION_RAIL_CRANE" : skill.token;
    out[`skill:${token}`] = level;
  }
  if (m.years) {
    out.from = m.years[0];
    out.to = m.years[1] ?? Number.POSITIVE_INFINITY;
  }
  const C = m.units.reduce((s, u) => s + u.C, 0);
  if (C > 0) out.capacity = C;
  const P = m.units.reduce((s, u) => s + u.P, 0);
  if (P > 0) out.power = P;
  const ws = m.units.map((u) => unitWeight(u.W, catalog.costModel));
  if (!ws.some((w) => w === null)) out.weight = Math.floor(ws.reduce((s: number, w) => s + w!, 0));
  if (m.speed !== undefined && m.speed > 0) out.speed = m.speed;
  if (m.size && m.size.l > 0) out.length = m.size.l;
  if (m.status === "ok") {
    const cost = vehicleCost(m.units, m.group, catalog.costModel, m.traction);
    if (cost.computed && cost.workDays > 0) {
      out.workDays = cost.workDays;
      const line = linesOfKind(catalog, tabOf(catalog, m))[0];
      const pace = line ? linePace(line.workers, cost) : null;
      if (pace !== null) out.perDay = pace;
    }
  }
  return out;
}

/** Модель выпускается в году year: years[0] ≤ year ≤ years[1] (null — «всегда»); модель без years видна всегда. */
export const inYear = (years: VehicleModel["years"], year: number): boolean => !years || (years[0] <= year && (years[1] === null || year <= years[1]));

export interface PickerFilter {
  tab: LineKind;
  /** Валюта покупки. Без фильтра видны также модели с неизвестной валютой. */
  currency?: VehicleModel["currency"];
  /** Группа фильтра игры; CAT_ALL — все. */
  cat: string;
  query: string;
  /** Год фильтра «Только модели <год> г.»; null — фильтр выключен. */
  year: number | null;
  sort: PickerSort;
  /** Направление; нет — по возрастанию. */
  dir?: SortDir;
  lang: Lang;
  /** Включённые DLC (настройка «Какие DLC есть»): модели выключенных DLC не показываются и не входят в числа вкладок и группы «Вид»; нет — все. */
  dlcs?: readonly DlcId[];
  /** Подпись группы — для порядка списка «Вид» (алфавит языка интерфейса, как в игре); нет — по ключу. */
  catName?: (id: string) => string;
}

export interface PickerView {
  /** Строки текущей вкладки после всех фильтров, отсортированные. */
  list: PickerItem[];
  /** Число моделей на вкладках после поиска и года (категория — только у своей вкладки, на числа вкладок не влияет). */
  tabCounts: Record<LineKind, number>;
  /** Пункты «Вид» текущей вкладки: «Все» первым, затем непустые группы по алфавиту подписи, с числом (после поиска и года). */
  cats: { id: string; count: number }[];
}

const collators = new Map<Lang, Intl.Collator>();
/** Сравнение строк языка — то же, что localeCompare(…, lang), но один Intl.Collator на язык (сортировка 871 строки при каждом нажатии). */
const collator = (lang: Lang): Intl.Collator => {
  let c = collators.get(lang);
  if (!c) collators.set(lang, (c = new Intl.Collator(lang)));
  return c;
};

/**
 * Сравнение пунктов по полю и направлению. Направление относится к самому полю: у моделей без значения поля (не «всё равно»: годов нет,
 * массы нет) место всегда в конце, при любом направлении; равные значения — по названию по возрастанию, затем по id.
 * «name» — само название: направление меняет порядок целиком. «cat» — первая группа «Вида» по подписи (catName), затем название.
 */
export function compareItems(sort: PickerSort, lang: Lang, dir: SortDir = "asc", catName: (id: string) => string = (id) => id): (a: PickerItem, b: PickerItem) => number {
  const cmp = collator(lang).compare;
  const sign = dir === "desc" ? -1 : 1;
  const byName = (a: PickerItem, b: PickerItem) => cmp(a.name, b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  if (sort === "name") return (a, b) => sign * byName(a, b);
  if (sort === "cat") {
    const label = (i: PickerItem) => (i.cats[0] === undefined ? null : catName(i.cats[0]));
    return (a, b) => {
      const x = label(a);
      const y = label(b);
      if (x === null || y === null) return x === y ? byName(a, b) : x === null ? 1 : -1;
      return sign * cmp(x, y) || byName(a, b);
    };
  }
  const val = (i: PickerItem) => i.sortVals?.[sort];
  return (a, b) => {
    const x = val(a);
    const y = val(b);
    if (x === undefined || y === undefined) return x === y ? byName(a, b) : x === undefined ? 1 : -1;
    // Бесконечность (конец «всегда») вычитанием не сравнивается (∞ − ∞ = NaN).
    return sign * (x === y ? 0 : x < y ? -1 : 1) || byName(a, b);
  };
}

/** Поиск, год, вкладка, вид и сортировка. Запрос — подстрока нормализованной строки поиска (регистр и «ё/е» не важны). */
export function filterPicker(items: readonly PickerItem[], f: PickerFilter): PickerView {
  const q = searchKey(f.query.trim());
  const tabCounts: Record<LineKind, number> = { vehicle: 0, rail: 0, air: 0, dock: 0 };
  const catCounts = new Map<string, number>();
  const list: PickerItem[] = [];
  let inTab = 0;
  for (const it of items) {
    if (f.dlcs && (it.dlc === "dlc3" || it.dlc === "dlc5") && !dlcEnabled(it.dlc, f.dlcs)) continue;
    if (q !== "" && !it.search.includes(q)) continue;
    if (f.year !== null && !inYear(it.years, f.year)) continue;
    if (f.currency && it.currency !== f.currency) continue;
    tabCounts[it.tab]++;
    if (it.tab !== f.tab) continue;
    inTab++;
    for (const c of it.cats) catCounts.set(c, (catCounts.get(c) ?? 0) + 1);
    if (f.cat === CAT_ALL || it.cats.includes(f.cat)) list.push(it);
  }
  list.sort(compareItems(f.sort, f.lang, f.dir, f.catName));
  // Группа выбрана, но после поиска пуста — остаётся в списке с нулём (иначе выбор пропал бы из «Вида»).
  if (f.cat !== CAT_ALL && !catCounts.has(f.cat)) catCounts.set(f.cat, 0);
  const name = f.catName ?? ((id: string) => id);
  const cmp = collator(f.lang).compare;
  const groups = [...catCounts].map(([id, count]) => ({ id, count, name: name(id) })).sort((a, b) => cmp(a.name, b.name) || (a.id < b.id ? -1 : 1));
  const cats = [{ id: CAT_ALL, count: inTab }, ...groups.map(({ id, count }) => ({ id, count }))];
  return { list, tabCounts, cats };
}

/**
 * Клавиша в сетке «Вид» → индекс новой кнопки (null — клавиша не для сетки). Индекс 0 — «Все» (своя строка на всю ширину),
 * 1…count−1 — группы по cols в ряд (cols = 2; на узком экране 1). ←/→ — между колонками в строке, ↑/↓ — по строкам (из первой строки
 * групп ↑ — на «Все», с «Все» ↓ — на первую группу); у края остаётся на месте. Home / End — первая / последняя кнопка.
 */
export function moveGrid(key: string, index: number, count: number, cols: number): number | null {
  if (count <= 0) return null;
  const last = count - 1;
  const i = Math.min(Math.max(index, 0), last);
  const c = Math.max(1, cols);
  const g = i - 1; // номер группы; −1 — «Все»
  const clamp = (n: number) => Math.min(last, Math.max(0, n));
  switch (key) {
    case "Home":
      return 0;
    case "End":
      return last;
    case "ArrowLeft":
      return i === 0 || c === 1 ? i : g % c === 0 ? i : i - 1;
    case "ArrowRight":
      return i === 0 || c === 1 ? i : g % c === c - 1 ? i : clamp(i + 1);
    case "ArrowUp":
      if (i === 0) return 0;
      return g < c ? 0 : i - c;
    case "ArrowDown":
      if (i === 0) return clamp(1);
      // Строка ниже есть, но в ней меньше колонок (нечётное число групп): последняя кнопка.
      return Math.floor(g / c) < Math.floor((last - 1) / c) ? Math.min(i + c, last) : i;
    default:
      return null;
  }
}

/** Подпись вкладки. */
export const tabLabel = (t: Dict, tab: LineKind): string => ({ vehicle: t.vehTabRoad, rail: t.vehTabRail, air: t.vehTabAir, dock: t.vehTabDock })[tab];

/**
 * Клавиша списка → индекс новой активной строки (null — клавиша не для списка). Неактивные строки проходятся, как все.
 * current = −1 — активной строки нет (фокус в поиске): ↓ и Home — первая, ↑ и End — последняя. page — строк на странице (PgUp/PgDn).
 */
export function moveActive(key: string, current: number, count: number, page: number): number | null {
  if (count === 0) return null;
  const last = count - 1;
  const step = Math.max(1, page);
  switch (key) {
    case "ArrowDown":
      return current < 0 ? 0 : Math.min(last, current + 1);
    case "ArrowUp":
      return current < 0 ? last : Math.max(0, current - 1);
    case "Home":
      return 0;
    case "End":
      return last;
    case "PageDown":
      return Math.min(last, Math.max(0, current) + step);
    case "PageUp":
      return Math.max(0, current - step);
    default:
      return null;
  }
}

/** Что делает клавиша в окне: pick — добавить (заменить) и закрыть; active — новая активная строка (focusList — перевести фокус в список). */
export type PickerKeyAction =
  | { type: "pick"; id: string }
  | { type: "active"; id: string; focusList: boolean }
  | { type: "close" }
  | { type: "none" };

/**
 * Клавиша в поле поиска (where = "search") или в списке ("list"). Esc — закрыть (фокус вернёт окно). ↓ из поиска — фокус в список на
 * первую строку (или на уже активную). В списке ↑/↓/Home/End/PgUp/PgDn — по строкам, неактивные проходятся. Enter на активной строке,
 * которая считается, — выбор; на неактивной (или без активной) — ничего. Остальные клавиши — null (браузер обрабатывает сам).
 */
export function pickerKey(
  key: string,
  where: "search" | "list",
  list: readonly Pick<PickerItem, "id" | "notComputed">[],
  active: string | null,
  page: number,
): PickerKeyAction | null {
  if (key === "Escape") return { type: "close" };
  const i = active === null ? -1 : list.findIndex((x) => x.id === active);
  if (key === "Enter") {
    const it = i >= 0 ? list[i] : undefined;
    return it && !it.notComputed ? { type: "pick", id: it.id } : { type: "none" };
  }
  if (where === "search") {
    if (key !== "ArrowDown" || list.length === 0) return null;
    return { type: "active", id: list[i >= 0 ? i : 0]!.id, focusList: true };
  }
  const next = moveActive(key, i, list.length, page);
  return next === null ? null : { type: "active", id: list[next]!.id, focusList: false };
}

/**
 * Выбор в окне → действие панели: row = null («+ Техника») — новая цель (1 шт в месяц; модель уже есть — +1 к ней, слияние этапа 3);
 * иначе замена модели в строке row (модель уже есть в другой строке — строки сливаются); та же модель — ничего.
 */
export function pickAction(row: number | null, current: string | undefined, id: string): { type: "add"; model: string } | { type: "replace"; key: number; model: string } | { type: "none" } {
  if (row === null) return { type: "add", model: id };
  if (id === current) return { type: "none" };
  return { type: "replace", key: row, model: id };
}

/** Вкладки по стрелкам (правило ARIA tablist): ←/→ по кругу, Home / End — крайние. null — клавиша не для вкладок. */
export function moveTab(key: string, current: LineKind): LineKind | null {
  const i = PICKER_TABS.indexOf(current);
  const n = PICKER_TABS.length;
  if (key === "ArrowRight") return PICKER_TABS[(i + 1) % n]!;
  if (key === "ArrowLeft") return PICKER_TABS[(i - 1 + n) % n]!;
  if (key === "Home") return PICKER_TABS[0]!;
  if (key === "End") return PICKER_TABS[n - 1]!;
  return null;
}

/**
 * Виртуализация списка строк фиксированной высоты (замер 2026-12-10: без неё перерисовка «Дорожной» при 6× замедлении CPU — 110–530 мс,
 * порог 50 мс): рисуются только строки в окне прокрутки и overscan по краям; сверху и снизу — отступы на высоту остальных строк.
 */
export function visibleRange(count: number, scrollTop: number, viewport: number, rowHeight: number, overscan: number): { start: number; end: number; top: number; bottom: number } {
  const first = Math.floor(Math.max(0, scrollTop) / rowHeight);
  const shown = Math.ceil(Math.max(0, viewport) / rowHeight) + 1;
  const start = Math.max(0, Math.min(count, first - overscan));
  const end = Math.max(start, Math.min(count, first + shown + overscan));
  return { start, end, top: start * rowHeight, bottom: (count - end) * rowHeight };
}

/** Прокрутка, при которой строка index видна целиком (ближайший край); уже видна — та же прокрутка. */
export function scrollToRow(index: number, scrollTop: number, viewport: number, rowHeight: number): number {
  const top = index * rowHeight;
  if (top < scrollTop) return top;
  if (top + rowHeight > scrollTop + viewport) return Math.max(0, top + rowHeight - viewport);
  return scrollTop;
}

/** Вкладка последней выбранной модели — память сеанса (страницы): не сохраняется между перезагрузками. */
let lastTab: LineKind | null = null;
export const rememberTab = (tab: LineKind): void => {
  lastTab = tab;
};
export const rememberedTab = (): LineKind | null => lastTab;
/** Только для тестов. */
export const resetRememberedTab = (): void => {
  lastTab = null;
};

/**
 * Вкладка при открытии: у замены модели в строке — вкладка текущей модели строки; иначе вкладка последней выбранной модели;
 * иначе «Дорожная».
 */
export function initialTab(items: readonly PickerItem[], current: string | undefined): LineKind {
  const cur = current ? items.find((i) => i.id === current) : undefined;
  return cur?.tab ?? lastTab ?? "vehicle";
}
