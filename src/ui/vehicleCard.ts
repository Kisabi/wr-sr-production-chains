// Карточка модели техники (этап «Техника», шаг 4, этап 4; план 2.2.0, п. 4.3): данные для VehicleCardView. Чистая функция без DOM и без
// зависимости от цепочки: на входе модель, каталог (формулы, линии) и подписи ресурсов и линий — так её возьмёт и Вики.
import { workshopItemId } from "../core";
import { cargoLines, cargoTons } from "../core/cargo";
import { cardOf, unitWeight, vehicleCost, type CostResource } from "../core/vehicleCost";
import { linePace, lineResourceId, linesOfKind } from "../core/vehicleLine";
import { fill, type Dict, type Lang } from "../i18n";
import { formatGameTons, formatInt, formatPace, formatPercent, formatSignificant, smallMassParts, formatWasteTons } from "./format";
import { pickName, type Dlc } from "./names";
import { catLabel, tabOf } from "./vehiclePicker";
import { modelDlc, reasonText, yearsText } from "./vehicleRows";
import type { VehicleModel, VehiclesFile, VehicleSkillInfo } from "./vehiclesData";

export { linesOfKind };

/** Порядок строк расхода — как на карточке игры (план, п. 4.3). Трудодни — первой строкой, отдельно. */
export const CARD_ORDER: Readonly<Record<"default" | "air", readonly CostResource[]>> = {
  default: ["steel", "plastics", "mcomponents", "ecomponents", "fabric"],
  air: ["steel", "aluminium", "plastics", "fabric", "mcomponents", "ecomponents", "eletronics"],
};

export interface VehicleCardRow {
  /** id ресурса; "workDays" — трудодни. */
  id: string;
  label: string;
  icon?: string;
  /** Число в округлении карточки игры. */
  value: string;
  unit?: string;
}

export interface VehicleCardPace {
  /** Линия: название здания. */
  name: string;
  dlc?: Dlc;
  /** «4,5 шт/сут». */
  value: string;
}

/** Строка груза (как тултип игры): иконка, тоннаж в округлении игры, название ресурса. */
export interface VehicleCargoItem {
  id: string;
  name: string;
  icon?: string;
  /** «13 т». */
  tons: string;
  /** Доля вместимости, 0–1 (плотность груза): длина полоски загрузки; подсказка строки — в процентах. */
  density: number;
  /** Подсказка строки: «<ресурс>: N т — X % вместимости». */
  title: string;
}

/**
 * Груз модели на карточке: список, одна строка на ресурс, по убыванию тонн, при равных — по названию (итерация 6, п. 3);
 * заголовок — «Перевозимые грузы» и чип «до N т» (N — вместимость модели; итерация 7, п. 3), у строки — полоска загрузки (доля вместимости);
 * контейнерный носитель — одна строка «N т (контейнер)».
 */
export type VehicleCardCargo =
  | { kind: "resources"; items: VehicleCargoItem[]; /** Вместимость ($RESOURCE_CAPACITY), «20 т»: чип «до N т» у заголовка. */ capacity: string }
  | { kind: "container"; text: string };

/** Плитка блока «Характеристики»: подпись и значение. */
export interface VehicleCardTile {
  id: "power" | "weight" | "capacity" | "seats" | "takeoff" | "length" | "width" | "height" | "currency";
  label: string;
  value: string;
}

/** Навык модели: «Комбайн» и значение «28» (аргумент valueArg); значения нет — только название. */
export interface VehicleCardSkill {
  token: string;
  label: string;
  value?: string;
}

/** Свойство-флаг карточки игры («Может перевозить лошадей», «Может перевозить технику: N т»): чип рядом с навыками. */
export interface VehicleCardFeature {
  id: "horses" | "loadVehicles";
  label: string;
  /** «80 т»; у флага без числа — нет. */
  value?: string;
}

/** Карточка модели, готовая к показу. */
export interface VehicleCard {
  id: string;
  name: string;
  icon?: string;
  dlc?: Dlc;
  /** Для Workshop-модели: имя пакета и папка после двоеточия модели. */
  source?: string;
  /** Первая группа фильтра игры («Личный автомобиль»); модель ни в одной группе — пустая строка. */
  cat: string;
  /** «1967–1983», «с 1967», «—». */
  years: string;
  /** Вид линии: название vanilla-линии («Автозавод»). */
  line: string;
  /** Вторая строка шапки: «1968–1992 · Автозавод» (линии нет — только годы). */
  sub: string;
  /** Плитки «Характеристик» (мощность, масса, вместимость / места): только непустые. */
  tiles: VehicleCardTile[];
  /** «Тип груза»: название типа из игры («Цистерна для наливных грузов»); пассажирские, WASTE и модели без типа — поля нет. */
  cargoType?: string;
  /** Навыки $SKILL_* (чипы под плитками); нет — нет поля. Навыки, которые игра не показывает (запись каталога hidden), не входят. */
  skills?: VehicleCardSkill[];
  /** Флаги карточки игры из файлов игры: лошади (тип груза LIVESTOCK), загрузка техники ($CARGOVEHICLE_VISUALIZATION*). */
  features?: VehicleCardFeature[];
  /** Расход на штуку (округление карточки игры), порядок игры; нет — модель «не считается». */
  cost?: VehicleCardRow[];
  /** Расход одной линии первого вида (vanilla) при полном штате, т/сут: значение на штуку × темп линии. Нет линии — поля нет. */
  costDay?: VehicleCardRow[];
  /** Темп на одной линии при полном штате: vanilla, затем ES (у дока — одна строка); период — formatPace. */
  pace?: VehicleCardPace[];
  /** «Расход не известен: <причина>». */
  notComputed?: string;
  /** «55 кВт» или «186 кН» (реактивные); мощности нет (гужевые, вагоны) — поля нет, строка не показывается. */
  power?: string;
  /** «1 т» (⌊ΣW⌋); масса не читается — поля нет. */
  weight?: string;
  /** «5 мест» / «20 т»; нет вместимости — нет поля. Для грузовых моделей с разбивкой по ресурсам — нет (см. cargo). */
  capacity?: string;
  /** Груз по ресурсам: список «иконка | т | название» (по убыванию тонн, затем по названию) или одна строка «N т (контейнер)». */
  cargo?: VehicleCardCargo;
  /** «Состав: 3 единицы». */
  trainset?: string;
}

/** Название навыка: локализация игры (каталог) → ключ i18n skill_<токен без SKILL_> → сам токен. */
export function skillLabel(token: string, info: VehicleSkillInfo | undefined, t: Dict, lang: Lang): string {
  const n = info?.names?.[lang] ?? info?.names?.[lang === "ru" ? "en" : "ru"];
  if (n) return n;
  const own = (t as Record<string, string | undefined>)[`skill_${token.replace(/^SKILL_/, "")}`];
  return own ?? token;
}

/** Навыки модели для карточки: значение — аргумент valueArg, если он число; иначе только название. */
export function skillsOfModel(m: Pick<VehicleModel, "skills">, catalog: Pick<VehiclesFile, "skills">, t: Dict, lang: Lang): VehicleCardSkill[] {
  return (m.skills ?? []).filter((sk) => !catalog.skills?.[sk.token]?.hidden).map((sk) => {
    const info = catalog.skills?.[sk.token];
    const arg = info && info.valueArg !== null ? sk.args[info.valueArg] : undefined;
    return { token: sk.token, label: skillLabel(sk.token, info, t, lang), ...(typeof arg === "number" ? { value: Number.isInteger(arg) ? formatInt(arg, lang) : formatSignificant(arg, 2, lang) } : {}) };
  });
}

/** Подписи из data.json: ресурс (название, иконка) и здание линии (название, метка DLC). */
export interface VehicleCardLookup {
  resource: (id: string) => { name: string; icon?: string };
  building: (id: string) => { name: string; dlc?: Dlc };
}

/** Число карточки (расход): < 10 — как есть (две значащие цифры уже после roundCard: «0,042», «1,1»), ≥ 10 — целое. Совпадает с замерами игры (0,004; 0,042). */
const cardNumber = (v: number, lang: Lang): string => (v >= 10 ? formatInt(v, lang) : formatSignificant(v, 2, lang));
/** Вместимость и тоннаж груза — запись игры («5,0 т», «69 т»): cargoTons (плотность 1) + formatGameTons. */
const gameTons = (v: number, lang: Lang): string => formatGameTons(cargoTons(v, 1), lang);

const PLURAL_UNITS = { one: "vehUnitsOne", few: "vehUnitsFew", many: "vehUnitsMany", other: "vehUnitsOther" } as const;
const PLURAL_SEATS = { one: "vehSeatsOne", few: "vehSeatsFew", many: "vehSeatsMany", other: "vehSeatsOther" } as const;
function plural(t: Dict, lang: Lang, n: number, keys: typeof PLURAL_UNITS | typeof PLURAL_SEATS): string {
  const c = new Intl.PluralRules(lang === "ru" ? "ru-RU" : "en-US").select(n);
  const key = c === "one" || c === "few" || c === "many" ? keys[c] : keys.other;
  return fill(t[key], { n: formatInt(n, lang) });
}

export function vehicleCard(m: VehicleModel, catalog: VehiclesFile, lookup: VehicleCardLookup, t: Dict, lang: Lang, notComputed?: readonly string[], modNames: ReadonlyMap<string, string> = new Map()): VehicleCard {
  const kind = tabOf(catalog, m);
  const lines = linesOfKind(catalog, kind);
  const dlc = modelDlc(m.src);
  const cost = notComputed ? null : vehicleCost(m.units, m.group, catalog.costModel, m.traction);
  const computed = cost?.computed ? cost : null;

  let rows: VehicleCardRow[] | undefined;
  let pace: VehicleCardPace[] | undefined;
  let rowsDay: VehicleCardRow[] | undefined;
  if (computed) {
    const card = cardOf(computed);
    rows = [];
    if (card.computed && card.workDays > 0) {
      // Значок трудодней — значок рабочих игры (ресурс-линия line:<вид>, итерация 3, п. 2.1); нет в данных — рисунок по умолчанию в разметке.
      const wd = lookup.resource(lineResourceId(kind)).icon;
      rows.push({ id: "workDays", label: t.vehCardWorkdays, ...(wd ? { icon: wd } : {}), value: cardNumber(card.workDays, lang) });
    }
    if (card.computed) {
      for (const r of CARD_ORDER[kind === "air" ? "air" : "default"]) {
        const v = card.resources[r];
        if (!(v !== undefined && v > 0)) continue;
        const res = lookup.resource(r);
        rows.push({ id: r, label: res.name, ...(res.icon ? { icon: res.icon } : {}), value: cardNumber(v, lang), unit: t.unitT });
      }
      // «В сутки»: одна линия первого вида (vanilla) при полном штате, сырой расход × темп; трудодни за сутки — это просто штат линии.
      const first = lines[0] ? linePace(lines[0].workers, computed) : null;
      if (first !== null) {
        rowsDay = [];
        for (const r of CARD_ORDER[kind === "air" ? "air" : "default"]) {
          const v = computed.resources[r];
          if (!(v !== undefined && v > 0)) continue;
          const res = lookup.resource(r);
          const mass = smallMassParts(v * first, lang, true);
          rowsDay.push({ id: r, label: res.name, ...(res.icon ? { icon: res.icon } : {}), ...(mass ?? { value: formatWasteTons(v * first, lang), unit: t.vehUnitTPerDay }) });
        }
      }
    }
    pace = [];
    for (const l of lines) {
      const p = linePace(l.workers, computed);
      if (p === null) continue;
      const b = lookup.building(l.id);
      pace.push({ name: b.name, ...(b.dlc ? { dlc: b.dlc } : {}), value: formatPace(p, lang) });
    }
  }
  const reasons = notComputed ?? (cost && !cost.computed ? [cost.reason] : undefined);

  // Карточка игры: «Moc silnika» = ΣP (полная, с вагонами); у реактивных — кН = ⌊P / 100⌋. «Waga pojazdu» = ⌊ΣW⌋.
  const P = m.units.reduce((s, u) => s + u.P, 0);
  const power = !(P > 0) ? undefined : m.jet ? `${formatInt(Math.floor(P / 100), lang)} ${t.unitKN}` : `${formatInt(P, lang)} ${t.unitKW}`;
  const ws = m.units.map((u) => unitWeight(u.W, catalog.costModel));
  const weight = ws.some((w) => w === null) ? undefined : `${formatInt(Math.floor(ws.reduce((s: number, w) => s + w!, 0)), lang)} ${t.unitT}`;
  const C = m.units.reduce((s, u) => s + u.C, 0);
  const pass = m.units.some((u) => u.pass);
  // Вода и сточные воды игра считает в м³ (замер 2026-12-12: V3S sewage truck — «3,5 m³ of Waste water»).
  const unit = m.transport === "WATER" || m.transport === "SEWAGE" ? t.unitM3 : t.unitT;
  // Скорая берёт число мест от автобуса, а везёт одного человека (автор, 2026-12-12): мест у моделей с навыком скорой не показываем.
  const ambulance = m.skills?.some((s) => s.token === "SKILL_AMBULANCE") ?? false;
  // Контейнерное судно: тултип дока груз не показывает (замер 2026-12-12); вместимость — только в «Может перевозить технику».
  const containerShip = m.container === true && m.group === "ship";
  // Груз: разбивка по ресурсам (вместимость × плотность, SPEC «Груз по ресурсам»); контейнерный носитель — одна строка; нет правил для типа груза — прежняя «Вместимость».
  let cargo: VehicleCardCargo | undefined;
  if (C > 0 && !pass && !containerShip) {
    if (m.container) cargo = { kind: "container", text: fill(t.vehCargoContainer, { n: gameTons(C, lang) }) };
    else {
      // Как тултип игры: строка на ресурс; тонны уже в округлении игры (cargoTons) — по убыванию, при равных — по названию.
      const rules = catalog.cargo?.rules;
      const lines = cargoLines(C, m.transport, rules, m.only).map((l) => ({ l, res: lookup.resource(l.resource) }));
      lines.sort((a, b) => b.l.tons - a.l.tons || a.res.name.localeCompare(b.res.name, lang));
      const items = lines.map(({ l, res }) => {
        const tons = `${formatGameTons(l.tons, lang)} ${unit}`;
        const density = Math.min(1, Math.max(0, rules?.[m.transport!]?.[l.resource] ?? 0));
        return { id: l.resource, name: res.name, ...(res.icon ? { icon: res.icon } : {}), tons, density, title: fill(t.vehCargoShare, { res: res.name, tons, pct: formatPercent(density, lang) }) };
      });
      if (items.length > 0) cargo = { kind: "resources", items, capacity: `${gameTons(C, lang)} ${unit}` };
    }
  }
  const showCapacity = C > 0 && !cargo && !containerShip && !(pass && ambulance);
  const capacity = showCapacity ? (pass ? plural(t, lang, C, PLURAL_SEATS) : `${gameTons(C, lang)} ${unit}`) : undefined;
  const line = lines[0] ? lookup.building(lines[0].id).name : "";
  const years = yearsText(t, m.years);
  const tiles: VehicleCardTile[] = [];
  if (power) tiles.push({ id: "power", label: t.vehCardPower, value: power });
  if (weight) tiles.push({ id: "weight", label: t.vehCardWeight, value: weight });
  if (showCapacity) tiles.push(pass ? { id: "seats", label: t.vehCardSeats, value: formatInt(C, lang) } : { id: "capacity", label: t.vehCardCapacity, value: `${gameTons(C, lang)} ${unit}` });
  // Разбег самолёта — $TAKEOFF_DISTANCE («Take-off distance» / «Odległość startu», № 1774); длины разбега в других токенах нет.
  if (m.takeoff) tiles.push({ id: "takeoff", label: t.vehCardTakeoff, value: `${formatInt(m.takeoff, lang)} ${t.unitM}` });
  // Размеры из bbox.bin (S-116), м целыми: длина — у всех (№ 8017), ширина (у самолёта — размах) — у самолётов и судов (№ 3037), высота — у судов (№ 3038).
  if (m.size) {
    const meters = (n: number) => `${formatInt(n, lang)} ${t.unitM}`;
    tiles.push({ id: "length", label: t.vehCardLength, value: meters(m.size.l) });
    if (m.size.w) tiles.push({ id: "width", label: t.vehCardWidth, value: meters(m.size.w) });
    if (m.size.h) tiles.push({ id: "height", label: t.vehCardHeight, value: meters(m.size.h) });
  }
  // Валюта покупки ($COST_RUB / $COST_USD): сама цена не показывается (зависит от цен игры).
  if (m.currency) tiles.push({ id: "currency", label: t.vehCardCurrency, value: m.currency === "rub" ? t.vehCurrencyRub : t.vehCurrencyUsd });
  const features: VehicleCardFeature[] = [];
  if (m.transport === "LIVESTOCK") features.push({ id: "horses", label: t.vehCanLoadHorses });
  if (m.loadVehicles && C > 0) features.push({ id: "loadVehicles", label: t.vehCanLoadVehicles, value: `${gameTons(C, lang)} ${t.unitT}` });
  const skills = skillsOfModel(m, catalog, t, lang);
  // «Тип груза» (.btf № 1713): название типа по строке .btf из конфига груза — у любой техники; у пассажирских и у WASTE (в игре «нет груза») строки нет.
  const typeInfo = !pass && m.transport ? catalog.cargo?.types?.[m.transport] : undefined;
  const cargoType = typeInfo ? (typeInfo.names[lang] ?? typeInfo.names[lang === "ru" ? "en" : "ru"]) : undefined;
  const modId = workshopItemId(m.id);
  const source = modId ? fill(t.vehCardModSource, { name: modNames.get(modId) ?? modId, folder: m.id.slice(m.id.indexOf("/") + 1) }) : undefined;

  return {
    id: m.id,
    name: pickName(m, m.id, lang),
    ...(m.icon ? { icon: m.icon } : {}),
    ...(dlc ? { dlc } : {}),
    ...(source ? { source } : {}),
    cat: m.cats?.[0] ? catLabel(t, lang, catalog.cats, m.cats[0]) : "",
    years,
    line,
    sub: line ? `${years} · ${line}` : years,
    tiles,
    ...(cargoType ? { cargoType } : {}),
    ...(skills.length > 0 ? { skills } : {}),
    ...(features.length > 0 ? { features } : {}),
    ...(rows ? { cost: rows } : {}),
    ...(rowsDay && rowsDay.length > 0 ? { costDay: rowsDay } : {}),
    ...(pace && pace.length > 0 ? { pace } : {}),
    ...(reasons ? { notComputed: `${t.vehCostUnknown}: ${reasonText(t, reasons)}` } : {}),
    ...(power ? { power } : {}),
    ...(weight ? { weight } : {}),
    ...(capacity ? { capacity } : {}),
    ...(cargo ? { cargo } : {}),
    ...(m.units.length > 1 ? { trainset: fill(t.vehCardTrainset, { units: plural(t, lang, m.units.length, PLURAL_UNITS) }) } : {}),
  };
}
