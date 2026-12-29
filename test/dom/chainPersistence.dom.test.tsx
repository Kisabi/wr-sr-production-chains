// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { defaultTarget, defaultVehicleTarget } from "../../src/ui/targets";
import * as vehicles from "../../src/ui/vehiclesData";
import { App } from "../../src/ui/components/App";
import { dicts } from "../../src/i18n";
import {
  SAVED_CHAINS_KEY, emptyChainState, exportChainText, makeSnapshot, readSavedChains, writeSavedChains,
} from "../../src/ui/savedChains";

const t = dicts.en;
const snap = (name: string) => makeSnapshot({ ...emptyChainState(), targets: [defaultTarget()] }, name, { newId: () => name, now: new Date("2026-01-01") });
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

it("A4 — пустой черновик сохраняет библиотеку, отмена сохраняет черновик", async () => {
  await load("Alpha");
  await click(document.querySelector(".modal-close")!);
  const before = localStorage.getItem(SAVED_CHAINS_KEY);
  await click(document.querySelector(".target-remove")!);
  expect(button(t.chainUpdate).disabled).toBe(true);
  expect(button(t.chainSaveAs).disabled).toBe(true);
  expect(host.textContent).toContain(t.emptySaveHint);
  await click(button(t.chainNew));
  expect(document.querySelector<HTMLButtonElement>(".chain-confirm button")!.disabled).toBe(true);
  await click(button(t.chainCancel));
  await click(button(t.chainsOpen));
  expect(document.querySelector<HTMLInputElement>(".chains-saveas input")!.disabled).toBe(true);
  await act(async () => { document.querySelector(".chains-saveas")!.dispatchEvent(new Event("submit", { cancelable: true })); });
  await load("Beta");
  expect(document.querySelector<HTMLButtonElement>(".chain-confirm button")!.disabled).toBe(true);
  await click(button(t.chainCancel));
  expect(host.querySelector(".chain-start")).toBeTruthy();
  await load("Beta");
  await click(button(t.chainReplace));
  await vi.waitFor(() => expect(host.querySelector(".chain-title")?.textContent).toBe("Beta"));
  expect(localStorage.getItem(SAVED_CHAINS_KEY)).toBe(before);
});

it("A4 — загрузка не стирает правки безымянной цепочки без подтверждения", async () => {
  await click(document.querySelector(".modal-close")!);
  await click(document.querySelector(".target-add")!);
  await click(document.querySelector(".rpick-item")!);
  await click(button(t.chainsOpen));
  await load("Alpha");
  await click(button(t.chainCancel));
  expect(host.querySelectorAll(".target-res")).toHaveLength(2);
  await load("Beta");
  await click(document.querySelector<HTMLButtonElement>(".chain-confirm button")!);
  await vi.waitFor(() => expect(host.querySelector(".chain-title")?.textContent).toBe("Beta"));
  expect(disk()[0]!.state.targets).toHaveLength(2);
});

async function editAlpha() {
  await load("Alpha");
  await click(document.querySelector(".modal-close")!);
  await click(document.querySelector(".target-add")!);
  await click(document.querySelector(".rpick-item")!);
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
    await click(document.querySelector<HTMLButtonElement>(".chain-confirm button")!);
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
  await click(document.querySelector<HTMLButtonElement>(".chain-confirm button")!);
  await vi.waitFor(() => expect(document.querySelector(".chains-messages")?.textContent).toContain(t.chainsWriteFailed));
  expect(document.querySelector(".chain-title")?.textContent).toBe("Alpha");
  expect(document.querySelector(".chain-mod")).toBeTruthy();
  expect(disk()[0]!.state.targets).toHaveLength(1);
  restore();
  await load("Beta");
  await click(document.querySelector<HTMLButtonElement>(".chain-confirm button")!);
  await vi.waitFor(() => expect(document.querySelector(".chain-title")?.textContent).toBe("Beta"));
  expect(disk()[0]!.state.targets).toHaveLength(2);
});

it.each([true, false])("Новая цепочка без имени. Отмена перехода перед сохранением — %s", async cancel => {
  await click(document.querySelector(".modal-close")!);
  await click(document.querySelector(".target-add")!);
  await click(document.querySelector(".rpick-item")!);
  await click(button(t.chainNew));
  await click(document.querySelector<HTMLButtonElement>(".chain-confirm button")!);
  if (cancel) {
    await click(document.querySelector(".modal-close")!);
    await click(button(t.chainSaveAs));
  }
  await act(async () => {
    document.querySelector(".chains-saveas")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await vi.waitFor(() => expect(disk()).toHaveLength(3));
  expect(disk()[0]!.state.targets).toHaveLength(2);
  expect(document.querySelectorAll(".target-res")).toHaveLength(cancel ? 2 : 0);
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

it("отмена выбора ресурса сохраняет цели и возвращает фокус", async () => {
  await click(document.querySelector(".modal-close")!);
  const add = document.querySelector<HTMLButtonElement>(".target-add")!;
  await click(add);
  expect(document.querySelectorAll(".target-res")).toHaveLength(1);
  expect(document.activeElement === document.querySelector(".rpick input")).toBe(true);
  await act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  expect(document.activeElement === add).toBe(true);
  expect(document.querySelectorAll(".target-res")).toHaveLength(1);
});

it("выбор новой цели передаёт фокус количеству, замена возвращает на ресурс", async () => {
  await editAlpha();
  const resource = document.querySelectorAll<HTMLButtonElement>(".target-res")[1]!;
  expect(document.querySelector(".rpick-item")).toBeNull();
  expect(document.activeElement === resource.parentElement!.querySelector("input[type=number]")).toBe(true);
  await click(resource);
  await click(document.querySelector(".rpick-item")!);
  expect(document.activeElement === resource).toBe(true);
});

it("Готово и Esc возвращают фокус к залежам", async () => {
  await click(document.querySelector(".modal-close")!);
  const trigger = document.querySelector<HTMLButtonElement>(".dep-open")!;
  await click(trigger);
  await click(button(t.depositsDone));
  expect(document.activeElement === trigger).toBe(true);
  await click(trigger);
  await act(() => { button(t.depositsDone).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  expect(document.querySelector(".dep-dialog")).toBeNull();
  expect(document.activeElement === trigger).toBe(true);
});

it("шаг количества ресурса равен единице в обоих режимах", async () => {
  await editAlpha();
  const row = document.querySelector(".target-row")!;
  const amount = row.querySelector<HTMLInputElement>("input[type=number]")!;
  const [up, down] = row.querySelectorAll<HTMLButtonElement>(".amount-steps button");
  for (const mode of ["buildings", "perDay"]) {
    await click(row.querySelector<HTMLInputElement>(`input[value="${mode}"]`)!);
    await act(() => {
      amount.value = mode === "buildings" ? "1" : "1.1";
      amount.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(up!);
    expect(amount.value).toBe(mode === "buildings" ? "2" : "2.1");
    await click(down!);
    expect(amount.value).toBe(mode === "buildings" ? "1" : "1.1");
    if (mode === "buildings") expect(down!.disabled).toBe(true);
  }
});

it("удержание стрелки повторяет шаг и не добавляет щелчок при отпускании", async () => {
  await editAlpha();
  const row = document.querySelector(".target-row")!;
  const amount = row.querySelector<HTMLInputElement>("input[type=number]")!;
  const up = row.querySelector<HTMLButtonElement>(".amount-steps button")!;
  vi.useFakeTimers();
  try {
    const initial = Number(amount.value);
    up.dispatchEvent(new PointerEvent("pointerdown", { isPrimary: true, button: 0 }));
    await act(() => { vi.advanceTimersByTime(400); });
    expect(Number(amount.value)).toBe(initial + 1);
    await act(() => { vi.advanceTimersByTime(140); });
    expect(Number(amount.value)).toBe(initial + 2);
    await act(() => {
      up.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
      up.dispatchEvent(new MouseEvent("click", { detail: 1, bubbles: true }));
      vi.advanceTimersByTime(1000);
    });
    expect(Number(amount.value)).toBe(initial + 2);
  } finally {
    vi.useRealTimers();
  }
});
