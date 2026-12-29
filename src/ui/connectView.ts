// Сводка «Что подключить» (этап 2.4.0, шаг 4): электричество, вода и стоки, мусор — три карточки над вкладками результатов.
// Только показ: числа берутся из уже посчитанного (ChainResult, ViewModel), новых формул нет.
// Шаг 6б: только показ, как после шага 4: в карточке — не более одной строки «иконка + здание ×N» на тип здания (электричество — выбранная
// станция, вода и стоки — очистная, мусор — пути переработки); выбор, формулы и нужды — на вкладке «Коммуникации».
import { MWH_PER_MW_DAY, DRINKING_WATER, SEWAGE, TECH_WATER, type ChainResult, type GameData } from "../core";
import { dicts, fill, type Lang } from "../i18n";
import { smallMassParts, formatDumps, formatInt, formatMW, formatMWh, formatQuantity, formatPercent, formatWater } from "./format";
import type { BuildingRow, WasteAmountView, WasteView } from "./viewModel";
import { pickName } from "./names";
import type { UtilitiesSection } from "./storage";
import type { WastePathView } from "./wastePathView";
import type { WaterEstimate, WaterEstimates } from "./waterEstimate";

export interface ConnectRow {
  estimate?: WaterEstimate;
  id: string;
  label: string;
  /** Число; у строки без числа (первичная сортировка, свалка) — нет. */
  value?: string;
  unit?: string;
  /** Число зданий, «×2»; нет — не рисуется (электричество и стоки до шага 6). */
  count?: string;
  icon?: string;
  /** Вторая строка мелким: МВт·ч/день, загрязнённость, «в год ≈ N». */
  note?: string;
  /** Пояснение: карточка по наведению, фокусу и нажатию. */
  hint?: string;
  /** Мусор контейнера: состав по наведению (как раньше в карточках сводки). */
  amount?: WasteAmountView;
  /** Итоговая строка карточки — выделена. */
  total?: boolean;
  /** Подзаголовок подблока, с которого начинается эта строка («Вода» / «Стоки», шаг 6в). */
  sub?: string;
  routeMark?: "+" | "↓";
}

export interface ConnectCard {
  /** Раздел вкладки «Коммуникации», куда ведёт кнопка карточки (id карточки = id раздела). */
  id: UtilitiesSection;
  title: string;
  /** Значок карточки: путь — иконка игры (электричество, вода, мусор, шаг 6в); нет — встроенный значок по id. */
  icon?: string;
  rows: ConnectRow[];
}

export interface ConnectView {
  cards: ConnectCard[];
  /** «ЛЭП, трансформаторы, насосные станции и трубы не моделируются» (M-53). */
  notModeled: string;
  /** Есть путь переработки — карточка «Мусор» ведёт в раздел (у остальных — всегда). */
  hasPath: boolean;
}

export interface ConnectInput {
  waterEstimates?: WaterEstimates;
  result: ChainResult;
  data: GameData;
  lang: Lang;
  total: BuildingRow;
  supply: { count: number; maxMW: number; maxMWhPerDay: number };
  purified: { total: string; hint: string };
  waterItems: { resource: string; text: string }[];
  waste?: WasteView;
  wastePath?: WastePathView;
  /** Строки таблицы «Здания»: скважины и водоочистные станции цепочки идут в карточку «Вода и стоки» строками «×N». */
  buildings?: readonly BuildingRow[];
}

/**
 * Сколько воды нужно взять до очистки (шаг 6г): очищаемая (работникам и производству через станции) + техническая вода зданий,
 * идущая напрямую («грязная»). Совпадает со спросом узла «Вода». Нет очистки — вся питьевая и техническая вода как есть.
 */
export function waterNeed(result: ChainResult): { total: number; workers: number; purified: number; production: number; dirty: number; treated: boolean } {
  const p = result.purifiedWater;
  const treated = result.drinkingWater !== null;
  const dirty = Math.max(0, result.totals.techWaterPerDay - (treated ? p.productionPerDay : 0));
  const workers = treated ? p.workersPerDay : result.totals.waterPerDay + (result.waterServices?.sewage ?? 0) + (result.waterServices?.waste ?? 0);
  const purified = treated ? p.totalPerDay : 0;
  return { total: (treated ? purified : workers) + dirty, workers, purified, production: treated ? p.productionPerDay : 0, dirty, treated };
}

const lowerBound = (text: string) => `≥ ${text}`;

export function connectView(i: ConnectInput): ConnectView {
  const t = dicts[i.lang];
  const { result, data, lang } = i;
  const icon = (r: string) => data.resources[r]?.icon;
  const water = (v: number) => formatWater(v, lang);

  // --- Электричество ---
  const power: ConnectRow[] = [{ id: "chain", label: t.connectPowerChain, value: i.total.totalMW.text, unit: t.summaryPowerUnit, note: `${i.total.totalMWh.text} ${t.summaryPowerMWhUnit}`, hint: t.powerMinNote }];
  const { supply } = i;
  if (supply.count) power.push({ id: "waterSupply", label: t.staffWater, value: lowerBound(formatMW(supply.maxMW, lang)), unit: t.summaryPowerUnit, note: lowerBound(formatMWh(supply.maxMWhPerDay, lang)) + " " + t.summaryPowerMWhUnit });
  const proc = result.wastePath?.processing;
  if (proc && proc.buildings.length > 0 && proc.maxMW > 0) {
    power.push({ id: "processing", label: t.connectPowerProcessing, value: lowerBound(formatMW(proc.maxMW, lang)), unit: t.summaryPowerUnit, note: `${lowerBound(formatMWh(proc.maxMWhPerDay, lang))} ${t.summaryPowerMWhUnit} · ${t.connectPowerProcessingNote}` });
  }
  if (power.length > 1) {
    power.push({
      id: "sum",
      label: t.connectPowerTotal,
      value: lowerBound(formatQuantity(result.totals.maxMW + (proc?.maxMW ?? 0), 2, lang)),
      unit: t.summaryPowerUnit,
      note: `${lowerBound(formatQuantity(result.totals.maxMWhPerDay + (proc?.maxMWhPerDay ?? 0), 1, lang))} ${t.summaryPowerMWhUnit}`,
      total: true,
    });
  }

  const u = result.utilities;
  const wpw = u?.wastePower;
  const n = (c: number) => `×${formatInt(c, lang)}`;
  const stage = (id: string, count: number): ConnectRow => {
    const b = data.utilityInfra?.find((x) => x.id === id);
    return { id: "", label: b ? pickName(b, id, lang) : id, count: n(count), ...(b?.icon ? { icon: b.icon } : {}) };
  };
  if (u?.power && u.power.count > 0) power.push({ ...stage(u.power.id, u.power.count), id: "plants" });
  // Мусорная электростанция выбрана печью: средняя выработка (справочно, в итоги не входит).
  if (wpw?.selected && wpw.inflowPerDay > 0) {
    const icon = data.utilityInfra?.find((b) => b.id === wpw.id)?.icon;
    power.push({
      id: "wastePower", label: t.connectWastePower,
      value: `≈ ${formatQuantity(wpw.averageMWhPerDay / MWH_PER_MW_DAY, 2, lang)}`, unit: t.summaryPowerUnit,
      note: `≈ ${formatQuantity(wpw.averageMWhPerDay, 1, lang)} ${t.summaryPowerMWhUnit} · ${fill(t.connectWastePowerShare, { y: u?.power?.demandMWhPerDay ? formatPercent(wpw.share, lang) : "—" })}`,
      hint: t.utilWastePowerNote, ...(icon ? { icon } : {}),
    });
  }

  // --- Вода и стоки ---
  const m3 = t.colPerDayM3;
  const dw = result.drinkingWater;
  const plantLines = i.waterItems.filter((x) => x.resource !== SEWAGE).map((x) => x.text);
  const wat: ConnectRow[] = [];
  // Шаг 6г: вместо отдельных строк «работникам» и «производству» — сколько воды нужно всего до очистки (с водой зданий напрямую);
  // разбивка — в подсказке.
  const need = waterNeed(result);
  const part = (v: number) => `${water(v)} ${m3}`;
  wat.push({
    id: "need",
    label: t.connectWaterNeed,
    value: i.waterEstimates?.consumption.chain ?? water(need.total),
    estimate: i.waterEstimates?.consumption,
    unit: m3,
    icon: icon(TECH_WATER),
    sub: t.connectSubWater,
    hint: need.treated
      ? fill(t.connectWaterNeedHint, { workers: part(need.workers), production: part(need.production), dirty: part(need.dirty) })
      : fill(t.connectWaterNeedHintRaw, { workers: part(need.workers), dirty: part(need.dirty) }),
  });
  if (dw) wat.push({
    id: "purified", label: t.connectWaterPurified,
    value: i.waterEstimates?.purified.chain ?? i.purified.total,
    estimate: i.waterEstimates?.purified, unit: m3, icon: icon(DRINKING_WATER),
    hint: [i.purified.hint, ...plantLines].join(" "), total: true,
  });
  // Скважины и водоочистные станции цепочки — «иконка + здание ×N» в подблоке «Вода» (только показ; выбор — на вкладке).
  for (const r of i.buildings ?? []) {
    if ((!r.well && !r.treatment) || r.id === null) continue;
    wat.push({ id: `${r.well ? "well" : "treat"}:${r.id}`, label: r.name, count: `×${r.count}`, ...(r.icon ? { icon: r.icon } : {}) });
  }
  wat.push({ id: "sewage", label: t.connectSewage, value: i.total.sewage, estimate: i.waterEstimates?.sewage, unit: m3, icon: icon(SEWAGE), note: fill(t.connectSewagePollution, { value: i.total.sewagePollution }), hint: t.summarySewageHint, sub: t.connectSubSewage });
  if (u?.sewage && u.sewage.count > 0) wat.push({ ...stage(u.sewage.id, u.sewage.count), id: "sewagePlants" });

  // --- Мусор ---
  const cards: ConnectCard[] = [
    { id: "power", title: t.connectPower, ...(icon("eletric") ? { icon: icon("eletric")! } : {}), rows: power },
    { id: "water", title: t.connectWater, ...(icon(DRINKING_WATER) ? { icon: icon(DRINKING_WATER)! } : {}), rows: wat },
  ];
  const w = i.waste;
  if (w) {
    const rows: ConnectRow[] = [
      { id: "mixed", label: w.mixedName, ...(smallMassParts(w.mixed.value, lang, true) ?? { value: w.mixed.value > 0 ? w.mixed.text : "0", unit: w.unit }), amount: w.mixed, ...(w.mixedIcon ? { icon: w.mixedIcon } : {}) },
      { id: "hazardous", label: w.hazardousName, ...(smallMassParts(w.hazardous.value, lang, true) ?? { value: w.hazardous.value > 0 ? w.hazardous.text : "0", unit: w.unit }), amount: w.hazardous, ...(w.hazardousIcon ? { icon: w.hazardousIcon } : {}) },
    ];
    const p = result.wastePath;
    const wp = i.wastePath;
    if (p && wp) {
      const row = (id: string, count?: string): ConnectRow => ({ id, label: wp.names[id] ?? id, ...(count ? { count } : {}), ...(wp.cards[id]?.icon ? { icon: wp.cards[id]!.icon } : {}) });
      if (p.params.primarySorting) rows.push({ id: "primary", label: t.wastePathPrimary });
      else if (p.sorting && p.sorting.count > 0) rows.push(row(p.sorting.id, n(p.sorting.count)));
      if (p.hazardousPlant && p.hazardousPlant.count > 0) rows.push({ ...row(p.hazardousPlant.id, n(p.hazardousPlant.count)), routeMark: rows.length > 2 ? "+" : undefined });
      if (p.incinerator && p.incinerator.count > 0) rows.push({ ...row(p.incinerator.id, n(p.incinerator.count)), routeMark: rows.length > 2 ? "↓" : undefined });
      const d = p.dump;
      if (d) {
        const note = d.notFilling
          ? t.wasteDumpEnoughShort
          : [fill(t.wasteDumpPerYear, { dumps: formatDumps(d.perYear, lang) }), ...(d.toNotFill !== null ? [fill(t.wasteDumpToNotFill, { n: formatInt(d.toNotFill, lang) })] : [])].join(" · ");
        rows.push({ ...row(d.id), note, routeMark: rows.length > 2 ? "↓" : undefined });
      }
    }
    cards.push({ id: "waste", title: t.connectWaste, ...(w.mixedIcon ? { icon: w.mixedIcon } : {}), rows });
  }
  return { cards, notModeled: t.connectNotModeled, hasPath: i.wastePath !== undefined };
}
