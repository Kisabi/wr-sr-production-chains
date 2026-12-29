// @vitest-environment happy-dom
// 2.3.0, шаг 3, в настоящем DOM: кнопка «Сбросить режимы вне цепочки» (S-60), значок источника «Уже есть» с title и aria-label (S-89),
// неактивный флажок «Покрывает нужды» у цели, которая ввозится из-за выключенного DLC (S-111), подпись причины импорта «нужен DLC» (S-113),
// строка статистики во вкладке «Ресурсы» (Q15а).
import { readFileSync } from "node:fs";
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { calculateChain, type DlcId, type GameData } from "../../src/core";
import { dicts } from "../../src/i18n";
import { ResourcesTab } from "../../src/ui/components/Results";
import { ModeButton, type ModeActions } from "../../src/ui/components/ResourceMode";
import { buildChainInput } from "../../src/ui/chainInput";
import { formatTons } from "../../src/ui/format";
import { emptySettings, setDlc } from "../../src/ui/settings";
import { noProducerResources, resetModes, type ResourceModes } from "../../src/ui/targets";
import { toViewModel } from "../../src/ui/viewModel";

const ru = dicts.ru;
const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const css = readFileSync("src/styles/app.css", "utf8");

let host: HTMLElement | null = null;
afterEach(() => {
  if (host) render(null, host);
  host?.remove();
  host = null;
  document.body.innerHTML = "";
});

interface Opts { modes?: ResourceModes; stats?: Record<string, number>; dlcs?: DlcId[]; targets?: { resource: string; perDay: number; coversChain?: boolean }[]; covers?: string[] }
function build(o: Opts = {}) {
  const modes = o.modes ?? {};
  const stats = o.stats ?? {};
  const settings = o.dlcs ? { ...emptySettings(), dlcs: o.dlcs } : emptySettings();
  const input = buildChainInput({ targets: o.targets ?? [{ resource: "alumina", perDay: 20 }], year: 1960, quality: 0.6, settings, recipe: { alumina: "vanilla:alumina_plant" }, modes, stats });
  const result = calculateChain(data, input);
  const vm = toViewModel(result, data, "ru", { modes, stats, dlcs: settings.dlcs });
  return { vm, result };
}

async function mount(o: Opts, patch: Partial<ModeActions> = {}) {
  const { vm } = build(o);
  const actions: ModeActions = {
    modes: o.modes ?? {}, stats: o.stats ?? {}, format: (v) => formatTons(v, "ru"), goals: new Set(vm.goals), noProducer: noProducerResources(data, o.dlcs),
    onMode: vi.fn(), covers: new Set(o.covers ?? []), onCovers: vi.fn(), ...patch,
  };
  const line = { text: "Статистика на 14.10.2053 (сейв), среднее за 365 дн.", autofill: true, onAutofill: vi.fn(), exportFree: false, onExportFree: vi.fn() };
  host = document.createElement("div");
  document.body.append(host);
  await act(() => { render(<ResourcesTab t={ru} rows={vm.resources} mode={actions} stats={line} settingsHref="#s" />, host!); });
  return { vm, actions };
}

describe("«Сбросить режимы вне цепочки» (S-60)", () => {
  // Ресурс вне цепочки: у него ручная запись, в цепочке его нет.
  const modes: ResourceModes = { rawbauxite: { mode: "existing", amount: "", all: true }, bauxite: { mode: "import" } };
  const button = () => [...document.querySelectorAll<HTMLButtonElement>("button.res-reset-outside")];

  it("кнопка стоит в группе «Не в цепочке» и передаёт только ресурсы этой группы", async () => {
    const { vm, actions } = await mount({ modes }, { onResetOutside: vi.fn() });
    const outside = vm.resources.filter((r) => r.group === "outside").map((r) => r.resource);
    expect(outside).toContain("rawbauxite");
    expect(outside).not.toContain("bauxite");
    expect(button().length).toBe(1);
    expect(button()[0]!.textContent).toBe(ru.resResetOutside);
    expect(button()[0]!.closest("tr.res-group")!.textContent).toContain(ru.resGroupOutside);
    await act(() => { button()[0]!.click(); });
    expect(actions.onResetOutside).toHaveBeenCalledTimes(1);
    expect(actions.onResetOutside).toHaveBeenCalledWith(outside);
  });

  it("нет записей вне цепочки — нет группы и кнопки", async () => {
    await mount({ modes: { bauxite: { mode: "import" } } }, { onResetOutside: vi.fn() });
    expect(button().length).toBe(0);
  });

  it("resetModes убирает записи только перечисленных ресурсов; ничего не убрано — тот же объект", () => {
    expect(resetModes(modes, ["rawbauxite"])).toEqual({ bauxite: { mode: "import" } });
    expect(resetModes(modes, ["nothing"])).toBe(modes);
    expect(resetModes({}, ["rawbauxite"])).toEqual({});
  });
});

describe("значок источника «Уже есть» (S-89)", () => {
  it("ручная запись: значок «р» рядом с числом, расшифровка в title и aria-label", async () => {
    await mount({ modes: { bauxite: { mode: "existing", amount: "5", all: false } } });
    const mark = document.querySelector<HTMLElement>(".src-mark-manual")!;
    expect(mark).not.toBeNull();
    expect(mark.textContent).toBe(ru.resSrcManualMark);
    expect(mark.title).toBe(`${ru.resSrcManual}: ${ru.resSrcManualHint}`);
    expect(mark.getAttribute("aria-label")).toBe(mark.title);
    expect(mark.closest("td")!.className).toContain("res-existing");
  });
  it("статистика: значок «с», у режима «Всё» значок тоже есть", async () => {
    await mount({ stats: { bauxite: 5 } });
    const mark = document.querySelector<HTMLElement>(".src-mark-stats")!;
    expect(mark.textContent).toBe(ru.resSrcStatsMark);
    expect(mark.title).toBe(`${ru.resSrcStats}: ${ru.resSrcStatsHint}`);
    document.body.innerHTML = "";
    await mount({ modes: { bauxite: { mode: "existing", amount: "", all: true } } });
    expect(document.querySelector(".src-mark-manual")).not.toBeNull();
  });
  it("без «Уже есть» значка нет", async () => {
    await mount({});
    expect(document.querySelector(".src-mark")).toBeNull();
  });
});

describe("строка статистики в одну строку (Q15а)", () => {
  it("переключатели и ссылка в Настройки в одной строке; в CSS — без переноса, текст сжимается с многоточием", async () => {
    await mount({});
    const bar = document.querySelector(".stats-bar")!;
    expect(bar.querySelectorAll('input[role="switch"]').length).toBe(2);
    expect(bar.querySelector("a.stats-settings")).not.toBeNull();
    expect(css).toMatch(/\.resources \.stats-bar \{[^}]*flex-wrap: nowrap/);
    expect(css).toMatch(/\.stats-text[^{]*\{[^}]*text-overflow: ellipsis/);
  });
  it("пояснение «история короткая» — в подсказке «i», а не отдельной плашкой", async () => {
    const { vm } = build({});
    host = document.createElement("div");
    document.body.append(host);
    const line = { text: "Статистика", short: "История 100 дн.: меньше года", autofill: true, onAutofill: vi.fn(), exportFree: false, onExportFree: vi.fn() };
    await act(() => { render(<ResourcesTab t={ru} rows={vm.resources} stats={line} settingsHref="#s" />, host!); });
    expect(document.querySelector(".stats-bar .dep-note")).toBeNull();
    expect(document.querySelector(".stats-bar .info-tip")).not.toBeNull();
  });
});

it("A3 — явный импорт сохраняется, даже если без DLC он был бы автоматическим", async () => {
  const targets = [{ resource: "kerosene", perDay: 5 }];
  const onMode = vi.fn();
  const { actions } = await mount({ dlcs: ["dlc3"], modes: { kerosene: { mode: "build" } } }, { onMode });
  expect(actions.noProducer?.has("kerosene")).toBe(true);
  await act(() => { render(<ModeButton t={ru} actions={actions} resource="kerosene" name="Керосин" unit="т/день" labeled />, host!); });
  await act(() => document.querySelector<HTMLButtonElement>(".mode-btn")!.click());
  await act(() => document.querySelectorAll<HTMLButtonElement>(".mode-seg button")[2]!.click());
  expect(onMode).toHaveBeenCalledWith("kerosene", { mode: "import" });
  const restored = build({ targets, dlcs: ["dlc3", "dlc5"], modes: { kerosene: onMode.mock.calls[0]![1] } });
  expect(restored.result.imports).toContainEqual({ resource: "kerosene", reason: "user", perDay: 5 });
});

describe("цель ввозится из-за выключенного DLC (S-111, S-113)", () => {
  const ES: DlcId[] = ["dlc3"];
  const targets = [{ resource: "kerosene", perDay: 5, coversChain: true }];

  it("S-113: подпись причины — «нужен DLC Space Program», у зерна (производителя нет вовсе) — «Нет в расчёте»", async () => {
    const { vm } = await mount({ dlcs: ES, targets });
    const k = vm.resources.find((r) => r.resource === "kerosene")!;
    expect(k.importShort).toBe(ru.importShortDlc.replace("{dlc}", ru.dlcSpaceProgram));
    expect(k.importReason).toContain(ru.dlcSpaceProgram);
    expect(k.importReason).not.toContain("Калькулятор пока не поддерживает производство этого ресурса.");
    const cell = [...document.querySelectorAll(".res-cap")].map((e) => e.textContent).join("|");
    expect(cell).toContain("нужен DLC Space Program");
    const grain = build({ dlcs: ES, targets: [{ resource: "plants", perDay: 3 }] }).vm.resources.find((r) => r.resource === "plants");
    if (grain) {
      expect(grain.importShort).toBe(ru.importShortNoProducer);
      expect(grain.importReason).toBe(ru.importReasonNoProducer);
    }
  });

  it("S-111: флажок «Покрывает нужды» у такой цели показан неактивным, значение сохранено, подсказка называет DLC", async () => {
    await mount({ dlcs: ES, targets, covers: ["kerosene"] }, { coversDlc: new Map([["kerosene", ru.targetCoversDlc.replace("{dlc}", ru.dlcSpaceProgram)]]) });
    const input = document.querySelector<HTMLInputElement>('.res-mode input[role="switch"]')!;
    expect(input.disabled).toBe(true);
    expect(input.checked).toBe(true);
    expect(input.getAttribute("aria-label")).toContain("нужен DLC Space Program");
    expect(input.getAttribute("aria-label")).toContain("Флажок действует, когда ресурс производится");
  });

  it("при включённом DLC флажок активен и подсказка прежняя", async () => {
    await mount({ targets, covers: ["kerosene"] }, { coversDlc: new Map() });
    const input = document.querySelector<HTMLInputElement>('.res-mode input[role="switch"]')!;
    expect(input.disabled).toBe(false);
    expect(input.getAttribute("aria-label")).toContain(ru.targetCoversHint);
  });

  it("значение флажка хранится в расчёте: при включённом DLC цель с флажком производится", () => {
    const off = build({ dlcs: ES, targets });
    expect(off.result.nodes.kerosene!.importReason).toBe("dlc");
    expect(off.result.nodes.kerosene!.importDlc).toBe("dlc5");
    const on = build({ targets });
    expect(on.result.targets[0]!.coversChain).toBe(true);
    expect(on.result.nodes.kerosene!.isImport).toBe(false);
    expect(setDlc(emptySettings(), "dlc5", true).dlcs).toEqual(["dlc3", "dlc5"]);
  });
});
