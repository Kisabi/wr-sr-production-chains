import type { Token } from "./parseIni";
import type { Vehicle } from "./types";

export type VehicleSource = Vehicle["source"];

/** $AVAILABLE to ≥ этого года — машина выпускается «всегда»: to не пишем. */
const AVAILABLE_FOREVER = 3000;

/** id машины по пути к script.ini: vanilla:<папка> / dlc3:<папка> / workshop:<ITEM_ID>/<папка>. */
export function vehicleId(source: VehicleSource): string {
  const parts = source.path.split(/[\\/]/).filter(Boolean);
  const folder = parts[parts.length - 2] ?? "";
  if (source.kind === "workshop") return `workshop:${source.workshopId}/${(source.folder || folder).toLowerCase()}`;
  return `${source.kind === "dlc" ? (source.dlc ?? "dlc") : "vanilla"}:${folder}`;
}

/**
 * Машина из токенов script.ini. Берутся только $NAME, $NAME_STR, $SKILL_GRAVELMINING, $AVAILABLE, $COUNTRY;
 * всё остальное не трогается. names и country заполняет сборка по nameId и countryId (строки .btf).
 * Возвращает null, если навыка добычи нет (закомментированные «-» строки парсер уже отбросил).
 */
export function buildVehicle(tokens: Token[], source: VehicleSource): (Vehicle & { nameId?: number; countryId?: number }) | null {
  const first = (key: string) => tokens.find((t) => t.key === key);
  const skill = first("SKILL_GRAVELMINING")?.args[0];
  if (typeof skill !== "number" || !(skill > 0)) return null;

  const nameStr = String(first("NAME_STR")?.args[0] ?? "").trim();
  const v: Vehicle & { nameId?: number; countryId?: number } = {
    id: vehicleId(source),
    source,
    ...(nameStr && { nameRaw: nameStr }),
    names: {},
    skills: { gravelMining: skill },
  };
  const nameId = first("NAME")?.args[0];
  if (typeof nameId === "number") v.nameId = nameId;
  const countryId = first("COUNTRY")?.args[0];
  if (typeof countryId === "number") v.countryId = countryId;
  const [from, to] = first("AVAILABLE")?.args ?? [];
  if (typeof from === "number") {
    v.available = typeof to === "number" && to < AVAILABLE_FOREVER ? { from, to } : { from };
  }
  return v;
}
