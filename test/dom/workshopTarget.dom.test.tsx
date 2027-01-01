// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { render } from "preact";
import { act } from "preact/test-utils";
import { expect, it, vi } from "vitest";
import { App } from "../../src/ui/components/App";
import { ModStore } from "../../src/ui/mods/store";
import { serializeChain, TARGETS_KEY } from "../../src/ui/targets";

it.each(["month", "buildings", "queue"] as const)("Workshop · %s — переход к модам не меняет цель", async period => {
  const host = document.createElement("div");
  const model = "workshop:9876543210/truck";
  const models = [{ model: "vanilla:open_zil_130", weight: 1 }, { model, weight: 1 }];
  localStorage.setItem(TARGETS_KEY, serializeChain([], {}, {}, {}, [
    period === "queue"
      ? { model: models[0]!.model, period: "buildings", amount: "1", queue: models.map(m => ({ model: m.model, count: 2 })) }
      : { model: period === "month" ? model : models[0]!.model, period, amount: "1", models },
  ]));
  vi.spyOn(ModStore, "open").mockResolvedValue(ModStore.memory());
  vi.stubGlobal("fetch", async (url: string) => ({
    ok: true, json: async () => JSON.parse(readFileSync(url.endsWith("vehicles.json") ? "public/data/vehicles.json" : "public/data/data.json", "utf8")),
  }));
  document.body.append(host);
  try {
    await act(async () => { render(<App saved={{ lang: "ru" }} />, host); });
    const link = () => host.querySelector<HTMLAnchorElement>('.veh-unknown a[href="#settings-mods"]');
    await vi.waitFor(() => expect(link()).toBeTruthy());
    expect(link()!.textContent).toBe("Настройки → Моды");
    const before = localStorage.getItem(TARGETS_KEY);
    expect(before).toContain(model);
    if (period === "queue") {
      expect(host.querySelector(".veh-unknown")!.textContent).toContain("Линия не участвует в расчёте");
      expect(host.querySelectorAll(".fslot")).toHaveLength(2);
      expect(JSON.parse(before!).vehicles[0].queue[1]).toEqual({ model, count: 2 });
    }
    await act(async () => {
      location.hash = link()!.hash;
      window.dispatchEvent(new Event("hashchange"));
    });
    expect(host.querySelector("#settings-mods")).toBeTruthy();
    expect(localStorage.getItem(TARGETS_KEY)).toBe(before);
  } finally {
    render(null, host);
    host.remove();
    location.hash = "";
    localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
