import type { GameData } from "../core";

export const SCHEMA_VERSION = 1;

export type LoadResult =
  | { ok: true; data: GameData }
  | { ok: false; error: "fetch"; detail: string }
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
  return { ok: true, data: json as GameData };
}
