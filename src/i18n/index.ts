import { en } from "./en";
import { ru } from "./ru";

export type Lang = "ru" | "en";
export type Dict = typeof ru;

export const dicts: Record<Lang, Dict> = { ru, en };
