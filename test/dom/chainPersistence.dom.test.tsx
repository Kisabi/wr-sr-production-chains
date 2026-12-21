// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { defaultVehicleTarget } from "../../src/ui/targets";
import * as vehicles from "../../src/ui/vehiclesData";
import { App } from "../../src/ui/components/App";
import { dicts } from "../../src/i18n";
import {
  SAVED_CHAINS_KEY, emptyChainState, exportChainText, makeSnapshot, readSavedChains, writeSavedChains,
} from "../../src/ui/savedChains";

const t = dicts.en;
const snap = (name: string) => makeSnapshot(emptyChainState(), name, { newId: () => name, now: new Date("2026-01-01") });
const disk = () => readSavedChains().chains;
const names = () => disk().map(c => c.name);
const button = (label: string) => Array.from(document.querySelectorAll("button")).find(b => b.textContent === label)!;
const click = (b: HTMLElement) => act(async () => { b.click(); });
const load = (id: string) => click(document.querySelector<HTMLButtonElement>(`[data-act="load"][data-row="${id}"]`)!);
const host = document.createElement("div");

beforeEach(async () => {
  localStorage.clear();
  writeSavedChains([snap("Alpha"), snap("Beta")]);
  vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => JSON.parse(readFileSync("public/data/data.json", "utf8")) }));
  document.body.append(host);
  await act(async () => { render(<App saved={{ lang: "en" }} />, host); });
  await vi.waitFor(() => expect(button(t.chainsOpen)).toBeDefined());
  await click(button(t.chainsOpen));
});
afterEach(() => {
  render(null, host);
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

function startImport() {
  const input = document.querySelector<HTMLInputElement>(".chains-import input")!;
  let finish!: (value: string) => void;
  const content = new Promise<string>(resolve => { finish = resolve; });
  Object.defineProperty(input, "files", { configurable: true, value: [{ name: "chain.json", text: () => content }] });
  input.dispatchEvent(new Event("change", { bubbles: true }));
  return (name: string, snapshot = snap(name)) => act(async () => { finish(exportChainText(snapshot)); });
}

it.each([0, 1])("S-125: оба независимых импорта остаются в библиотеке, первым завершился %i", async first => {
  const loads = [startImport(), startImport()];
  await loads[first]!("First");
  await loads[1 - first]!("Second");
  await vi.waitFor(() => expect(names().sort()).toEqual(["Alpha", "Beta", "First", "Second"]));
});

it("S-125: запись из другого окна и совпавшие имена сохраняются", async () => {
  const finish = startImport();
  writeSavedChains([...disk(), snap("Other")]);
  await finish("Other");
  await vi.waitFor(() => expect(names().sort()).toEqual(["Alpha", "Beta", "Other", "Other (2)"]));
  expect(new Set(disk().map(c => c.id)).size).toBe(4);
});

async function editAlpha() {
  await load("Alpha");
  await click(document.querySelector(".modal-close")!);
  await click(document.querySelector(".target-add")!);
  expect(document.querySelectorAll(".target-res")).toHaveLength(2);
}

it("S-125: ожидающий импорт не отменяет переименование и удаление", async () => {
  const finish = startImport();
  await click(document.querySelector('[data-row="Alpha"][data-act="rename"]')!);
  const input = document.querySelector<HTMLInputElement>(".chain-rename input")!;
  await act(() => {
    input.value = "Renamed";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click(document.querySelector(".chain-rename button")!);
  await click(document.querySelector('[data-row="Beta"][data-act="delete"]')!);
  await click(document.querySelector(".chain-confirm .btn-danger")!);
  await finish("Third");
  await vi.waitFor(() => expect(names().sort()).toEqual(["Renamed", "Third"]));
});

it("S-125: параллельные правки одного ID остаются двумя снимками", async () => {
  await editAlpha();
  writeSavedChains(disk().map(c => c.id === "Alpha" ? { ...c, state: { ...c.state, year: "2001" } } : c));
  await click(button(t.chainUpdate));
  await vi.waitFor(() => expect(disk()).toHaveLength(3));
  const original = disk().find(c => c.id === "Alpha")!;
  expect(original.state.targets).toHaveLength(2);
  expect(disk().find(c => c.name === "Alpha (2)")?.state.year).toBe("2001");
  expect(document.querySelector(".chain-error")?.textContent).toBe(t.chainsConflict);
});

function failWrites() {
  const store = localStorage;
  vi.stubGlobal("localStorage", {
    getItem: store.getItem.bind(store),
    setItem(key: string, value: string) {
      if (key === SAVED_CHAINS_KEY) throw new Error("quota");
      store.setItem(key, value);
    },
  });
  return () => vi.stubGlobal("localStorage", store);
}

it.each(["update", "new", "saveAs"])("S-126: %s не теряет черновик при отказе записи", async action => {
  await editAlpha();
  const restore = failWrites();
  if (action === "new") {
    await click(button(t.chainNew));
    await click(button(t.chainSaveContinue));
  } else if (action === "saveAs") {
    await click(button(t.chainSaveAs));
    await act(() => {
      document.querySelector(".chains-saveas")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
  } else await click(button(t.chainUpdate));
  await vi.waitFor(() => expect(document.querySelector(".chain-error")?.textContent).toBe(t.chainsWriteFailed));
  expect(document.querySelector(".chain-mod")).toBeTruthy();
  expect(document.querySelectorAll(".target-res")).toHaveLength(2);
  expect(names()).toEqual(["Alpha", "Beta"]);
  expect(disk()[0]!.state.targets).toHaveLength(1);
  restore();
  if (action === "saveAs") await click(document.querySelector(".modal-close")!);
  await click(button(t.chainUpdate));
  await vi.waitFor(() => expect(document.querySelector(".chain-error")).toBeNull());
  expect(disk()).toHaveLength(action === "saveAs" ? 3 : 2);
  expect(disk()[0]!.state.targets).toHaveLength(2);
});

it("S-126: отказ записи оставляет Alpha открытой, повтор сохраняет перед переходом", async () => {
  await editAlpha();
  await click(button(t.chainsOpen));
  await load("Beta");
  const restore = failWrites();
  await click(button(t.chainSaveContinue));
  await vi.waitFor(() => expect(document.querySelector(".chains-messages")?.textContent).toContain(t.chainsWriteFailed));
  expect(document.querySelector(".chain-title")?.textContent).toBe("Alpha");
  expect(document.querySelector(".chain-mod")).toBeTruthy();
  expect(disk()[0]!.state.targets).toHaveLength(1);
  restore();
  await load("Beta");
  await click(button(t.chainSaveContinue));
  await vi.waitFor(() => expect(document.querySelector(".chain-title")?.textContent).toBe("Beta"));
  expect(disk()[0]!.state.targets).toHaveLength(2);
});

it.each([true, false])("Новая цепочка без имени. Отмена перехода перед сохранением — %s", async cancel => {
  await click(document.querySelector(".modal-close")!);
  await click(document.querySelector(".target-add")!);
  await click(button(t.chainNew));
  await click(button(t.chainSaveContinue));
  if (cancel) {
    await click(document.querySelector(".modal-close")!);
    await click(button(t.chainSaveAs));
  }
  await act(async () => {
    document.querySelector(".chains-saveas")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await vi.waitFor(() => expect(disk()).toHaveLength(3));
  expect(disk()[0]!.state.targets).toHaveLength(2);
  expect(document.querySelectorAll(".target-res")).toHaveLength(cancel ? 2 : 1);
});

it("Импорт цепочки с техникой запрашивает каталог и сохраняет модель", async () => {
  const catalog: vehicles.VehiclesFile = JSON.parse(readFileSync("public/data/vehicles.json", "utf8"));
  const model = catalog.vehicles.find(v => v.status === "ok" && v.group === "road")!;
  const request = vi.spyOn(vehicles, "loadVehicles").mockResolvedValue({ ok: true, data: catalog });
  const snapshot = snap("Factory");
  snapshot.state.vehicleTargets = [defaultVehicleTarget(model.id)];
  await startImport()(snapshot.name, snapshot);
  await vi.waitFor(() => expect(disk()).toHaveLength(3));
  expect(request).toHaveBeenCalledTimes(1);
  expect(disk().find(c => c.name === "Factory")?.state.vehicleTargets[0]?.model).toBe(model.id);
});
