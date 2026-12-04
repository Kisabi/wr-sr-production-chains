import type { Building, GameData } from "../core";
import { dicts, fill, type Dict, type Lang } from "../i18n";

/** DLC с меткой в интерфейсе. cwc — не DLC, а здания с бесплатными обновлениями: метки нет. */
export type Dlc = "dlc3";

/** Метка DLC: dlc3 — «Early Start». */
export function dlcName(t: Pick<Dict, "dlcEarlyStart">, _dlc: Dlc): string {
  return t.dlcEarlyStart;
}

const other = (lang: Lang): Lang => (lang === "ru" ? "en" : "ru");
const nonEmpty = (s: string | undefined): string | undefined => (s && s.trim() ? s : undefined);

/** SPEC, «Локализация»: язык интерфейса → другой язык → nameRaw → id. */
export function pickName(entity: { names: { en?: string; ru?: string }; nameRaw?: string } | undefined, id: string, lang: Lang): string {
  if (!entity) return id;
  return nonEmpty(entity.names[lang]) ?? nonEmpty(entity.names[other(lang)]) ?? nonEmpty(entity.nameRaw) ?? id;
}

export function buildingName(data: GameData, id: string, lang: Lang): string {
  return pickName(data.buildings[id], id, lang);
}

/** Единица «в день» для ресурса: м³/день у unit m3 (вода), иначе т/день. */
export function perDayUnit(data: GameData, resource: string, lang: Lang): string {
  return data.resources[resource]?.unit === "m3" ? dicts[lang].colPerDayM3 : dicts[lang].colPerDay;
}

/** Короткая единица количества: «т» / «м³» (t / m³) — для колонки «Выпуск». */
export function shortUnit(data: GameData, resource: string, lang: Lang): string {
  return data.resources[resource]?.unit === "m3" ? dicts[lang].unitM3 : dicts[lang].unitT;
}

export function resourceName(data: GameData, id: string, lang: Lang): string {
  return pickName(data.resources[id], id, lang);
}

export function vehicleName(data: GameData, id: string, lang: Lang): string {
  return pickName(data.vehicles?.[id], id, lang);
}

/** ru, если язык браузера начинается с ru, иначе en. */
export function defaultLang(navigatorLanguage: string | undefined): Lang {
  return (navigatorLanguage ?? "").toLowerCase().startsWith("ru") ? "ru" : "en";
}

// ---------------------------------------------------------------------------
// Названия зданий в интерфейсе (решения разведки 2, 2026-12-02)
// ---------------------------------------------------------------------------

/** Минимум полей здания, нужный для подписи; тестовые данные могут быть неполными. */
type LabelBuilding = Pick<Building, "id" | "names" | "nameRaw" | "workers" | "obsolete" | "hidden"> & { source?: Building["source"] };

/** obsolete и hidden (дубли из hidden-buildings.json) в выборе не показываются. */
export function isSelectable(b: { obsolete?: boolean; hidden?: boolean }): boolean {
  return !b.obsolete && !b.hidden;
}

export interface BuildingLabel {
  /** Название; при совпадении с другим зданием того же источника — « · N раб.». Для списков и настроек. */
  name: string;
  /** Название без различителя « · N раб.» — для таблицы, где рабочие есть в своей колонке. */
  short: string;
  /** Здание DLC Early Start (dlc3): рядом с названием показывается метка; у cwc метки нет. */
  dlc?: Dlc;
  /** Подсказка (title): id здания. В видимый текст id не попадает. */
  title: string;
}

/** Источник для поиска дублей: vanilla вместе с cwc, DLC отдельно, все моды Workshop вместе. */
function sourceKey(b: LabelBuilding): string {
  const s = b.source;
  if (!s) return "vanilla";
  if (s.kind === "dlc" && s.dlc === "cwc") return "vanilla";
  return s.kind === "dlc" ? `dlc:${s.dlc ?? ""}` : s.kind;
}

/**
 * Подписи всех зданий. Дубли ищутся по всем видимым зданиям (а не только по цепочке),
 * чтобы подпись здания не менялась от выбранного ресурса.
 */
export function buildingLabels(data: { buildings: Record<string, LabelBuilding> }, lang: Lang): Record<string, BuildingLabel> {
  const base = (b: LabelBuilding) => pickName(b, b.id, lang);
  const key = (b: LabelBuilding) => `${sourceKey(b)}\u0000${base(b)}`;
  const counts = new Map<string, number>();
  for (const b of Object.values(data.buildings)) {
    if (isSelectable(b)) counts.set(key(b), (counts.get(key(b)) ?? 0) + 1);
  }
  const out: Record<string, BuildingLabel> = {};
  for (const [id, b] of Object.entries(data.buildings)) {
    // Скрытое здание всё же может попасть в расчёт: тогда оно сравнивается с видимыми.
    const same = (counts.get(key(b)) ?? 0) + (isSelectable(b) ? 0 : 1);
    const name = same > 1 ? `${base(b)} · ${fill(dicts[lang].workersShort, { n: b.workers })}` : base(b);
    out[id] = { name, short: base(b), dlc: b.source?.kind === "dlc" && b.source.dlc !== "cwc" ? "dlc3" : undefined, title: id };
  }
  return out;
}

/** Подпись одним текстом — для мест, где метку нельзя показать отдельно (option, aria-label, CLI). */
export function labelText(l: Pick<BuildingLabel, "name" | "dlc">, lang: Lang): string {
  return l.dlc ? `${l.name} (${dlcName(dicts[lang], l.dlc)})` : l.name;
}
