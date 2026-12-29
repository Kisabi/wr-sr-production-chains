// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { dicts, type Lang } from "../../src/i18n";
import { App } from "../../src/ui/components/App";
import { ModStore } from "../../src/ui/mods/store";
import { applySnapshot, emptyChainState, exportChainText, makeSnapshot, parseImportText, writeSavedChains } from "../../src/ui/savedChains";
import { defaultTarget, parseChain, TARGETS_KEY, type TargetInput } from "../../src/ui/targets";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8"));
const host = document.createElement("div");
const id = "vanilla:oil_rafinery_v2";
beforeEach(() => {
  document.body.append(host);
  vi.spyOn(ModStore, "open").mockResolvedValue(ModStore.memory());
  vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => data }));
});
afterEach(() => {
  render(null, host);
  host.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function mount(lang: Lang, targets: TargetInput[]) {
  const ctx = { now: new Date("2026-12-29"), newId: () => "refinery" };
  const snapshot = makeSnapshot({ ...emptyChainState(), targets, year: "1960",
    recipe: { fuel: id, bitumen: id }, exactLoad: true, exactLoadByResource: { bitumen: false },
  }, "Refinery", ctx);
  const parsed = parseImportText(exportChainText(snapshot), data, ctx);
  if (!parsed.ok) throw Error(parsed.error.kind);
  expect(parsed.value[0]!.state).toEqual(snapshot.state);
  writeSavedChains(parsed.value);
  const { v1, targetsV2 } = applySnapshot({ lang, tab: "buildings" }, parsed.value[0]!);
  localStorage.setItem(TARGETS_KEY, targetsV2);
  await act(async () => { render(<App saved={v1} />, host); });
  await vi.waitFor(() => expect(host.querySelector(".exact-btn")).toBeTruthy());
}

for (const lang of ["ru", "en"] as const) {
  it(lang + " · A6а — старые разные режимы сохраняются до явного переключения общей строки", async () => {
    await mount(lang, [
      { ...defaultTarget("bitumen"), targetMode: "perDay", perDay: "10" },
      { ...defaultTarget("fuel"), targetMode: "perDay", perDay: "25" },
    ]);
    const saved = () => parseChain(localStorage.getItem(TARGETS_KEY));
    const button = () => host.querySelector<HTMLButtonElement>(".buildings .exact-btn")!;
    expect(button().getAttribute("aria-label")).toBe(dicts[lang].refineryExact);
    expect(button().getAttribute("aria-pressed")).toBe("false");
    expect(saved().exactLoad).toEqual({ bitumen: false });
    expect(button().closest("tr")!.querySelectorAll(".out-main")).toHaveLength(2);
    expect(button().closest("tr")!.querySelector("td.num.grp-end")!.textContent).toBe("500");
    await act(async () => { button().click(); });
    expect(button().getAttribute("aria-pressed")).toBe("true");
    expect(button().closest("tr")!.querySelector("td.num.grp-end")!.textContent).toBe("100");
    expect(saved().exactLoad).toEqual({});
    await act(async () => { button().click(); });
    expect(saved().exactLoad).toEqual({ fuel: false, bitumen: false });
    expect(saved().recipe).toEqual({ fuel: id, bitumen: id });
  });

  it(lang + " · A6а — цели в зданиях оставляют исходные числа в сохранении", async () => {
    await mount(lang, [{ ...defaultTarget("fuel"), buildings: "2" }, { ...defaultTarget("bitumen"), buildings: "3" }]);
    const row = host.querySelector(".buildings .exact-btn")!.closest("tr")!;
    expect(row.querySelector("td.num")!.textContent).toBe("×3");
    expect(parseChain(localStorage.getItem(TARGETS_KEY)).targets.map(t => t.buildings)).toEqual(["2", "3"]);
  });
}
