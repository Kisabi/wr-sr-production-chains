// Тема: светлая, тёмная или системная. Цвета — в src/styles/theme.css.
export type Theme = "light" | "dark" | "system";

export const THEMES: readonly Theme[] = ["system", "light", "dark"];
export const isTheme = (v: unknown): v is Theme => v === "light" || v === "dark" || v === "system";

/** Следующая тема по кругу: системная → светлая → тёмная → системная. */
export const nextTheme = (t: Theme): Theme => THEMES[(THEMES.indexOf(t) + 1) % THEMES.length]!;

/** Светлая и тёмная — атрибут data-theme на <html>; системная — без атрибута (prefers-color-scheme). */
export function applyTheme(t: Theme, root: HTMLElement = document.documentElement): void {
  if (t === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", t);
}
