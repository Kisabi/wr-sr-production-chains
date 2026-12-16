// 2.2c, итерация 3: «Мусор» в стиле «Ресурсов», колонки «Ресурсов» без скачков, кнопка режима, «Настройки →» кнопкой,
// шахты в «Залежах по шахтам», режим по умолчанию «Импорт» у ресурса без производителя.
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, type ChainInput, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { DepositsBlock } from "../src/ui/components/Deposits";
import { defaultMode, effectiveMode, ModeButton, type ModeActions } from "../src/ui/components/ResourceMode";
import { BuildingsTable, ResourcesTab, WasteTab } from "../src/ui/components/Results";
import { depositsView } from "../src/ui/deposits";
import { formatTons } from "../src/ui/format";
import { noProducerResources, type ResourceModes } from "../src/ui/targets";
import { toViewModel } from "../src/ui/viewModel";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const css = readFileSync("src/styles/app.css", "utf8");
const ru = dicts.ru;
const en = dicts.en;
const noop = () => {};
const format = (v: number) => formatTons(v, "ru");

describe("вкладка «Мусор» в стиле «Ресурсов»", () => {
  const meat: ChainInput = { targets: [{ resource: "meat", perDay: 0.1 }], year: 1990, quality: 1, recipe: {}, imports: ["plants"] };
  const w = toViewModel(calculateChain(data, meat), data, "ru").waste!;
  const html = render(<WasteTab t={ru} w={w} />);

  it("легенда сверху: смешанные и опасные своими цветами", () => {
    expect(html.indexOf('class="bal-legend"')).toBeLessThan(html.indexOf("<table"));
    expect(html).toContain('class="bal-swatch wbar-mixed"');
    expect(html).toContain('class="bal-swatch wbar-hazardous"');
    expect(css).toMatch(/\.wbar-mixed \{ background: var\(--flow-intermediate\); \}/);
    expect(css).toMatch(/\.wbar-hazardous \{ background: var\(--danger\); \}/);
  });

  it("колонка «Доля» с полосой: длина = √(значение / максимум таблицы), процент — линейная доля (2.2c, итерация 4)", () => {
    expect(html).toContain(`>${ru.wasteColShare}<`);
    const max = Math.max(...w.rows.map((r) => r.totalValue));
    for (const r of w.rows) {
      const len = r.bar.mixed + r.bar.hazardous;
      expect(len).toBeCloseTo(r.totalValue > 0 ? Math.sqrt(r.totalValue / max) : 0, 9);
      if (r.totalValue > 0) expect(r.bar.mixed / len).toBeCloseTo(r.mixed.value / r.totalValue, 9);
    }
    expect(w.rows[0]!.bar.mixed + w.rows[0]!.bar.hazardous).toBeCloseTo(1, 9);
    expect(ru.wasteColShareHint).toContain("Длина полосы — по корню от доли, процент — точный");
    expect(w.total.bar.mixed + w.total.bar.hazardous).toBeCloseTo(1, 9);
    expect(html).toContain('class="wbar-seg wbar-mixed"');
    expect(w.rows[0]!.share).toMatch(/%$/);
    // «Показать все» — кнопка .btn, как в левой панели.
    expect(css).toContain(".waste-show-all { margin: 10px 4px 0; }");
  });

  it("числа в колонках фиксированной ширины, «Итого» внизу основной группы", () => {
    expect(html.match(/<col /g)!.length).toBe(6);
    expect(css).toMatch(/table\.waste-table \{ table-layout: fixed;/);
    expect(html).toContain('class="waste-total dt-total"');
    expect(html.indexOf("waste-total")).toBeLessThan(html.indexOf("livestock-group"));
  });

  it("хранение скота — отдельная группа «Хранение скота · при полном складе» в той же таблице, «до X» в колонке «Итого» (B12: уже в смешанном)", () => {
    expect(ru.wasteLivestock).toBe("Хранение скота · при полном складе");
    expect(en.wasteLivestock).toBe("Livestock storage · with a full store");
    expect(html).toContain('<tbody class="livestock-group"><tr class="res-group">');
    expect(w.livestock!.rows.map((r) => r.resource)).toEqual(["waste_bio", "fertiliser"]);
    for (const r of w.livestock!.rows) expect(html).toContain(`<td class="num">${r.text}</td>`);
    expect(w.livestock!.rows[0]!.text).toMatch(/^до /);
  });

  it("состав отходов по ячейкам — во всплывающем окне, как раньше", () => {
    expect(html).toMatch(/class="hc-trigger waste-amount"/);
  });
});

describe("вкладка «Ресурсы»: без скачков", () => {
  const steel = calculateChain(data, { targets: [{ resource: "steel", perDay: 50 }], year: 1960, quality: 0.6, recipe: {}, imports: [] });
  const vm = toViewModel(steel, data, "ru");
  const actions: ModeActions = { modes: {}, stats: {}, format, goals: new Set(vm.goals), onMode: noop };

  it("«Настройки →» — кнопка в стиле кнопок левой панели, в обоих состояниях статистики", () => {
    const none = render(<ResourcesTab t={ru} rows={vm.resources} mode={actions} stats={null} settingsHref="#s" />);
    expect(none).toContain(`<a href="#s" class="btn btn-sm stats-settings">${ru.statsToSettings}</a>`);
    const on = render(<ResourcesTab t={ru} rows={vm.resources} mode={actions} stats={{ text: "x", autofill: true, onAutofill: noop, exportFree: false, onExportFree: noop }} settingsHref="#s" />);
    expect(on).toContain('class="btn btn-sm stats-settings"');
  });

  it("одинаковые колонки при любых данных; ширины — в colgroup, кнопка режима во всю ширину колонки", () => {
    const a = render(<ResourcesTab t={ru} rows={vm.resources} mode={actions} stats={null} settingsHref="#s" />);
    const cols = (h: string) => h.slice(h.indexOf("<colgroup>"), h.indexOf("</colgroup>"));
    const withImport = toViewModel(calculateChain(data, { targets: [{ resource: "steel", perDay: 50 }], year: 1960, quality: 0.6, recipe: {}, imports: ["coal"] }), data, "ru");
    const b = render(<ResourcesTab t={ru} rows={withImport.resources} mode={actions} stats={{ text: "x", autofill: true, onAutofill: noop, exportFree: false, onExportFree: noop }} settingsHref="#s" />);
    expect(cols(a)).toBe(cols(b));
    expect(css).toMatch(/table\.res-table \.mode-btn-text \{ width: 100%;/);
    for (const c of ["col-bal", "col-need", "col-produced", "col-existing", "col-import", "col-surplus", "col-mode"]) expect(css).toContain(`col.${c}`);
  });

  it("«Своё, ветка не строится» — на кнопке коротко «Своё, всё», полностью — в aria-label и title", () => {
    const modes: ResourceModes = { coal: { mode: "existing", amount: "", all: true } };
    const html = render(<ModeButton t={ru} actions={{ ...actions, modes }} resource="coal" name="Уголь" unit="т/день" labeled branchOff />);
    expect(html).toContain(`<span aria-hidden="true" class="mode-btn-label">${ru.modeBranchOffShort}</span>`);
    expect(html).toContain(`aria-label="Источник ресурса «Уголь»: ${ru.modeBranchOff}"`);
    expect([ru.modeBranchOffShort, en.modeBranchOffShort]).toEqual(["Своё, всё", "Own, all"]);
  });
});

describe("режим по умолчанию у ресурса без производителя", () => {
  const none = noProducerResources(data);
  const base: ModeActions = { modes: {}, stats: {}, format, goals: new Set(), noProducer: none, onMode: noop };

  it("зерно (plants) — без производителя в данных; сталь — с производителем", () => {
    expect(none.has("plants")).toBe(true);
    expect(none.has("steel")).toBe(false);
  });

  it("порядок: ручная запись → «Уже есть» из статистики → умолчание «Импорт»", () => {
    expect(defaultMode(base, "plants")).toBe("import");
    expect(effectiveMode(base, "plants")).toBe("import");
    expect(effectiveMode({ ...base, stats: { plants: 5 } }, "plants")).toBe("existing");
    expect(effectiveMode({ ...base, stats: { plants: 5 }, modes: { plants: { mode: "build" } } }, "plants")).toBe("build");
    expect(effectiveMode(base, "steel")).toBe("build");
    // Без набора (старые вызовы) — «Производить».
    expect(effectiveMode({ modes: {}, stats: {} }, "plants")).toBe("build");
  });

  it("кнопка у зерна — «Импорт»; предупреждения «нет производителя» нет, в «Ресурсах» — справка «нет производителя в игре»", () => {
    const html = render(<ModeButton t={ru} actions={base} resource="plants" name="Зерно" unit="т/день" labeled />);
    expect(html).toContain(`>${ru.modeImport}</span>`);
    const meat = calculateChain(data, { targets: [{ resource: "meat", perDay: 1 }], year: 1990, quality: 1, recipe: {}, imports: [] });
    const vm = toViewModel(meat, data, "ru");
    expect(vm.warningItems.some((w) => w.resource === "plants")).toBe(false);
    expect(vm.resources.find((r) => r.resource === "plants")?.importReason).toBe("нет производителя в игре");
  });
});

describe("«Залежи по шахтам»", () => {
  const COAL = "vanilla:coal_mine";
  const v = depositsView(data, { [COAL]: { groups: [{ count: "2", quality: "80" }], rest: "" } }, [COAL], "60", {}, {}, "ru");
  const html = render(<DepositsBlock t={ru} view={v} general="60" rawExcluded={false} onChange={noop} />);

  it("название без « · N раб.»; во второй строке — значок работников, число, затем залежи", () => {
    for (const r of v.rows) expect(r.name).not.toMatch(/ · \d+ раб/);
    expect(html).toMatch(/class="dep-summary"><span class="dep-workers"><svg[^>]*>.*?<\/svg><span class="sr-only">[^<]*<\/span>\d+/s);
    expect(html).toContain(`<span class="dep-deposits">2 × 80 %, остальные 60 %</span>`);
  });
});

describe("левая панель и таблицы: ширины", () => {
  it("название в «Подробно» не уже 200 px; при горизонтальной прокрутке шапка сдвигается по прокрутке страницы", () => {
    expect(css).toContain("--w-name: 200px;");
    expect(css).toMatch(/min-width: calc\(var\(--w-fixed\) \+ var\(--w-name\)\)/);
    expect(css).toContain(".table-wrap.scroll-x table.dt thead th { transform: translateY(var(--sticky-y, 0px)); }");
  });
});

describe("2.2c, итерация 4: «Здания» и сводка", () => {
  const steel = calculateChain(data, { targets: [{ resource: "steel", perDay: 50 }], year: 1960, quality: 0.6, recipe: {}, imports: [] });
  const vm = toViewModel(steel, data, "ru");

  it("у здания без выбора производителя — пустой слот стрелки и те же отступы, что у кнопки выбора", () => {
    // Нефть: у нефтяной скважины альтернатив нет.
    const oil = toViewModel(calculateChain(data, { targets: [{ resource: "oil", perDay: 50 }], year: 1960, quality: 0.6, recipe: {}, imports: [] }), data, "ru");
    const html = render(<BuildingsTable t={ru} vm={oil} nameMode="iconName" onProducer={noop} onResetProducer={noop} onExactRow={noop} />);
    expect(html).toContain('<span aria-hidden="true" class="sel-chevron sel-chevron-empty"></span>');
    expect(css).toContain(".name-cell > .sel-static { min-height: 36px; padding: 0 4px; }");
    expect(css).toMatch(/table\.buildings tbody tr:not\(\.lvl-gap\)[^{]*> \* \{ height: 53px; \}/);
  });

  it("подсказки у ячеек воды: «вода» в «Кратко» — питьевая и техническая, стоки — загрязнённость", () => {
    const r = vm.buildings.find((b) => b.waterTotalTitle)!;
    expect(r.waterTotalTitle).toMatch(/^Питьевая .* \+ техническая .* м³\/сут\.$/);
    const brief = render(<BuildingsTable t={ru} vm={vm} nameMode="iconName" onProducer={noop} onResetProducer={noop} onExactRow={noop} />);
    expect(brief).toContain(`aria-label="${r.waterTotal}. ${r.waterTotalTitle}"`);
    const s = vm.buildings.find((b) => b.sewageTitle);
    if (s) {
      const detail = render(<BuildingsTable t={ru} vm={vm} nameMode="iconName" detail onProducer={noop} onResetProducer={noop} onExactRow={noop} />);
      expect(detail).toContain(`aria-label="${s.sewage}. ${s.sewageTitle}"`);
    }
  });
});

describe("2.2c, итерация 4: группа хранения скота — строки таблицы", () => {
  it("у <tbody> группы нет display: flex (прежнее правило абзаца ломало колонки)", () => {
    expect(css).not.toMatch(/\.waste-livestock \{/);
    expect(css).not.toMatch(/\.livestock-group \{[^}]*display/);
  });
});

describe("2.2c, итерация 5", () => {
  it("«Кратко / Подробно» — в строке вкладок справа, вне tablist", async () => {
    const { Tabs } = await import("../src/ui/components/Results");
    const html = render(
      <Tabs t={ru} tab="buildings" onTab={noop} extra={{ buildings: <span id="x-extra" /> }}>
        {{ scheme: null, buildings: <p />, resources: null, waste: null, utilities: null }}
      </Tabs>,
    );
    const list = html.slice(html.indexOf('role="tablist"'), html.indexOf('class="tabs-extra"'));
    expect(list).not.toContain("x-extra");
    expect(html).toMatch(/<div class="tabs-extra"><span id="x-extra"><\/span><\/div><\/div>/);
    const other = render(
      <Tabs t={ru} tab="waste" onTab={noop} extra={{ buildings: <span id="x-extra" /> }}>
        {{ scheme: null, buildings: null, resources: null, waste: <p />, utilities: null }}
      </Tabs>,
    );
    expect(other).not.toContain("tabs-extra");
    expect(css).toContain(".tabs-extra { margin-left: auto;");
  });

  it("смена уровня — толстая линия во всю ширину", () => {
    expect(css).toMatch(/table\.dt tr\.lvl-gap > td \{ height: 0; padding: 0; border-bottom: 0; border-top: 3px solid/);
  });

  it("не помещается с названиями — «Только иконка», назад — когда обёртка снова не уже таблицы с названиями", async () => {
    const { nextAutoIcon } = await import("../src/ui/components/TableWrap");
    expect(nextAutoIcon(false, undefined, { wrapW: 900, tableW: 926 })).toEqual({ auto: true, need: 926 });
    expect(nextAutoIcon(false, undefined, { wrapW: 900, tableW: 900 })).toEqual({ auto: false, need: undefined });
    // В «Только иконка» таблица уже — это не повод вернуть названия.
    expect(nextAutoIcon(true, 926, { wrapW: 900, tableW: 900 })).toEqual({ auto: true, need: 926 });
    expect(nextAutoIcon(true, 926, { wrapW: 930, tableW: 930 })).toEqual({ auto: false, need: 926 });
    // Другой вид таблицы, ширина с названиями неизвестна — сначала с названиями.
    expect(nextAutoIcon(true, undefined, { wrapW: 900, tableW: 900 })).toEqual({ auto: false, need: undefined });
  });

  it("в Настройках — пояснение про автоматическую «Только иконка» (ru, en)", () => {
    expect(ru.nameModeAutoHint).toContain("только иконка");
    expect(en.nameModeAutoHint).toContain("icon only");
  });
});

describe("2.2c, итерация 5: отступ над «Зданиями»", () => {
  it("таблица «Здания» — сразу под строкой вкладок", () => {
    expect(css).toContain('[role="tabpanel"]:has(> .table-wrap:first-child table.buildings) { padding-top: 0; }');
  });
});
