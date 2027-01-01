// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, expect, it } from "vitest";
import { calculateChain, type GameData } from "../../src/core";
import { dicts } from "../../src/i18n";
import { Scheme } from "../../src/ui/components/Scheme";
import { toViewModel } from "../../src/ui/viewModel";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const host = document.createElement("div");
afterEach(() => {
  render(null, host);
  host.remove();
});
const click = (el: Element) => act(() => {
  el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
});
const key = (el: Element, key: string) => act(() => {
  el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
});

for (const lang of ["ru", "en"] as const) {
  it(lang + " · поток древесины сохраняет выделение, фон и Esc снимают его", async () => {
    document.body.append(host);
    const result = calculateChain(data, { targets: [{ resource: "chemicals", perDay: 1 }],
      year: 1960, quality: 0.6, imports: [], recipe: {}, excludeRaw: false, existing: { wood: 0.1 } });
    const vm = toViewModel(result, data, lang);
    const cards = Object.fromEntries(vm.buildings.map(b => [b.id!, b.card]));
    await act(() => {
      render(<Scheme t={dicts[lang]} lang={lang} data={data} result={result} cards={cards}
        nameMode="iconName" showWater={false} onShowWater={() => {}} />, host);
    });
    const expand = host.querySelector<HTMLButtonElement>(".scheme-expand")!;
    await click(expand);
    const plant = host.querySelector('[data-node="b:vanilla:chemical_plant"]')!;
    const link = [...host.querySelectorAll<SVGPathElement>(".scheme-link")].find(el =>
      el.getAttribute("aria-label")?.startsWith(data.resources.wood!.names[lang]!))!;
    expect(link.getAttribute("tabindex")).toBe("0");
    expect(plant.getAttribute("tabindex")).toBe("0");
    await click(plant);
    for (const p of host.querySelectorAll<SVGPathElement>(".scheme-link")) {
      const d = p.getAttribute("d")!;
      const start = d.match(/^M([^,]+),[^H]+H([^C]+)C/)!;
      expect(Number(start[2]) - Number(start[1])).toBeCloseTo(6);
      expect(d.endsWith("h6")).toBe(true);
      expect(p.previousElementSibling!.getAttribute("d")).toBe(d);
      expect(Number(p.previousElementSibling!.getAttribute("stroke-width"))).toBeCloseTo(Number(p.getAttribute("stroke-width")) + 1);
    }
    await click(link);
    expect(plant.getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector(".hcard")?.textContent).toContain(data.resources.wood!.names[lang]);
    await key(link, "Escape");
    expect(document.querySelector(".hcard")).toBeNull();
    expect(plant.getAttribute("aria-pressed")).toBe("true");
    await key(link, "Escape");
    expect(plant.getAttribute("aria-pressed")).toBe("false");
    expect(expand.getAttribute("aria-expanded")).toBe("true");
    await key(link, "Escape");
    expect(document.activeElement).toBe(expand);
    expect(expand.getAttribute("aria-expanded")).toBe("false");
    await click(plant);
    await key(link, "Enter");
    expect(document.querySelector(".hcard")).toBeTruthy();
    await key(link, " ");
    expect(plant.getAttribute("aria-pressed")).toBe("true");
    await click(host.querySelector(".scheme-svg")!);
    expect(plant.getAttribute("aria-pressed")).toBe("false");
  });
}
