// @vitest-environment happy-dom
// Шаг 6в: карточки «Что подключить» кликабельны целиком (щелчок и Enter), подсказки не уводят.
import { readFileSync } from "node:fs";
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { calculateChain, type ChainInput, type GameData } from "../../src/core";
import { dicts } from "../../src/i18n";
import { Summary } from "../../src/ui/components/Results";
import { toViewModel } from "../../src/ui/viewModel";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const ru = dicts.ru;
const uranium: ChainInput = { targets: [{ resource: "yellowcake", perDay: 1.71 }], year: 1990, quality: 1, recipe: { yellowcake: "vanilla:uranium_processing" }, imports: [] };
const vm = toViewModel(calculateChain(data, uranium), data, "ru");

let host: HTMLElement | null = null;
afterEach(() => {
  if (host) render(null, host);
  host?.remove();
  host = null;
  document.body.innerHTML = "";
});

async function mount() {
  const calls: string[] = [];
  host = document.createElement("div");
  document.body.append(host);
  await act(() => {
    render(<Summary t={ru} vm={vm} connect={{ onSection: (s) => calls.push(s) }} />, host!);
  });
  return calls;
}
const card = (id: string) => host!.querySelector<HTMLElement>(`[data-connect="${id}"]`)!;

describe("карточки «Что подключить»", () => {
  it("щелчок по карточке — переход в её раздел", async () => {
    const calls = await mount();
    for (const id of ["power", "water", "waste"]) {
      await act(() => {
        card(id).querySelector<HTMLElement>(".connect-card-title")!.click();
      });
    }
    expect(calls).toEqual(["power", "water", "waste"]);
    expect(card("power").getAttribute("role")).toBe("link");
    expect(card("power").tabIndex).toBe(0);
  });

  it("Enter и пробел на карточке — переход; другие клавиши — нет", async () => {
    const calls = await mount();
    const key = (el: HTMLElement, k: string) => act(() => { el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })); });
    await key(card("water"), "Enter");
    await key(card("power"), " ");
    await key(card("power"), "a");
    expect(calls).toEqual(["water", "power"]);
  });

  it("значок подсказки: щелчок и Enter на нём не уводят, подсказка открывается", async () => {
    const calls = await mount();
    const tip = card("power").querySelector<HTMLElement>(".info-tip")!;
    expect(tip).toBeTruthy();
    await act(() => {
      tip.click();
    });
    await act(() => {
      tip.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    expect(calls).toEqual([]);
    expect(document.body.querySelector('[role="tooltip"]')).toBeTruthy();
  });
});
