import { en } from "./en";
import { ru } from "./ru";

export type Lang = "ru" | "en";
export type Dict = typeof ru;
export type DictKey = keyof Dict;

export const LANGS: readonly Lang[] = ["ru", "en"];
export const dicts: Record<Lang, Dict> = { ru, en };

/** Подстановка {name} → vars.name; неизвестный плейсхолдер остаётся как есть. */
export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function isLang(v: unknown): v is Lang {
  return v === "ru" || v === "en";
}
