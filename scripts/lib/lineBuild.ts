// Сборка линий и модели мусора линий для vehicles.json (SPEC, «Линии и группы техники»). Чистые функции: без fs.
import type { Token } from "../../src/core/parseIni";
import type { Building, WasteKind, WasteProfile } from "../../src/core/types";
import { LINE_KINDS, lineResourceId, type LineKind, type LineKindInfo, type LineRecord, type LineWasteModel } from "../../src/core/vehicleLine";
import type { VehicleSrc } from "../../src/core/vehicleBuild";

export interface LineConfig {
  subtypes: Record<string, LineKind>;
  windowChecked: string[];
  kinds: Record<LineKind, { groups: string[]; outOfScope: string[]; windowTypes?: string }>;
}

/** Блок `lines` и общие поля из waste-model.json, нужные линиям. */
export interface LineWasteConfig {
  workerKg: number;
  workerKinds: { factory: WasteProfile };
  lines: { rate: number; profiles: Record<LineKind, WasteProfile> };
}

export interface LineIniFile {
  src: VehicleSrc;
  folder: string;
  path: string;
  tokens: readonly Token[];
}

export interface LineBuild {
  lines: LineRecord[];
  lineKinds: Record<LineKind, LineKindInfo>;
  lineWaste: LineWasteModel;
  report: {
    /** Здания-линии вне охвата: id, подтип. */
    skipped: { id: string; subtype: string }[];
    obsolete: string[];
    /** Предупреждения конфига (ошибки долей, группы без вида линии). */
    warnings: string[];
  };
}

const first = (tokens: readonly Token[], key: string) => tokens.find((t) => t.key === key);
const num = (tokens: readonly Token[], key: string) => {
  const a = first(tokens, key)?.args[0];
  return typeof a === "number" ? a : 0;
};

const SUBTYPE_PREFIX = "SUBTYPE_";

/** Подтип линии без префикса `$SUBTYPE_`; нет — undefined. */
function subtypeOf(tokens: readonly Token[]): string | undefined {
  const t = tokens.find((x) => x.key.startsWith(SUBTYPE_PREFIX));
  return t ? t.key.slice(SUBTYPE_PREFIX.length).toUpperCase() : undefined;
}

/** Классификация здания-линии: вид линии (null — подтип вне охвата) и $OBSOLETE. */
export interface LineClass {
  kind: LineKind | null;
  /** Подтип без `$SUBTYPE_` ("" — нет). */
  subtype: string;
  obsolete: boolean;
}

/**
 * Здание $TYPE_PRODUCTION_LINE → вид линии по `subtypes` (vehicle-lines.json); не линия — null.
 * Одна функция для build-vehicles (vehicles.json → lines) и build-data (data.json, kind productionLine).
 * Ракетные цеха dlc5 (ROCKET_*) и гужевые мастерские (HORSE_*) — подтип вне охвата (kind null).
 */
export function classifyLine(tokens: readonly Token[], cfg: Pick<LineConfig, "subtypes">): LineClass | null {
  if (!tokens.some((t) => t.key === "TYPE_PRODUCTION_LINE")) return null;
  const subtype = subtypeOf(tokens) ?? "";
  return { kind: cfg.subtypes[subtype] ?? null, subtype, obsolete: tokens.some((t) => t.key === "OBSOLETE") };
}

/**
 * Здание data.json из линии в охвате (SPEC, «Цель-техника в цепочке»): kind productionLine, line.kind,
 * production — трудодни `line:<вид>` по 1 на работника в сутки, consumption пустой.
 * Нормы `$CONSUMPTION … 1.0` ini — не расход (recon-lines, п. 3): уходят в raw.CONSUMPTION.
 * vehicleFlows ($PRODUCTION vehicles — выпуск техники, а не контейнеры заводов) не переносится: норма остаётся в raw.PRODUCTION.
 * Электричество, вода, имена, иконка, obsolete — как у buildBuilding, без изменений.
 */
export function toLineBuilding(b: Building, kind: LineKind): Building {
  const norms = b.consumption.map((f): (string | number)[] => [f.resource, f.perWorkerDay]);
  const raw = { ...b.raw, ...(norms.length > 0 && { CONSUMPTION: [...norms, ...(b.raw?.CONSUMPTION ?? [])] }) };
  // Порядок ключей — как у buildBuilding (SPEC), line сразу после kind.
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(b)) {
    if (k === "kind") Object.assign(out, { kind: "productionLine", line: { kind } });
    else if (k === "production") out.production = [{ resource: lineResourceId(kind), perWorkerDay: 1 }];
    else if (k === "consumption") out.consumption = [];
    else if (k !== "raw" && k !== "vehicleFlows") out[k] = v;
  }
  if (Object.keys(raw).length > 0) out.raw = raw;
  return out as unknown as Building;
}

/**
 * Линии из ini зданий (`$TYPE_PRODUCTION_LINE`), виды линий и модель мусора.
 * `groups` — ключи costModel.groups: группа без вида линии и вид с неизвестной группой — предупреждение.
 * Проверяются суммы долей профилей линий (1) и мусора работников (= workerKg).
 */
export function buildLines(files: readonly LineIniFile[], cfg: LineConfig, waste: LineWasteConfig, groups: readonly string[]): LineBuild {
  const warnings: string[] = [];
  const lines: LineRecord[] = [];
  const skipped: LineBuild["report"]["skipped"] = [];
  const obsolete: string[] = [];
  for (const f of files) {
    const c = classifyLine(f.tokens, cfg);
    if (!c) continue;
    const id = `${f.src}:${f.folder.toLowerCase()}`;
    if (c.obsolete) {
      obsolete.push(id);
      continue;
    }
    const kind = c.kind;
    if (!kind) {
      skipped.push({ id, subtype: c.subtype });
      continue;
    }
    lines.push({
      id,
      kind,
      workers: num(f.tokens, "WORKERS_NEEDED"),
      engineers: num(f.tokens, "PROFESORS_NEEDED"),
      groupsStatus: cfg.windowChecked.includes(f.src) ? "window" : "analogy",
    });
  }
  lines.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  skipped.sort((a, b) => (a.id < b.id ? -1 : 1));
  obsolete.sort();

  const subtypeOfKind = new Map(Object.entries(cfg.subtypes).map(([s, k]) => [k, s] as const));
  const lineKinds = {} as Record<LineKind, LineKindInfo>;
  const seen = new Map<string, LineKind>();
  for (const k of LINE_KINDS) {
    const c = cfg.kinds[k];
    lineKinds[k] = { subtype: subtypeOfKind.get(k) ?? "", groups: [...c.groups], outOfScope: [...c.outOfScope] };
    for (const g of c.groups) {
      if (!groups.includes(g)) warnings.push(`vehicle-lines.json: ${k} — группы ${g} нет в costModel`);
      const other = seen.get(g);
      if (other) warnings.push(`vehicle-lines.json: группа ${g} у двух видов линий (${other}, ${k})`);
      seen.set(g, k);
    }
    for (const g of c.outOfScope) if (!c.groups.includes(g)) warnings.push(`vehicle-lines.json: ${k} — outOfScope ${g} вне groups`);
  }
  for (const g of groups) if (!seen.has(g)) warnings.push(`vehicle-lines.json: у группы ${g} нет вида линии`);

  const kinds: readonly WasteKind[] = ["construction", "metal", "aluminium", "plastic", "bio", "fertiliser", "burnable", "hazardous", "other", "ash"];
  const sum = (p: WasteProfile) => Object.values(p).reduce((s, v) => s + (v ?? 0), 0);
  for (const k of LINE_KINDS) {
    const p = waste.lines.profiles[k];
    if (!p) {
      warnings.push(`waste-model.json: lines.profiles.${k} нет`);
      continue;
    }
    for (const key of Object.keys(p)) if (!kinds.includes(key as WasteKind)) warnings.push(`waste-model.json: lines.profiles.${k} — неизвестный вид ${key}`);
    if (Math.abs(sum(p) - 1) > 1e-9) warnings.push(`waste-model.json: lines.profiles.${k} — сумма долей ${sum(p)}, а не 1`);
  }
  const wk = waste.workerKinds.factory;
  if (Math.abs(sum(wk) - waste.workerKg) > 1e-9) warnings.push(`waste-model.json: workerKinds.factory — сумма ${sum(wk)}, а не workerKg ${waste.workerKg}`);

  const lineWaste: LineWasteModel = { rate: waste.lines.rate, workerKg: waste.workerKg, workerKinds: { ...wk }, profiles: waste.lines.profiles };
  return { lines, lineKinds, lineWaste, report: { skipped, obsolete, warnings } };
}
