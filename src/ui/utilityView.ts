// Вкладка «Коммуникации», разделы «Электричество» и «Вода и стоки» (этап 2.4.0, шаги 6, 6б): пункты выбора электростанции и
// очистных (тот же вид, что выбор печи / свалки), карточки зданий и строки разделов. Только показ, числа — из ChainResult.utilities.
import { BASE_MW_PER_WORKER, MWH_PER_MW_DAY, utilitiesOf, type ChainResult, type GameData, type UtilityBuilding, type UtilityNeeds } from "../core";
import { dicts, fill, type Lang } from "../i18n";
import { formatInt, formatMW, formatMWh, formatQuantity, formatPercent, formatWater } from "./format";
import { dailyFlow, pickName, resourceName } from "./names";
import type { Dlc } from "./names";
import { waterNeed } from "./connectView";
import type { BuildingRow } from "./viewModel";
import type { WasteBuildingCard, WasteOptionView } from "./wastePathView";

/** Выработка одного здания: «1 400 МВт·ч/день» (станция) или «440 м³/сут.» (очистные, скважина). */
function outputText(u: UtilityBuilding, lang: Lang): string {
  const t = dicts[lang];
  return u.role !== "sewage" ? `${formatInt(u.outputPerDay, lang)} ${t.summaryPowerMWhUnit}` : `${formatWater(u.outputPerDay, lang)} ${t.colPerDayM3}`;
}

/** Количество входа: «24 т/день», «6,8 м³/сут.» (3 знака при < 1). */
const amountText = (data: GameData, resource: string, v: number, lang: Lang) => dailyFlow(data, resource, v, lang, v < 1 ? 3 : 2);

/** Карточка здания сводки: как карточка печи — штат, выработка, электричество, входы. */
export function utilityCard(u: UtilityBuilding, data: GameData, lang: Lang): WasteBuildingCard {
  const t = dicts[lang];
  const people = u.workers + (u.professors ?? 0);
  const extra: { label: string; value: string }[] = [];
  if (u.professors) extra.push({ label: t.cardProfessors, value: formatInt(u.professors, lang) });
  if (u.role !== "sewage") extra.push({ label: t.utilCardOutputMW, value: `${formatMW(u.outputPerDay / MWH_PER_MW_DAY, lang)} ${t.unitMW}` });
  if (u.role === "sewage") {
    if (u.maxPollutionPerDay !== undefined) extra.push({ label: t.utilCardPmax, value: `${formatWater(u.maxPollutionPerDay, lang)} ${t.colPerDayM3}` });
    if (u.outQuality !== undefined) extra.push({ label: t.utilCardOutQuality, value: formatPercent(u.outQuality, lang) });
  }
  const rows = (u.consumables ?? []).map((c) => {
    const icon = data.resources[c.resource]?.icon;
    return { name: resourceName(data, c.resource, lang), ...(icon ? { icon } : {}), value: amountText(data, c.resource, c.perDay, lang) };
  });
  return {
    id: u.id,
    name: pickName(u, u.id, lang),
    ...(u.icon ? { icon: u.icon } : {}),
    ...(u.dlc ? { dlc: u.dlc } : {}),
    ...(u.workers > 0 ? { workers: formatInt(u.workers, lang) } : {}),
    throughput: outputText(u, lang),
    throughputLabel: u.role === "sewage" ? t.utilCardFmax : t.utilCardOutput,
    ...(extra.length > 0 ? { extra } : {}),
    power: `${formatMW(u.processMW + people * BASE_MW_PER_WORKER * u.living, lang)} ${t.unitMW}`,
    rates: rows.length > 0 ? [{ title: t.utilCardConsumes, rows }] : [],
    ...(u.role === "sewage" ? { note: t.utilCardSewageNote } : {}),
  };
}

/** Пункты выбора здания роли role, в порядке data.json (scripts/config/utility-infra.json). */
export function utilityOptionViews(data: GameData, role: "power" | "sewage", lang: Lang): WasteOptionView[] {
  const t = dicts[lang];
  return utilitiesOf(data, role).map((u) => ({
    id: u.id,
    name: pickName(u, u.id, lang),
    ...(u.icon ? { icon: u.icon } : {}),
    ...(u.dlc ? { dlc: u.dlc } : {}),
    ...(u.workers > 0 ? { workers: formatInt(u.workers, lang) } : {}),
    side: outputText(u, lang),
    hint: fill(role === "power" ? t.utilPowerHint : t.utilSewageHint, { v: outputText(u, lang) }),
    card: utilityCard(u, data, lang),
  }));
}

// --- Разделы вкладки -----------------------------------------------------------------------------------------------

/** Нужды N зданий: строка таблицы (как «Нужды переработки») и потребление входов под ней. */
export interface UtilityNeedsView {
  id: string;
  name: string;
  icon?: string;
  dlc?: "dlc3" | "dlc5";
  count: string;
  workers: string;
  mw: string;
  mwh: string;
  card: WasteBuildingCard;
  /** Входы N зданий в сутки: топливо станций, химикаты очистных; status — «не учтены в цепочке» / «в спросе цепочки». */
  inputs: { name: string; icon?: string; text: string; status?: string }[];
}

export interface TreatmentRowView {
  id: string;
  name: string;
  icon?: string;
  dlc?: Dlc;
  count: string;
  workers: string;
  mw: string;
  mwh: string;
}

export interface PowerSectionView {
  options: WasteOptionView[];
  value: string;
  /** Нужда в электричестве, МВт·ч/день (цепочка + переработка мусора), и выработка одной станции. */
  demand: string;
  /** Выработка одной станции, МВт·ч/день; perPlantMW — то же в МВт («33,3 МВт»). */
  capacityShare?: { fraction: number; text: string };
  capacity: string;
  perPlant: string;
  perPlantMW: string;
  /** Станций; 0 — нужды нет. */
  count: string;
  needs: UtilityNeedsView | null;
  /** Мусорная электростанция справочно; нет — нет мусора в печь. */
  wastePower?: { text: string; note: string; selected: boolean };
}

export interface WaterSectionView {
  options: WasteOptionView[];
  value: string;
  /** Стоки цепочки, м³/день, и загрязнённость (по гайду); нет — «—». */
  flow: string;
  pollution: string | null;
  /** Что задаёт число: «по объёму» / «по загрязнению: снизить на 57 %»; загрязнённость неизвестна — «по объёму». */
  limit: string;
  count: string;
  needs: UtilityNeedsView | null;
  /** Водоочистные станции цепочки (показываются здесь, не в таблице «Здания»); входят в итоги цепочки. */
  treatment: TreatmentRowView[];
  /** Сколько воды очистить, м³/день: всего, работникам, производству (высокого качества); нет очистки — нет поля. */
  need?: { total: string; purify: string; dirty: string; noteWorkersProduction: string | null; treated: boolean };
}

export interface UtilitiesView {
  power: PowerSectionView;
  water: WaterSectionView;
}

const mwText = (v: number, lang: Lang) => formatMW(v, lang);

function needsView(u: UtilityBuilding, n: UtilityNeeds, count: number, data: GameData, lang: Lang, status?: Record<string, string>): UtilityNeedsView {
  return {
    id: u.id,
    name: pickName(u, u.id, lang),
    ...(u.icon ? { icon: u.icon } : {}),
    ...(u.dlc ? { dlc: u.dlc } : {}),
    count: formatInt(count, lang),
    workers: formatInt(n.workers + n.professors, lang),
    mw: mwText(n.maxMW, lang),
    mwh: formatMWh(n.maxMWhPerDay, lang),
    card: utilityCard(u, data, lang),
    inputs: n.consumables
      .filter((c) => c.perDay > 0)
      .map((c) => ({ name: resourceName(data, c.resource, lang), ...(data.resources[c.resource]?.icon ? { icon: data.resources[c.resource]!.icon } : {}), text: amountText(data, c.resource, c.perDay, lang), ...(status?.[c.resource] ? { status: status[c.resource]! } : {}) })),
  };
}

/** Разделы «Электричество» и «Вода и стоки»; buildings — строки таблицы «Здания» (водоочистные берутся отсюда). */
export function utilitiesView(result: ChainResult, data: GameData, lang: Lang, buildings: readonly BuildingRow[]): UtilitiesView | undefined {
  const u = result.utilities;
  if (!u) return undefined;
  const t = dicts[lang];
  const find = (id: string | undefined) => data.utilityInfra?.find((b) => b.id === id);
  const pw = u.power;
  const pb = find(pw?.id);
  const sw = u.sewage;
  const sb = find(sw?.id);

  let wastePower: PowerSectionView["wastePower"];
  const wp = u.wastePower;
  // Справка — только если мусорная электростанция выбрана печью пути мусора.
  if (wp && wp.selected && wp.inflowPerDay > 0) {
    const x = formatQuantity(wp.averageMWhPerDay, 1, lang);
    const y = pw?.demandMWhPerDay ? formatPercent(wp.share, lang) : "—";
    wastePower = {
      selected: wp.selected,
      text: wp.selected
        ? fill(t.utilWastePowerSelected, { x, unit: t.summaryPowerMWhUnit, y, n: formatInt(wp.count, lang), yield: formatQuantity(wp.mwhPerTon, 2, lang) })
        : fill(t.utilWastePowerIf, { n: formatInt(wp.count, lang), flow: formatQuantity(wp.inflowPerDay, 2, lang), cap: formatInt(wp.throughputPerDay, lang), x, unit: t.summaryPowerMWhUnit, y }),
      note: t.utilWastePowerNote,
    };
  }

  const capacity = pb && pw ? pw.outputPerDay * pw.count : 0;
  const fraction = pw && capacity > 0 ? pw.demandMWhPerDay / capacity : 0;
  const power: PowerSectionView = {
    ...(capacity > 0 ? { capacityShare: { fraction, text: formatPercent(fraction, lang) } } : {}),
    options: utilityOptionViews(data, "power", lang),
    value: pw?.id ?? "",
    demand: pw ? formatMWh(pw.demandMWhPerDay, lang) : "—",
    capacity: capacity > 0 ? formatMWh(capacity, lang) : "—",
    perPlant: pb && pw ? formatInt(pw.outputPerDay, lang) : "—",
    perPlantMW: pb && pw ? `${formatMW(pw.outputMW, lang)} ${t.unitMW}` : "",
    count: formatInt(pw?.count ?? 0, lang),
    needs: pb && pw && pw.count > 0 ? needsView(pb, pw.needs, pw.count, data, lang) : null,
    ...(wastePower ? { wastePower } : {}),
  };

  const wn = waterNeed(result);
  const status = sw ? { chemicals: sw.chemicalsInDemand ? t.connectChemInDemand : t.connectChemSkipped } : undefined;
  const water: WaterSectionView = {
    options: utilityOptionViews(data, "sewage", lang),
    value: sw?.id ?? "",
    flow: sw ? formatWater(sw.flowPerDay, lang) : "—",
    pollution: sw && sw.pollution !== null ? formatPercent(sw.pollution, lang) : null,
    limit:
      !sw || sw.pollution === null
        ? t.utilLimitFlowOnly
        : sw.limitedBy === "pollution"
          ? fill(t.utilLimitPollution, { dq: formatPercent(sw.deltaQ, lang) })
          : fill(t.utilLimitFlow, { dq: formatPercent(sw.deltaQ, lang) }),
    count: formatInt(sw?.count ?? 0, lang),
    needs: sb && sw && sw.count > 0 ? needsView(sb, sw.needs, sw.count, data, lang, status) : null,
    ...(wn.total > 0
      ? { need: { total: formatWater(wn.total, lang), purify: formatWater(wn.purified, lang), dirty: formatWater(wn.dirty, lang), treated: wn.treated, noteWorkersProduction: wn.treated ? fill(t.utilTilePurifyNote, { workers: formatWater(wn.workers, lang), production: formatWater(wn.production, lang) }) : null } }
      : {}),
    treatment: buildings
      .filter((r) => r.treatment && r.id !== null)
      .map((r) => ({ id: r.id!, name: r.name, ...(r.icon ? { icon: r.icon } : {}), ...(r.dlc ? { dlc: r.dlc } : {}), count: r.count, workers: r.workers, mw: r.totalMW.text, mwh: r.totalMWh.text })),
  };
  return { power, water };
}
