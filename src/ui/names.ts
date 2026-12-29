import { professorsOf, staff, type Building, type GameData } from "../core";
import { formatQuantity, smallMass } from "./format";
import { dicts, fill, type Dict, type Lang } from "../i18n";

/**
 * Метка источника здания рядом с названием: dlc3 — DLC Early Start, dlc5 — Space Program, mod — мод Workshop (метка «мод», как метка DLC).
 * cwc — не DLC, а здания с бесплатными обновлениями: метки нет.
 */
export type Dlc = "dlc3" | "dlc5" | "mod";

/** Текст метки: dlc3 — «Early Start», dlc5 — «Space Program», mod — «мод». */
export function dlcName(t: Pick<Dict, "dlcEarlyStart" | "dlcSpaceProgram" | "modBadge">, dlc: Dlc): string {
  return dlc === "mod" ? t.modBadge : dlc === "dlc5" ? t.dlcSpaceProgram : t.dlcEarlyStart;
}

/** Тексты меток здания по порядку: источник (DLC / мод), затем «Гужевой транспорт». */
export function badgeTexts(t: Pick<Dict, "dlcEarlyStart" | "dlcSpaceProgram" | "modBadge" | "horseBadge">, b: { dlc?: Dlc; horse?: boolean }): string[] {
  return [...(b.dlc ? [dlcName(t, b.dlc)] : []), ...(b.horse ? [t.horseBadge] : [])];
}

/** Метка источника здания (см. Dlc). */
export function labelOf(source: Building["source"] | undefined): Dlc | undefined {
  if (!source) return undefined;
  if (source.kind === "workshop") return "mod";
  if (source.kind !== "dlc") return undefined;
  return source.dlc === "dlc5" ? "dlc5" : source.dlc === "cwc" ? undefined : "dlc3";
}

const other = (lang: Lang): Lang => (lang === "ru" ? "en" : "ru");
const nonEmpty = (s: string | undefined): string | undefined => (s && s.trim() ? s : undefined);

/** Поисковый ключ имени или ID. Переносы строк разделяют независимые имена. */
export const searchKey = (s: string): string => s.toLowerCase().replace(/ё/g, "е").replace(/[^\S\r\n]|[\p{Pd}−]/gu, "");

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
  const u = data.resources[resource]?.unit;
  if (u === "MWh") return dicts[lang].summaryPowerMWhUnit;
  return u === "m3" ? dicts[lang].colPerDayM3 : u === "workday" ? dicts[lang].colPerDayWorkdays : dicts[lang].colPerDay;
}

/** Суточный поток вне таблицы. Для малой массы выбираем единицу до округления. */
export function dailyFlow(data: GameData, resource: string, value: number, lang: Lang, digits = 2): string {
  const mass = data.resources[resource]?.unit === "t" ? smallMass(value, lang, true) : undefined;
  return mass ?? `${formatQuantity(value, digits, lang)} ${perDayUnit(data, resource, lang)}`;
}

/** Короткая единица количества: «т» / «м³» (t / m³) — для колонки «Выпуск». */
export function shortUnit(data: GameData, resource: string, lang: Lang): string {
  const u = data.resources[resource]?.unit;
  return u === "m3" ? dicts[lang].unitM3 : u === "workday" ? dicts[lang].unitWorkdays : dicts[lang].unitT;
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
type LabelBuilding = Pick<Building, "id" | "names" | "nameRaw" | "workers" | "obsolete" | "hidden"> & Partial<Pick<Building, "horse">> & Partial<Pick<Building, "professors">> & { source?: Building["source"] };

/** obsolete и hidden (дубли из hidden-buildings.json) в выборе не показываются. */
export function isSelectable(b: { obsolete?: boolean; hidden?: boolean }): boolean {
  return !b.obsolete && !b.hidden;
}

export interface BuildingLabel {
  /** Название; при совпадении с другим зданием того же источника — « · N раб.». Для списков и настроек. */
  name: string;
  /** Название без различителя « · N раб.» — для таблицы, где рабочие есть в своей колонке. */
  short: string;
  /** Метка рядом с названием: DLC Early Start (dlc3) или «мод» (Workshop); у cwc метки нет. */
  dlc?: Dlc;
  /** Гужевое здание: метка «Гужевой транспорт» рядом с меткой DLC. */
  horse?: true;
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
    const prof = professorsOf(b);
    const name = same > 1 ? `${base(b)} · ${prof > 0 ? fill(dicts[lang].workersShortProfessors, { n: staff(b), p: prof }) : fill(dicts[lang].workersShort, { n: staff(b) })}` : base(b);
    out[id] = { name, short: base(b), dlc: labelOf(b.source), ...(b.horse ? { horse: true as const } : {}), title: id };
  }
  return out;
}

/** Подпись одним текстом — для мест, где метку нельзя показать отдельно (option, aria-label, CLI). */
export function labelText(l: Pick<BuildingLabel, "name" | "dlc"> & { horse?: boolean }, lang: Lang): string {
  const tags = badgeTexts(dicts[lang], l);
  return tags.length > 0 ? `${l.name} (${tags.join(", ")})` : l.name;
}
