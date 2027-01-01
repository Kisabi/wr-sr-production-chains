// Окно выбора модели и карточка модели (этап «Техника», шаг 4, этап 4): пункты по настоящему vehicles.json, вкладки с числами, поиск
// ru / en и «ё/е», «Вид», «Только модели <год> г.», сортировка, неактивные модели, клавиатура (чистые функции), замена модели и слияние;
// разметка окна — render-to-string с порталом на месте; карточка — эталоны карточек игры.
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameData } from "../src/core";
import { vehicleCost } from "../src/core/vehicleCost";
import { linesOfKind } from "../src/core/vehicleLine";
import { dicts } from "../src/i18n";
import { buildingLabels, resourceName } from "../src/ui/names";
import { parseSaved } from "../src/ui/storage";
import { mergeVehicleTargets } from "../src/ui/targets";
import { vehicleCard, type VehicleCardLookup } from "../src/ui/vehicleCard";
import {
  CAT_ALL,
  catLabel,
  filterPicker,
  initialTab,
  inYear,
  moveActive,
  moveGrid,
  moveTab,
  pickAction,
  pickerItems,
  pickerKey,
  QUICK_SORTS,
  quickSort,
  rememberTab,
  resetRememberedTab,
  scrollToRow,
  SORT_FIELDS,
  visibleRange,
  searchKey,
  type PickerFilter,
  type PickerItem,
  type PickerSort,
} from "../src/ui/vehiclePicker";
import type { VehiclesFile } from "../src/ui/vehiclesData";
import { CAT_LINE, VEHICLE_CATS } from "../src/core/vehicleBuild";
import { nextScrollTop } from "../src/ui/wheel";

// Портал рисуется на месте: окно проверяется по разметке.
vi.mock("preact/compat", async (orig) => ({
  ...(await orig<typeof import("preact/compat")>()),
  createPortal: (vnode: unknown) => vnode,
}));
const { VehiclePicker } = await import("../src/ui/components/VehiclePicker");
const { VehicleCardView } = await import("../src/ui/components/VehicleCard");
const { SettingSwitch } = await import("../src/ui/components/SettingSwitch");
const kindMod = await import("../src/ui/components/KindGrid");
const require_kind = () => kindMod;

const ru = dicts.ru;
const en = dicts.en;
const noop = () => {};
const catalog = JSON.parse(readFileSync("public/data/vehicles.json", "utf8")) as VehiclesFile;
const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const itemsRu = pickerItems(catalog, ru, "ru");
const itemsEn = pickerItems(catalog, en, "en");
const catRu = (id: string) => catLabel(ru, "ru", catalog.cats, id);
const f = (over: Partial<PickerFilter> = {}): PickerFilter => ({ tab: "vehicle", cat: CAT_ALL, query: "", year: null, sort: "name", lang: "ru", catName: catRu, ...over });

const labels = buildingLabels(data, "ru");
const lookup: VehicleCardLookup = {
  resource: (id) => ({ name: resourceName(data, id, "ru"), ...(data.resources[id]?.icon ? { icon: data.resources[id]!.icon } : {}) }),
  building: (id) => ({ name: labels[id]?.short ?? id, ...(labels[id]?.dlc ? { dlc: labels[id]!.dlc } : {}) }),
};
const model = (id: string) => catalog.vehicles.find((v) => v.id === id)!;
const cardOf = (id: string, t = ru) => vehicleCard(model(id), catalog, lookup, t, t === ru ? "ru" : "en", itemsRu.find((i) => i.id === id)?.reasons);

beforeEach(() => {
  (globalThis as { document?: unknown }).document = { body: {} };
});
afterEach(() => {
  delete (globalThis as { document?: unknown }).document;
  resetRememberedTab();
});

describe("пункты окна", () => {
  it("группы окна — группы сборки: каталог cats = VEHICLE_CATS с вкладками CAT_LINE; у пунктов — только группы каталога своей вкладки", () => {
    const cats = catalog.cats!;
    expect(Object.keys(cats)).toEqual([...VEHICLE_CATS]);
    for (const [id, info] of Object.entries(cats)) expect(info.tab, id).toBe(CAT_LINE[id as keyof typeof CAT_LINE]);
    for (const it of itemsRu) for (const c of it.cats) expect(cats[c]?.tab, `${it.id} ${c}`).toBe(it.tab);
  });

  it("названия групп — из локализации игры (ru и en), не свои", () => {
    for (const [id, info] of Object.entries(catalog.cats!)) {
      expect(info.names.ru, id).toBeTruthy();
      expect(info.names.en, id).toBeTruthy();
    }
    expect(catRu("bus")).toBe("Автобус");
    expect(catLabel(en, "en", catalog.cats, "bus")).toBe("Bus");
    expect(catRu("woodCarrier")).toBe("Лесовоз");
    expect(catRu(CAT_ALL)).toBe("Все");
    expect(catLabel(ru, "ru", undefined, "bus")).toBe("bus");
  });

  it("валюта покупки фильтрует вкладки и виды вместе с годом и поиском", () => {
    for (const currency of ["rub", "usd"] as const) {
      const subset = itemsRu.filter(it => model(it.id).currency === currency);
      expect(subset.length).toBeGreaterThan(0);
      for (const options of [{}, { year: 1960 }, { query: "ЗиЛ-130" }, { tab: "air" as const }]) {
        expect(filterPicker(itemsRu, f({ ...options, currency }))).toEqual(filterPicker(subset, f(options)));
      }
    }
    const unknown = [{ ...itemsRu[0]!, tab: "vehicle" as const, currency: undefined }];
    expect(filterPicker(unknown, f()).list).toHaveLength(1);
    for (const currency of ["rub", "usd"] as const) expect(filterPicker(unknown, f({ currency })).list).toHaveLength(0);
  });

  it("вкладки с числами: Дорожная 871, Ж/д 217, Авиация 35, Суда 27; у каждой модели есть вкладка", () => {
    expect(filterPicker(itemsRu, f()).tabCounts).toEqual({ vehicle: 871, rail: 217, air: 35, dock: 27 });
    expect(itemsRu).toHaveLength(catalog.vehicles.length);
  });

  it("неактивные: 24 гужевые, «Расход не известен: гужевой транспорт…», в общем списке по общей сортировке", () => {
    const off = itemsRu.filter((i) => i.notComputed);
    expect(off).toHaveLength(24);
    expect(off.every((i) => i.cats[0] === "horse" && i.reasons?.[0] === "noFormula")).toBe(true);
    expect(off[0]!.notComputed).toBe(`${ru.vehCostUnknown}: ${ru.vehReason_noFormula}`);
    const list = filterPicker(itemsRu, f()).list;
    const first = list.findIndex((i) => i.notComputed);
    const last = list.map((i) => !!i.notComputed).lastIndexOf(true);
    expect(first).toBeGreaterThan(0);
    expect(last).toBeLessThan(list.length - 1);
  });

  it("DLC: ES и SP с меткой, cwc и vanilla без метки", () => {
    expect(itemsRu.find((i) => i.id === "dlc3:russian_steam_su")!.dlc).toBe("dlc3");
    expect(itemsRu.find((i) => i.id === "cwc:2200")!.dlc).toBeUndefined();
    expect(itemsRu.find((i) => i.id === "vanilla:personal_f125")!.dlc).toBeUndefined();
  });
});

describe("поиск, вид, год, сортировка", () => {
  it("поиск по русскому и английскому названию, nameRaw и id, без учёта регистра; ищет по всем вкладкам", () => {
    const ruQ = filterPicker(itemsRu, f({ query: "ту-104" }));
    expect(ruQ.tabCounts.air).toBe(1);
    expect(ruQ.tabCounts.vehicle).toBe(0);
    // Найдено на другой вкладке: список текущей пуст, число — на вкладке «Авиация».
    expect(ruQ.list).toHaveLength(0);
    expect(filterPicker(itemsRu, f({ query: "TU104", tab: "air" })).list.map((i) => i.id)).toEqual(["vanilla:tu104"]);
    expect(filterPicker(itemsEn, f({ query: "f 125P", lang: "en" })).list.map((i) => i.id).sort()).toEqual(["vanilla:personal_f125", "vanilla:z_police_f125"]);
    const raw = catalog.vehicles.find((v) => v.nameRaw && !v.names.en && !v.names.ru);
    if (raw) expect(filterPicker(itemsRu, f({ query: raw.nameRaw!.slice(0, 8), tab: itemsRu.find((i) => i.id === raw.id)!.tab })).list.some((i) => i.id === raw.id)).toBe(true);
    expect(filterPicker(itemsRu, f({ query: "personal_f125" })).list.map((i) => i.id)).toEqual(["vanilla:personal_f125"]);
  });

  it("A4 — написания ЗиЛ-130 равнозначны с фильтрами года и вида", () => {
    const ids = (query: string, extra: Partial<PickerFilter> = {}) => filterPicker(itemsRu, f({ query, ...extra })).list.map(i => i.id);
    expect(ids("ЗИЛ-130")).toContain("vanilla:gravel_zil_130");
    for (const q of ["зил  130", "ЗиЛ130", "ЗИЛ‑130", "ZIL 130"]) {
      expect(ids(q)).toEqual(ids("ЗИЛ-130"));
      expect(ids(q, { year: 1975 })).toEqual(ids("ЗИЛ-130", { year: 1975 }));
      expect(ids(q, { cat: "personalCar" })).toEqual([]);
    }
  });

  it("«ё» и «е» не различаются (в запросе и в названии)", () => {
    expect(searchKey("Ёлка Самолёт")).toBe("елкасамолет");
    expect(filterPicker(itemsRu, f({ query: "Чёркесия", tab: "dock" })).list.map((i) => i.id)).toEqual(["dlc3:cherkessia"]);
    const synthetic: PickerItem[] = [{ id: "x", name: "Самолёт", tab: "air", cats: ["planePass"], yearsText: "—", years: null, search: searchKey("Самолёт") }];
    expect(filterPicker(synthetic, f({ tab: "air", query: "самолет" })).list).toHaveLength(1);
  });

  it("«Вид»: «Все» первым, затем группы по алфавиту языка интерфейса (как в игре), у пунктов числа; пустые не показываются", () => {
    const v = filterPicker(itemsRu, f());
    expect(v.cats[0]).toEqual({ id: CAT_ALL, count: 871 });
    const names = v.cats.slice(1).map((c) => catRu(c.id));
    expect(names).toEqual([...names].sort(new Intl.Collator("ru").compare));
    expect(names[0]).toBe("Автобус");
    expect(v.cats.find((c) => c.id === "personalCar")!.count).toBe(93);
    expect(v.cats.some((c) => c.id === "cablewayCabins" || c.id === "cablewayCars")).toBe(false); // пустые группы не показываются
    expect(v.cats.some((c) => c.id === "locoE")).toBe(false); // группы другой вкладки
    const vEn = filterPicker(itemsEn, f({ lang: "en", catName: (id) => catLabel(en, "en", catalog.cats, id) }));
    const namesEn = vEn.cats.slice(1).map((c) => catLabel(en, "en", catalog.cats, c.id));
    expect(namesEn).toEqual([...namesEn].sort(new Intl.Collator("en").compare));
    expect(vEn.cats.map((c) => c.id).slice(1)).not.toEqual(v.cats.map((c) => c.id).slice(1));
    const cars = filterPicker(itemsRu, f({ cat: "personalCar" }));
    expect(cars.list).toHaveLength(93);
    expect(cars.list.every((i) => i.cats.includes("personalCar"))).toBe(true);
    // Числа вкладок от «Вида» не зависят.
    expect(cars.tabCounts.vehicle).toBe(871);
  });

  it("модель в нескольких группах видна в каждой: бортовой грузовик с навыком лесовоза — и в «Лесовозе», и в «Бортовом грузовике»", () => {
    const id = "vanilla:open_zil_130";
    expect(itemsRu.find((i) => i.id === id)!.cats).toEqual(["woodCarrier", "openHull"]);
    expect(filterPicker(itemsRu, f({ cat: "woodCarrier" })).list.some((i) => i.id === id)).toBe(true);
    expect(filterPicker(itemsRu, f({ cat: "openHull" })).list.some((i) => i.id === id)).toBe(true);
    // Сумма по группам больше числа моделей вкладки (модели в нескольких группах), «Все» — без повторов.
    const v = filterPicker(itemsRu, f());
    expect(v.cats.slice(1).reduce((s, c) => s + c.count, 0)).toBeGreaterThan(871);
  });

  it("выбранная группа, пустая после поиска, остаётся в «Виде» с нулём", () => {
    const v = filterPicker(itemsRu, f({ cat: "tractor", query: "zzzz" }));
    expect(v.cats).toEqual([{ id: CAT_ALL, count: 0 }, { id: "tractor", count: 0 }]);
  });

  it("«Только модели <год> г.»: по умолчанию выключено (year = null); включено — years[0] ≤ год ≤ years[1], без years — видна", () => {
    expect(inYear([1967, 1991], 1967)).toBe(true);
    expect(inYear([1967, 1991], 1991)).toBe(true);
    expect(inYear([1967, 1991], 1992)).toBe(false);
    expect(inYear([1967, null], 2100)).toBe(true);
    expect(inYear(null, 1800)).toBe(true);
    const all = filterPicker(itemsRu, f({ tab: "rail" })).list.length;
    const y = filterPicker(itemsRu, f({ tab: "rail", year: 1960 }));
    expect(y.list.length).toBeLessThan(all);
    expect(y.list.every((i) => inYear(i.years, 1960))).toBe(true);
    // Модель без $AVAILABLE видна при любом годе.
    expect(filterPicker(itemsRu, f({ year: 1800, query: "west_vagon_cement", tab: "rail" })).list.map((i) => i.id)).toEqual(["vanilla:west_vagon_cement"]);
  });

  it("сортировка: по названию (localeCompare языка), по началу выпуска — первый год, затем название", () => {
    const byName = filterPicker(itemsRu, f({ tab: "air" })).list;
    expect(byName.map((i) => i.name)).toEqual([...byName.map((i) => i.name)].sort((a, b) => a.localeCompare(b, "ru")));
    const byYear = filterPicker(itemsRu, f({ tab: "air", sort: "from" })).list;
    for (let i = 1; i < byYear.length; i++) {
      const a = byYear[i - 1]!;
      const b = byYear[i]!;
      expect(a.years![0] < b.years![0] || (a.years![0] === b.years![0] && a.name.localeCompare(b.name, "ru") <= 0)).toBe(true);
    }
  });
});

describe("сортировка окна (итерация 7, п. 2)", () => {
  const air = (over: Partial<PickerFilter> = {}) => filterPicker(itemsRu, f({ tab: "air", ...over })).list;
  const val = (i: PickerItem, k: Exclude<PickerSort, "name" | "cat">) => i.sortVals?.[k];
  const fields = ["from", "to", "capacity", "power", "weight", "speed", "length", "workDays", "perDay"] as const;

  it("тракторы по навыку, равные по имени, без навыка в конце", () => {
    const tractor = itemsRu.find((i) => i.cats.includes("tractor") && i.sortVals?.["skill:SKILL_SEEDING"] !== undefined)!;
    expect(tractor).toBeDefined();
    const list = [
      { ...tractor, name: "А", sortVals: { power: 200, "skill:SKILL_SEEDING": 20 } },
      { ...tractor, name: "Б", sortVals: { power: 100, "skill:SKILL_SEEDING": 28 } },
      { ...tractor, name: "В", sortVals: { power: 300 } },
      { ...tractor, name: "Г", sortVals: { "skill:SKILL_SEEDING": 28 } },
    ];
    const view = filterPicker(list, f({ cat: "tractor", sort: "skill:SKILL_SEEDING", dir: "desc" }));
    expect(view.list.map((i) => i.name)).toEqual(["Б", "Г", "А", "В"]);
  });

  it("поля: порядок списка, направление ↑ / ↓; значение есть у большинства моделей", () => {
    expect([...SORT_FIELDS]).toEqual(["name", "cat", "from", "to", "capacity", "power", "weight", "speed", "length", "workDays", "perDay"]);
    for (const k of fields) expect(itemsRu.filter((i) => val(i, k) !== undefined).length, k).toBeGreaterThan(100);
  });

  it("числовые поля: по возрастанию и убыванию, равные — по названию, модели без значения — в конце при любом направлении", () => {
    for (const k of fields) {
      for (const dir of ["asc", "desc"] as const) {
        const list = filterPicker(itemsRu, f({ tab: "vehicle", sort: k, dir })).list;
        const vals = list.map((i) => val(i, k));
        const firstMissing = vals.findIndex((v) => v === undefined);
        if (firstMissing >= 0) expect(vals.slice(firstMissing).every((v) => v === undefined), `${k} ${dir}: пустые только в конце`).toBe(true);
        const have = vals.slice(0, firstMissing < 0 ? undefined : firstMissing) as number[];
        for (let i = 1; i < have.length; i++) {
          const [a, b] = [have[i - 1]!, have[i]!];
          expect(dir === "asc" ? a <= b : a >= b, `${k} ${dir}`).toBe(true);
          if (a === b) expect(list[i - 1]!.name.localeCompare(list[i]!.name, "ru") <= 0, `${k} ${dir}: равные — по названию`).toBe(true);
        }
      }
    }
  });

  it("конец выпуска: «выпускается» — в конце при ↑ (и в начале при ↓); модель без годов — в конце всегда", () => {
    const road = (dir: "asc" | "desc") => filterPicker(itemsRu, f({ tab: "vehicle", sort: "to", dir })).list;
    const up = road("asc");
    let lastWithEnd = -1;
    up.forEach((i, n) => {
      if (Number.isFinite(val(i, "to"))) lastWithEnd = n;
    });
    expect(up.slice(lastWithEnd + 1).filter((i) => i.years !== null).every((i) => val(i, "to") === Number.POSITIVE_INFINITY)).toBe(true);
    const down = road("desc");
    expect(val(down[0]!, "to")).toBe(Number.POSITIVE_INFINITY);
    const synthetic: PickerItem[] = [
      { id: "a", name: "А", tab: "air", cats: [], yearsText: "—", years: null, search: "а" },
      { id: "b", name: "Б", tab: "air", cats: [], yearsText: "—", years: [1960, null], sortVals: { from: 1960, to: Number.POSITIVE_INFINITY }, search: "б" },
      { id: "c", name: "В", tab: "air", cats: [], yearsText: "—", years: [1950, 1970], sortVals: { from: 1950, to: 1970 }, search: "в" },
    ];
    for (const dir of ["asc", "desc"] as const) expect(filterPicker(synthetic, f({ tab: "air", sort: "to", dir })).list.at(-1)!.id).toBe("a");
    expect(filterPicker(synthetic, f({ tab: "air", sort: "to", dir: "asc" })).list.map((i) => i.id)).toEqual(["c", "b", "a"]);
  });

  it("«Вид»: по подписи первой группы, затем по названию; модель без группы — в конце; направление — у группы", () => {
    const list = filterPicker(itemsRu, f({ tab: "vehicle", sort: "cat" })).list;
    const label = (i: PickerItem) => (i.cats[0] ? catRu(i.cats[0]) : null);
    const cmp = new Intl.Collator("ru").compare;
    for (let i = 1; i < list.length; i++) {
      const [a, b] = [label(list[i - 1]!), label(list[i]!)];
      if (a === null) expect(b).toBeNull();
      else if (b !== null) expect(cmp(a, b) <= 0).toBe(true);
    }
    const desc = filterPicker(itemsRu, f({ tab: "vehicle", sort: "cat", dir: "desc" })).list;
    expect(label(desc[0]!)! >= label(desc.filter((i) => label(i) !== null).at(-1)!)!).toBe(true);
  });

  it("название ↓ — обратный порядок", () => {
    const up = air().map((i) => i.id);
    expect(air({ dir: "desc" }).map((i) => i.id)).toEqual([...up].reverse());
  });

  it("значения: Ан-2 — реальные числа каталога; скорость из $MOVEMENT_SPEED головы (км/ч); длина — из bbox.bin", () => {
    const m = model("vanilla:tu144");
    expect(m.speed).toBe(2150);
    const v = itemsRu.find((i) => i.id === "vanilla:tu144")!.sortVals!;
    expect(v.speed).toBe(2150);
    expect(v.capacity).toBe(m.units.reduce((s, u) => s + u.C, 0));
    expect(v.power).toBe(m.units.reduce((s, u) => s + u.P, 0));
    expect(v.length).toBe(m.size!.l);
  });

  it("трудодни и выпуск на линии — только у моделей, которые считаются; выпуск = штат линии / трудодни", () => {
    const calc = itemsRu.filter((i) => !i.notComputed);
    const f125 = calc.find((i) => i.id === "vanilla:personal_f125")!.sortVals!;
    expect(f125.workDays).toBeGreaterThan(0);
    const line = linesOfKind(catalog, "vehicle")[0]!;
    expect(f125.perDay).toBeCloseTo(line.workers / f125.workDays!, 9);
    for (const i of itemsRu.filter((x) => x.notComputed)) expect(i.sortVals?.workDays, i.id).toBeUndefined();
  });

  it("выбор сортировки запоминается: поле и направление читаются из хранилища, чужие значения отбрасываются", () => {
    expect(parseSaved(JSON.stringify({ vehSort: "power", vehSortDir: "desc" }))).toMatchObject({ vehSort: "power", vehSortDir: "desc" });
    expect(parseSaved(JSON.stringify({ vehSort: "year", vehSortDir: "up" }))).toMatchObject({ vehSort: undefined, vehSortDir: undefined });
    expect(parseSaved(null).vehSort).toBeUndefined();
  });
});

describe("быстрая сортировка", () => {
  it("активная кнопка меняет направление; другое поле: название ↑, вместимость и скорость ↓", () => {
    expect(QUICK_SORTS).toEqual(["name", "capacity", "speed"]);
    expect(quickSort("speed", { field: "name", dir: "asc" })).toEqual({ field: "speed", dir: "desc" });
    expect(quickSort("speed", { field: "speed", dir: "desc" })).toEqual({ field: "speed", dir: "asc" });
    expect(quickSort("name", { field: "speed", dir: "desc" })).toEqual({ field: "name", dir: "asc" });
  });
});

describe("сетка «Вид»: разметка", () => {
  it("кнопка «Вид» показывает выбранную группу; поповер закрыт — сетки в разметке нет", () => {
    const { KindGrid } = require_kind();
    const html = render(<KindGrid label="Вид" options={[{ id: "", name: "Все", count: 5 }, { id: "bus", name: "Автобус", count: 3 }]} value="bus" onPick={noop} />);
    expect(html).toContain('aria-label="Вид: Автобус"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("kg-grid");
  });
});

describe("сетка «Вид»: стрелки (moveGrid)", () => {
  // 0 — «Все», затем группы 1…6 в две колонки: (1 2) (3 4) (5 6).
  it("←/→ между колонками, ↑/↓ по строкам, у краёв — на месте", () => {
    expect(moveGrid("ArrowRight", 1, 7, 2)).toBe(2);
    expect(moveGrid("ArrowRight", 2, 7, 2)).toBe(2);
    expect(moveGrid("ArrowLeft", 2, 7, 2)).toBe(1);
    expect(moveGrid("ArrowLeft", 1, 7, 2)).toBe(1);
    expect(moveGrid("ArrowDown", 1, 7, 2)).toBe(3);
    expect(moveGrid("ArrowDown", 6, 7, 2)).toBe(6);
    expect(moveGrid("ArrowUp", 4, 7, 2)).toBe(2);
    expect(moveGrid("ArrowUp", 1, 7, 2)).toBe(0);
    expect(moveGrid("ArrowUp", 2, 7, 2)).toBe(0);
    expect(moveGrid("ArrowDown", 0, 7, 2)).toBe(1);
    expect(moveGrid("ArrowLeft", 0, 7, 2)).toBe(0);
    expect(moveGrid("Home", 4, 7, 2)).toBe(0);
    expect(moveGrid("End", 4, 7, 2)).toBe(6);
    expect(moveGrid("Enter", 4, 7, 2)).toBeNull();
  });
  it("нечётное число групп: из правой колонки вниз — на последнюю кнопку", () => {
    // 0 — «Все», группы 1 2 / 3
    expect(moveGrid("ArrowDown", 2, 4, 2)).toBe(3);
    expect(moveGrid("ArrowDown", 3, 4, 2)).toBe(3);
    expect(moveGrid("ArrowRight", 3, 4, 2)).toBe(3);
  });
  it("1–4 группы (авиация, суда) — те же 2 колонки; одна колонка (узкий экран): ↑/↓ по одной кнопке", () => {
    expect(moveGrid("ArrowRight", 1, 3, 2)).toBe(2);
    expect(moveGrid("ArrowDown", 1, 3, 1)).toBe(2);
    expect(moveGrid("ArrowUp", 2, 3, 1)).toBe(1);
    expect(moveGrid("ArrowUp", 1, 3, 1)).toBe(0);
    expect(moveGrid("ArrowDown", 0, 1, 2)).toBe(0); // только «Все»
  });
});

describe("клавиатура и выбор", () => {
  const list = [{ id: "a" }, { id: "b", notComputed: "Расход не известен: …" }, { id: "c" }];

  it("↓ из поиска — фокус в список на первую строку; Home / End в поиске — для текста (null)", () => {
    expect(pickerKey("ArrowDown", "search", list, null, 5)).toEqual({ type: "active", id: "a", focusList: true });
    expect(pickerKey("ArrowDown", "search", list, "c", 5)).toEqual({ type: "active", id: "c", focusList: true });
    expect(pickerKey("ArrowDown", "search", [], null, 5)).toBeNull();
    expect(pickerKey("a", "search", list, null, 5)).toBeNull();
  });

  it("↑/↓/Home/End/PgUp/PgDn по строкам, неактивные проходятся", () => {
    expect(pickerKey("ArrowDown", "list", list, "a", 5)).toEqual({ type: "active", id: "b", focusList: false });
    expect(pickerKey("ArrowUp", "list", list, "c", 5)).toEqual({ type: "active", id: "b", focusList: false });
    expect(pickerKey("End", "list", list, "a", 5)).toEqual({ type: "active", id: "c", focusList: false });
    expect(moveActive("PageDown", 0, 100, 9)).toBe(9);
    expect(moveActive("PageUp", 5, 100, 9)).toBe(0);
    expect(moveActive("ArrowDown", 99, 100, 9)).toBe(99);
    expect(moveActive("Home", 50, 100, 9)).toBe(0);
  });

  it("Enter на активной — выбор, на неактивной и без активной — ничего; Esc — закрыть", () => {
    expect(pickerKey("Enter", "list", list, "a", 5)).toEqual({ type: "pick", id: "a" });
    expect(pickerKey("Enter", "list", list, "b", 5)).toEqual({ type: "none" });
    expect(pickerKey("Enter", "search", list, null, 5)).toEqual({ type: "none" });
    expect(pickerKey("Escape", "list", list, "a", 5)).toEqual({ type: "close" });
    expect(pickerKey("Escape", "search", list, null, 5)).toEqual({ type: "close" });
  });

  it("вкладки по стрелкам (ARIA tablist): по кругу, Home / End", () => {
    expect(moveTab("ArrowRight", "vehicle")).toBe("rail");
    expect(moveTab("ArrowLeft", "vehicle")).toBe("dock");
    expect(moveTab("ArrowRight", "dock")).toBe("vehicle");
    expect(moveTab("End", "rail")).toBe("dock");
    expect(moveTab("x", "rail")).toBeNull();
  });

  it("вкладка при открытии: модель строки → её вкладка; иначе последняя выбранная (память сеанса); иначе «Дорожная»", () => {
    expect(initialTab(itemsRu, undefined)).toBe("vehicle");
    rememberTab("air");
    expect(initialTab(itemsRu, undefined)).toBe("air");
    expect(initialTab(itemsRu, "dlc3:cherkessia")).toBe("dock");
  });

  it("замена модели в строке и слияние; «+ Техника» — новая строка", () => {
    expect(pickAction(null, undefined, "m")).toEqual({ type: "add", model: "m" });
    expect(pickAction(2, "m", "m")).toEqual({ type: "none" });
    const a = pickAction(2, "x", "m");
    expect(a).toEqual({ type: "replace", key: 2, model: "m" });
    // Замена на модель, которая уже есть в другой строке: строки сливаются в первую (сумма шт/сут, период первой) — правило этапа 3.
    const rows = [
      { key: 1, model: "m", amount: "30", period: "month" as const },
      { key: 2, model: "x", amount: "12", period: "year" as const },
    ];
    const merged = mergeVehicleTargets(rows.map((r) => (a.type === "replace" && r.key === a.key ? { ...r, model: a.model } : r)));
    expect(merged).toHaveLength(1);
    expect(merged[0]!.key).toBe(1);
    expect(merged[0]!.period).toBe("month");
    expect(Number(merged[0]!.amount)).toBeCloseTo(31, 9);
  });
});

describe("виртуализация списка", () => {
  it("окно строк: видимые + запас с краёв, отступы на высоту остальных", () => {
    expect(visibleRange(871, 0, 560, 56, 8)).toEqual({ start: 0, end: 19, top: 0, bottom: (871 - 19) * 56 });
    const mid = visibleRange(871, 56 * 100, 560, 56, 8);
    expect(mid.start).toBe(92);
    expect(mid.end).toBe(119);
    expect(mid.top + (mid.end - mid.start) * 56 + mid.bottom).toBe(871 * 56);
    expect(visibleRange(5, 0, 560, 56, 8)).toEqual({ start: 0, end: 5, top: 0, bottom: 0 });
    expect(visibleRange(0, 0, 560, 56, 8)).toEqual({ start: 0, end: 0, top: 0, bottom: 0 });
  });
  it("прокрутка к строке: ближайший край; видна — без изменений", () => {
    expect(scrollToRow(0, 500, 560, 56)).toBe(0);
    expect(scrollToRow(20, 0, 560, 56)).toBe(21 * 56 - 560);
    expect(scrollToRow(3, 0, 560, 56)).toBe(0);
  });
});

describe("окно в разметке", () => {
  const picker = (over: Partial<Parameters<typeof VehiclePicker>[0]> = {}) =>
    render(<VehiclePicker t={ru} lang="ru" items={itemsRu} empty={ru.vehiclesLoading} year={1960} card={(id) => cardOf(id)} onPick={noop} onClose={noop} {...over} />);

  it("модальное окно: role=dialog, aria-modal, заголовок; поиск; флажок года выключен; вкладки tablist с числами", () => {
    const html = picker();
    expect(html).toMatch(/<div role="dialog" aria-modal="true" aria-labelledby="[^"]+" class="modal veh-picker">/);
    expect(html).toContain(`>${ru.vehPickerTitle}</h2>`);
    expect(html).toContain(`aria-label="${ru.vehSearch}"`);
    // «Только модели N г.» — тот же переключатель, что «Покрывает нужды цепочки» в строке цели: SettingSwitch compact (итерация 6, п. 2).
    const same = render(<SettingSwitch compact label="Только модели 1960 г." hint={ru.vehOnlyYearHint} checked={false} onChange={noop} />);
    expect(html).toContain(`<span class="vp-year">${same}</span>`);
    expect(html).toContain('<div class="field field-inline switch-field-sm"><label class="switch switch-sm"><input type="checkbox" role="switch"/><span aria-hidden="true" class="switch-track"></span><span>Только модели 1960 г.</span></label>');
    expect(html).not.toMatch(/<label[^>]*vp-year/);
    expect(html).toContain(`role="tablist" aria-label="${ru.vehTabsLabel}"`);
    expect(html).toMatch(/role="tab" aria-selected="true"[^>]*tabindex="0" class="vp-tab">Дорожная <span class="vp-tab-count">871<\/span>/);
    expect(html).toMatch(/role="tab" aria-selected="false"[^>]*tabindex="-1" class="vp-tab">Ж\/д <span class="vp-tab-count">217<\/span>/);
    expect(html).toContain('role="listbox"');
    // Список виртуализирован: нарисованы строки окна прокрутки (и запас), у строк — aria-setsize 871 и номер.
    const shown = (html.match(/role="option"/g) ?? []).length;
    expect(shown).toBeGreaterThan(10);
    expect(shown).toBeLessThan(40);
    expect(html).toContain('role="option" aria-setsize="871" aria-posinset="1"');
    expect(html).toMatch(/<li role="presentation" style="height:\d+px;" class="vp-spacer"><\/li>/);
    // Без выбранной строки карточки нет: «Модель не выбрана».
    expect(html).toContain(ru.vehPickHint);
    expect(html).toContain(">Все</span>");
  });

  it("ряд завода: вкладка закреплена за видом линии, остальные недоступны с пояснением; модели ряда помечены и недоступны; кнопка «Добавить в ряд»", () => {
    const html = picker({ lockKind: "rail", taken: new Set(["vanilla:personal_f125"]), pickLabel: ru.vehAddToRow });
    expect(html).toMatch(/role="tab" aria-selected="true"[^>]*class="vp-tab">Ж\/д /);
    const locked = (html.match(/aria-disabled="true" aria-label="[^"]*Линия «Ж\/д»/g) ?? []).length;
    expect(locked).toBe(3);
    const road = picker({ lockKind: "vehicle", lineName: "Автозавод", taken: new Set(["vanilla:z_police_avi_furgon"]), pickLabel: ru.vehAddToRow, current: undefined });
    expect(road).toContain("Линия «Автозавод»");
    expect(road).toContain(ru.vehInRow);
    expect(road).toMatch(/aria-disabled="true"[^>]*class="vp-opt[^"]*vp-off/);
    expect(road).not.toContain("veh-unknown\">" + ru.vehInRow);
  });

  it("год расчёта неверен — флажок недоступен", () => {
    expect(picker({ year: null })).toContain('<label class="switch switch-sm"><input type="checkbox" role="switch" disabled/><span aria-hidden="true" class="switch-track"></span><span>Только модели … г.</span></label>');
  });

  it("неактивная строка: aria-disabled, причина под названием; в карточке — причина вместо кнопки", () => {
    const id = "dlc3:h_bus1";
    const html = picker({ current: id });
    // Строка модели строки нарисована сразу (прокрутка к ней), aria-activedescendant ссылается на неё.
    expect(html).toMatch(new RegExp(`id="P0-0-o-${id}" role="option" aria-setsize="871" aria-posinset="\\d+" aria-selected="true" aria-disabled="true" title="${id}" class="vp-opt active vp-off vp-current"`));
    expect(html).toContain(`aria-activedescendant="P0-0-o-${id}"`);
    expect(html).toContain(`<span class="vp-opt-sub veh-unknown">${ru.vehCostUnknown}: ${ru.vehReason_noFormula}</span>`);
    expect(html).toContain(`<p class="veh-unknown vp-card-reason">${ru.vehCostUnknown}: ${ru.vehReason_noFormula}</p>`);
    expect(html).not.toContain(ru.vehAdd);
    expect(html).not.toContain(`>${ru.vehReplace}</button>`);
  });

  it("активная модель: карточка справа (иконка 96 px) и кнопка «Выбрать» (замена) / «Добавить в цели» нет у замены", () => {
    const html = picker({ current: "vanilla:personal_f125" });
    expect(html).toContain('width="96" height="96"');
    expect(html).toContain(`>${ru.vehReplace}</button>`);
    expect(html).toContain('class="vp-body vp-has-card"');
  });

  it("каталог не загружен — текст вместо списка", () => {
    const html = picker({ items: null });
    expect(html).toContain(`<p role="status" class="muted vp-empty">${ru.vehiclesLoading}</p>`);
    expect(html).not.toContain('role="listbox"');
  });

  it("строки: иконки с width / height и loading=lazy, метка ES, годы", () => {
    const html = picker({ current: "dlc3:russian_steam_su" });
    expect(html).toMatch(/<img src="[^"]*icons\/models\/dlc3-russian_steam_su\.webp" width="40" height="40" alt loading="lazy" decoding="async" class="icon"\/>/);
    expect(html).toContain('<span title="Early Start" class="badge">ES</span>');
    expect(html).toContain('<span class="vp-opt-years num">1924–1978</span>');
  });
});

describe("карточка модели (VehicleCardView)", () => {
  const values = (id: string) => cardOf(id).cost!.map((r) => `${r.id}=${r.value}`);

  it("F 125p: округление карточки игры 88 / 1,1 / 0,042 / 0,27 / 0,034 / 0,014; порядок ч-д, сталь, пластик, МК, ЭК, ткань", () => {
    expect(values("vanilla:personal_f125")).toEqual(["workDays=88", "steel=1,1", "plastics=0,042", "mcomponents=0,27", "ecomponents=0,034", "fabric=0,014"]);
    const c = cardOf("vanilla:personal_f125");
    expect(c.cost![0]!.label).toBe("Трудодни");
    expect(c.years).toBe("1967–1991");
    expect(c.line).toBe("Автозавод");
    expect(c.cat).toBe("Личный автомобиль"); // первая группа модели — название группы из игры
    expect(c.power).toBe("47 кВт");
    expect(c.weight).toBe("1 т");
    expect(c.capacity).toBe("4 места");
    // Шапка: годы и линия второй строкой; плитки — мощность, масса, места (итерация 5, п. 6).
    expect(c.sub).toBe("1967–1991 · Автозавод");
    expect(c.tiles).toEqual([
      { id: "power", label: "Мощность", value: "47 кВт" },
      { id: "weight", label: "Масса", value: "1 т" },
      { id: "seats", label: "Места", value: "4" },
      { id: "length", label: "Длина", value: "4 м" },
      { id: "currency", label: "Покупка", value: "Рубли ₽" },
    ]);
  });

  it("An-12: порядок авиации — ч-д, сталь, алюминий, пластик, ткань, МК, ЭК, электроника", () => {
    expect(cardOf("vanilla:an12").cost!.map((r) => r.id)).toEqual(["workDays", "steel", "aluminium", "plastics", "fabric", "mcomponents", "ecomponents", "eletronics"]);
  });

  it("Tu-104 — «186 кН» (⌊P / 100⌋); Su 250 — W 103 т (тендер без массы — 15 т), состав из 2 единиц", () => {
    expect(cardOf("vanilla:tu104").power).toBe("186 кН");
    expect(vehicleCard(model("vanilla:tu104"), catalog, lookup, en, "en").power).toBe("186 kN");
    const su = cardOf("dlc3:russian_steam_su");
    expect(su.weight).toBe("103 т");
    expect(su.trainset).toBe("Состав: 2 единицы");
  });

  it("на одной линии: две строки (vanilla, ES), период по правилу formatPace; у дока одна", () => {
    const pace = cardOf("vanilla:personal_f125").pace!;
    expect(pace.map((p) => p.value)).toEqual(["4,53 шт/сут", "2,27 шт/сут"]);
    expect(pace[0]!.dlc).toBeUndefined();
    expect(pace[1]!.dlc).toBe("dlc3");
    expect(cardOf("dlc3:cherkessia").pace).toHaveLength(1);
  });

  it("неактивная модель: «Расход не известен: <причина>», расхода и темпа нет, P / W / C есть", () => {
    const c = cardOf("dlc3:h_bus1");
    expect(c.notComputed).toBe(`${ru.vehCostUnknown}: ${ru.vehReason_noFormula}`);
    expect(c.cost).toBeUndefined();
    expect(c.pace).toBeUndefined();
    expect(c.power).toBeUndefined();
    expect(c.capacity).toBe("20 мест");
  });

  it("нет мощности / массы («—») — поля нет, строка не показывается; вагон без тяги", () => {
    const wagon = catalog.vehicles.find((v) => v.units.every((u) => !(u.P > 0)) && v.status === "ok")!;
    const c = cardOf(wagon.id);
    expect(c.power).toBeUndefined();
    expect(c.tiles.some((x) => x.id === "power")).toBe(false);
    const html = render(<VehicleCardView t={ru} c={c} />);
    expect(html).not.toContain("<dt>Мощность</dt>");
    expect(html).not.toContain("—</dd>");
    expect(render(<VehicleCardView t={ru} c={cardOf("vanilla:personal_f125")} />)).toContain("<dt>Мощность</dt>");
  });

  it("расход «в сутки»: сырой расход на штуку × темп vanilla-линии, т/сут; переключатель только в окне", () => {
    const c = cardOf("vanilla:personal_f125");
    const pace = 4.53; // шт/сут (см. тест темпа)
    const steelUnit = vehicleCost(model("vanilla:personal_f125").units, model("vanilla:personal_f125").group, catalog.costModel, model("vanilla:personal_f125").traction);
    expect(steelUnit.computed).toBe(true);
    const steel = c.costDay!.find((r) => r.id === "steel")!;
    expect(steel.unit).toBe(ru.vehUnitTPerDay);
    expect(Number(steel.value.replace(",", "."))).toBeCloseTo((steelUnit.computed ? steelUnit.resources.steel! : 0) * pace, 1);
    expect(c.costDay!.some((r) => r.id === "workDays")).toBe(false);
    const hover = render(<VehicleCardView t={ru} c={c} costView="day" />);
    expect(hover).not.toContain("veh-cost-seg");
    expect(hover).toContain("Трудодни"); // при наведении всегда «на штуку»
    const win = render(<VehicleCardView t={ru} c={c} iconSize={96} interactive costView="day" onCostView={noop} />);
    expect(win).toContain("veh-cost-seg");
    expect(win).not.toContain("Трудодни");
    expect(win).toContain(ru.vehUnitTPerDay);
    const unit = render(<VehicleCardView t={ru} c={c} iconSize={96} interactive costView="unit" onCostView={noop} />);
    expect(unit).toContain("Трудодни");
    // Данные игры сохранены, в интерфейсе используем общий WorkerIcon.
    expect(c.cost!.find((r) => r.id === "workDays")!.icon).toBe("icons/resources/workers.webp");
    expect(unit).not.toContain("icons/resources/workers.webp");
    expect(unit).toContain("worker-icon");
    expect(unit).not.toContain("veh-card-wd");
  });

  it("разметка: иконки ресурсов, подписи, пояснение темпа (в окне — «i», при наведении — строкой)", () => {
    const hover = render(<VehicleCardView t={ru} c={cardOf("vanilla:personal_f125")} />);
    expect(hover).toContain('width="64" height="64"');
    expect(hover).toContain(`<h3 class="veh-sec-title">${ru.vehCardCost}</h3>`);
    expect(hover).toContain(`<h3 class="veh-sec-title">${ru.vehCardSpecs}</h3>`);
    expect(hover).toContain("icons/resources/steel.webp");
    expect(hover).toContain(`<p class="veh-card-note muted">${ru.vehCardPaceHint}</p>`);
    expect(hover).toContain("<dt>Мощность</dt>");
    const inWindow = render(<VehicleCardView t={ru} c={cardOf("vanilla:personal_f125")} iconSize={96} interactive />);
    expect(inWindow).toContain("info-tip");
    expect(inWindow).not.toContain(`<p class="veh-card-note muted">${ru.vehCardPaceHint}</p>`);
  });
});

describe("карточка модели: навыки и груз (итерация 5, п. 6–7)", () => {
  const withSkill = (token: string, arg?: number) => catalog.vehicles.find((v) => v.skills?.some((x) => x.token === token && (arg === undefined || x.args[0] === arg)))!;

  it("навык со значением: название из локализации игры, значение — аргумент valueArg («Трактор · 28»)", () => {
    expect(catalog.skills?.SKILL_SEEDING).toEqual({ names: { en: "Sowing", ru: "Трактор" }, valueArg: 0 });
    const m = withSkill("SKILL_SEEDING", 28);
    const c = vehicleCard(m, catalog, lookup, ru, "ru");
    expect(c.skills).toContainEqual({ token: "SKILL_SEEDING", label: "Трактор", value: "28" });
    expect(render(<VehicleCardView t={ru} c={c} />)).toContain("Трактор<span class=\"num\"> · 28</span>");
  });

  it("навык без строки игры — ключ i18n skill_<токен>; valueArg null — только название", () => {
    const c = vehicleCard(withSkill("SKILL_POLICEBUS"), catalog, lookup, ru, "ru");
    expect(c.skills).toEqual([{ token: "SKILL_POLICEBUS", label: ru.skill_POLICEBUS }]);
    expect(vehicleCard(withSkill("SKILL_POLICEBUS"), catalog, lookup, en, "en").skills![0]!.label).toBe("Police bus");
  });

  it("у каждого навыка каталога есть название: из игры или ключ i18n в ru и en", () => {
    const dict = (t: typeof ru) => t as Record<string, string | undefined>;
    for (const [token, info] of Object.entries(catalog.skills ?? {})) {
      if (info.names?.ru && info.names.en) continue;
      const key = `skill_${token.replace(/^SKILL_/, "")}`;
      expect(dict(ru)[key], key).toBeTruthy();
      expect(dict(en)[key], key).toBeTruthy();
    }
  });

  it("несколько навыков — каждый отдельной строкой в порядке файла; навыки, которых игра не показывает (hidden), не рисуются", () => {
    const m = catalog.vehicles.find((v) => (v.skills?.length ?? 0) > 1)!;
    const shown = m.skills!.filter((x) => !catalog.skills?.[x.token]?.hidden).map((x) => x.token);
    expect(vehicleCard(m, catalog, lookup, ru, "ru").skills!.map((x) => x.token)).toEqual(shown);
  });

  it("груз — список, как тултип игры: строка на ресурс, по убыванию тонн, при равных — по названию; чип «до N т» и полоска загрузки", () => {
    const c = cardOf("vanilla:covered_kmz_5410");
    expect(c.cargo?.kind).toBe("resources");
    if (c.cargo?.kind !== "resources") return;
    const num = (s: string) => Number(s.replace(/[^\d,]/g, "").replace(",", "."));
    const it = c.cargo.items;
    for (let i = 1; i < it.length; i++) {
      const [a, b] = [it[i - 1]!, it[i]!];
      expect(num(a.tons) > num(b.tons) || (num(a.tons) === num(b.tons) && a.name.localeCompare(b.name, "ru") <= 0), `${a.name} / ${b.name}`).toBe(true);
    }
    // Эталон тултипа КМЗ-5410 (17 т): плоды 13, ткани 11, затем по 8,5 — по названию.
    expect(it.slice(0, 2).map((x) => x.tons)).toEqual(["13 т", "11 т"]);
    const eight = it.filter((x) => x.tons === "8,5 т").map((x) => x.name);
    expect(eight).toEqual([...eight].sort((a, b) => a.localeCompare(b, "ru")));
    expect(eight.length).toBeGreaterThan(1);
    expect(new Set(it.map((x) => x.id)).size).toBe(it.length);
    expect(c.tiles.some((x) => x.id === "capacity")).toBe(false);
    // Чип «до N т» — вместимость модели (17 т); полоска строки — доля вместимости (плотность груза): плоды 13 т / 17 т.
    expect(c.cargo.capacity).toBe("17 т");
    expect(it[0]!.density).toBeCloseTo(13 / 17, 1);
    expect(it.every((x) => x.density > 0 && x.density <= 1)).toBe(true);
    expect(it[0]!.title).toMatch(/^.+: 13 т — \d+ % вместимости$/);
  });

  it("цистерны и самосвалы: все грузы d = 1 — полоски полные, не скрыты", () => {
    // Цистерны (OIL, CEMENT, WATER, …) — d = 1; у самосвалов (GRAVEL) плотности 0,6–1: полоски разной длины.
    for (const id of ["vanilla:russian_vagon_tank_15_1547", "dlc3:cement_berli_cba"]) {
      const c = cardOf(id);
      expect(c.cargo?.kind === "resources" && c.cargo.items.length > 0 && c.cargo.items.every((x) => x.density === 1), id).toBe(true);
    }
  });

  it("«Тип груза»: название типа из игры у любой техники; у пассажирских строки нет; у WASTE — «Нет грузов/пассажиров»; тонны — как в игре", () => {
    expect(cardOf("vanilla:russian_vagon_tank_15_1547").cargoType).toBe("Цистерна для наливных грузов");
    expect(cardOf("vanilla:russian_vagon_gravel_12_132").cargoType).toBe("Самосвал");
    expect(cardOf("dlc5:russian_vagon_tank_15_1514").cargoType).toBe("Бак для ракетного топлива");
    expect(cardOf("dlc3:cement_berli_cba").cargoType).toBe("Цистерна для насыпных грузов");
    expect(cardOf("vanilla:an12").cargoType).toBe("Общие грузы");
    expect(cardOf("vanilla:russian_vagon_tank_15_1547", en).cargoType).toBe("Oil tank");
    expect(cardOf("dlc3:garbage_big_berli_cba").cargoType).toBe("Нет грузов/пассажиров"); // WASTE: пишет сам тип (замер 2026-12-12)
    expect(cardOf("vanilla:russian_vagon_waste_12_132").cargoType).toBe("Нет грузов/пассажиров");
    expect(cardOf("vanilla:personal_f125").cargoType).toBeUndefined();
    const waste = cardOf("dlc3:garbage_big_berli_cba");
    expect(waste.cargo?.kind === "resources" && waste.cargo.items.every((x) => x.tons === "5,0 т")).toBe(true);
    expect(render(<VehicleCardView t={ru} c={cardOf("vanilla:russian_vagon_tank_15_1547")} />)).toContain("Тип груза");
    expect(render(<VehicleCardView t={ru} c={waste} />)).toContain("Нет грузов/пассажиров");
    const lines = (id: string) => (cardOf(id).cargo as { items: { id: string; tons: string }[] }).items;
    expect(lines("dlc3:livestock_fi626").map((x) => x.tons)).toEqual(["2,5 т"]);
    expect(lines("vanilla:an12").find((x) => x.id === "alumina")?.tons).toBe("9,9 т");
    expect(lines("dlc5:oil_maz537_cryo")).toHaveLength(1);
  });

  it("груз в разметке: строка — иконка 20 px | название | тоннаж, под ней полоска загрузки; список целиком, без «ещё N»", () => {
    const base = cardOf("vanilla:personal_f125");
    const items = Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, name: `Р${i}`, tons: `${20 - i} т`, density: (20 - i) / 20, title: `Р${i}: ${20 - i} т` }));
    const c = { ...base, cargo: { kind: "resources" as const, items, capacity: "20 т" } };
    for (const html of [render(<VehicleCardView t={ru} c={c} />), render(<VehicleCardView t={ru} c={c} interactive />)]) {
      expect(html.match(/class="veh-cargo-item"/g)).toHaveLength(12);
      expect(html).toContain('<li title="Р0: 20 т" class="veh-cargo-item"><span style="width:20px;height:20px;" aria-hidden="true" class="icon-placeholder"></span><span class="veh-cargo-name">Р0</span><span class="num veh-cargo-tons">20 т</span><span aria-hidden="true" class="veh-cargo-bar"><span style="width:100%;" class="veh-cargo-fill"></span></span></li>');
      expect(html).toContain("до 20 т");
      expect(html).toContain('style="width:50%;"'); // Р10: 10 т из 20
      expect(html).not.toContain("veh-cargo-more");
      expect(html).not.toContain("ещё");
      expect(html).toContain("Перевозимые грузы");
      expect(html).not.toMatch(/Груз · до/);
    }
    expect(render(<VehicleCardView t={en} c={c} />)).toContain("Cargo carried");
  });

  it("колесо над шапкой / кнопкой карточки прокручивает тело: сдвиг в границах, у края и без переполнения — ничего", () => {
    expect(nextScrollTop(0, 261, 477, 100)).toBe(100);
    expect(nextScrollTop(200, 261, 477, 100)).toBe(216);
    expect(nextScrollTop(216, 261, 477, 100)).toBeNull();
    expect(nextScrollTop(50, 261, 477, -100)).toBe(0);
    expect(nextScrollTop(0, 261, 477, -100)).toBeNull();
    expect(nextScrollTop(0, 300, 300, 100)).toBeNull();
    expect(nextScrollTop(0, 300, 500, 0)).toBeNull();
  });

  it("окно: колесо слушает вся карточка (.vp-card), прокручивается тело; строка grid тела окна — minmax(0, 1fr)", () => {
    const css = readFileSync("src/styles/app.css", "utf8");
    expect(css).toMatch(/\.vp-body \{[^}]*grid-template-rows: minmax\(0, 1fr\)/);
    expect(css).toMatch(/\.vp-card \.veh-card-body \{[^}]*min-height: 0; overflow-y: auto/);
    expect(css).toMatch(/\.vp-card \{ min-height: 0;/);
    const src = readFileSync("src/ui/components/VehiclePicker.tsx", "utf8");
    expect(src).toContain('<div class="vp-card" onWheel={onCardWheel}>');
  });
});

