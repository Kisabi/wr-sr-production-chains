// Тесты на уровне отрисовки (preact-render-to-string): то, что видит пользователь, а не только viewModel.
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, type ChainInput, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { BuildingsTable, RawInputs, Summary } from "../src/ui/components/Results";
import { InputPanel, type TargetRowView } from "../src/ui/components/InputPanel";
import { totalBuilt } from "../src/ui/targets";
import { targetProducerView, toViewModel, type ViewModel } from "../src/ui/viewModel";

const real = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const ru = dicts.ru;
const noop = () => {};

/** Как на сайте: автовыбор «меньше всего рабочих», очистка воды, карточки. */
const site = (p: Partial<ChainInput>) =>
  calculateChain(real, {
    targets: [{ resource: "boards", perDay: 50 }], year: 1960, quality: 0.6, recipe: {}, imports: [], water: { treat: true, quality: 0.7 },
    excludeRaw: true, exactLoad: false, producerMode: "minWorkers", ...p,
  });
const vmOf = (p: Partial<ChainInput>, overrides: Record<string, string> = {}) =>
  toViewModel(site(p), real, "ru", { overrides, flow: { year: 1960, quality: 0.6, wellQuality: 0.7 } });

const table = (vm: ViewModel, nameMode: "iconName" | "icon" = "iconName") =>
  render(<BuildingsTable t={ru} vm={vm} nameMode={nameMode} onProducer={noop} onResetProducer={noop} onExactRow={noop} />);

/** HTML строки таблицы по id здания (первая ячейка содержит его карточку/название). */
function rowHtml(html: string, name: string): string {
  const rows = html.split("<tr").slice(1);
  const row = rows.find((r) => r.includes(`>${name}<`));
  if (!row) throw new Error(`нет строки «${name}»`);
  return row;
}
const tfoot = (html: string) => html.slice(html.indexOf("<tfoot"));
const hint = ru.estimateHint;

describe("отрисовка «≥» при estimate", () => {
  // Лесопилка — с токенами погрузки и не сырьё: остаётся в цепочке и при «Исключить сырьё».
  const vm = vmOf({});
  const html = table(vm);

  it("строка здания с accuracy estimate: «≥» и подсказка в МВт и МВт·ч", () => {
    const saw = rowHtml(html, vm.buildings.find((b) => b.id === "vanilla:sawmill")!.name);
    const cells = [...saw.matchAll(/<td title="([^"]*)" class="num">([^<]*)</g)];
    expect(cells).toHaveLength(2);
    for (const [, title, text] of cells) {
      expect(text).toMatch(/^≥ \d/);
      expect(title).toBe(hint);
    }
  });

  it("строка «Итого»: «≥» и подсказка", () => {
    const foot = tfoot(html);
    const cells = [...foot.matchAll(/<td title="([^"]*)" class="num">([^<]*)</g)];
    expect(cells.map((c) => c[2])).toEqual([expect.stringMatching(/^≥ \d/), expect.stringMatching(/^≥ \d/)]);
    // Сырьё исключено (по умолчанию): к подсказке оценки добавлено «электричество сырья не учтено» (S-31).
    expect(cells.every((c) => c[1]!.startsWith(hint))).toBe(true);
  });

  it("сводка: «≥», подсказка и пояснение", () => {
    const s = render(<Summary t={ru} vm={vm} />);
    expect(s).toMatch(/<span class="card-value">≥ \d/);
    expect(s).toContain(hint); // пояснение — в title карточки электричества
    expect(s).toContain(`<span class="card-note">${ru.summaryPowerEstimate}</span>`);
  });

  it("здание без погрузки — без «≥» и без подсказки", () => {
    const exact = vm.buildings.find((b) => !b.estimate)!;
    expect(rowHtml(html, exact.name)).not.toContain("≥");
  });

  // Причина «пропавшего ≥»: почти все здания с погрузкой — карьеры и лесозаготовки (сырьё).
  it("электродетали: «≥» есть, пока гравийный карьер в цепочке; при «Исключить сырьё» карьера нет — и оценки нет", () => {
    const target = { targets: [{ resource: "ecomponents", perDay: 3.75 }] };
    const withRaw = table(vmOf({ ...target, excludeRaw: false }));
    expect(tfoot(withRaw)).toContain("≥");
    const noRaw = vmOf({ ...target, excludeRaw: true });
    expect(noRaw.buildings.some((b) => b.estimate)).toBe(false);
    expect(tfoot(table(noRaw))).not.toContain("≥");
  });
});

describe("отрисовка ячейки здания", () => {
  const vm = vmOf({ targets: [{ resource: "steel", perDay: 10 }] }, { steel: "vanilla:steel_mill" });
  const html = table(vm);

  it("строка здания: [иконка][метки] у каждой строки; с выбором — всё это одна кнопка-триггер, без выбора — обычный блок", () => {
    const bodyOf = (h: string) => h.slice(h.indexOf("<tbody"), h.indexOf("</tbody>")).split("<tr").slice(1);
    // Сталь (у всех строк есть выбор) + доски (у лесопилки выбора нет).
    const boards = vmOf({});
    const rows = [...bodyOf(html), ...bodyOf(table(boards))];
    expect(rows.length).toBe(vm.buildings.length + boards.buildings.length);
    for (const r of rows) {
      expect(r).toMatch(/class="[^"]*nc-icon[^"]*"/);
      expect(r).toContain('class="nc-labels"');
      expect(r).toContain('class="nc-slot nc-reset"');
    }
    expect(rows.some((r) => /<button[^>]*aria-haspopup="listbox"[^>]*class="sel-trigger"><span class="sel-face"><span class="nc-icon">.*<span class="nc-labels">/.test(r))).toBe(true);
    expect(rows.some((r) => !r.includes("aria-haspopup"))).toBe(true);
  });

  it("иконки зданий 40 px, в режиме «только иконка» — 48 px", () => {
    expect(html).toMatch(/nc-icon[^>]*><img[^>]*width="40"/);
    expect(table(vm, "icon")).toMatch(/nc-icon[^>]*><img[^>]*width="48"/);
  });

  it("сброс выбора — кнопка «×» с aria-label и title «Сбросить выбор здания»", () => {
    const steelVm = vmOf({ targets: [{ resource: "steel", perDay: 10 }] }, { steel: vm.buildings[0]!.producers!.find((p) => p.id !== vm.buildings[0]!.id)!.id });
    const h = table(steelVm);
    expect(h).toContain(`title="${ru.producerReset}" aria-label="${ru.producerReset}"`);
    expect(h).toMatch(/class="reset-btn"[^>]*><span aria-hidden="true">×<\/span>/);
    expect(h).not.toContain(">сбросить<");
  });

  it("иерархии нет: ни --lvl, ни отступов; смена уровня — класс lvl-start у строки", () => {
    expect(html).not.toContain("--lvl");
    expect(html).not.toMatch(/class="name lvl"/);
    expect(html).toContain('<tr class="lvl-start">');
    expect(html.match(/lvl-start/g)!.length).toBeLessThan(vm.buildings.length);
  });

  it("водоочистные здания — последними, прямо над «Итого»", () => {
    const rows = vm.buildings;
    const first = rows.findIndex((r) => r.treatment);
    expect(first).toBeGreaterThan(0);
    expect(rows.slice(first).every((r) => r.treatment)).toBe(true);
    expect(rows.slice(0, first).some((r) => r.treatment)).toBe(false);
    const rowsHtml = html.slice(0, html.indexOf("<tfoot"));
    expect(rowsHtml.lastIndexOf("lvl-start")).toBeGreaterThan(rowsHtml.indexOf(rows[first]!.name) - 400);
  });

  it("«×» — в слоте 20×20 рядом со слотом выбора, в обоих режимах", () => {
    const steelVm = vmOf({ targets: [{ resource: "steel", perDay: 10 }] }, { steel: vm.buildings.find((b) => b.id === "vanilla:steel_mill_v2")?.id ?? "vanilla:steel_mill_v2" });
    for (const mode of ["iconName", "icon"] as const) {
      expect(table(steelVm, mode)).toMatch(/<span class="nc-slot nc-reset">(<button[^>]*class="reset-btn"|<\/span>)/);
    }
  });
});

describe("сводка и сырьё", () => {
  const vm = vmOf({ targets: [{ resource: "steel", perDay: 10 }] });

  it("порядок карточек: рабочие → электричество → очищенная вода → стоки → зданий", () => {
    const s = render(<Summary t={ru} vm={vm} />);
    const labels = [...s.matchAll(/<span class="card-label-text">([^<]*)</g)].map((m) => m[1]);
    expect(labels).toEqual([ru.summaryWorkers, ru.summaryPower, ru.summaryPurified, ru.summarySewage, ru.summaryBuildings]);
    // Пояснения — в title, а не в тексте карточки.
    expect(s).toContain(`title="${vm.purified.hint}"`);
    expect(s).not.toMatch(/<span class="card-(label|note)">[^<]*питьев/);
  });

  it("«Сырьё на входе»: вода — последней строкой", () => {
    const r = render(<RawInputs t={ru} vm={vm} />);
    const names = [...r.matchAll(/<li><span class="named">.*?<\/span><\/li>/g)];
    expect(names.length).toBeGreaterThan(1);
    const water = vm.rawInputs.findIndex((x) => real.resources[x.resource]?.unit === "m3");
    if (water >= 0) expect(water).toBe(vm.rawInputs.length - 1);
  });
});

describe("«точно» / «≥» в сводке, таблице и легенде", () => {
  const exactVm = vmOf({ targets: [{ resource: "steel", perDay: 10 }] });
  const estVm = vmOf({ targets: [{ resource: "rawgravel", perDay: 100 }], excludeRaw: false }, {});

  it("цепочка без estimate: «точно», нет «≥» и легенды", () => {
    expect(exactVm.buildings.some((b) => b.estimate)).toBe(false);
    const s = render(<Summary t={ru} vm={exactVm} />);
    expect(s).toContain(`<span class="card-note">${ru.summaryPowerExact}</span>`);
    expect(s).not.toContain("≥");
    const h = table(exactVm);
    expect(h).not.toContain("≥");
    expect(h).not.toContain(ru.estimateLegend);
  });

  it("цепочка с estimate (гравийный карьер): «≥» в строке, «Итого», карточке и легенда", () => {
    expect(estVm.buildings.find((b) => b.id === "vanilla:gravelmine")?.estimate).toBe(true);
    const h = table(estVm);
    const body = h.slice(0, h.indexOf("<tfoot"));
    expect(body).toMatch(/<td title="[^"]*" class="num">≥ \d/);
    expect(tfoot(h)).toMatch(/≥ \d/);
    const s = render(<Summary t={ru} vm={estVm} />);
    expect(s).toMatch(/<span class="card-value">≥ \d/);
    expect(s).toContain(`<span class="card-note">${ru.summaryPowerEstimate}</span>`);
    expect(h).toContain(`<p class="table-legend">${ru.estimateLegend}</p>`);
  });
});

describe("панель целей: здание цели «N зданий» и «всего M» (S-14, S-30)", () => {
  const mill = "vanilla:steel_mill_v2";
  const input: ChainInput = { targets: [], year: 2053, quality: 1, recipe: {}, imports: [], excludeRaw: true };
  const one = (resource: string) => calculateChain(real, { ...input, targets: [{ resource, perDay: 1 }] }).nodes[resource]!.outPerBuilding;
  // Сталь 2 здания на вывоз + электродетали 1 здание: сталь ещё и вход электродеталей.
  const r = calculateChain(real, { ...input, targets: [{ resource: "steel", perDay: 2 * one("steel") }, { resource: "ecomponents", perDay: one("ecomponents") }] });

  it("totalBuilt: сталь — больше 2 зданий; электродетали — ровно N, «всего» нет", () => {
    expect(r.nodes.steel!.producerId).toBe(mill);
    expect(totalBuilt(r, "steel", mill, 2)).toBe(3);
    expect(totalBuilt(r, "ecomponents", r.nodes.ecomponents!.producerId!, 1)).toBeUndefined();
    expect(totalBuilt(r, "steel", "vanilla:other", 2)).toBeUndefined();
  });

  it("строка цели: «по зданию», название, выбор здания, «×» при переопределении и «всего 3 здания»", () => {
    const producer = targetProducerView(real, "steel", mill, "ru");
    expect(producer.producers!.length).toBeGreaterThanOrEqual(2);
    const row: TargetRowView = {
      key: 1, input: { resource: "steel", targetMode: "buildings", perDay: "10", buildings: "2" }, name: "Сталь", hint: "", invalid: false, unitPerDay: "т/день",
      producer, overridden: true, total: "всего 3 здания",
    };
    const s = render(
      <InputPanel t={ru} inputs={{ year: "2053", quality: "100" }} invalid={{}} rows={[row]} groups={[]} targetsShort=""
        onInputs={noop} onTargetValue={noop} onTargetMode={noop} onTargetResource={noop} onRemoveTarget={noop} onAddTarget={() => null} onProducer={noop} onResetProducer={noop} />,
    );
    expect(s).toContain(ru.targetBuiltBy);
    expect(s).toContain(producer.name);
    expect(s).toContain('aria-haspopup="listbox"');
    expect(s).toContain(`aria-label="${ru.producerReset}"`);
    expect(s).toContain("всего 3 здания");
  });
});

describe("«Исключить сырьё»: электричество сырья не учтено (S-31)", () => {
  it("с сырьём на входе — «*» у «Итого» МВт и МВт·ч, легенда под таблицей и пояснение у «Сырья на входе»", () => {
    const vm = vmOf({});
    expect(vm.rawInputs.length).toBeGreaterThan(0);
    expect(vm.total.totalMW.text.endsWith(" *")).toBe(true);
    expect(vm.total.totalMWh.title).toContain(ru.rawPowerNote);
    expect(render(<BuildingsTable t={ru} vm={vm} nameMode="iconName" onProducer={noop} onResetProducer={noop} onExactRow={noop} />)).toContain(ru.rawPowerLegend);
    expect(render(<RawInputs t={ru} vm={vm} />)).toContain(ru.rawPowerNote);
  });

  it("сырьё не исключено — пометок нет", () => {
    const vm = vmOf({ excludeRaw: false });
    expect(vm.rawInputs).toEqual([]);
    expect(vm.total.totalMW.text).not.toContain("*");
    expect(render(<BuildingsTable t={ru} vm={vm} nameMode="iconName" onProducer={noop} onResetProducer={noop} onExactRow={noop} />)).not.toContain(ru.rawPowerLegend);
  });
});
