// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../../src/ui/components/App";
import { ModStore } from "../../src/ui/mods/store";
import { loadSaved } from "../../src/ui/storage";
import { STATS_KEY, loadStatsState } from "../../src/ui/stats/store";
import { defaultTarget, loadChain, serializeChain, TARGETS_KEY } from "../../src/ui/targets";
import { emptyChainState, makeSnapshot, readSavedChains, SAVED_CHAINS_KEY, writeSavedChains } from "../../src/ui/savedChains";
import { dicts } from "../../src/i18n";

const host = document.createElement("div");
const choice = () => host.querySelector(".stats-year");
const button = (text: string) => [...document.querySelectorAll("button")].find(b => b.textContent === text)!;
const click = (el: HTMLElement) => act(async () => { el.click(); });
const navigate = (hash: string) => act(async () => {
  location.hash = hash;
  window.dispatchEvent(new Event("hashchange"));
});
const modes = { steel: { mode: "build" } } as const;

async function mount(lang: "ru" | "en" = "ru", year = "1960") {
  location.hash = "#settings-stats";
  await act(async () => { render(<App saved={{ lang, year, tab: "resources" }} />, host); });
  await vi.waitFor(() => expect(host.querySelector("#settings-stats")).toBeTruthy());
}

async function upload(id: string) {
  const bytes = id === "bad" ? "bad file" : new Uint8Array(readFileSync("test/fixtures/stats/" + id + ".ini"));
  const file = new File([bytes], id + ".ini");
  const input = host.querySelector<HTMLInputElement>("#settings-stats input[type=file]")!;
  Object.defineProperty(input, "files", { configurable: true, value: [file] });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await vi.waitFor(() => {
    if (id === "bad") expect(host.querySelector("#settings-stats [role=alert]")).toBeTruthy();
    else expect(loadStatsState().stats?.fileName).toBe(file.name);
  });
}

beforeEach(() => {
  localStorage.clear();
  document.body.append(host);
  vi.spyOn(ModStore, "open").mockResolvedValue(ModStore.memory());
  vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => JSON.parse(readFileSync("public/data/data.json", "utf8")) }));
});
afterEach(() => {
  render(null, host);
  host.remove();
  location.hash = "";
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("A5 — выбор меняет только год, один завод и ручной режим стали сохраняются", async () => {
  localStorage.setItem(TARGETS_KEY, serializeChain([defaultTarget()], {}, {}, modes));
  await mount();
  await upload("4231");
  expect(choice()?.textContent).toContain("Использовать 2053");
  expect(choice()?.textContent).toContain("Оставить 1960");
  expect(loadSaved().year).toBe("1960");
  await navigate("");
  const need = (name: string) => [...host.querySelectorAll(".res-table tr")].find(row => row.textContent?.includes(name))?.textContent;
  expect(need("Электродетали")).toContain("3,75");
  expect(need("Сталь")).toContain("1,50");
  await navigate("#settings-stats");
  await click(button("Использовать 2053"));
  expect(choice()).toBeNull();
  expect(loadSaved().year).toBe("2053");
  expect(loadChain({}).modes).toEqual(modes);
  await navigate("");
  expect(need("Электродетали")).toContain("1,13");
  expect(need("Сталь")).toContain("2,55");
});

it("A5 — отказ при выключенном автозаполнении, пересчёт и повторный вход", async () => {
  localStorage.setItem(STATS_KEY, JSON.stringify({ autofill: false }));
  await mount("en");
  await upload("4231");
  expect(loadStatsState().autofill).toBe(false);
  await click(button("Keep 1960"));
  await click(host.querySelector("#settings-stats input[type=checkbox]")!);
  expect(choice()).toBeNull();
  expect(loadSaved().year).toBe("1960");
  render(null, host);
  await mount("en");
  expect(choice()).toBeNull();
  expect(loadStatsState().stats?.summary.last.year).toBe(2053);
});

it("A5 — замена, ошибка, одинаковый год и короткая история", async () => {
  await mount();
  await upload("4231");
  await upload("2943");
  expect(choice()?.textContent).toContain("Использовать 1964");
  expect(choice()?.textContent).not.toContain("2053");
  await upload("bad");
  expect(choice()).toBeNull();
  expect(loadStatsState().stats?.summary.last.year).toBe(1964);
  await upload("27347");
  expect(choice()).toBeNull();
  expect(loadStatsState().stats?.summary.short).toBe(true);
  expect(loadSaved().year).toBe("1960");
});

it("A5 — короткая история с другим годом и удаление файла", async () => {
  await mount("en", "1970");
  await upload("27347");
  expect(choice()?.textContent).toContain("Use 1960");
  await click(button(dicts.en.statsForget));
  expect(choice()).toBeNull();
  expect(loadSaved().year).toBe("1970");
});

it("A5 — ручная правка года отменяет прежнее предложение", async () => {
  await mount();
  await upload("4231");
  await navigate("");
  const input = host.querySelector<HTMLInputElement>(".panel-general input")!;
  await act(async () => { input.value = "1975"; input.dispatchEvent(new Event("input", { bubbles: true })); });
  await navigate("#settings-stats");
  expect(loadSaved().year).toBe("1975");
  expect(choice()).toBeNull();
});

it("A5 — открытие снимка отменяет предложение предыдущей цепочки", async () => {
  writeSavedChains([makeSnapshot({ ...emptyChainState(), targets: [defaultTarget()], year: "1980" }, "Factory", { now: new Date(), newId: () => "factory" })]);
  await mount();
  await upload("4231");
  expect(choice()).toBeTruthy();
  await navigate("");
  await click(button(dicts.ru.chainsOpen));
  await click(document.querySelector('[data-act="load"]')!);
  await click(document.querySelector(".modal-close")!);
  await navigate("#settings-stats");
  expect(loadSaved().year).toBe("1980");
  expect(choice()).toBeNull();
});

it("A7 · после отказа записи фиксированный черновик можно записать повторно", async () => {
  const t = dicts.ru;
  localStorage.setItem(TARGETS_KEY, serializeChain([defaultTarget()], {}, {}, {}));
  await mount();
  await upload("4231");
  await navigate("");
  const store = localStorage;
  vi.stubGlobal("localStorage", {
    getItem: store.getItem.bind(store),
    setItem(key: string, value: string) {
      if (key === SAVED_CHAINS_KEY) throw Error("quota");
      store.setItem(key, value);
    },
  });
  await click(button(t.chainSaveAs));
  await click(document.querySelector<HTMLInputElement>('.chains-saveas input[type="checkbox"]')!);
  await act(async () => { document.querySelector(".chains-saveas")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  await vi.waitFor(() => expect(host.querySelector(".chain-error")?.textContent).toBe(t.chainsWriteFailed));
  vi.stubGlobal("localStorage", store);
  expect(readSavedChains().chains).toHaveLength(0);
  await vi.waitFor(() => expect(loadSaved().fixedStock?.amounts).toEqual({ steel: 5.81 }));
  await click(document.querySelector(".modal-close")!);
  await click(button(t.chainUpdate));
  await vi.waitFor(() => expect(readSavedChains().chains[0]?.state.fixedStock?.amounts).toEqual({ steel: 5.81 }));
});

for (const lang of ["ru", "en"] as const) {
  it("A7 · " + lang + " · фиксация, другая статистика, копия и возврат", async () => {
    const t = dicts[lang];
    localStorage.setItem(TARGETS_KEY, serializeChain([defaultTarget()], {}, {}, {}));
    await mount(lang);
    await upload("4231");
    await navigate("");
    const submit = async () => {
      await act(async () => { document.querySelector(".chains-saveas")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    };
    const close = () => click(document.querySelector(".modal-close")!);
    const check = () => document.querySelector<HTMLInputElement>('.chains-saveas input[type="checkbox"]')!;
    await click(button(t.chainSaveAs));
    expect(check().getAttribute("role")).toBe("switch");
    expect(check().closest(".switch")?.querySelector(".switch-track")).toBeTruthy();
    expect(check().checked).toBe(false);
    await click(check());
    await submit();
    await vi.waitFor(() => expect(readSavedChains().chains[0]?.state.fixedStock?.amounts).toEqual({ steel: 5.81 }));
    expect(document.querySelector(".chain-info")?.textContent).toContain(t.stockFixed);
    await close();
    expect(loadSaved().fixedStock?.amounts).toEqual({ steel: 5.81 });
    expect(host.querySelector(".chain-mod")).toBeNull();
    expect(host.querySelector(".chain-label .chain-icons img")?.getAttribute("src")).toContain("ecomponents");
    await click(button(t.stockRefresh));
    expect(host.querySelector(".stock-notice [role=status]")?.textContent).toBe(t.stockSame);
    expect(host.querySelector(".chain-mod")).toBeNull();
    await navigate("#settings-stats");
    await upload("2943");
    await navigate("");
    const local = localStorage.getItem(STATS_KEY);
    expect(host.querySelector(".stock-notice")?.textContent).toContain(t.stockFixed);
    expect(host.querySelector(".res-table")?.textContent).toContain(lang === "ru" ? "5,81" : "5.81");
    await click(button(t.chainUpdate));
    await click(button(t.chainSaveAs));
    expect(check().checked).toBe(true);
    await submit();
    await vi.waitFor(() => expect(readSavedChains().chains).toHaveLength(2));
    await close();
    for (const c of readSavedChains().chains) expect(c.state.fixedStock?.amounts).toEqual({ steel: 5.81 });
    await click(button(t.stockLocal));
    expect(host.querySelector(".stock-notice")).toBeNull();
    expect(host.querySelector(".chain-mod")).toBeTruthy();
    expect(loadSaved().fixedStock).toBeUndefined();
    expect(localStorage.getItem(STATS_KEY)).toBe(local);
    await click(button(t.chainsOpen));
    await click(document.querySelector<HTMLButtonElement>('[data-act="load"]')!);
    const discard = document.querySelectorAll<HTMLButtonElement>(".chain-confirm button")[1]!;
    await click(discard);
    await close();
    expect(loadSaved().fixedStock?.amounts).toEqual({ steel: 5.81 });
    await click(button(t.stockRefresh));
    expect(loadSaved().fixedStock?.amounts).not.toEqual({ steel: 5.81 });
    expect(host.querySelector(".stock-notice [role=status]")?.textContent).toContain(t.stockChanged.split("{n}")[0]);
    expect(host.querySelector(".chain-mod")).toBeTruthy();
    expect(localStorage.getItem(STATS_KEY)).toBe(local);
  });
}
