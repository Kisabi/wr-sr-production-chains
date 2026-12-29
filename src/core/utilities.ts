// Раздел «Коммуникации» и сводка «Что подключить»: N электростанций и очистных стоков (этап 2.4.0, шаги 6, 6б; решения автора
// 2026-12-15, замеры C4, C5). Скважины в шаге 6б убраны: они в цепочке как здания.
// Чистые функции: без DOM и fs. Только показ: здания сводки, их работники, топливо и электричество в итоги цепочки не входят;
// химикаты очистных идут в спрос только при выключенной кнопке «Не учитывать химикаты…» (calculateChain, итерация химикатов).
import { BASE_MW_PER_WORKER, MWH_PER_MW_DAY } from "./power";
import type { GameData, UtilityBuilding, UtilityRole, WasteInfraBuilding } from "./types";
import { WASTE_KINDS, WASTE_KIND_RESOURCE, type WasteComposition } from "./waste";
import { CHEMICALS } from "./water";

/** Выбор зданий раздела «Коммуникации»: id из data.utilityInfra. */
export interface UtilityParams {
  /** Электростанция (роль power). */
  power: string;
  /** Очистные стоков (роль sewage). */
  sewage: string;
}

/** По умолчанию (решения автора): угольная vanilla, большая очистная. */
export const DEFAULT_UTILITIES: UtilityParams = {
  power: "vanilla:powerplant_coal_v2",
  sewage: "vanilla:sewage_treatment_big",
};

/** Нужды N зданий сводки при полном штате: работники, электричество (по правилу core/power.ts), входы. */
export interface UtilityNeeds {
  workers: number;
  professors: number;
  maxMW: number;
  maxMWhPerDay: number;
  /** Входы N зданий при полной выработке, в сутки (топливо станций, химикаты очистных). */
  consumables: { resource: string; perDay: number }[];
}

export interface UtilityStage {
  id: string;
  /** ⌈спрос / выработка⌉; 0 — спроса нет. */
  count: number;
  /** Выработка одного здания (МВт·ч/сут или м³/сут). */
  outputPerDay: number;
  needs: UtilityNeeds;
}

export interface PowerStage extends UtilityStage {
  /** Спрос: электричество цепочки + переработки мусора, МВт·ч/сут. */
  demandMWhPerDay: number;
  /** Выработка одной станции, МВт (= МВт·ч/сут / 60). */
  outputMW: number;
}

export interface SewageStage extends UtilityStage {
  /** Стоки цепочки F, м³/сут. */
  flowPerDay: number;
  /** Загрязнённость стоков цепочки (по гайду); null — неизвестна, N только по объёму. */
  pollution: number | null;
  /** ΔQ = загрязнённость − (1 − качество на выходе), не меньше 0. */
  deltaQ: number;
  /** Что задаёт N: объём (F / Fmax) или загрязнение (ΔQ · F / Pmax). */
  limitedBy: "flow" | "pollution";
  /** Химикаты D · ΔQ · F / Pmax, т/сут (по загрузке, не «полные»). */
  chemicalsPerDay: number;
  /** Химикаты в спросе цепочки (кнопка выключена); ставит calculateChain. */
  chemicalsInDemand?: boolean;
  /** Химикаты не в спросе по просьбе пользователя (кнопка включена): значок «!» у кнопки; ставит calculateChain. */
  chemicalsSkipped?: boolean;
}

/**
 * Мусорная электростанция — справочно. Мусор подвозят партиями, поэтому
 * средняя выработка не уменьшает расчётное число основных станций.
 */
export interface WastePowerStage {
  id: string;
  /** Поток в печь (вход выбранной печи), т/сут. */
  inflowPerDay: number;
  /** Вход одной станции, т/сут (60). */
  throughputPerDay: number;
  /** ⌈поток / 60⌉. */
  count: number;
  /** Средняя выработка с тонны входящей смеси, МВт·ч/т. */
  mwhPerTon: number;
  /** В среднем, МВт·ч/сут. */
  averageMWhPerDay: number;
  /** Доля нужд цепочки (электричество цепочки и переработки), 0–1+; 0 — нужд нет. */
  share: number;
  /** Выбранная печь — мусорная электростанция: «покрывает в среднем X». */
  selected: boolean;
}

export interface UtilitiesResult {
  params: UtilityParams;
  /** null — выбранной станции нет в данных. */
  power: PowerStage | null;
  sewage: SewageStage | null;
  /** null — печи нет в пути или нет данных мусорной электростанции. */
  wastePower: WastePowerStage | null;
}

/** Что нужно сводке из результата цепочки (ChainResult без циклической зависимости модулей). */
export interface UtilitiesDemand {
  /** Электричество цепочки + переработки, МВт·ч/сут. */
  powerMWhPerDay: number;
  sewagePerDay: number;
  sewagePollution: number | null;
  /** Выбранная печь пути и её поток, т/сут; нет печи — null. */
  incinerator?: { id: string; input: WasteComposition } | null;
}

const EPS = 1e-9;
const ceilN = (v: number): number => (v > EPS ? Math.ceil(v - 1e-9) : 0);

export const utilitiesOf = (data: Pick<GameData, "utilityInfra">, role: UtilityRole): UtilityBuilding[] => (data.utilityInfra ?? []).filter((b) => b.role === role);

/** Работники, электричество (процесс + 0.0005 МВт на человека × living, core/power.ts) и входы N зданий u. */
export function utilityNeeds(u: UtilityBuilding, count: number): UtilityNeeds {
  const people = u.workers + (u.professors ?? 0);
  const maxMW = count * (u.processMW + people * BASE_MW_PER_WORKER * u.living);
  return {
    workers: count * u.workers,
    professors: count * (u.professors ?? 0),
    maxMW,
    maxMWhPerDay: maxMW * MWH_PER_MW_DAY,
    consumables: (u.consumables ?? []).map((c) => ({ resource: c.resource, perDay: count * c.perDay })),
  };
}

/** Станций = ⌈спрос МВт·ч/сут / выработка⌉ (C4: выработка = eletric × штат). Полный штат: правило половины штата не применяется (M-51). */
export function powerStage(u: UtilityBuilding, demandMWhPerDay: number): PowerStage {
  const count = u.outputPerDay > 0 ? ceilN(demandMWhPerDay / u.outputPerDay) : 0;
  return { id: u.id, count, outputPerDay: u.outputPerDay, outputMW: u.outputPerDay / MWH_PER_MW_DAY, demandMWhPerDay, needs: utilityNeeds(u, count) };
}

/**
 * Очистные (C5, формула водоочистной): ΔQ = max(0, загрязнённость − (1 − Qout)); N = ⌈max(F / Fmax, ΔQ · F / Pmax)⌉;
 * химикаты = D · ΔQ · F / Pmax, D — химикаты одного здания при полной загрузке. Загрязнённость неизвестна — ΔQ = 0 (только объём).
 * В нуждах N зданий химикаты — по загрузке (chemicalsPerDay), а не «полные».
 */
export function sewageStage(u: UtilityBuilding, flowPerDay: number, pollution: number | null): SewageStage {
  const fmax = u.outputPerDay;
  const pmax = u.maxPollutionPerDay ?? 0;
  const deltaQ = pollution === null ? 0 : Math.max(0, pollution - (1 - (u.outQuality ?? 1)));
  const byFlow = fmax > 0 ? flowPerDay / fmax : 0;
  const byPollution = pmax > 0 ? (deltaQ * flowPerDay) / pmax : 0;
  const count = ceilN(Math.max(byFlow, byPollution));
  const d = (u.consumables ?? []).find((c) => c.resource === CHEMICALS)?.perDay ?? 0;
  const chemicalsPerDay = pmax > 0 ? (d * deltaQ * flowPerDay) / pmax : 0;
  const needs = utilityNeeds(u, count);
  needs.consumables = needs.consumables.map((c) => (c.resource === CHEMICALS ? { ...c, perDay: chemicalsPerDay } : c));
  return { id: u.id, count, outputPerDay: fmax, flowPerDay, pollution, deltaQ, limitedBy: byPollution > byFlow ? "pollution" : "flow", chemicalsPerDay, needs };
}

/** Считаем по составу после обработки. Пропускная способность нужна для всей массы, включая золу. */
export function wastePowerStage(u: UtilityBuilding, furnace: WasteInfraBuilding, mixture: WasteComposition, demandMWhPerDay: number, selected: boolean): WastePowerStage | null {
  const input = (u.consumables ?? []).find((c) => c.resource === "waste")?.perDay ?? 0;
  if (!(input > 0) || !(u.outputPerDay > 0) || !furnace.calorificValue || !furnace.destruction) return null;
  const inflowPerDay = Object.values(mixture).reduce((sum, tons) => sum + tons, 0);
  let effectiveTons = 0;
  for (const kind of WASTE_KINDS) {
    const resource = WASTE_KIND_RESOURCE[kind];
    const destroyed = furnace.destruction[resource] ?? 0;
    const heat = furnace.calorificValue[resource] ?? 0;
    // Ограничение действует на каждую фракцию до смешивания.
    effectiveTons += (mixture[kind] ?? 0) * Math.min(1, 2 * destroyed * heat);
  }
  const averageMWhPerDay = (u.outputPerDay / input) * effectiveTons;
  const mwhPerTon = inflowPerDay > 0 ? averageMWhPerDay / inflowPerDay : 0;
  return { id: u.id, inflowPerDay, throughputPerDay: input, count: ceilN(inflowPerDay / input), mwhPerTon, averageMWhPerDay, share: demandMWhPerDay > EPS ? averageMWhPerDay / demandMWhPerDay : 0, selected };
}

/** Сводка по спросу цепочки. Неизвестный id — по умолчанию; нет и его — стадия null. */
export function utilities(data: Pick<GameData, "utilityInfra" | "wasteInfra">, demand: UtilitiesDemand, params: Partial<UtilityParams> = {}): UtilitiesResult | null {
  if (!data.utilityInfra) return null;
  const p: UtilityParams = { ...DEFAULT_UTILITIES, ...params };
  const pick = (role: "power" | "sewage", id: string): UtilityBuilding | undefined => {
    const list = utilitiesOf(data, role);
    return list.find((b) => b.id === id) ?? list.find((b) => b.id === DEFAULT_UTILITIES[role]);
  };
  const wp = utilitiesOf(data, "wastePower")[0];
  const furnace = wp && data.wasteInfra?.find((b) => b.id === wp.id);
  const pw = pick("power", p.power);
  const sw = pick("sewage", p.sewage);
  return {
    params: p,
    power: pw ? powerStage(pw, demand.powerMWhPerDay) : null,
    sewage: sw ? sewageStage(sw, demand.sewagePerDay, demand.sewagePollution) : null,
    wastePower: wp && furnace && demand.incinerator ? wastePowerStage(wp, furnace, demand.incinerator.input, demand.powerMWhPerDay, demand.incinerator.id === wp.id) : null,
  };
}
