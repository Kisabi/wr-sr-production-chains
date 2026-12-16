// Здания сводки «Что подключить» по ini (этап 2.4.0, шаг 6): электростанции, очистные стоков, водозаборные скважины.
// Чистая функция: без DOM и fs. Роль здания задаёт конфиг (scripts/config/utility-infra.json); числа — только из файлов игры.
// Формулы — замеры автора C4 (выработка = $PRODUCTION eletric × $WORKERS_NEEDED) и C5 (очистные: Fmax, Pmax, химикаты; скважины).
import { buildingDlc } from "./dlc";
import { outputWorkers } from "./staff";
import type { Building, UtilityBuilding, UtilityRole } from "./types";

const ROLES: readonly UtilityRole[] = ["power", "sewage", "wastePower"];
export const isUtilityRole = (v: unknown): v is UtilityRole => typeof v === "string" && (ROLES as readonly string[]).includes(v);

const ELECTRIC = "eletric";
const WATER = "water";
/** Очистные: $CONSUMPTION usagewater — предел нейтрализации загрязнения (Pmax), не поток. */
const POLLUTION_LIMIT = "usagewater";
const r6 = (v: number): number => Math.round(v * 1e6) / 1e6;

/** Множитель выработки и входов: штат ($WORKERS_NEEDED); у здания без работников — 1. */
const inK = (b: Building): number => {
  const w = outputWorkers(b);
  return w === 0 ? 1 : w;
};
const outK = inK;

/** Число из raw-токена $PRODUCTION <ресурс> N (eletric — не поток, лежит в raw). */
function rawProduction(b: Building, resource: string): number | undefined {
  for (const a of b.raw?.PRODUCTION ?? []) if (a[0] === resource && typeof a[1] === "number") return a[1];
  return undefined;
}

/**
 * Здание сводки из разобранного ini. Возвращает предупреждения (чего не хватает для роли).
 * power: выработка МВт·ч/сут = $PRODUCTION eletric × $WORKERS_NEEDED (инженеры не входят, C4); входы ($CONSUMPTION) — топливо.
 * sewage: Fmax = $PRODUCTION water × штат, Pmax = $CONSUMPTION usagewater × штат, химикаты — прочие входы × штат (C5).
 * wastePower: мусорная электростанция — как power, вход — мусор (60 т/сут), справочно (шаг 6б).
 */
export function buildUtilityInfra(b: Building, role: UtilityRole): { building: UtilityBuilding; warnings: string[] } {
  const warnings: string[] = [];
  const k = outK(b);
  const ki = inK(b);
  const dlc = buildingDlc(b);
  let outputPerDay = 0;
  if (role === "power" || role === "wastePower") {
    const e = rawProduction(b, ELECTRIC);
    if (e === undefined) warnings.push(`${b.id}: нет $PRODUCTION ${ELECTRIC}`);
    else outputPerDay = r6(e * k);
  } else {
    const w = b.production.find((f) => f.resource === WATER);
    if (!w) warnings.push(`${b.id}: нет $PRODUCTION ${WATER}`);
    else outputPerDay = r6(w.perWorkerDay * k);
  }
  const out: UtilityBuilding = {
    id: b.id,
    role,
    ...(dlc && { dlc }),
    names: { ...b.names },
    workers: b.workers,
    ...(b.professors ? { professors: b.professors } : {}),
    outputPerDay,
    processMW: b.electricity.processMW,
    living: b.electricity.workerFactors.living,
  };
  if (role === "sewage") {
    const p = b.consumption.find((f) => f.resource === POLLUTION_LIMIT);
    if (!p) warnings.push(`${b.id}: нет $CONSUMPTION ${POLLUTION_LIMIT}`);
    else out.maxPollutionPerDay = r6(p.perWorkerDay * ki);
    if (b.water?.outMaxQuality === undefined) warnings.push(`${b.id}: нет $OUTWATER_MAX_QUALITY`);
    else out.outQuality = b.water.outMaxQuality;
  }
  const consumables = b.consumption.filter((f) => f.resource !== POLLUTION_LIMIT || role !== "sewage").map((f) => ({ resource: f.resource, perDay: r6(f.perWorkerDay * ki) }));
  if (consumables.length > 0) out.consumables = consumables;
  if (outputPerDay <= 0 && warnings.length === 0) warnings.push(`${b.id}: выработка 0`);
  return { building: out, warnings };
}
