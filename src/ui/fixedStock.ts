import type { ChainResult, GameData } from "../core";
import type { Settings } from "./settings";
import type { Dict } from "../i18n";

export interface FixedStock {
  amounts: Record<string, number>;
  catalog: string;
  dlcs: string;
  settings: string;
}

// Контрольная сумма для предупреждений. Исходные параметры не передаются.
function stamp(value: unknown): string {
  const text = JSON.stringify(value, (_, v) => v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16).padStart(8, "0");
}

const catalogs = new WeakMap<object, string>();
function catalogStamp(data: object) {
  let key = catalogs.get(data);
  if (!key) {
    key = stamp(data);
    catalogs.set(data, key);
  }
  return key;
}

export function stockConditions(data: GameData, s: Settings, vehicles?: object) {
  const { machines, recipe, water, producerMode, modsInAuto, horseInAuto } = s;
  return {
    catalog: stamp([catalogStamp(data), vehicles && catalogStamp(vehicles)]),
    dlcs: stamp([...s.dlcs].sort()),
    settings: stamp({ machines, recipe, water, producerMode, modsInAuto, horseInAuto }),
  };
}

export const effectiveStock = (fixed: FixedStock | undefined, local: Readonly<Record<string, number>>) =>
  fixed?.amounts ?? local;

export function freezeStock(result: ChainResult, stats: Readonly<Record<string, number>>, conditions: Omit<FixedStock, "amounts">): FixedStock {
  const amounts = Object.fromEntries(Object.entries(stats).filter(([id, n]) => n > 0 && (result.nodes[id]?.demand ?? 0) > 0));
  return { amounts, ...conditions };
}

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const validStamp = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f]{8}$/.test(x);
export function readFixedStock(v: unknown): FixedStock | undefined {
  if (!object(v) || !object(v.amounts) || !validStamp(v.catalog) || !validStamp(v.settings) || !validStamp(v.dlcs)) return;
  const amounts: Record<string, number> = {};
  for (const [id, n] of Object.entries(v.amounts)) {
    if (!id || id in Object.prototype || typeof n !== "number" || !Number.isFinite(n) || n <= 0) return;
    amounts[id] = n;
  }
  return { amounts, catalog: v.catalog, dlcs: v.dlcs, settings: v.settings };
}

export function stockWarnings(t: Dict, stock: FixedStock, current: Omit<FixedStock, "amounts">) {
  return [
    stock.catalog !== current.catalog && t.stockCatalog,
    stock.dlcs !== current.dlcs && t.stockDlc,
    stock.settings !== current.settings && t.stockSettings,
  ].filter(Boolean).join(" ");
}
