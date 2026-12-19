// Сборка GameData.wasteModel из scripts/config/waste-model.json (SPEC, «Мусор»). Чистая функция: без fs.
// Форма A/B/правило шахты вычисляется по правилу (core/waste.ts); для отчёта — здания по формам; входы без профиля и ошибки конфига — в отчёт сборки.
import { WASTE_KINDS, wasteForm, type WasteForm } from "../../src/core/waste";
import type { Building, WasteKind, WasteModel, WasteProfile } from "../../src/core/types";
import { TECH_WATER } from "../../src/core/water";

export interface WasteModelConfig {
  rateA: number;
  rateB: number;
  rateMine: number;
  thresholdA: number;
  workerKg: number;
  workerKgMining: number;
  workerKgWell: number;
  workerKinds: Record<"factory" | "mining" | "well", WasteProfile>;
  wellMineTypes: string[];
  hazardShare: number;
  weights: Record<string, number>;
  profiles: Record<string, WasteProfile>;
  /** Профили, выведенные из смешанных баков (не подтверждены напрямую). */
  derivedProfiles: string[];
  noProduction: string[];
  livestockStorage: { fullStockShare: number; bioPerDay: number; fertiliserPerDay: number };
  mines: Record<string, WasteProfile>;
}

export interface WasteModelBuild {
  model: WasteModel;
  /** Входные ресурсы зданий без профиля: ресурс → здания (без воды; здания с $WASTE_PRODUCTION_DISABLE не учитываются). */
  unprofiled: Record<string, string[]>;
  /** Здания расчёта по вычисленной форме (для отчёта сборки). */
  forms: Record<WasteForm, string[]>;
  warnings: string[];
}

/**
 * Модель для data.json по конфигу и зданиям расчёта. Форма не задаётся списком — вычисляется (core/waste.ts);
 * здания по формам — для отчёта. Здания из списков конфига, которых нет в data.json, — предупреждение сборки.
 */
export function buildWasteModel(cfg: WasteModelConfig, buildings: readonly Building[], file = "waste-model.json"): WasteModelBuild {
  const warnings: string[] = [];
  const byId = new Map(buildings.map((b) => [b.id, b]));
  const kinds = new Set<string>(WASTE_KINDS);
  const checkProfile = (where: string, p: WasteProfile) => {
    let sum = 0;
    for (const [k, v] of Object.entries(p)) {
      if (!kinds.has(k)) warnings.push(`${file}: ${where} — неизвестный вид ${k}`);
      sum += v ?? 0;
    }
    if (Math.abs(sum - 1) > 1e-9) warnings.push(`${file}: ${where} — сумма долей ${sum}, а не 1`);
  };
  for (const [r, p] of Object.entries(cfg.profiles)) checkProfile(`профиль ${r}`, p);
  for (const [t, p] of Object.entries(cfg.mines)) checkProfile(`шахта ${t}`, p);
  for (const r of cfg.derivedProfiles) if (!cfg.profiles[r]) warnings.push(`${file}: derivedProfiles — профиля ${r} нет`);

  // Мусор работников по видам (кг/чел/сут): сумма видов = константе класса.
  const kindSum = (p: WasteProfile) => Object.values(p).reduce((s, v) => s + (v ?? 0), 0);
  for (const [cls, kg] of [["factory", cfg.workerKg], ["mining", cfg.workerKgMining], ["well", cfg.workerKgWell]] as const) {
    const sum = kindSum(cfg.workerKinds[cls]);
    if (Math.abs(sum - kg) > 1e-9) warnings.push(`${file}: workerKinds.${cls} — сумма ${sum}, а не ${kg}`);
  }

  if (!(cfg.thresholdA > 0)) warnings.push(`${file}: thresholdA — ${cfg.thresholdA}, а нужно > 0`);
  for (const id of cfg.noProduction) {
    const b = byId.get(id);
    if (!b) warnings.push(`${file}: noProduction — здания ${id} нет в data.json`);
    else if (b.wasteProductionDisabled) warnings.push(`${file}: noProduction — у ${id} уже есть $WASTE_PRODUCTION_DISABLE, запись лишняя`);
  }
  const mineTypes = new Set(buildings.filter((b) => b.kind === "mine").map((b) => b.typeToken));
  for (const t of Object.keys(cfg.mines)) if (!mineTypes.has(t)) warnings.push(`${file}: mines — шахт ${t} нет в data.json`);
  for (const t of cfg.wellMineTypes) if (!mineTypes.has(t)) warnings.push(`${file}: wellMineTypes — шахт ${t} нет в data.json`);

  const unprofiled: Record<string, string[]> = {};
  for (const b of buildings) {
    if (b.wasteProductionDisabled || b.kind !== "factory") continue;
    for (const f of b.consumption) {
      if (f.resource === TECH_WATER || cfg.profiles[f.resource]) continue;
      (unprofiled[f.resource] ??= []).push(b.id);
    }
  }

  const model: WasteModel = {
    rateA: cfg.rateA,
    rateB: cfg.rateB,
    rateMine: cfg.rateMine,
    thresholdA: cfg.thresholdA,
    workerKg: cfg.workerKg,
    workerKgMining: cfg.workerKgMining,
    workerKgWell: cfg.workerKgWell,
    workerKinds: { factory: orderProfile(cfg.workerKinds.factory), mining: orderProfile(cfg.workerKinds.mining), well: orderProfile(cfg.workerKinds.well) },
    wellMineTypes: [...cfg.wellMineTypes],
    hazardShare: cfg.hazardShare,
    weights: { ...cfg.weights },
    profiles: Object.fromEntries(Object.entries(cfg.profiles).map(([r, p]) => [r, orderProfile(p)])),
    noProduction: [...cfg.noProduction],
    livestockStorage: { ...cfg.livestockStorage },
    mines: Object.fromEntries(Object.entries(cfg.mines).map(([t, p]) => [t, orderProfile(p)])),
  };
  const forms: Record<WasteForm, string[]> = { A: [], B: [], mine: [], mineRule: [], none: [] };
  // Производственные линии: формы A/B и правило шахты к ним не применяются (SPEC, «Мусор» → «Производственные линии»).
  for (const b of buildings) if (b.kind !== "productionLine") forms[wasteForm(b, model)].push(b.id);
  return { model, unprofiled, forms, warnings };
}

function orderProfile(p: WasteProfile): WasteProfile {
  const out: WasteProfile = {};
  for (const k of WASTE_KINDS) if (p[k] !== undefined) out[k as WasteKind] = p[k];
  return out;
}
