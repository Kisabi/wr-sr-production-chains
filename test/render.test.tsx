// Тесты на уровне отрисовки (preact-render-to-string): то, что видит пользователь, а не только viewModel.
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, type ChainInput, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { BuildingsTable, ResourcesTab, Summary } from "../src/ui/components/Results";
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

/** Таблица «Подробно» (все колонки); «Кратко» — brief(). */
const table = (vm: ViewModel, nameMode: "iconName" | "icon" = "iconName") =>
  render(<BuildingsTable t={ru} vm={vm} nameMode={nameMode} detail onProducer={noop} onResetProducer={noop} onExactRow={noop} />);
const brief = (vm: ViewModel) => render(<BuildingsTable t={ru} vm={vm} nameMode="iconName" onProducer={noop} onResetProducer={noop} onExactRow={noop} />);

/** HTML строки таблицы по id здания (первая ячейка содержит его карточку/название). */
function rowHtml(html: string, name: string): string {
  const rows = html.split("<tr").slice(1);
  const row = rows.find((r) => r.includes(`>${name}<`));
  if (!row) throw new Error(`нет строки «${name}»`);
  return row;
}
const tfoot = (html: string) => html.slice(html.indexOf("<tfoot"));

// Станции водоподготовки в таблице «Здания» не показываются (шаг 6б): они в «Коммуникации».
const shown = (v: { buildings: { treatment?: unknown }[] }) => v.buildings.filter((r) => !r.treatment).length;

describe("отрисовка «≥» в итоге электричества", () => {
  const vm = vmOf({});
  const html = table(vm);

  it("строка здания — без «≥»", () => {
    const saw = rowHtml(html, vm.buildings.find((b) => b.id === "vanilla:sawmill")!.name);
    expect(saw).not.toContain("≥");
  });

  it("строка «Итого»: «≥» в МВт и МВт·ч", () => {
    // 2.2c: подсказка — Tip (наведение, фокус, нажатие), а не title ячейки.
    const cells = [...tfoot(html).matchAll(/<td class="num"><span tabindex="0" aria-label="[^"]*" class="hc-trigger tip">([^<]*)</g)];
    // У воды и мощности процесса теперь тоже есть подсказки. Граница — только у двух последних итогов.
    expect(cells.slice(0, -2).every(c => !c[1]!.includes("≥"))).toBe(true);
    expect(cells.slice(-2).map((c) => c[1])).toEqual([expect.stringMatching(/^≥ \d/), expect.stringMatching(/^≥ \d/)]);
  });

  it("сводка: «≥» в МВт и МВт·ч/сут., подсказка в title, без «точно/оценка»", () => {
    const s = render(<Summary t={ru} vm={vm} />);
    expect(s).toMatch(/<span class="connect-value num">≥ \d/);
    expect(s).toMatch(/<span class="connect-note-line">≥ [0-9,.\s]+ \S+<\/span>/);
    expect(s).toContain(` ${ru.summaryPowerMWhUnit}</span>`);
    expect(s).toContain(ru.powerMinNote);
  });

  it("«≥» и без сырья, и с ним; легенды оценки нет", () => {
    for (const excludeRaw of [true, false]) {
      const h = table(vmOf({ targets: [{ resource: "ecomponents", perDay: 3.75 }], excludeRaw }));
      expect(tfoot(h)).toContain("≥");
      expect(h).not.toContain('table-legend">≥');
    }
  });
});

describe("отрисовка ячейки здания", () => {
  const vm = vmOf({ targets: [{ resource: "steel", perDay: 10 }] }, { steel: "vanilla:steel_mill" });
  const html = table(vm);

  it("строка здания: [иконка][метки] у каждой строки; с выбором — всё это одна кнопка-триггер, без выбора — обычный блок", () => {
    const bodyOf = (h: string) => h.slice(h.indexOf("<tbody"), h.indexOf("</tbody>")).split("<tr").slice(1).filter((r) => !r.includes('class="lvl-gap"'));
    // Сталь (у всех строк есть выбор) + доски (у лесопилки выбора нет).
    const boards = vmOf({});
    const rows = [...bodyOf(html), ...bodyOf(table(boards))];
    expect(rows.length).toBe(shown(vm) + shown(boards));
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

  it("уровни цепочки — промежутком (строка lvl-gap перед сменой уровня), без «лесенки» отступов (2.2c, итерация 3)", () => {
    expect(html).not.toContain("--lvl");
    // По ячейке на колонку (2.2c, итерация 5): вертикальные линии групп идут через промежуток.
    expect(html).toMatch(/<tr aria-hidden="true" class="lvl-gap"><td class="gap-name"><\/td><td><\/td><td class="grp-end"><\/td>/);
    expect(html.match(/lvl-gap/g)!.length).toBeLessThan(shown(vm));
  });

  it("водоочистные здания — последними, прямо над «Итого»", () => {
    const rows = vm.buildings;
    const first = rows.findIndex((r) => r.treatment);
    expect(first).toBeGreaterThan(0);
    expect(rows.slice(first).every((r) => r.treatment)).toBe(true);
    expect(rows.slice(0, first).some((r) => r.treatment)).toBe(false);
    const rowsHtml = html.slice(0, html.indexOf("<tfoot"));
    expect(rowsHtml.lastIndexOf("lvl-gap")).toBeGreaterThan(rowsHtml.indexOf(rows[first]!.name) - 400);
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

  it("порядок: рабочие → блок «Что подключить» (электричество → вода и стоки → мусор)", () => {
    const s = render(<Summary t={ru} vm={vm} />);
    const labels = [...s.matchAll(/<span class="card-label-text">([^<]*)</g)].map((m) => m[1]);
    expect(labels).toEqual([ru.summaryWorkers]);
    const titles = [...s.matchAll(/<h3 class="connect-card-title">.*?<span>([^<]*)<\/span><\/h3>/g)].map((m) => m[1]);
    expect(titles).toEqual([ru.connectPower, ru.connectWater, ru.connectWaste]);
    expect("summaryBuildings" in ru).toBe(false);
    // Пояснения — в aria-label строки-подсказки, не в title и не в тексте.
    for (const estimate of [vm.waterEstimates!.purified, vm.waterEstimates!.sewage]) {
      expect(s).toContain(`aria-label="${estimate.title}. ${ru.connectPowerChain} `);
      expect(s).toContain(ru.estimateServices);
    }
    expect(s).toContain(ru.summaryPurifiedHint);
    expect(s).toContain(ru.summarySewageHint);
    expect(s).not.toContain(`title="${vm.purified.hint}"`);
  });

  it("«Сырьё на входе»: вода — последней строкой; на вкладке «Ресурсы» вода — отдельной группой в конце", () => {
    expect(vm.rawInputs.length).toBeGreaterThan(1);
    const water = vm.rawInputs.findIndex((x) => real.resources[x.resource]?.unit === "m3");
    if (water >= 0) expect(water).toBe(vm.rawInputs.length - 1);
    const groups = vm.resources.map((r) => r.group);
    expect(groups.indexOf("water") === -1 || groups.lastIndexOf("chain") < groups.indexOf("water")).toBe(true);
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
      key: 1, input: { resource: "steel", targetMode: "buildings", perDay: "10", buildings: "2" }, name: "Сталь", hint: "", invalid: false, unitPerDay: "т/день", unitShort: "т",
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
  const tableHtml = (vm: ReturnType<typeof vmOf>) => render(<BuildingsTable t={ru} vm={vm} nameMode="iconName" onProducer={noop} onResetProducer={noop} onExactRow={noop} />);
  it("с сырьём на входе — «Итого *» с маркером, числа итогов без «*», «≥» на месте, легенда и пояснение", () => {
    const vm = vmOf({});
    expect(vm.rawInputs.length).toBeGreaterThan(0);
    expect(vm.total.name).toBe(`${ru.totalRow} *`);
    for (const c of [vm.total.totalMW, vm.total.totalMWh]) {
      expect(c.text).not.toContain("*");
      expect(c.text).toMatch(/^≥ \d/); // узкий неразрывный пробел, не обычный
    }
    expect(vm.total.totalMWh.title).toContain(ru.rawPowerNote);
    const html = tableHtml(vm);
    expect(html).toContain(ru.rawPowerLegend);
    expect(html).toContain(`>${ru.totalRow} *</th>`);
    expect(ru.rawPowerLegend.startsWith("* — в итогах не учтено электричество")).toBe(true);
    expect(render(<ResourcesTab t={ru} rows={vm.resources} stats={null} settingsHref="#s" />)).toContain(ru.rawPowerNote);
  });

  it("сырьё не исключено — маркера и сноски нет, «≥» остаётся", () => {
    const vm = vmOf({ excludeRaw: false });
    expect(vm.rawInputs).toEqual([]);
    expect(vm.total.name).toBe(ru.totalRow);
    expect(vm.total.totalMW.text).not.toContain("*");
    expect(vm.total.totalMW.text).toMatch(/^≥ /);
    const html = tableHtml(vm);
    expect(html).not.toContain(ru.rawPowerLegend);
    expect(html).not.toContain(`${ru.totalRow} *`);
  });
});

describe("таблица: количество, линии групп, заголовки воды", () => {
  const vm = vmOf({});
  const html = table(vm);
  const body = html.slice(html.indexOf("<tbody"), html.indexOf("<tfoot"));

  it("количество в строке — «×5»: знак перед числом, приглушён и скрыт от скринридера", () => {
    const n = vm.buildings.find((r) => !r.treatment)!.count;
    expect(body).toContain(`<td class="num"><span aria-hidden="true" class="mul">×</span>${n}</td>`);
    expect(body.split('class="mul"').length - 1).toBe(shown(vm));
  });

  it("«Итого» — число без «×»", () => {
    const foot = tfoot(html);
    expect(foot).not.toContain("×");
    expect(foot).toContain(`<td class="num">${vm.total.count}</td>`);
  });

  it("заголовок «Кол.» не менялся", () => {
    expect(html).toContain(ru.colCountHint);
    expect(html).toContain(ru.colCountShort);
  });

  it("группы колонок — вертикальной линией (grp-end) после названия, «Выпуск», «Работники» и «Сточные» (2.2c, итерация 5)", () => {
    const head = html.slice(html.indexOf("<thead"), html.indexOf("<tbody"));
    // Строка групп: «Выпуск», «Работники», «Вода»; строка колонок: «Сточные».
    expect(head.split("grp-end").length - 1).toBe(4);
    const rest = html.slice(html.indexOf("<tbody"));
    const gaps = rest.split('class="lvl-gap"').length - 1;
    expect(rest.split("grp-end").length - 1).toBe((shown(vm) + 1 + gaps) * 3);
    const css = readFileSync("src/styles/app.css", "utf8");
    expect(css).toContain("table.dt.buildings .grp-end { padding-inline-end: 8px; }");
    expect(css).toContain("table.dt.buildings tr:not(.not-counted) > th.name");
    expect(css).toContain("table.dt.buildings .th-sub th.grp-end { padding-inline: 8px; text-align: right; }");
  });

  it("шапка «Подробно» в два уровня: работники — иконкой, группы «Вода, м³/сут.» и «Электричество» — иконкой и текстом (2.2c, итерация 3)", () => {
    const start = html.indexOf('<tr class="th-groups">');
    const groups = html.slice(start, html.indexOf("</tr>", start));
    expect(groups).toContain(`aria-label="${ru.colWorkersHint}"`);
    expect(groups).toContain(`rowspan="2"`);
    expect(groups).toContain('colspan="2"');
    expect(groups).toContain('colspan="3"');
    expect(groups).toContain(`scope="colgroup" aria-label="${ru.colSewageHint}" class="th-num grp-end th-group"`);
    expect(groups).toContain(`aria-label="${ru.colGroupWaterHint}"`);
    expect(groups).toContain(`aria-label="${ru.colGroupPowerHint}"`);
    expect(groups).toContain("eletric");
    // Работники — только иконка; названия групп — текстом рядом с иконкой.
    expect(groups).not.toContain(`>${ru.colWorkers}<`);
    expect(groups).toContain(`<span class="th-text">${ru.colGroupWater}</span>`);
    expect(groups).toContain(`<span class="th-text">${ru.colGroupPower}</span>`);
  });

  it("«Кратко»: работники, вода всего, МВт; кнопка раскрытия у каждой строки; шапка в одну строку", () => {
    const b = brief(vm);
    expect(b).not.toContain("th-groups");
    expect(b.match(/<col /g)!.length).toBe(6);
    expect(b).toContain(ru.colWaterTotalHint);
    expect(b.split('class="row-exp"').length - 1).toBe(shown(vm));
    expect(b).toContain(`aria-expanded="false"`);
    expect(b).not.toContain(ru.colSewageHint);
  });

  it("подписи колонок воды — текстом (питьевая, техн., сточные), без иконок; полная подпись — в aria-label и подсказке", () => {
    const head = html.slice(html.indexOf("<thead"), html.indexOf("<tbody"));
    for (const [short, hint] of [[ru.colDrinkingShort, ru.colDrinkingHint], [ru.colTechnicalShort, ru.colTechnicalHint], [ru.colSewageShort, ru.colSewageHint]] as const) {
      const th = head.slice(head.lastIndexOf(`<th scope="col" aria-label="${hint}"`));
      const cell = th.slice(0, th.indexOf("</th>"));
      expect(cell).toContain(`<span class="th-text">${short}</span>`);
      // Иконка воды — только у названия группы.
      expect(cell).not.toContain("<img");
    }
    expect([ru.colDrinkingShort, ru.colTechnicalShort, ru.colSewageShort]).toEqual(["питьевая", "техн.", "стоки"]);
    expect([dicts.en.colDrinkingShort, dicts.en.colTechnicalShort, dicts.en.colSewageShort]).toEqual(["drinking", "ind.", "sewage"]);
    // Иконки воды и электричества — в строке групп, под ними только подписи; «Кратко» с иконкой над подписью — не здесь.
    expect(head.split("th-stack").length - 1).toBe(0);
    expect(head.slice(head.indexOf('<tr class="th-sub">')).split("<img").length - 1).toBe(0);
  });
});
