import type { GameData } from "../core";
import type { Lang } from "../i18n";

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

export function resourceName(data: GameData, id: string, lang: Lang): string {
  return pickName(data.resources[id], id, lang);
}

/** ru, если язык браузера начинается с ru, иначе en. */
export function defaultLang(navigatorLanguage: string | undefined): Lang {
  return (navigatorLanguage ?? "").toLowerCase().startsWith("ru") ? "ru" : "en";
}
