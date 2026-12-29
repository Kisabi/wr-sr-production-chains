// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../../src/ui/components/App";
import { dicts } from "../../src/i18n";
import { ModStore } from "../../src/ui/mods/store";
import { TARGETS_KEY, defaultVehicleTarget, serializeChain } from "../../src/ui/targets";
import type { Saved } from "../../src/ui/storage";

const host = document.createElement("div");
const t = dicts.ru;
const click = (selector: string) => act(async () => { document.querySelector<HTMLButtonElement>(selector)!.click(); });
async function mount(saved: Saved = {}) {
  await act(async () => { render(<App saved={{ lang: "ru", ...saved }} />, host); });
  await vi.waitFor(() => expect(host.querySelector(".chain-bar")).toBeTruthy());
}
beforeEach(() => {
  localStorage.clear();
  document.body.append(host);
  vi.spyOn(ModStore, "open").mockResolvedValue(ModStore.memory());
  vi.stubGlobal("fetch", async (url: string) => ({
    ok: true, json: async () => JSON.parse(readFileSync(url.endsWith("vehicles.json") ? "public/data/vehicles.json" : "public/data/data.json", "utf8")),
  }));
});
afterEach(() => {
  render(null, host);
  host.remove();
  location.hash = "";
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each(["buildings", "resources", "scheme", "waste", "utilities"] as const)("A4 — последняя цель, перезагрузка и настройки (%s)", async tab => {
  const saved = { tab, schemePanelCollapsed: true };
  await mount(saved);
  expect(host.querySelector(".summary")).toBeTruthy();
  expect(host.querySelector(".target-remove")?.getAttribute("aria-label")).toContain("Электродетали");
  await click(".target-remove");
  expect(document.activeElement).toBe(host.querySelector(".target-add"));
  expect(host.querySelector(".summary, .tabs, .layout-rail")).toBeNull();
  expect(host.querySelector(".chain-start")?.textContent).toContain(t.firstTarget);
  expect(host.querySelector(".results")?.getAttribute("aria-busy")).toBe("false");
  render(null, host);
  await mount(saved);
  for (const hash of ["#settings", ""]) {
    await act(async () => { location.hash = hash; window.dispatchEvent(new Event("hashchange")); });
  }
  expect(host.querySelector(".chain-start")).toBeTruthy();
  expect(host.textContent).not.toContain(t.draftDamaged);
  expect(host.querySelector(".target-remove, .tabs")).toBeNull();
});

it("A4 — неизвестный ресурс не заменяется первым из списка", async () => {
  localStorage.setItem(TARGETS_KEY, JSON.stringify({ targets: [{ resource: "missing-resource" }] }));
  await mount();
  expect(host.textContent).toContain(t.draftDamaged);
  expect(host.querySelector(".summary")).toBeNull();
  expect(host.querySelector(".chain-start")).toBeTruthy();
});

it("A4 — новая цепочка раскрывает панель, первая цель остаётся доступной на схеме", async () => {
  await mount({ tab: "scheme", schemePanelCollapsed: true });
  await click(".panel-toggle");
  const reset = [...host.querySelectorAll("button")].find(b => b.textContent === t.chainNew)!;
  await act(async () => { reset.click(); });
  expect(host.querySelector(".chain-start")).toBeTruthy();
  expect(host.querySelector(".panel-toggle")?.getAttribute("aria-expanded")).toBe("true");
  expect(host.querySelector(".layout-rail")).toBeNull();
  await click(".target-add");
  await click(".rpick-item[data-id=alumina]");
  expect(host.querySelector(".panel-open .target-res")).toBeTruthy();
  expect(host.querySelector(".chain-start")).toBeNull();
  expect(host.querySelector(".summary")).toBeTruthy();
});

it("A4 — последняя модель удаляется без автоматического ресурса", async () => {
  localStorage.setItem(TARGETS_KEY, serializeChain([], {}, {}, {}, [defaultVehicleTarget("vanilla:personal_f125")]));
  await mount();
  await vi.waitFor(() => expect(host.querySelector(".summary")).toBeTruthy());
  await click(".target-remove");
  expect(host.querySelector(".chain-start")).toBeTruthy();
  expect(JSON.parse(localStorage.getItem(TARGETS_KEY)!)).toMatchObject({ targets: [] });
});

it.each(["ru", "en"] as const)("A4 — повреждение, поиск на обоих языках и Enter (%s)", async lang => {
  localStorage.setItem(TARGETS_KEY, "{broken");
  await mount({ lang });
  expect(host.textContent).toContain(dicts[lang].draftDamaged);
  expect(localStorage.getItem(TARGETS_KEY)).toBe("{broken");
  await click(".target-add");
  const input = document.querySelector<HTMLInputElement>(".rpick input")!;
  for (const query of ["Глинозём", "ГЛИНОЗЕМ", "aluminum oxide", "ALUMINUM-OXIDE", "alumina"]) {
    await act(async () => { input.value = query; input.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(document.querySelector(".rpick-item[data-id=alumina]")).toBeTruthy();
  }
  await act(async () => { input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
  expect(host.querySelector(".summary")).toBeTruthy();
  expect(host.textContent).not.toContain(dicts[lang].draftDamaged);
  expect(JSON.parse(localStorage.getItem(TARGETS_KEY)!).targets[0].resource).toBe("alumina");
});
