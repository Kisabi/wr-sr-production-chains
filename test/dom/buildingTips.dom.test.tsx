// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, expect, it } from "vitest";
import { calculateChain, type ChainInput, type GameData } from "../../src/core";
import { dicts } from "../../src/i18n";
import { BuildingsTable } from "../../src/ui/components/Results";
import { BuildingCardView } from "../../src/ui/components/Cards";
import { dailyFlow } from "../../src/ui/names";
import { toViewModel } from "../../src/ui/viewModel";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const host = document.createElement("div");
const noop = () => {};
beforeEach(() => { document.body.append(host); });
afterEach(() => { render(null, host); host.remove(); });

for (const lang of ["ru", "en"] as const) {
  const t = dicts[lang];
  const show = async (patch: Partial<ChainInput>, detail: boolean) => {
    const result = calculateChain(data, {
      targets: [], year: 1960, quality: 1, exactLoad: true, excludeRaw: true, imports: [], recipe: {}, ...patch,
    });
    const vm = toViewModel(result, data, lang, { flow: { year: 1960, quality: 1 } });
    await act(() => { render(<BuildingsTable t={t} vm={vm} detail={detail} nameMode="iconName"
      onProducer={noop} onResetProducer={noop} onExactRow={noop} />, host); });
    return vm;
  };
  const open = async (trigger: HTMLElement) => {
    await act(() => { trigger.focus(); });
    return document.getElementById(trigger.getAttribute("aria-describedby")!)!;
  };

  it(lang + " · модели и текущий расход линии в одной подсказке", async () => {
    for (const detail of [false, true]) {
      for (const rate of [1, 3]) {
        const vm = await show({ vehicles: [
          { model: "A", line: "vehicle", unitsPerDay: rate, workDays: 70, resources: { steel: 2, fabric: 0.00001 } },
          { model: "B", line: "vehicle", unitsPerDay: 1, workDays: 80, resources: { steel: 3 } },
        ] }, detail);
        const trigger = host.querySelector<HTMLElement>(".out-veh-sum")!;
        const box = await open(trigger);
        expect(box.querySelectorAll(".line-tip tbody tr")).toHaveLength(2);
        expect(box.querySelector(".line-needs")?.textContent).toBe(t.lineNeeds);
        const values = [...box.querySelectorAll(".hcard-flows li .num")].map(el => el.textContent);
        expect(values).toEqual([dailyFlow(data, "steel", 2 * rate + 3, lang), dailyFlow(data, "fabric", rate * 0.00001, lang)]);
        expect(trigger.getAttribute("aria-label")).toContain(values[0]);
        const card = vm.buildings.find(r => r.output?.lineNeeds?.length)!.card!;
        const factory = document.createElement("div");
        render(<BuildingCardView t={t} c={card} />, factory);
        expect(factory.querySelector(".line-materials")?.textContent).toBe(t.lineNeeds);
        expect([...factory.querySelectorAll(".line-materials + ul li .num")].map(el => el.textContent)).toEqual(values);
        render(null, factory);
        await act(() => { trigger.blur(); });
      }
    }
  });

  it(lang + " · прокрутка к фокусу сохраняет подсказку до смещения ячейки", async () => {
    await show({ targets: [{ resource: "fuel", perDay: 25 }] }, false);
    const cell = host.querySelector<HTMLElement>("tbody td.num > .tip")!;
    let top = 400;
    cell.getBoundingClientRect = () => new DOMRect(100, top, 40, 20);
    const card = await open(cell);
    const scroll = () => act(() => { window.dispatchEvent(new Event("scroll")); });
    await scroll();
    expect(card.isConnected).toBe(true);
    top -= 50;
    await scroll();
    expect(card.isConnected).toBe(false);
  });

  it(lang + " · совместный НПЗ, вода, мощность и энергия с границей итога", async () => {
    const id = "vanilla:oil_rafinery_v2";
    for (const detail of [false, true]) {
      const vm = await show({ targets: [{ resource: "fuel", perDay: 25 }, { resource: "bitumen", perDay: 10 }],
        recipe: { fuel: id, bitumen: id } }, detail);
      const row = vm.buildings.find(r => r.id === id)!;
      const i = row.output!.main.findIndex(m => m.resource === "bitumen");
      const output = host.querySelectorAll<HTMLElement>("tbody tr:first-child .out-text")[i]!;
      const box = await open(output);
      expect([...box.querySelectorAll("td")].slice(0, 3).map(el => el.textContent)).toEqual(
        [10, 15, 5].map(amount => dailyFlow(data, "bitumen", amount, lang)));
      const nums = output.closest("tr")!.querySelectorAll<HTMLElement>("td.num > .tip");
      const water = await open(nums[1]!);
      expect(water.textContent).toContain(t.tipIndustrial);
      expect(water.textContent).toContain(t.colPerDayM3);
      const power = await open(nums[nums.length - 1]!);
      expect(power.textContent).toContain(row.totalMW.text + " " + t.unitMW);
      expect(power.textContent).toContain(row.totalMWh.text + " " + t.summaryPowerMWhUnit);
      const total = await open(host.querySelector<HTMLElement>("tfoot td:last-child .tip")!);
      expect(total.textContent).toContain("≥");
      expect(total.textContent).toContain(t.powerMinNote);
      expect(total.textContent).toContain(t.rawPowerNote);
    }
  });
}
