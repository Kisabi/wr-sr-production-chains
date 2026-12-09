// Режим ресурса в разметке (2.2c): кнопка рядом с «Без излишков», вкладка «Ресурсы», окно выбора, «Не учтено × N», узел схемы.
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { baselineInput, buildChainInput } from "../src/ui/chainInput";
import { formatTons } from "../src/ui/format";
import { resourceName } from "../src/ui/names";
import { emptySettings } from "../src/ui/settings";
import type { ModeEntry, ResourceModes } from "../src/ui/targets";
import { toViewModel } from "../src/ui/viewModel";
import { BuildingsTable, ResourcesTab } from "../src/ui/components/Results";
import { ModePopover, type ModeActions } from "../src/ui/components/ResourceMode";
import { nodeLines } from "../src/ui/components/Scheme";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const ru = dicts.ru;
const noop = () => {};
const format = (v: number) => formatTons(v, "ru");

const modes: ResourceModes = {
  bauxite: { mode: "existing", amount: "100", all: false },
  chemicals: { mode: "existing", amount: "5", all: false },
  coal: { mode: "existing", amount: "", all: true },
  gravel: { mode: "import" },
};
const state = { targets: [{ resource: "alumina", perDay: 199.8 }], year: 1960, quality: 0.6, settings: emptySettings(), recipe: { alumina: "vanilla:alumina_plant" } };
const result = calculateChain(data, buildChainInput({ ...state, modes }));
const baseline = calculateChain(data, baselineInput(state, result));
const vm = toViewModel(result, data, "ru", { modes, baseline });
const actions: ModeActions = { modes, stats: {}, format, goals: new Set(vm.goals), onMode: noop };
const label = (r: string, mode: string) => `Источник ресурса «${resourceName(data, r, "ru")}»: ${mode}`;

describe("кнопка режима в таблице «Здания»", () => {
  const html = render(<BuildingsTable t={ru} vm={vm} nameMode="iconName" onProducer={noop} onResetProducer={noop} onExactRow={noop} mode={actions} />);

  it("в строке ресурса, рядом с «Без излишков»; у цели кнопки нет", () => {
    expect(html).toContain(`aria-label="${label("bauxite", "Уже есть")}"`);
    expect(html).not.toContain(`aria-label="${label("alumina", "Производить")}"`);
    // Кнопка идёт сразу после переключателя «Без излишков» в той же ячейке.
    expect(html).toMatch(/exact-btn[^>]*>.*?<\/button><button[^>]*class="exact-btn mode-btn/s);
  });

  it("частично покрытый ресурс — метка «уже есть N · вручную» под выпуском", () => {
    expect(html).toMatch(/class="out-tag"[^>]*>уже есть 100,00<span[^>]*class="hc-trigger tip src-tag"><span aria-hidden="true">вручную<\/span>/);
  });

  it("«Не строятся (своё или импорт): N зданий»: внизу таблицы, список — по раскрытию", () => {
    expect(vm.notCounted).toBeDefined();
    expect(vm.notCounted!.count).toMatch(/\d+ здани/);
    expect(html).toContain(`Не строятся (своё или импорт): ${vm.notCounted!.count}`);
    expect(html).toContain('class="not-counted"');
    // Свёрнуто: кнопка с aria-expanded, списка в разметке нет (прежде — обрезанная строка имён).
    expect(html).toMatch(/class="nc-toggle"[^>]*>|<button[^>]*aria-expanded="false"[^>]*class="nc-toggle"/);
    expect(html).not.toContain("nc-names");
    expect(html).not.toContain("not-counted-list");
    // Без режимов строки нет.
    const plain = toViewModel(baseline, data, "ru", { baseline });
    expect(plain.notCounted).toBeUndefined();
  });

  it("сравнение с теми же производителями: замена здания автовыбором не считается выпадением", () => {
    // Сталь, свой уголь (всё) и 10 т железа: автовыбор при меньшем спросе на железо мог бы взять другое здание.
    const st = { targets: [{ resource: "steel", perDay: 50 }], year: 1960, quality: 0.6, settings: emptySettings() };
    const m: ResourceModes = { coal: { mode: "existing", amount: "", all: true }, iron: { mode: "existing", amount: "10", all: false } };
    const cur = calculateChain(data, buildChainInput({ ...st, modes: m }));
    const base = calculateChain(data, baselineInput(st, cur));
    for (const n of Object.values(cur.nodes)) if (n.producerId && !n.isImport) expect(base.nodes[n.resource]!.producerId).toBe(n.producerId);
    const nc = toViewModel(cur, data, "ru", { modes: m, baseline: base }).notCounted!;
    // Уголь не строится вовсе; железа нужно меньше — в списке только разница по тем же зданиям.
    expect(nc.items.some((x) => x.id === cur.nodes.iron!.producerId)).toBe(true);
    for (const x of nc.items) expect(base.buildings[x.id]!.count).toBeGreaterThan(cur.buildings[x.id]?.count ?? 0);
    expect(Object.keys(cur.buildings).every((id) => base.buildings[id] !== undefined)).toBe(true);
  });

  it("без действий кнопок нет (старые вызовы таблицы)", () => {
    expect(render(<BuildingsTable t={ru} vm={vm} nameMode="iconName" onProducer={noop} onResetProducer={noop} onExactRow={noop} />)).not.toContain("mode-btn");
  });
});

describe("вкладка «Ресурсы»", () => {
  const html = render(<ResourcesTab t={ru} rows={vm.resources} mode={actions} stats={null} settingsHref="#settings-stats" />);

  it("колонки и строка цели первой, с меткой «цель» и без кнопки режима", () => {
    for (const h of ["Нужно", "Производим", "Уже есть", "Импорт", "Излишек", "Режим"]) expect(html).toContain(h);
    expect(vm.resources[0]!.resource).toBe("alumina");
    expect(vm.resources[0]!.goal).toBe(true);
    expect(html).not.toContain(`aria-label="${label("alumina", "Производить")}"`);
  });

  it("«Уже есть»: «есть X, взято Y» и источник «вручную»; «Всё» — «своё, ветка не строится»", () => {
    const bauxite = vm.resources.find((r) => r.resource === "bauxite")!;
    expect(bauxite.existing).toMatchObject({ src: "manual", all: false });
    expect(bauxite.existing!.sub).toMatch(/^есть 100,00, взято /);
    const coal = vm.resources.find((r) => r.resource === "coal");
    if (coal?.existing) {
      expect(coal.existing.all).toBe(true);
      expect(html).toContain("своё, ветка не строится");
    }
  });

  it("«Импорт» с причиной; кнопка с подписью режима", () => {
    expect(html).toContain("выбрано");
    expect(html).toContain(`aria-label="${label("gravel", "Импорт")}"`);
    expect(html).toContain("mode-btn mode-btn-text on");
  });

  it("сырьё на входе — пометка в колонке «Производим» и сноска об электричестве", () => {
    const raw = vm.resources.filter((r) => r.rawInput);
    expect(raw.length).toBeGreaterThan(0);
    expect(html).toContain("сырьё на входе");
    expect(html).toContain(ru.rawPowerNote);
  });

  it("статистика не загружена — одна строка пояснения со ссылкой в настройки", () => {
    expect(html).toContain(ru.resNoStats);
    expect(html).toContain('href="#settings-stats"');
  });
});

describe("окно режима", () => {
  const pop = (entry?: ModeEntry, statsAmount?: number) =>
    render(<ModePopover t={ru} id="p" anchor={{ current: null }} resource="bauxite" name="Бокситы" unit="т/день" entry={entry} statsAmount={statsAmount} format={format} onChange={noop} onClose={noop} />);

  it("три режима радиогруппой: «Производить», «Уже есть», «Импорт»; выбранный отмечен", () => {
    const html = pop();
    expect(html).toContain('role="dialog"');
    expect(html).toContain('role="radiogroup"');
    for (const m of ["Производить", "Уже есть", "Импорт"]) expect(html).toContain(m);
    expect(html).toMatch(/aria-checked="true"[^>]*>Производить/);
    expect(html).not.toContain('type="text"');
  });

  it("«Уже есть»: «Часть: [N] единица» и «Всё: ветка не строится»; при «Всё» поле выключено", () => {
    const html = pop({ mode: "existing", amount: "12,5", all: false });
    expect(html).toContain("Часть:");
    expect(html).toContain('value="12,5"');
    expect(html).toContain("Всё: ветка не строится");
    expect(html).toContain('aria-label="Сколько есть, т/день"');
    expect(html).not.toContain("disabled");
    expect(pop({ mode: "existing", amount: "", all: true })).toContain("disabled");
  });

  it("«Импорт»: без поля числа", () => {
    expect(pop({ mode: "import" })).not.toContain('type="text"');
  });

  it("источник: из статистики — «Уже есть» с числом и подписью; ручное — «↺ из статистики»", () => {
    const fromStats = pop(undefined, 5.81);
    expect(fromStats).toMatch(/aria-checked="true"[^>]*>Уже есть/);
    expect(fromStats).toContain('value="5.81"');
    expect(fromStats).toContain("Из статистики: свободно 5,81");
    expect(fromStats).not.toContain(ru.resFromStats);
    const manual = pop({ mode: "existing", amount: "3", all: false }, 5.81);
    expect(manual).toContain("Вручную. В статистике: 5,81");
    expect(manual).toContain(ru.resFromStats);
    const build = pop({ mode: "build" }, 5.81);
    expect(build).toMatch(/aria-checked="true"[^>]*>Производить/);
    expect(build).toContain("Вручную: производить. В статистике: 5,81");
  });
});

describe("узел схемы «Уже есть»", () => {
  const base = { t: ru, lang: "ru" as const, data, labels: {}, nameMode: "iconName" as const, expanded: false };
  const node = { id: "stk:bauxite", kind: "stock" as const, resource: "bauxite", inPerDay: 0, outPerDay: 100 };

  it("подпись и значение; свой вид узла", () => {
    const lines = nodeLines(base, node);
    expect(lines.name).toBe(resourceName(data, "bauxite", "ru"));
    expect(lines.sub).toMatch(/^уже есть · 100/);
    expect(readFileSync("src/styles/app.css", "utf8")).toContain(".node-stock .scheme-block");
  });

  it("весь спрос покрыт — «своё, ветка не строится»", () => {
    expect(nodeLines({ ...base, branchOff: new Set(["bauxite"]) }, node).sub).toMatch(/^своё, ветка не строится · 100/);
  });
});
