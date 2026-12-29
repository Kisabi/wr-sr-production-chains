// Путь переработки мусора → вкладка «Утилизация» (этап 2.4.0, шаги 3 и 3б; SPEC «Мусор» → «Переработка мусора»). Без DOM.
// Только показ: числа — из ChainResult.wastePath (core/wastePath.ts); оговорки — в «Как считается», не в строках.
// Схема пути — ui/wasteScheme.ts (узлы и ленты); здесь — тексты: выбор печи и свалки, карточки зданий пути, свалка, нужды.
import { BASE_MW_PER_WORKER, WASTE_KIND_RESOURCE, type GameData, type WasteInfraBuilding, type WastePathResult, type WastePathStage } from "../core";
import { dicts, fill, type Lang } from "../i18n";
import { formatDumps, formatInt, formatMW, formatMWh, formatQuantity, formatPercent, formatTonsCompact, formatWasteTons, DASH } from "./format";
import { pickName, resourceName } from "./names";
import { dumpsOf, incineratorsOf } from "./wasteOptions";

/** Строка карточки: доля по виду отходов («Горючие отходы — 90 %»). */
export interface WasteRateRow {
  name: string;
  icon?: string;
  value: string;
}

/** Карточка здания пути (выбор печи / свалки, узел схемы): как карточка здания в таблице, с числами переработки. */
export interface WasteBuildingCard {
  id: string;
  name: string;
  icon?: string;
  dlc?: "dlc3" | "dlc5";
  /** Работники; у свалок нет (0 не показываем). */
  workers?: string;
  /** Пропускная способность одного здания, «58,75 т/день»; у свалок нет. */
  throughput?: string;
  /** Подпись строки throughput; нет — «Пропускная способность» (у электростанций — «Выработка», шаг 6). */
  throughputLabel?: string;
  /** Прочие числа карточки (очистные: предел нейтрализации загрязнения, качество на выходе). */
  extra?: { label: string; value: string }[];
  /** Электричество одного здания (процесс + работники), «0,08 МВт»; у свалок нет. */
  power?: string;
  /** Свалка: вместимость, «220 т», и выветривание, «0,27 т/день». */
  capacity?: string;
  loss?: string;
  /** Доли по видам: «Сгорает», «Извлекает», «Уничтожает». */
  rates: { title: string; rows: WasteRateRow[] }[];
  /** Печь: остаток сгоревших видов — зола. */
  ashRest?: boolean;
  /** Теплостанция / электростанция: «Выработка тепла не считается». */
  note?: string;
}

/** Пункт выбора печи / свалки: название игры (с суффиксом дубля), справа — пропускная или вместимость, карточка. */
export interface WasteOptionView {
  id: string;
  name: string;
  icon?: string;
  dlc?: "dlc3" | "dlc5";
  /** Работники; у свалок нет. */
  workers?: string;
  /** Справа в пункте: «58,75 т/день» (печь), «220 т» (свалка). */
  side: string;
  /** Короткая подсказка: «Пропускная способность 58,75 т/день», «Вместимость 220 т, выветривание 0,27 т/день». */
  hint: string;
  card: WasteBuildingCard;
}

/** Узел свалки: вместимость, выветривание, приток и три числа (шаг 3б). */
export interface WasteDumpView {
  id: string;
  name: string;
  capacity: string;
  loss: string;
  inflow: string;
  /** «Одна заполнится за 17 дн.»; не заполняется — нет. */
  days?: string;
  /** «В год ≈ 22 свалки»; не заполняется — нет. */
  perYear?: string;
  /** «Чтобы не заполнялись: 49»; не заполняется или нет потери — нет. */
  toNotFill?: string;
  /** «Одной достаточно: выветривание 0,27 т/день больше притока 0,11 т/день». */
  enough?: string;
}

export interface WasteNeedsRow {
  flowIcon?: string;
  id: string;
  name: string;
  icon?: string;
  dlc?: "dlc3" | "dlc5";
  count: string;
  /** Поток на здания шага, т/день. */
  flow: string;
  /** Загрузка: поток / (пропускная × число зданий). */
  load: string;
  capacity?: string;
  spare?: string;
  chemicals?: string;
  workers: string;
  mw: string;
  mwh: string;
}

export interface WasteNeedsExtraRow {
  id: string;
  name: string;
  icon?: string;
  note: string;
  value: string;
}

export interface WastePathView {
  unit: string;
  options: { incinerators: WasteOptionView[]; dumps: WasteOptionView[] };
  /** Карточки зданий пути по id (узлы схемы). */
  cards: Record<string, WasteBuildingCard>;
  /** Названия зданий пути по id (с суффиксом дубля). */
  names: Record<string, string>;
  dump?: WasteDumpView;
  needs: { rows: WasteNeedsRow[]; workers: string; mw: string; mwh: string; extra: WasteNeedsExtraRow[] };
}

/** Печи с выработкой, которую калькулятор не считает (B4): тепло — теплостанция, электричество — электростанция. */
export const GENERATING_INCINERATORS: Readonly<Record<string, "heat" | "power">> = {
  "vanilla:incinerator_heat": "heat",
  "vanilla:incinerator_powerplant": "power",
};

/**
 * Названия зданий пути (A7, решено значком ES): название игры на языке интерфейса, без суффикса. Дубль («Малый мусоросжигательный
 * завод» у vanilla и Early Start) различается значком DLC у здания; штат — у значка работника.
 */
export function wasteInfraNames(infra: readonly WasteInfraBuilding[], lang: Lang): Map<string, string> {
  return new Map(infra.map((b) => [b.id, pickName(b, b.id, lang)]));
}

/** Ресурс игры → вид (ключи $WASTE_EXTRACTION / $WASTE_CONSUMPTION — ресурсы); порядок строк — по видам. */
const KIND_ORDER = new Map(Object.values(WASTE_KIND_RESOURCE).map((r, i) => [r, i]));

/** Карточка здания пути. */
export function wasteBuildingCard(b: WasteInfraBuilding, data: GameData, lang: Lang, names: Map<string, string>): WasteBuildingCard {
  const t = dicts[lang];
  const rows = (r: Record<string, number> | undefined): WasteRateRow[] =>
    Object.entries(r ?? {})
      .sort(([a], [b2]) => (KIND_ORDER.get(a) ?? 99) - (KIND_ORDER.get(b2) ?? 99))
      .map(([res, v]) => {
        const icon = data.resources[res]?.icon;
        return { name: resourceName(data, res, lang), ...(icon ? { icon } : {}), value: formatPercent(v, lang) };
      });
  const rates: WasteBuildingCard["rates"] = [];
  if (b.role === "incinerator") rates.push({ title: t.wasteCardBurns, rows: rows(b.destruction) });
  else if (b.role !== "dump") {
    if (b.extraction) rates.push({ title: t.wasteCardExtracts, rows: rows(b.extraction) });
    if (b.destruction) rates.push({ title: t.wasteCardDestroys, rows: rows(b.destruction) });
  }
  const gen = GENERATING_INCINERATORS[b.id];
  const isDump = b.role === "dump";
  return {
    id: b.id,
    name: names.get(b.id) ?? b.id,
    ...(b.icon ? { icon: b.icon } : {}),
    ...(b.dlc ? { dlc: b.dlc } : {}),
    ...(!isDump ? { workers: formatInt(b.workers, lang) } : {}),
    ...(!isDump && b.throughputPerDay !== undefined ? { throughput: `${formatTonsCompact(b.throughputPerDay, lang)} ${t.colPerDay}` } : {}),
    ...(!isDump ? { power: `${formatMW(b.processMW + b.workers * BASE_MW_PER_WORKER, lang)} ${t.unitMW}` } : {}),
    ...(isDump ? { capacity: `${formatTonsCompact(b.capacity ?? 0, lang)} ${t.unitTons}`, loss: `${formatQuantity(b.ashLossPerDay ?? 0, 2, lang)} ${t.colPerDay}` } : {}),
    rates: rates.filter((r) => r.rows.length > 0),
    ...(b.role === "incinerator" && b.ash ? { ashRest: true } : {}),
    ...(gen ? { note: gen === "heat" ? t.wasteIncNoHeat : t.wasteIncNoPower } : {}),
  };
}

/** Пункты выбора печи и свалки. */
export function wasteOptionViews(data: GameData, lang: Lang): WastePathView["options"] {
  const t = dicts[lang];
  const names = wasteInfraNames(data.wasteInfra ?? [], lang);
  const tons = (v: number) => formatTonsCompact(v, lang);
  const base = (b: WasteInfraBuilding) => ({
    id: b.id,
    name: names.get(b.id)!,
    ...(b.icon ? { icon: b.icon } : {}),
    ...(b.dlc ? { dlc: b.dlc } : {}),
    ...(b.role !== "dump" ? { workers: formatInt(b.workers, lang) } : {}),
    card: wasteBuildingCard(b, data, lang, names),
  });
  return {
    incinerators: incineratorsOf(data).map((b) => ({ ...base(b), side: `${tons(b.throughputPerDay ?? 0)} ${t.colPerDay}`, hint: fill(t.wasteIncineratorHint, { t: tons(b.throughputPerDay ?? 0) }) })),
    dumps: dumpsOf(data).map((b) => ({ ...base(b), side: `${tons(b.capacity ?? 0)} ${t.unitTons}`, hint: fill(t.wasteDumpHint, { cap: tons(b.capacity ?? 0), loss: formatQuantity(b.ashLossPerDay ?? 0, 2, lang) }) })),
  };
}

/** Загрузка одного здания в среднем: поток / (пропускная × число зданий). */

export function wastePathView(p: WastePathResult, data: GameData, lang: Lang): WastePathView {
  const t = dicts[lang];
  const infra = data.wasteInfra ?? [];
  const names = wasteInfraNames(infra, lang);
  const nameOf = (id: string) => names.get(id) ?? id;
  const tons = (v: number) => formatWasteTons(v, lang);
  const num2 = (v: number) => formatQuantity(v, 2, lang);
  const cards: Record<string, WasteBuildingCard> = {};
  for (const b of infra) cards[b.id] = wasteBuildingCard(b, data, lang, names);

  const d = p.dump;
  const dump: WasteDumpView | undefined = d
    ? {
        id: d.id,
        name: nameOf(d.id),
        capacity: `${formatTonsCompact(d.capacity, lang)} ${t.unitTons}`,
        loss: `${num2(d.lossPerDay)} ${t.colPerDay}`,
        inflow: `${num2(d.inflowPerDay)} ${t.colPerDay}`,
        ...(d.notFilling
          ? { enough: fill(t.wasteDumpEnough, { loss: num2(d.lossPerDay), inflow: num2(d.inflowPerDay) }) }
          : {
              // Вниз: за столько дней одна свалка заполнится наверняка.
              days: d.daysToFill! < 1 ? t.wasteDumpUnderDay : fill(t.wasteDumpOneFills, { n: formatInt(Math.floor(d.daysToFill!), lang) }),
              perYear: fill(t.wasteDumpPerYear, { dumps: formatDumps(d.perYear, lang) }),
              ...(d.toNotFill !== null ? {
                toNotFill: fill(t.wasteDumpToNotFill, { n: formatInt(d.toNotFill, lang) }),
              } : {}),
            }),
      }
    : undefined;

  const stages: WastePathStage[] = [];
  for (const st of [p.sorting, p.hazardousPlant, p.incinerator]) if (st) stages.push(st);
  const needs = p.processing;
  const extra: WasteNeedsExtraRow[] = [
    ...needs.consumables.filter((c) => c.perDay > 0).map((c) => {
      const icon = data.resources[c.resource]?.icon;
      return { id: c.resource, name: resourceName(data, c.resource, lang), ...(icon ? { icon } : {}), note: needs.consumablesInDemand ? t.wasteNeedsChemicalsInDemandNote : t.wasteNeedsChemicalsNote, value: formatQuantity(c.perDay, c.perDay < 1 ? 3 : 2, lang) };
    }),
    ...(needs.workersWaste > 0
      ? [{ id: "workersWaste", name: t.wasteNeedsWorkersWaste, ...(data.resources.waste_mixed?.icon ? { icon: data.resources.waste_mixed.icon } : {}), note: t.wasteNeedsWorkersWasteNote, value: tons(needs.workersWaste) }]
      : []),
  ];
  return {
    unit: t.colPerDay,
    options: wasteOptionViews(data, lang),
    cards,
    names: Object.fromEntries(names),
    ...(dump ? { dump } : {}),
    needs: {
      rows: needs.buildings.map((b) => {
        const s = stages.find((x) => x.id === b.id);
        const card = cards[b.id];
        const chemicals = b.consumables?.find(c => c.resource === "chemicals")?.perDay ?? 0;
        const capacity = s ? s.count * s.throughputPerDay : 0;
        return {
          id: b.id,
          name: nameOf(b.id),
          ...(card?.icon ? { icon: card.icon } : {}),
          ...(card?.dlc ? { dlc: card.dlc } : {}),
          count: formatInt(b.count, lang),
          ...(b.id === p.hazardousPlant?.id ? { flowIcon: data.resources.waste_toxic?.icon } : {}),
          flow: s ? tons(s.inputPerDay) : DASH,
          load: s && capacity > 0 ? formatPercent(s.inputPerDay / capacity, lang) : DASH,
          ...(s && capacity > 0 ? {
            capacity: tons(capacity),
            spare: capacity > s.inputPerDay ? tons(capacity - s.inputPerDay) : formatQuantity(0, 2, lang),
          } : {}),
          ...(chemicals > 0 ? { chemicals: formatQuantity(chemicals, chemicals < 1 ? 3 : 2, lang) } : {}),
          workers: formatInt(b.workers, lang),
          mw: formatMW(b.maxMW, lang),
          mwh: formatMWh(b.maxMWhPerDay, lang),
        };
      }),
      workers: formatInt(needs.workers, lang),
      mw: formatMW(needs.maxMW, lang),
      mwh: formatMWh(needs.maxMWhPerDay, lang),
      extra,
    },
  };
}
