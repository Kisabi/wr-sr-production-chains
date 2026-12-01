import "./style.css";
import { calculateChain, producersOf, type ChainResult, type GameData } from "./core";
import { dicts, fill, isLang, type Lang } from "./i18n";
import { loadData, SCHEMA_VERSION, type LoadResult } from "./ui/data";
import { defaultLang, resourceName } from "./ui/names";
import { renderFooter, renderHow, renderMessage, renderResults } from "./ui/render";
import { toViewModel } from "./ui/viewModel";

const STEAM_URL = "https://store.steampowered.com/app/784150";
const STORAGE_KEY = "wrsr-chains:v1";
/** Ресурс по умолчанию, если в localStorage ничего нет: электродетали. */
const DEFAULT_RESOURCE = "ecomponents";

interface Saved {
  lang?: Lang;
  resource?: string;
  perDay?: string;
  year?: string;
  quality?: string;
}

function loadSaved(): Saved {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const s = raw ? (JSON.parse(raw) as unknown) : null;
    return typeof s === "object" && s !== null ? (s as Saved) : {};
  } catch {
    return {};
  }
}

function save(s: Saved): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // localStorage недоступен — работаем без запоминания
  }
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const ui = {
  title: $("title"),
  lang: $<HTMLButtonElement>("lang"),
  resource: $<HTMLSelectElement>("resource"),
  perDay: $<HTMLInputElement>("perDay"),
  year: $<HTMLInputElement>("year"),
  quality: $<HTMLInputElement>("quality"),
  status: $("status"),
  results: $("results"),
  how: $("how"),
  footer: $("footer"),
};

const saved = loadSaved();
let lang: Lang = isLang(saved.lang) ? saved.lang : defaultLang(navigator.language);
let data: GameData | null = null;
/** Последний верный результат: остаётся на экране при некорректном вводе. */
let lastResult: ChainResult | null = null;
let loadFailure: Exclude<LoadResult, { ok: true }> | null = null;

ui.perDay.value = saved.perDay ?? "10";
ui.year.value = saved.year ?? "1960";
ui.quality.value = saved.quality ?? "100";

function persist(): void {
  save({ lang, resource: ui.resource.value || saved.resource, perDay: ui.perDay.value, year: ui.year.value, quality: ui.quality.value });
}

/** Ресурсы, у которых есть производитель (без obsolete), по названию на текущем языке. */
function producibleResources(d: GameData): string[] {
  return Object.keys(d.resources)
    .filter((r) => producersOf(d, r).length > 0)
    .sort((a, b) => resourceName(d, a, lang).localeCompare(resourceName(d, b, lang), lang));
}

function fillResourceSelect(): void {
  if (!data) return;
  const current = ui.resource.value || saved.resource || DEFAULT_RESOURCE;
  const ids = producibleResources(data);
  ui.resource.replaceChildren(
    ...ids.map((id) => {
      const o = document.createElement("option");
      o.value = id;
      o.textContent = resourceName(data!, id, lang);
      return o;
    }),
  );
  if (current && ids.includes(current)) ui.resource.value = current;
}

/** Число из поля или null, если ввод некорректен; поле подсвечивается. */
function readField(input: HTMLInputElement, ok: (v: number) => boolean): number | null {
  const v = input.value.trim() === "" ? NaN : Number(input.value);
  const valid = Number.isFinite(v) && ok(v);
  input.classList.toggle("invalid", !valid);
  input.setAttribute("aria-invalid", String(!valid));
  return valid ? v : null;
}

function recalc(): void {
  if (!data) return;
  const perDay = readField(ui.perDay, (v) => v > 0);
  const year = readField(ui.year, Number.isInteger);
  const quality = readField(ui.quality, (v) => v >= 0 && v <= 100);
  const resource = ui.resource.value;
  if (perDay !== null && year !== null && quality !== null && resource) {
    lastResult = calculateChain(data, { resource, perDay, year, quality: quality / 100, recipe: {}, imports: [] });
  }
  renderOutput();
}

function renderOutput(): void {
  const t = dicts[lang];
  if (loadFailure) {
    const f = loadFailure;
    const text = f.error === "fetch" ? fill(t.loadFailed, { detail: f.detail }) : fill(t.badSchema, { got: f.got, expected: SCHEMA_VERSION });
    return renderMessage(ui.results, text, true);
  }
  if (!data) return renderMessage(ui.results, t.loading);
  ui.status.textContent = fill(t.status, { build: data.gameBuild || "?", date: data.generatedAt });
  if (lastResult) renderResults(ui.results, toViewModel(lastResult, data, lang), t);
}

function renderStatic(): void {
  const t = dicts[lang];
  document.documentElement.lang = lang;
  document.title = t.title;
  ui.title.textContent = t.title;
  ui.lang.textContent = t.langButton;
  ui.lang.setAttribute("aria-label", t.langLabel);
  $("l-resource").textContent = t.inputResource;
  $("l-perDay").textContent = t.inputPerDay;
  $("l-year").textContent = t.inputYear;
  $("l-quality").textContent = t.inputQuality;
  $("l-qualityHint").textContent = t.inputQualityHint;
  renderHow(ui.how, t);
  renderFooter(ui.footer, t, STEAM_URL);
}

function renderAll(): void {
  renderStatic();
  fillResourceSelect();
  renderOutput();
}

ui.lang.addEventListener("click", () => {
  lang = lang === "ru" ? "en" : "ru";
  persist();
  renderAll();
});

for (const input of [ui.resource, ui.perDay, ui.year, ui.quality]) {
  input.addEventListener("input", () => {
    recalc();
    persist();
  });
}
document.getElementById("controls")!.addEventListener("submit", (e) => e.preventDefault());

renderAll();

void loadData().then((r) => {
  if (r.ok) {
    data = r.data;
    fillResourceSelect();
    recalc();
  } else {
    loadFailure = r;
    renderOutput();
  }
});
