// @vitest-environment happy-dom
// Окно выбора техники в настоящем DOM: Esc при открытом поповере «Вид» закрывает только поповер (фокус — на кнопку «Вид»),
// затем Esc закрывает окно; стрелки по сетке групп; выбор группы; фокус возвращается на кнопку, открывшую окно.
import { readFileSync } from "node:fs";
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dicts } from "../../src/i18n";
import { VehiclePicker } from "../../src/ui/components/VehiclePicker";
import { catLabel, pickerItems, resetRememberedTab } from "../../src/ui/vehiclePicker";
import type { VehiclesFile } from "../../src/ui/vehiclesData";

const ru = dicts.ru;
const catalog = JSON.parse(readFileSync("public/data/vehicles.json", "utf8")) as VehiclesFile;
const items = pickerItems(catalog, ru, "ru");

let host: HTMLElement | null = null;
afterEach(() => {
  if (host) render(null, host);
  host?.remove();
  host = null;
  document.body.innerHTML = "";
  resetRememberedTab();
});

async function mount(locked = false) {
  host = document.createElement("div");
  document.body.append(host);
  const opener = document.createElement("button");
  host.append(opener);
  opener.focus();
  const mountPoint = document.createElement("div");
  host.append(mountPoint);
  const onClose = vi.fn();
  const onPick = vi.fn();
  await act(() => {
    render(
      <VehiclePicker lockKind={locked ? "vehicle" : null} lineName="Автозавод" t={ru} lang="ru" items={items} empty="" year={1960} card={() => null} catName={(id) => catLabel(ru, "ru", catalog.cats, id)}
        returnFocusTo={{ current: opener }} onPick={onPick} onClose={onClose} />,
      mountPoint,
    );
  });
  await act(() => new Promise<void>((r) => requestAnimationFrame(() => r())));
  return { opener, onClose, onPick };
}

const press = (el: EventTarget, key: string, init: KeyboardEventInit = {}) => el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
const kindButton = () => document.body.querySelector<HTMLButtonElement>(".vp-kind-sel")!;
const gridButtons = () => [...document.body.querySelectorAll<HTMLButtonElement>(".kg-pop button.kg-btn")];

async function openKind() {
  await act(() => { kindButton().click(); });
  await act(() => new Promise<void>((r) => setTimeout(r, 0)));
}

describe("VehiclePicker в DOM", () => {
  it("окно — в <body>, role=dialog, фокус внутри", async () => {
    await mount();
    const dlg = document.body.querySelector('[role="dialog"]');
    expect(dlg).not.toBeNull();
    expect(dlg!.contains(document.activeElement)).toBe(true);
  });

  it("«Вид»: кнопка открывает поповер, фокус — на выбранной («Все»)", async () => {
    await mount();
    expect(kindButton().getAttribute("aria-expanded")).toBe("false");
    await openKind();
    expect(kindButton().getAttribute("aria-expanded")).toBe("true");
    const b = gridButtons();
    expect(b.length).toBeGreaterThan(2);
    expect(document.activeElement).toBe(b[0]);
  });

  it("Esc при открытом поповере закрывает только поповер, фокус — на кнопку «Вид», окно остаётся", async () => {
    const { onClose } = await mount();
    await openKind();
    await act(() => { press(document.activeElement!, "Escape"); });
    expect(document.body.querySelector(".kg-pop")).toBeNull();
    expect(document.activeElement).toBe(kindButton());
    expect(onClose).not.toHaveBeenCalled();
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();
    // Второй Esc — уже окно.
    await act(() => { press(document.activeElement!, "Escape"); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("стрелки по сетке: вниз / вправо / вверх / Home / End двигают фокус по кнопкам", async () => {
    await mount();
    await openKind();
    const b = gridButtons();
    const at = () => gridButtons().indexOf(document.activeElement as HTMLButtonElement);
    expect(at()).toBe(0);
    await act(() => { press(document.activeElement!, "ArrowDown"); });
    expect(at()).toBeGreaterThan(0);
    const afterDown = at();
    await act(() => { press(document.activeElement!, "ArrowUp"); });
    expect(at()).toBeLessThan(afterDown);
    await act(() => { press(document.activeElement!, "End"); });
    expect(at()).toBe(b.length - 1);
    await act(() => { press(document.activeElement!, "Home"); });
    expect(at()).toBe(0);
  });

  it("выбор группы закрывает поповер, фокус — на «Вид», подпись кнопки меняется", async () => {
    await mount();
    await openKind();
    const second = gridButtons()[1]!;
    const name = second.querySelector(".kg-name")!.textContent!;
    await act(() => { second.click(); });
    expect(document.body.querySelector(".kg-pop")).toBeNull();
    expect(document.activeElement).toBe(kindButton());
    expect(kindButton().getAttribute("aria-label")).toBe(`${ru.vehKind}: ${name}`);
  });

  it("щелчок мимо поповера закрывает его без закрытия окна", async () => {
    const { onClose } = await mount();
    await openKind();
    await act(() => { document.body.querySelector(".vp-filters")!.dispatchEvent(new Event("pointerdown", { bubbles: true })); });
    expect(document.body.querySelector(".kg-pop")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("закрытие окна возвращает фокус на кнопку, которой оно открыто", async () => {
    const { opener } = await mount();
    await act(() => { render(null, host!.lastElementChild!); });
    expect(document.activeElement).toBe(opener);
  });
});

it("валюта пересчитывает вкладки, сохраняет запрос и не выбирает модель", async () => {
  const { onPick } = await mount();
  const search = document.querySelector<HTMLInputElement>(".vp-search")!;
  const currency = (value: string) => document.querySelector<HTMLInputElement>(`.vp-currency input[value="${value}"]`)!;
  const total = () => [...document.querySelectorAll(".vp-tab-count")].reduce((n, el) => n + Number(el.textContent), 0);
  expect(currency("all").checked).toBe(true);
  for (const value of ["rub", "usd", "all"]) {
    await act(() => { currency(value).click(); });
    expect(total()).toBe(items.filter(item => value === "all" || item.currency === value).length);
  }
  await act(() => {
    search.value = "ЗиЛ-130";
    search.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(() => { currency("usd").click(); });
  expect(search.value).toBe("ЗиЛ-130");
  expect(total()).toBe(0);
  await act(() => { currency("rub").click(); });
  expect(total()).toBeGreaterThan(0);
  expect(onPick).not.toHaveBeenCalled();
});

it("навыки экскаватора доступны в быстрой сортировке и сбрасываются при смене вида", async () => {
  await mount();
  await openKind();
  const kind = catLabel(ru, "ru", catalog.cats, "excavator");
  await act(() => { gridButtons().find((b) => b.querySelector(".kg-name")?.textContent === kind)!.click(); });
  const quick = [...document.querySelectorAll<HTMLButtonElement>(".vp-quick-btn")];
  expect(quick.every((button) => button.querySelector(".vp-quick-arrow"))).toBe(true);
  const excavator = quick.find((b) => b.textContent?.startsWith("Экскаватор"))!;
  expect(quick.some((b) => b.textContent?.startsWith("Бульдозер"))).toBe(true);
  await act(() => { excavator.click(); });
  expect(excavator.textContent).toContain("↓");
  await act(() => { excavator.click(); });
  expect(excavator.textContent).toContain("↑");
  await openKind();
  await act(() => { gridButtons()[0]!.click(); });
  expect(document.querySelectorAll(".vp-quick-btn")).toHaveLength(3);
  expect(document.querySelector(".vp-quick-btn")!.getAttribute("aria-pressed")).toBe("true");
});

it("пояснение линии на недоступной вкладке", async () => {
  await mount(true);
  expect(document.querySelector(".veh-picker .dep-note")).toBeNull();
  const tab = document.querySelector<HTMLButtonElement>('.vp-tab[aria-disabled="true"]')!;
  expect(tab.title).toBe("");
  await act(() => { tab.focus(); });
  expect(document.querySelector('[role="tooltip"]')?.textContent).toContain("Автозавод");
});

it("полное название вида в подсказке только при обрезке", async () => {
  await mount();
  await openKind();
  const button = gridButtons()[1]!;
  const label = button.querySelector(".kg-name")!;
  await act(() => { button.focus(); });
  expect(document.querySelector('[role="tooltip"]')).toBeNull();
  await act(() => { button.blur(); });
  Object.defineProperty(label, "scrollWidth", { value: 200 });
  await act(() => { button.focus(); });
  expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(label.textContent);
});
