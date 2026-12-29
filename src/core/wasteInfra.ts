// Здания пути переработки мусора по ini (этап 2.4.0, шаг 1). Чистая функция: без DOM и fs.
// Роль здания задаёт конфиг (scripts/config/waste-infra.json); числа — только из файлов игры.
import { buildingDlc } from "./dlc";
import type { Building, WasteInfraBuilding, WasteInfraRole } from "./types";

/** Числа не из ini (scripts/config/waste-infra.json): выветривание золы (замер C2). */
export interface WasteInfraExtra {
  /** Свалка: средняя потеря золы, т/сут. */
  ashLossPerDay?: number;
}

/** Ресурсы-входы переработки: смешанный контейнер (`waste_mixed`, `waste`) и опасный (`waste_toxic`). */
const INPUTS = new Set(["waste", "waste_mixed", "waste_toxic"]);
const ROLES: readonly WasteInfraRole[] = ["sorting", "partialSorting", "hazardousPlant", "incinerator", "dump"];
export const isWasteInfraRole = (v: unknown): v is WasteInfraRole => typeof v === "string" && (ROLES as readonly string[]).includes(v);

const WASTE_STORAGE = "RESOURCE_TRANSPORT_WASTE";

/** Пары «ресурс → число» из raw-токена (аргументы: ресурс, число, …). Нечисловые строки пропускаются. */
function pairs(b: Building, key: string, index = 1): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of b.raw?.[key] ?? []) {
    const value = a[index];
    if (typeof a[0] === "string" && typeof value === "number") out[a[0]] = value;
  }
  return out;
}

const hasFlag = (b: Building, key: string): boolean => (b.raw?.[key]?.length ?? 0) > 0;
const r6 = (v: number): number => Math.round(v * 1e6) / 1e6;

/**
 * Здание пути из разобранного ini. Возвращает предупреждения (чего не хватает для роли), поля без данных не пишет.
 * Пропускная = норма входа × $WORKERS_NEEDED; у `incinerator_heat` / `incinerator_powerplant` доли уничтожения — первое число
 * $WASTE_CONSUMPTION_RATIO, второе число задаёт калорийность.
 */
export function buildWasteInfra(b: Building, role: WasteInfraRole, extra: WasteInfraExtra = {}): { building: WasteInfraBuilding; warnings: string[] } {
  const warnings: string[] = [];
  const dlc = buildingDlc(b);
  const out: WasteInfraBuilding = { id: b.id, role, ...(dlc && { dlc }), names: { ...b.names }, workers: b.workers, processMW: b.electricity.processMW };
  if (extra.ashLossPerDay !== undefined) {
    if (role === "dump") out.ashLossPerDay = extra.ashLossPerDay;
    else warnings.push(`${b.id}: ashLossPerDay только у свалок`);
  }

  if (role === "dump") {
    const cap = b.storage?.find((s) => s.kind === WASTE_STORAGE && s.resource === undefined)?.capacity;
    if (cap === undefined) warnings.push(`${b.id}: нет $STORAGE ${WASTE_STORAGE}`);
    else out.capacity = cap;
  } else {
    const main = b.consumption.find((f) => INPUTS.has(f.resource));
    if (!main) warnings.push(`${b.id}: нет входа-отхода ($CONSUMPTION waste / waste_mixed / waste_toxic)`);
    else {
      out.input = main.resource;
      out.throughputPerDay = r6(main.perWorkerDay * b.workers);
    }
    const consumables = b.consumption.filter((f) => !INPUTS.has(f.resource)).map((f) => ({ resource: f.resource, perDay: r6(f.perWorkerDay * b.workers) }));
    if (consumables.length > 0) out.consumables = consumables;

    const extraction = pairs(b, "WASTE_EXTRACTION");
    if (Object.keys(extraction).length > 0) out.extraction = extraction;
    const destruction = { ...pairs(b, "WASTE_CONSUMPTION_RATIO"), ...pairs(b, "WASTE_CONSUMPTION") };
    if (Object.keys(destruction).length > 0) out.destruction = destruction;
    const calorificValue = pairs(b, "WASTE_CONSUMPTION_RATIO", 2);
    if (Object.keys(calorificValue).length > 0) out.calorificValue = calorificValue;
    if (hasFlag(b, "WASTE_PRODUCTION_ASH")) out.ash = true;

    if ((role === "sorting" || role === "partialSorting" || role === "hazardousPlant") && !out.extraction) warnings.push(`${b.id}: нет $WASTE_EXTRACTION`);
    if ((role === "incinerator" || role === "hazardousPlant") && !out.destruction) warnings.push(`${b.id}: нет $WASTE_CONSUMPTION`);
    if (role === "incinerator" && !out.ash) warnings.push(`${b.id}: нет $WASTE_PRODUCTION_ASH`);
  }
  if (hasFlag(b, "WASTE_DISABLE")) out.wasteDisabled = true;
  if (hasFlag(b, "WASTE_WORKERS_DISABLE")) out.workersWasteDisabled = true;
  return { building: out, warnings };
}
