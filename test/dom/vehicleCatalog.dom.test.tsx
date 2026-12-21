// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { render } from "preact";
import { act } from "preact/test-utils";
import { expect, it, vi } from "vitest";
import { App } from "../../src/ui/components/App";
import { ModStore } from "../../src/ui/mods/store";
import { resetRememberedTab } from "../../src/ui/vehiclePicker";

it("Каталог загружается по запросу, после сбоя повторяет запрос при открытии и использует кэш", async () => {
  const host = document.createElement("div");
  let requests = 0;
  vi.spyOn(ModStore, "open").mockResolvedValue(ModStore.memory());
  vi.stubGlobal("fetch", async (url: string) => {
    const vehicles = url.endsWith("vehicles.json");
    if (vehicles && ++requests === 1) return { ok: false, status: 503 };
    const file = vehicles ? "public/data/vehicles.json" : "public/data/data.json";
    return { ok: true, json: async () => JSON.parse(readFileSync(file, "utf8")) };
  });
  document.body.append(host);
  const click = (selector: string) => act(async () => { document.querySelector<HTMLButtonElement>(selector)!.click(); });
  try {
    await act(async () => { render(<App saved={{ lang: "ru" }} />, host); });
    await vi.waitFor(() => expect(host.querySelector(".veh-add")).toBeTruthy());
    expect(requests).toBe(0);
    await click(".veh-add");
    await vi.waitFor(() => expect(document.body.textContent).toContain("HTTP 503"));
    expect(requests).toBe(1);
    for (let i = 0; i < 2; i++) {
      await click(".modal-close");
      await click(".veh-add");
      await vi.waitFor(() => expect(document.querySelector(".vp-opt")).toBeTruthy());
      expect(requests).toBe(2);
    }
  } finally {
    render(null, host);
    host.remove();
    resetRememberedTab();
    localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
