import { fill, type Dict } from "../../i18n";
import { nextTheme, type Theme } from "../theme";
import { MoonIcon, SunIcon, SystemIcon } from "./Icon";

export type Section = "calc" | "settings" | "help";

interface Props {
  t: Dict;
  section: Section;
  theme: Theme;
  onToggleLang: () => void;
  onTheme: (t: Theme) => void;
}

const THEME_ICON = { light: SunIcon, dark: MoonIcon, system: SystemIcon } as const;
const THEME_NAME = { light: "themeLight", dark: "themeDark", system: "themeSystem" } as const;

export function Header({ t, section, theme, onToggleLang, onTheme }: Props) {
  const ThemeIcon = THEME_ICON[theme];
  const themeLabel = fill(t.themeLabel, { theme: t[THEME_NAME[theme]] });
  return (
    <header class="app-header">
      <h1>
        <span class="full">{t.title}</span>
        <span class="short">{t.titleShort}</span>
      </h1>
      {/* Разделы — ссылки на #calc / #settings / #help: работают «назад» браузера и открытие в новой вкладке. */}
      <nav class="sections" aria-label={t.navLabel}>
        <a href="#calc" aria-current={section === "calc" ? "page" : undefined}>{t.navCalc}</a>
        <a href="#settings" aria-current={section === "settings" ? "page" : undefined}>{t.navSettings}</a>
        <a href="#help" aria-current={section === "help" ? "page" : undefined}>{t.howTitle}</a>
      </nav>
      <button type="button" class="header-btn" onClick={onToggleLang} aria-label={`${t.langLabel}: ${t.langButton}`} title={t.langLabel}>
        {t.langButton}
      </button>
      <button type="button" class="header-btn" onClick={() => onTheme(nextTheme(theme))} aria-label={themeLabel} title={themeLabel}>
        <ThemeIcon />
      </button>
    </header>
  );
}
