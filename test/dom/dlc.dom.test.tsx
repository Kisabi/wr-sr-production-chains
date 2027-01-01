// @vitest-environment happy-dom
// «Какие DLC есть» (S-79) в настоящем DOM: окно техники не показывает модели выключенного DLC (и поиск их не находит, числа вкладок
// считаются без них); выбранное здание выключенного DLC в списке производителя — серое, с меткой «Нужен DLC …»; «Добавить шахту…».
import { readFileSync } from "node:fs";
import { render } from "preact";
import { useState } from "preact/hooks";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DlcId, GameData } from "../../src/core";
import { dicts } from "../../src/i18n";
import { DepositsBlock } from "../../src/ui/components/Deposits";
import { Producer } from "../../src/ui/components/Settings";
import { VehiclePicker } from "../../src/ui/components/VehiclePicker";
import { depositsView, type DepositsInput } from "../../src/ui/deposits";
import { emptySettings, producerChoices, setDlc } from "../../src/ui/settings";
import { catLabel, pickerItems, resetRememberedTab } from "../../src/ui/vehiclePicker";
import type { VehiclesFile } from "../../src/ui/vehiclesData";

const ru = dicts.ru;
const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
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

const mountNode = () => {
  host = document.createElement("div");
  document.body.append(host);
  return host;
};
const tick = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const type = async (input: HTMLInputElement, value: string) => {
  await act(() => {
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

describe("окно выбора техники", () => {
  async function mount(dlcs: DlcId[] | undefined, tab: string) {
    const opener = document.createElement("button");
    document.body.append(opener);
    await act(() => {
      render(
        <VehiclePicker t={ru} lang="ru" items={items} empty="" year={1960} card={() => null} catName={(id) => catLabel(ru, "ru", catalog.cats, id)}
          {...(dlcs ? { dlcs } : {})} returnFocusTo={{ current: opener }} onPick={vi.fn()} onClose={vi.fn()} />,
        mountNode(),
      );
    });
    await act(() => new Promise<void>((r) => requestAnimationFrame(() => r())));
    // Вкладка модели, с которой работает тест.
    const tabBtn = [...document.body.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((b) => b.id.endsWith(tab) || b.textContent?.startsWith(tab));
    if (tabBtn) await act(() => { tabBtn.click(); });
  }
  const model = items.find((i) => i.dlc === "dlc3" && i.tab === "vehicle")!;
  const titles = () => [...document.body.querySelectorAll(".vp-opt-title")].map((e) => e.textContent);
  const counts = () => [...document.body.querySelectorAll(".vp-tab")].map((b) => Number(b.querySelector(".vp-tab-count")!.textContent));

  it("модель ES: при включённом ES находится поиском, при выключенном — нет", async () => {
    await mount(undefined, "vehicle");
    await type(document.body.querySelector<HTMLInputElement>(".vp-search")!, model.name);
    expect(titles()).toContain(model.name);
    render(null, host!);
    host!.remove();
    host = null;
    document.body.innerHTML = "";
    resetRememberedTab();
    await mount(["dlc5"], "vehicle");
    await type(document.body.querySelector<HTMLInputElement>(".vp-search")!, model.name);
    expect(titles()).not.toContain(model.name);
  });

  it("числа вкладок считаются без моделей выключенного DLC", async () => {
    await mount(undefined, "vehicle");
    const all = counts();
    render(null, host!);
    host!.remove();
    host = null;
    document.body.innerHTML = "";
    await mount(["dlc3"], "vehicle");
    const noSp = counts();
    const sp = items.filter((i) => i.dlc === "dlc5").length;
    expect(sp).toBeGreaterThan(0);
    expect(all.reduce((a, b) => a + b, 0) - noSp.reduce((a, b) => a + b, 0)).toBe(sp);
  });
});

describe("список производителя в «Настройках»", () => {
  const opts = { year: 1960, quality: 1 };
  async function open(s: ReturnType<typeof emptySettings>, resource: string) {
    const choice = producerChoices(data, s, opts, "ru", undefined, true).find((c) => c.resource === resource)!;
    await act(() => {
      render(<Producer t={ru} choice={choice} onProducer={vi.fn()} onClearProducer={vi.fn()} />, mountNode());
    });
    await act(() => { host!.querySelector<HTMLButtonElement>("button.sel-trigger")!.click(); });
    await tick();
    return [...document.body.querySelectorAll<HTMLElement>(".sel-opt")];
  }

  it("здание выключенного DLC скрыто из списка", async () => {
    const s = setDlc(emptySettings(), "dlc3", false);
    const rows = await open(s, "chemicals");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.some((r) => r.title === "dlc3:chemical_plant")).toBe(false);
    expect(rows.some((r) => r.classList.contains("sel-muted"))).toBe(false);
  });

  it("выбранное здание выключенного DLC остаётся серым, с меткой «Нужен DLC Early Start»; выбор не потерян", async () => {
    const s = { ...setDlc(emptySettings(), "dlc3", false), recipe: { chemicals: "dlc3:chemical_plant" } };
    const rows = await open(s, "chemicals");
    const muted = rows.filter((r) => r.classList.contains("sel-muted"));
    expect(muted.length).toBe(1);
    expect(muted[0]!.title).toBe("");
    expect(muted[0]!.getAttribute("aria-description")).toBe("dlc3:chemical_plant");
    expect(muted[0]!.textContent).toContain("Нужен DLC Early Start");
    expect(muted[0]!.getAttribute("aria-selected")).toBe("true");
    // Кнопка списка тоже показывает метку.
    expect(host!.querySelector(".sel-trigger")!.textContent).toContain("Нужен DLC Early Start");
  });

  it("при включённом DLC метки и серых пунктов нет", async () => {
    const rows = await open({ ...emptySettings(), recipe: { chemicals: "dlc3:chemical_plant" } }, "chemicals");
    expect(rows.some((r) => r.classList.contains("sel-muted"))).toBe(false);
    expect(document.body.textContent).not.toContain("Нужен DLC");
  });
});

describe("«Добавить шахту…»", () => {
  const block = (dlcs: DlcId[], input = {}) => (
    <DepositsBlock t={ru} view={depositsView(data, input, [], "50", {}, {}, "ru", dlcs)} general="50" rawExcluded={false} onChange={vi.fn()} />
  );
  async function openAdd(dlcs: DlcId[], input = {}) {
    await act(() => { render(block(dlcs, input), mountNode()); });
    await act(() => { host!.querySelector<HTMLButtonElement>(".dep-open")!.click(); });
    const trigger = document.querySelector<HTMLButtonElement>(".dep-add-mine button.sel-trigger")!;
    await act(() => { trigger.click(); });
    await tick();
    return [...document.body.querySelectorAll<HTMLElement>(".sel-opt")].map((r) => r.title);
  }

  it("карточки доступны сразу, добавление переводит фокус и сохраняет соседнюю шахту", async () => {
    function Editor() {
      const [input, setInput] = useState<DepositsInput>({});
      const view = depositsView(data, input, ["vanilla:coal_mine"], "50", {}, {}, "ru", []);
      return <DepositsBlock t={ru} view={view} general="50" rawExcluded={false} onChange={setInput} />;
    }
    const click = (selector: string) => act(() => { document.querySelector<HTMLElement>(selector)!.click(); });
    await act(() => { render(<Editor />, mountNode()); });
    await click(".dep-open");
    await click(".dep-add");
    await type(document.querySelector<HTMLInputElement>(".dep-pct")!, "73");
    await click(".dep-add-mine button");
    await tick();
    await click('.sel-opt[title="vanilla:oil_mine"]');
    await tick();
    expect(document.querySelectorAll(".dep-body")).toHaveLength(2);
    expect(document.activeElement === document.querySelector(".dep-outside .dep-count")).toBe(true);
    expect(document.querySelector<HTMLInputElement>(".dep-type:not(.dep-outside) .dep-pct")!.value).toBe("73");
  });

  it("шахты выключенного DLC скрыты из списка добавления", async () => {
    const off = await openAdd(["dlc5"]);
    expect(off).toContain("vanilla:coal_mine");
    expect(off).not.toContain("dlc3:mine_coal");
  });

  it("при включённом DLC шахта ES в списке есть", async () => {
    expect(await openAdd(["dlc3", "dlc5"])).toContain("dlc3:mine_coal");
  });

  it("уже заданная шахта выключенного DLC — строка серого вида с меткой «Нужен DLC Early Start»", async () => {
    const input = { "dlc3:mine_coal": { groups: [{ count: "2", quality: "50" }], rest: "" } };
    await act(() => { render(block(["dlc5"], input), mountNode()); });
    await act(() => { host!.querySelector<HTMLButtonElement>(".dep-open")!.click(); });
    const row = document.querySelector<HTMLElement>("li.dep-needs-dlc")!;
    expect(row).not.toBeNull();
    expect(row.textContent).toContain("Нужен DLC Early Start");
  });
});
