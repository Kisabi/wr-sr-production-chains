// M6.3: вкладка «Схема» — панель ввода в узкой полосе, открытие поверх схемы, «Закрепить»/«Свернуть»;
// S-35: «!» у переключателя химикатов и у строки станции.
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { InputPanel, PanelRail, type TargetRowView } from "../src/ui/components/InputPanel";
import { SkipCardView } from "../src/ui/components/Cards";
import { BuildingsTable, TableOptions } from "../src/ui/components/Results";
import { DEFAULT_SCHEME_PANEL_COLLAPSED, parseSaved } from "../src/ui/storage";
import { toViewModel } from "../src/ui/viewModel";

const real = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const ru = dicts.ru;
const noop = () => {};

const row = (key: number, resource: string, name: string): TargetRowView => ({
  key, input: { resource, targetMode: "perDay", perDay: "10", buildings: "1" }, name, icon: real.resources[resource]?.icon, hint: "", invalid: false, unitPerDay: "т/день", unitShort: "т",
});
const rows = [row(1, "steel", "Сталь"), row(2, "ecomponents", "Электродетали")];
/** Открывающий тег элемента с данным классом (атрибуты в любом порядке). */
const tagWith = (html: string, cls: string): string[] => [...html.matchAll(/<[a-z]+ [^>]*>/g)].map((m) => m[0]).filter((t) => t.includes(`class="${cls}"`));
const panel = (dock?: { overlay: boolean }) =>
  render(
    <InputPanel t={ru} id="p1" inputs={{ year: "1960", quality: "60" }} invalid={{}} rows={rows} groups={[]} targetsShort=""
      onInputs={noop} onTargetValue={noop} onTargetMode={noop} onTargetResource={noop} onRemoveTarget={noop} onAddTarget={() => null} onProducer={noop} onResetProducer={noop}
      dock={dock ? { ...dock, onPin: noop, onCollapse: noop } : undefined} />,
  );

describe("хранение: schemePanelCollapsed", () => {
  it("нет поля → undefined (умолчание — свёрнута), булево читается, мусор отбрасывается", () => {
    expect(DEFAULT_SCHEME_PANEL_COLLAPSED).toBe(true);
    expect(parseSaved(null).schemePanelCollapsed).toBeUndefined();
    expect(parseSaved(JSON.stringify({ schemePanelCollapsed: false })).schemePanelCollapsed).toBe(false);
    expect(parseSaved(JSON.stringify({ schemePanelCollapsed: "no" })).schemePanelCollapsed).toBeUndefined();
  });
});

describe("полоса вместо панели", () => {
  const html = render(<PanelRail t={ru} rows={rows} labels={["Сталь 10 т/день", "Электродетали 10 т/день"]} open={false} controls="p1" onOpen={noop} />);

  it("кнопка «Параметры»: aria-expanded, aria-controls, подпись для скринридера", () => {
    const [btn] = tagWith(html, "rail-btn rail-open");
    expect(btn).toContain('aria-expanded="false"');
    expect(btn).toContain('aria-controls="p1"');
    expect(html).toContain(ru.panelOpen);
  });

  it("иконка на каждую цель, подпись цели — в title и aria-label", () => {
    const targets = tagWith(html, "rail-btn rail-target");
    expect(targets.map((t) => t.match(/title="([^"]*)"/)![1])).toEqual(["Сталь 10 т/день", "Электродетали 10 т/день"]);
    expect(targets[0]).toContain(`aria-label="${ru.panelOpen}: Сталь 10 т/день"`);
    expect((html.match(/<img /g) ?? []).length).toBe(2);
  });

  it("открыта — aria-expanded=true", () => {
    expect(render(<PanelRail t={ru} rows={rows} labels={[]} open controls="p1" onOpen={noop} />)).toContain('aria-expanded="true"');
  });
});

describe("кнопки в заголовке панели", () => {
  it("«Таблица» (dock нет): кнопок нет, панель обычная", () => {
    const html = panel();
    expect(html).not.toContain("panel-dock");
    expect(tagWith(html, "panel")).toHaveLength(1);
    expect(tagWith(html, "panel")[0]).toMatch(/^<aside id="p1"/);
  });
  it("поверх схемы: «Закрепить» и «Свернуть», класс panel-overlay", () => {
    const html = panel({ overlay: true });
    expect(tagWith(html, "panel panel-overlay")[0]).toMatch(/^<aside id="p1"/);
    expect(html).toContain(`aria-label="${ru.panelPin}"`);
    expect(html).toContain(`aria-label="${ru.panelCollapse}"`);
  });
  it("закреплена рядом со схемой: только «Свернуть»", () => {
    const html = panel({ overlay: false });
    expect(html).not.toContain(`aria-label="${ru.panelPin}"`);
    expect(html).toContain(`aria-label="${ru.panelCollapse}"`);
  });
});

describe("CSS: полоса и панель поверх схемы", () => {
  const css = readFileSync("src/styles/app.css", "utf8");
  it("полоса и оверлей — только при окне ≥ 900 px; на узком экране панель как раньше", () => {
    const wide = css.slice(css.indexOf("@media (min-width: 900px)"));
    expect(wide).toMatch(/\.layout-rail \{ grid-template-columns: 48px minmax\(0, 1fr\); max-width: none; \}/);
    expect(css).toMatch(/^\.panel-rail, \.panel-dock \{ display: none; \}/m);
  });
  it("липкая колонка поднята над результатами, иначе панель поверх схемы оказывается под ними", () => {
    expect(css).toMatch(/\.layout-rail \.side \{ z-index: 30; \}/);
  });
});

describe("«!»: химикаты очистки не учтены (S-35)", () => {
  const result = calculateChain(real, {
    targets: [{ resource: "food", perDay: 50 }], year: 1960, quality: 1, recipe: {}, imports: [],
    water: { treat: true, quality: 0.9, skipTreatmentConsumables: true }, producerMode: "minWorkers",
  });
  const vm = toViewModel(result, real, "ru", { flow: { year: 1960, quality: 1, wellQuality: 0.9 } });

  it("у переключателя: значок-карточка (не title), подпись для скринридера, фокусируемый", () => {
    const html = render(<TableOptions t={ru} excludeRaw exactLoad={false} excludeTreatmentChemicals skippedChemicals={vm.skippedChemicals} onExcludeRaw={noop} onExactLoad={noop} onExcludeTreatmentChemicals={noop} />);
    expect(html).toContain(ru.toggleExcludeTreatmentChemicals);
    const [mark] = tagWith(html, "hc-trigger badge badge-warn has-tip");
    expect(mark).not.toContain("title=");
    expect(mark).toContain(`aria-label="${vm.skippedChemicals!.label}"`);
    expect(mark).toContain('tabindex="0"');
  });

  it("содержимое карточки: строка 1 — текст, строка 2 — иконка химикатов и т/день", () => {
    const html = render(<SkipCardView info={vm.skippedChemicals!} />);
    expect(html.indexOf(ru.skippedWarnButton)).toBeGreaterThan(-1);
    expect(html.indexOf(ru.skippedWarnButton)).toBeLessThan(html.indexOf("<img"));
    expect(html).toContain("chemicals.webp");
    expect(html).toContain("Химикаты");
    expect(html).toMatch(/т\/день/);
  });

  it("без не учтённых химикатов — значка нет", () => {
    const html = render(<TableOptions t={ru} excludeRaw exactLoad={false} excludeTreatmentChemicals={false} onExcludeRaw={noop} onExactLoad={noop} onExcludeTreatmentChemicals={noop} />);
    expect(html).not.toContain("badge-warn");
  });

  it("в таблице «Здания» «!» нет: станции водоподготовки вынесены в «Коммуникации» (шаг 6б)", () => {
    const html = render(<BuildingsTable t={ru} vm={vm} nameMode="iconName" onProducer={noop} onResetProducer={noop} onExactRow={noop} />);
    const marks = (html.match(/badge badge-warn/g) ?? []).length;
    expect(vm.buildings.some((r) => r.treatment)).toBe(true);
    expect(marks).toBe(0);
  });
});
