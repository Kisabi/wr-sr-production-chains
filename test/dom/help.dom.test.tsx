// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { dicts } from "../../src/i18n";
import { App } from "../../src/ui/components/App";
import { helpTopics } from "../../src/ui/components/Help";
import { ModStore } from "../../src/ui/mods/store";
import { emptyChainState, makeSnapshot, writeSavedChains } from "../../src/ui/savedChains";
import { defaultTarget, serializeChain, TARGETS_KEY } from "../../src/ui/targets";

const host = document.createElement("div");
const find = (selector: string) => host.querySelector<HTMLElement>(selector);
const go = (hash: string) => act(async () => {
  location.hash = hash;
  window.dispatchEvent(new Event("hashchange"));
});
const click = (selector: string) => act(() => { find(selector)!.click(); });
beforeEach(() => {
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

it("прямая ссылка, смена языка, оглавление и неизвестная тема", async () => {
  location.hash = "#help-staff";
  await act(async () => { render(<App saved={{ lang: "ru" }} />, host); });
  expect(find("#help-topic")?.textContent).toBe(dicts.ru.helpStaff);
  expect(find(".sections [aria-current]")?.textContent).toBe(dicts.ru.howTitle);
  const ids = helpTopics(dicts.ru).map(t => t.id);
  expect(new Set(ids).size).toBe(10);
  expect(helpTopics(dicts.en).map(t => t.id)).toEqual(ids);
  for (const t of [dicts.ru, dicts.en]) {
    for (const topic of helpTopics(t)) {
      await go("#help-" + topic.id);
      expect(find(".settings-nav [aria-current]")?.textContent).toBe(topic.title);
      expect(find("#help-topic")?.textContent).toBe(topic.title);
      for (const text of [topic.answer, topic.example, topic.limit]) expect(find("article")?.textContent).toContain(text);
    }
    await go("#help-staff");
    if (t === dicts.ru) {
      await click(".header-btn");
      expect(location.hash).toBe("#help-staff");
      expect(find("#help-topic")?.textContent).toBe(dicts.en.helpStaff);
    }
  }
  await go("#help-unknown");
  expect(find("#help-topic")?.textContent).toBe(dicts.en.helpUnknown);
  expect(find('a[href="#help-start"]')).toBeTruthy();
  expect(find('.help-head [href="#calc"]')).toBeTruthy();
});

it("персонал и остатки ведут к темам, возврат сохраняет черновик и признак правок", async () => {
  const targets = [defaultTarget()];
  writeSavedChains([makeSnapshot({ ...emptyChainState(), targets, year: "1980" }, "Factory", { now: new Date(), newId: () => "factory" })]);
  localStorage.setItem(TARGETS_KEY, serializeChain(targets, {}, {}, { steel: { mode: "build" } }));
  await act(async () => { render(<App saved={{ lang: "ru", year: "1960", tab: "resources", currentChainId: "factory" }} />, host); });
  await vi.waitFor(() => expect(find(".staff-card")).toBeTruthy());
  const draft = localStorage.getItem(TARGETS_KEY);
  expect(find(".chain-mod")).toBeTruthy();
  await click(".staff-card");
  expect(find('a[href="#help-staff"]')?.textContent).toBe("Персонал");
  expect(find('a[href="#help-stats"]')?.textContent).toBe("Остатки");
  expect(find('a[href="#help-staff"] svg')?.getAttribute("aria-hidden")).toBe("true");
  expect(find('a[href="#help-stats"]')?.getAttribute("aria-label")).toBe("Справка: Остатки");
  await go("#help-stats");
  expect(find('article a[href="#settings-stats"]')).toBeTruthy();
  await go("#settings-stats");
  expect(find("#settings-stats")).toBeTruthy();
  await go("#help");
  expect(find("#help-topic")?.textContent).toBe(dicts.ru.helpStart);
  await go("#calc");
  expect(find(".chain-mod")).toBeTruthy();
  expect(find(".staff-card")).toBeTruthy();
  expect(localStorage.getItem(TARGETS_KEY)).toBe(draft);
});
