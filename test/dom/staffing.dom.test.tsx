// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, expect, it } from "vitest";
import { calculateChain, emptyChainResult, type ChainInput, type GameData } from "../../src/core";
import { staffSubtotal } from "../../src/core/staffing";
import { dicts } from "../../src/i18n";
import { BuildingsTable, Summary } from "../../src/ui/components/Results";
import { toViewModel } from "../../src/ui/viewModel";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const host = document.createElement("div");
beforeEach(() => { document.body.append(host); });
afterEach(() => {
  render(null, host);
  host.remove();
});
const run = (resource: string, perDay: number, patch: Partial<ChainInput> = {}) =>
  calculateChain(data, { targets: [{ resource, perDay }], year: 1960, quality: 1, exactLoad: true,
    imports: [], excludeRaw: true, recipe: {}, ...patch });
const noop = () => {};

for (const lang of ["ru", "en"] as const) {
  const t = dicts[lang];
  it(lang + " · профессии суммируются один раз, карточка закрывается по Esc и снаружи", async () => {
    const vm = toViewModel(run("nuclearfuel", 0.1, { recipe: { nuclearfuel: "vanilla:nuclear_fuel_plant" } }), data, lang);
    for (const detail of [false, true]) {
      await act(() => { render(<BuildingsTable t={t} vm={vm} detail={detail} nameMode="iconName"
        onProducer={noop} onResetProducer={noop} onExactRow={noop} />, host); });
      const tip = [...host.querySelectorAll<HTMLElement>("td.num .tip")].find(el => el.getAttribute("aria-label")?.includes(t.staffPair))!;
      await act(() => { tip.focus(); });
      const table = document.querySelector<HTMLTableElement>(".building-tip table")!;
      expect([...table.rows].map(row => [...row.cells].map(cell => cell.textContent))).toEqual([
        [t.staffCategory, t.staffRequired, t.staffPositions],
        [t.staffWorkers, "53", "100"], [t.staffSpecialists, "74", "140"], [t.totalRow, "127", "240"],
      ]);
      await act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
      expect(document.querySelector(".building-tip")).toBeNull();
      await act(() => { tip.blur(); });
      await act(() => { tip.focus(); });
      expect(document.querySelector(".building-tip")).not.toBeNull();
      await act(() => { document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); });
      expect(document.querySelector(".building-tip")).toBeNull();
      await act(() => { tip.blur(); });
    }
  });
  it(lang + " · сводка раскрывается, обновляется и не сворачивает коммуникации", async () => {
    const r = run("fabric", 7.5, { utilities: { power: "vanilla:powerplant_nuclear_single" },
      wastePath: { incinerator: "vanilla:incinerator_powerplant" } });
    const mount = (result: typeof r) => act(() => { render(<Summary t={t} vm={toViewModel(result, data, lang)} />, host); });
    await mount(r);
    const button = host.querySelector<HTMLButtonElement>(".staff-card")!;
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.textContent).toContain(t.summaryWorkers);
    expect(button.textContent).toContain(t.staffRatio);
    const { chain, processing, power, sewage, required, places } = r.staffing;
    expect(button.querySelector(".card-value")!.textContent).toBe(required.total + " / " + places.total);
    expect(required.total).toBeGreaterThan(r.totals.workers);
    await act(() => button.click());
    expect(button.getAttribute("aria-expanded")).toBe("true");
    const panel = document.getElementById(button.getAttribute("aria-controls")!)!;
    const rows = [...panel.querySelectorAll("tbody tr")];
    expect(rows.map(row => row.querySelector("th")!.textContent)).toEqual([t.staffChain, t.staffWater, t.staffWaste, t.staffPower, t.utilSewageTitle]);
    const water = (id: string) => ["water", "drinking_water"].some(key => r.nodes[key]?.producerId === id);
    const industry = staffSubtotal(chain.groups.filter(g => !water(g.buildingId)));
    const supply = staffSubtotal(chain.groups.filter(g => water(g.buildingId)));
    expect(rows.map(row => row.querySelector("td")!.textContent)).toEqual([industry, supply, processing, power, sewage].map(
      s => s.required.total + " / " + s.places.total));
    expect(rows[3].lastElementChild!.textContent).toBe("20 / 20");
    expect(panel.querySelector("tfoot td")!.textContent).toBe(button.querySelector(".card-value")!.textContent);
    expect(host.querySelectorAll(".connect-card")).toHaveLength(3);
    await mount(emptyChainResult());
    expect(panel.querySelector("tfoot td")!.textContent).toBe("0 / 0");
    await act(() => button.click());
    expect(host.querySelector(".staff-breakdown")).toBeNull();
    expect(host.querySelectorAll(".connect-card")).toHaveLength(2); // Пустая цепочка без модели отходов.
  });

  it(lang + " · подсказки штата в обоих видах таблицы", async () => {
    const vm = toViewModel(run("fabric", 7.5), data, lang);
    for (const detail of [false, true]) {
      await act(() => { render(<BuildingsTable t={t} vm={vm} detail={detail} nameMode="iconName"
        onProducer={noop} onResetProducer={noop} onExactRow={noop} />, host); });
      const tip = [...host.querySelectorAll<HTMLElement>("td.num .tip")].find(el => el.getAttribute("aria-label")?.includes(t.staffEven))!;
      expect(tip.textContent).toBe("150");
      await act(() => tip.focus());
      const text = document.getElementById(tip.getAttribute("aria-describedby")!)!.textContent;
      expect(text).toContain(t.staffEven + " · 75 + 75");
      expect(text).toContain(t.staffSequence + " · 100 + 50");
      expect(text).toContain("200");
      await act(() => tip.blur());
    }
  });

  it(lang + " · 500 мест при полной мощности и при работе по спросу", () => {
    const id = "vanilla:oil_rafinery_v2";
    for (const exactLoad of [true, false]) {
      const vm = toViewModel(run("fuel", 100, { exactLoad, recipe: { fuel: id } }), data, lang);
      const refinery = vm.buildings.find(b => b.id === id)!;
      expect(refinery.workers).toBe(exactLoad ? "400" : "500");
      expect(refinery.staffTip![0]).toMatch(exactLoad ? /400.*500/ : /500.*500/);
      expect(vm.total.workers).toBe(refinery.workers);
    }
  });

  it(lang + " · две профессии, отдельные залежи, постоянная техника", () => {
    const id = "vanilla:nuclear_fuel_plant";
    const nuclear = toViewModel(run("nuclearfuel", 0.1, { recipe: { nuclearfuel: id } }), data, lang);
    const tip = nuclear.buildings.find(b => b.id === id)!.staffTip!;
    expect(tip).toContain(t.staffPair);
    expect(tip).toContain(t.staffEven + " · (27 + 38) + (26 + 36)");
    expect(tip).toContain(t.staffSequence + " · (50 + 70) + (3 + 4)");
    const mine = "vanilla:coal_mine";
    const coal = run("rawcoal", 840, { excludeRaw: false, recipe: { rawcoal: mine },
      deposits: { [mine]: { groups: [{ quality: 0.9, count: 1 }], rest: 0.6 } } });
    const groups = toViewModel(coal, data, lang).buildings.find(b => b.id === mine)!.staffTip!;
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatch(/90.*134.*220/);
    expect(groups[1]).toMatch(/60.*134.*220/);
    const quarry = "vanilla:gravel_mine_big";
    const gravel = run("rawgravel", 70, { excludeRaw: false, recipe: { rawgravel: quarry },
      machines: { [quarry]: { vehicleId: "vanilla:service_exvacator_e10011", count: 1, noWorkers: false } } });
    const machine = toViewModel(gravel, data, lang).buildings.find(b => b.id === quarry)!.staffTip!;
    expect(machine).toContain(t.staffMachine);
    expect(machine[0]).toMatch(/0.*100/);
    const unmanned = run("rawgravel", 70, { excludeRaw: false, recipe: { rawgravel: quarry },
      machines: { [quarry]: { vehicleId: "vanilla:service_exvacator_e10011", count: 1, noWorkers: true } } });
    const row = toViewModel(unmanned, data, lang).buildings.find(b => b.id === quarry)!;
    expect(row.staffBreakdown?.total.required).toBe("0");
    expect(row.staffNotes).toContain(t.machineNoWorkersHint);
    expect(row.staffNotes).not.toContain(t.staffMachine);
  });

  it(lang + " · полный резерв воды, в итоге только производитель явной цели", () => {
    for (const resource of ["water", "fabric"]) {
      const vm = toViewModel(run(resource, 70, { excludeRaw: false }), data, lang);
      const well = vm.buildings.find(r => r.resource === "water")!;
      expect(!!well.well).toBe(resource !== "water");
      expect(well.staffNotes).toContain(t.staffReserve);
      expect(well.staffBreakdown?.total.required).toBe(well.staffBreakdown?.total.places);
      expect(vm.total.staffBreakdown?.total.required).toBe(vm.total.workers);
    }
  });
}
