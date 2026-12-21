import type { GameData } from "../core";

export const SCHEMA_VERSION = 1;
export const isRecord = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);

export type LoadResult =
  | { ok: true; data: GameData }
  | { ok: false; error: "fetch"; detail: string }
  | { ok: false; error: "structure" }
  | { ok: false; error: "schema"; got: string };

/** Загрузка data.json; не бросает исключений — ошибка возвращается значением. */
export async function loadData(url = import.meta.env.BASE_URL + "data/data.json"): Promise<LoadResult> {
  let json: unknown;
  try {
    const res = await fetch(url);
    if (!res.ok) return { ok: false, error: "fetch", detail: `HTTP ${res.status}` };
    json = await res.json();
  } catch (e) {
    return { ok: false, error: "fetch", detail: e instanceof Error ? e.message : String(e) };
  }
  return checkSchema(json);
}

export function checkSchema(json: unknown): LoadResult {
  const v = typeof json === "object" && json !== null ? (json as { schemaVersion?: unknown }).schemaVersion : undefined;
  if (v !== SCHEMA_VERSION) return { ok: false, error: "schema", got: String(v) };
  if (!isRecord(json) || !isRecord(json.resources) || !isRecord(json.buildings)
    || !Object.keys(json.resources).length || !Object.keys(json.buildings).length
    || !Object.values(json.resources).every(r => isRecord(r) && typeof r.id === "string" && isRecord(r.names))
    || !Object.values(json.buildings).every(b => isRecord(b) && typeof b.id === "string" && isRecord(b.names)
      && isRecord(b.source) && isRecord(b.electricity) && Array.isArray(b.production) && Array.isArray(b.consumption)
      && b.production.every(isRecord) && b.consumption.every(isRecord))) {
    return { ok: false, error: "structure" };
  }
  return { ok: true, data: json as unknown as GameData };
}
