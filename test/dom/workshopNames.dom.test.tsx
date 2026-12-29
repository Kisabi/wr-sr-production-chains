// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import type { VehicleRecord } from "../../src/core";
import { App } from "../../src/ui/components/App";
import { ModStore } from "../../src/ui/mods/store";
import { resetRememberedTab } from "../../src/ui/vehiclePicker";

const catalog = JSON.parse(readFileSync("public/data/vehicles.json", "utf8")) as { vehicles: VehicleRecord[] };
const vehicle = catalog.vehicles.find(v => v.group === "road" && v.status === "ok")!;
const host = document.createElement("div");
afterEach(() => {
  render(null, host);
  host.remove();
  resetRememberedTab();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it.each(["ru", "en"] as const)("Workshop (%s): поиск, дубли в пакете и между пакетами, источник карточки", async lang => {
  const store = ModStore.memory();
  for (const itemId of ["123", "456"]) {
    await store.put({
      itemId, itemName: "DemoPack", enabled: true, loadedAt: new Date().toISOString(),
      icons: {}, buildings: [], report: { skipped: [], unknownTokens: [], unknownResources: [], cp1250: [] },
      vehicles: (itemId === "123" ? ["first", "second"] : ["third"]).map(folder => ({
        ...vehicle, id: `workshop:${itemId}/${folder}`, src: "workshop", names: { ru: "Дубль", en: "Duplicate" },
      })),
    });
  }
  vi.spyOn(ModStore, "open").mockResolvedValue(store);
  vi.stubGlobal("fetch", async (url: string) => ({
    ok: true, json: async () => url.endsWith("vehicles.json") ? catalog : JSON.parse(readFileSync("public/data/data.json", "utf8")),
  }));
  document.body.append(host);
  await act(async () => { render(<App saved={{ lang }} />, host); });
  await vi.waitFor(() => expect(host.querySelector(".veh-add")).toBeTruthy());
  await act(async () => { host.querySelector<HTMLButtonElement>(".veh-add")!.click(); });
  await vi.waitFor(() => expect(document.querySelector(".vp-opt")).toBeTruthy());
  const search = document.querySelector<HTMLInputElement>(".vp-search")!;
  await act(() => {
    search.value = "DeMo‑ PaCk";
    search.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const rows = [...document.querySelectorAll<HTMLElement>(".vp-opt")];
  expect(rows).toHaveLength(3);
  const first = rows.find(row => row.title.endsWith("/first"))!;
  expect(first.textContent).toContain("DemoPack (123) · first");
  expect(rows.find(row => row.title.endsWith("/second"))!.textContent).toContain("DemoPack (123) · second");
  expect(rows.find(row => row.title.endsWith("/third"))!.textContent).toContain("DemoPack (456)");
  await act(() => { first.click(); });
  expect(document.querySelector(".veh-card-source")?.textContent).toContain("DemoPack (123) · first");
});
