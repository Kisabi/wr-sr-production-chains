// Правила груза для vehicles.json: scripts/config/cargo-types.json (тип груза → ресурсы + плотность + источник) → правила по токену
// $RESOURCE_TRANSPORT_TYPE. Чистые функции, без fs. Сверка с SPECIAL-токенами складов игры — scripts/lib/specialTokens.ts.
import type { CargoRules } from "../../src/core/cargo";

/** Источник плотности / принадлежности ресурса типу: file | measure | table | unconfirmed, несколько через «+» («file+measure»). */
export const CARGO_SOURCES = ["file", "measure", "table", "unconfirmed"] as const;
export type CargoSource = (typeof CARGO_SOURCES)[number];

export interface CargoTypeConfig {
  /** Номер строки .btf с названием типа. */
  btf: number;
  /** Строку «Тип груза» в карточке не показывать (WASTE: в игре «нет груза»). */
  hideName?: true;
  resources: Record<string, { d: number; src: string }>;
}

export interface CargoConfig {
  source: string;
  types: Record<string, CargoTypeConfig>;
}

/** Показывается ли пара в карточке: всё, кроме unconfirmed (источник из одного unconfirmed). */
export function isShown(src: string): boolean {
  return src.split("+").some((s) => s !== "unconfirmed");
}

export interface CargoBuild {
  rules: CargoRules;
  /** Пары «тип + ресурс» с src, не входящим в CARGO_SOURCES (ошибка конфига). */
  badSources: string[];
  /** Ресурсы конфига, которых нет среди известных id (опечатка). */
  unknownResources: string[];
  /** Пары, оставленные в конфиге, но скрытые из карточки (src unconfirmed). */
  unconfirmed: string[];
  /** Ресурсы игры (из known), которых нет ни в одном типе: в карточке не показываются. */
  outsideConfig: string[];
}

/** Раскладка конфига: ключи отсортированы — файл воспроизводим. known — id ресурсов игры (data.json) для сверки. */
export function buildCargoRules(cfg: CargoConfig, known?: readonly string[]): CargoBuild {
  const rules: CargoRules = {};
  const badSources: string[] = [];
  const unconfirmed: string[] = [];
  const used = new Set<string>();
  for (const [type, t] of Object.entries(cfg.types)) {
    for (const [id, r] of Object.entries(t.resources)) {
      used.add(id);
      if (r.src.split("+").some((s) => !(CARGO_SOURCES as readonly string[]).includes(s))) badSources.push(`${type}/${id}: ${r.src}`);
      if (!isShown(r.src)) {
        unconfirmed.push(`${type}/${id}`);
        continue;
      }
      (rules[type] ??= {})[id] = r.d;
    }
  }
  const sorted: CargoRules = {};
  for (const type of Object.keys(rules).sort()) {
    sorted[type] = Object.fromEntries(Object.entries(rules[type]!).sort(([a], [b]) => (a < b ? -1 : 1)));
  }
  const ids = new Set(known ?? []);
  return {
    rules: sorted,
    badSources: badSources.sort(),
    unknownResources: known ? [...used].filter((id) => !ids.has(id)).sort() : [],
    unconfirmed: unconfirmed.sort(),
    outsideConfig: known ? known.filter((id) => !used.has(id)).sort() : [],
  };
}

/** Названия типов груза для карточки: токен → номер строки .btf (только типы, у которых название показывается). */
export function cargoTypeNameIds(cfg: CargoConfig): Record<string, { btf: number; hideName?: true }> {
  return Object.fromEntries(Object.keys(cfg.types).sort().map((k) => [k, { btf: cfg.types[k]!.btf, ...(cfg.types[k]!.hideName ? { hideName: true as const } : {}) }]));
}
