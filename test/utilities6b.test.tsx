// Этап 2.4.0, шаг 6б: вкладка «Коммуникации» (разделы), водоочистные в «Коммуникациях», кнопка химикатов, мусорная электростанция справочно.
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, type ChainInput, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { formatNumber } from "../src/ui/format";
import { buildChainInput } from "../src/ui/chainInput";
import { emptySettings } from "../src/ui/settings";
import { waterNeed } from "../src/ui/connectView";
import { BuildingsTable, Summary, TableOptions } from "../src/ui/components/Results";
import { UtilitiesTab } from "../src/ui/components/Utilities";
import { DEFAULT_UTILITY_OPTIONS } from "../src/ui/utilityOptions";
import { UTILITIES_SECTIONS, parseSaved } from "../src/ui/storage";
import { toViewModel } from "../src/ui/viewModel";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const ru = dicts.ru;
const noop = () => {};
const uranium: ChainInput = { targets: [{ resource: "yellowcake", perDay: 1.71 }], year: 1990, quality: 1, recipe: { yellowcake: "vanilla:uranium_processing" }, imports: [] };
const withWater = (skip: boolean): ChainInput => ({ ...uranium, water: { treat: true, quality: 0.9, skipTreatmentConsumables: skip } });
const vmOf = (i: ChainInput, lang: "ru" | "en" = "ru") => toViewModel(calculateChain(data, i), data, lang);
const selIncinerator: ChainInput = { ...uranium, wastePath: { incinerator: "vanilla:incinerator_powerplant", dump: "vanilla:waste_storage_basic_big", primarySorting: false, primarySortingBio: false } };
const tab = (section: "power" | "water" | "waste", vm = vmOf(withWater(true))) =>
  render(<UtilitiesTab t={ru} lang="ru" data={data} section={section} onSection={noop} {...(vm.utilities ? { view: vm.utilities } : {})} utilityOptions={DEFAULT_UTILITY_OPTIONS} onUtilityOptions={noop} />);

describe("вкладка «Коммуникации»: разделы", () => {
  it("переключатель «Электричество | Вода и стоки | Мусор»; выбранный раздел отмечен", () => {
    expect(UTILITIES_SECTIONS).toEqual(["power", "water", "waste"]);
    for (const s of UTILITIES_SECTIONS) {
      const h = tab(s);
      for (const l of [ru.utilSectionPower, ru.utilSectionWater, ru.utilSectionWaste]) expect(h).toContain(`>${l}</button>`);
      expect(h.match(/aria-checked="true"/g)).toHaveLength(1);
    }
  });
  it("электричество: выбор станции, мусорная ЭС справочно; вода: очистные и водоочистные в водоснабжении", () => {
    const p = tab("power", vmOf(selIncinerator));
    expect(p).toContain(ru.utilWastePowerTitle);
    expect(p).toContain(ru.utilWastePowerNote);
    // Не выбрана печью — справки нет.
    expect(tab("power")).not.toContain(ru.utilWastePowerTitle);
    const w = tab("water", vmOf({ targets: [{ resource: "boards", perDay: 50 }], year: 1960, quality: 0.6, recipe: {}, imports: [], water: { treat: true, quality: 0.7 } }));
    expect(w).toContain(ru.utilTreatmentNote);
  });
  it("раздел запоминается; названия вкладки в хранилище нет", () => {
    expect(parseSaved(JSON.stringify({ utilitiesSection: "water" })).utilitiesSection).toBe("water");
    expect(parseSaved(JSON.stringify({ utilitiesSection: "x" })).utilitiesSection).toBeUndefined();
    expect(parseSaved(JSON.stringify({ tab: "disposal" })).tab).toBe("utilities");
  });
});

describe("таблица «Здания»: водоочистные вынесены", () => {
  it("служебных станций в таблице нет; под таблицей — строка и ссылка", () => {
    const vm = vmOf({ targets: [{ resource: "boards", perDay: 50 }], year: 1960, quality: 0.6, recipe: {}, imports: [], water: { treat: true, quality: 0.7 } });
    const n = vm.buildings.filter((r) => r.treatment).length;
    expect(n).toBeGreaterThan(0);
    const clicks: string[] = [];
    const h = render(<BuildingsTable t={ru} vm={vm} nameMode="iconName" onProducer={noop} onResetProducer={noop} onExactRow={noop} onWater={() => clicks.push("w")} />);
    expect(h).toContain(ru.tableCommLink);
    expect(h).toContain("table-comm");
    const noTreat = render(<BuildingsTable t={ru} vm={vmOf({ targets: [{ resource: "boards", perDay: 50 }], year: 1960, quality: 0.6, recipe: {}, imports: [] })} nameMode="iconName" onProducer={noop} onResetProducer={noop} onExactRow={noop} onWater={noop} />);
    expect(noTreat).not.toContain("table-comm");
  });
});

describe("кнопка «Не учитывать химикаты коммуникаций» (п. 5): химикаты завода опасных отходов и очистных", () => {
  it("название и подсказка; en", () => {
    expect(ru.toggleExcludeTreatmentChemicals).toBe("Не учитывать химикаты коммуникаций");
    expect(ru.toggleExcludeTreatmentChemicalsHint).toMatch(/водоподготовки.*очистки сточных вод.*опасных отходов.*не добавляется к спросу.*Выключено.*входит в спрос/);
    expect(render(<TableOptions t={ru} excludeRaw exactLoad={false} excludeTreatmentChemicals onExcludeRaw={noop} onExactLoad={noop} onExcludeTreatmentChemicals={noop} />)).toContain(ru.toggleExcludeTreatmentChemicals);
    expect(dicts.en.toggleExcludeTreatmentChemicals).toBe("Exclude utilities chemicals");
  });
  it("выключена — химикаты завода опасных и очистных в спросе; включена — нет", () => {
    const off = calculateChain(data, withWater(false));
    const on = calculateChain(data, withWater(true));
    const hazardous = off.wastePath!.processing.consumables.find((c) => c.resource === "chemicals")?.perDay ?? 0;
    expect(hazardous).toBeGreaterThan(0); // опасный поток > 0: завод утилизации опасных отходов работает
    const sew = off.utilities!.sewage!.chemicalsPerDay;
    const dOff = off.nodes.chemicals?.demand ?? 0;
    const dOn = on.nodes.chemicals?.demand ?? 0;
    expect(dOff).toBeGreaterThanOrEqual(hazardous + sew - 1e-9);
    expect(dOff).toBeGreaterThan(dOn);
    expect(dOn).toBeLessThan(hazardous + sew);
    expect(on.utilities!.sewage!.chemicalsSkipped).toBe(true);
  });
});

describe("мусорная электростанция: справочно в «Электричестве»", () => {
  const power = (i: ChainInput) => vmOf(i).utilities!.power.wastePower!;
  it("не выбрана печью: справка скрыта, расчёт учитывает состав потока в печь", () => {
    const r = calculateChain(data, uranium);
    const flow = r.wastePath!.incinerator!.inputPerDay;
    expect(vmOf(uranium).utilities!.power.wastePower).toBeUndefined();
    expect(vmOf(uranium).connect.cards[0]!.rows.some((x) => x.id === "wastePower")).toBe(false);
    expect(r.utilities!.wastePower!.count).toBe(Math.ceil(flow / 60));
    const { burnable = 0, other = 0, bio = 0, plastic = 0, hazardous = 0, fertiliser = 0 } = r.wastePath!.incinerator!.input;
    const expected = 11 * (burnable + 0.32 * other + 0.7 * bio + 0.64 * plastic + 0.5 * hazardous + 0.12 * fertiliser);
    expect(r.utilities!.wastePower!.averageMWhPerDay).toBeCloseTo(expected, 6);
    expect(r.utilities!.power!.demandMWhPerDay).toBeCloseTo(r.totals.maxMWhPerDay + r.wastePath!.processing.maxMWhPerDay, 6);
  });
  it("учитывает только то, что доходит до печи после сортировки и обезвреживания", () => {
    const r = calculateChain(data, { ...selIncinerator, wastePath: { ...selIncinerator.wastePath!, primarySorting: true, primarySortingBio: true } });
    expect(r.wastePath!.hazardousPlant!.inputPerDay).toBeGreaterThan(0);
    expect(r.wastePath!.primarySorted.bio).toBeGreaterThan(0);
    const { burnable = 0, other = 0, bio = 0, plastic = 0, hazardous = 0, fertiliser = 0 } = r.wastePath!.incinerator!.input;
    expect(r.utilities!.wastePower!.averageMWhPerDay).toBeCloseTo(
      11 * (burnable + 0.32 * other + 0.7 * bio + 0.64 * plastic + 0.5 * hazardous + 0.12 * fertiliser), 6);
  });
  it("выбрана: «покрывает в среднем»", () => {
    const sel: ChainInput = { ...uranium, wastePath: { incinerator: "vanilla:incinerator_powerplant", dump: "vanilla:waste_storage_basic_big", primarySorting: false, primarySortingBio: false } };
    const w = power(sel);
    expect(w.selected).toBe(true);
    expect(w.text).toMatch(/покрывает в среднем/);
    expect(w.text).not.toContain("⌈");
    // В итоговой карточке — строка со средней выработкой.
    const row = vmOf(sel).connect.cards[0]!.rows.find((x) => x.id === "wastePower")!;
    expect(row.label).toBe(ru.connectWastePower);
    const energy = calculateChain(data, sel).utilities!.wastePower!.averageMWhPerDay;
    for (const lang of ["ru", "en"] as const) {
      const shown = vmOf(sel, lang).connect.cards[0]!.rows.find(x => x.id === "wastePower")!;
      expect(shown.unit).toBe(dicts[lang].summaryPowerUnit);
      expect(shown.value).toBe(`≈ ${formatNumber(energy / 60, 2, lang)}`);
      expect(shown.note).toContain(`≈ ${formatNumber(energy, 1, lang)} ${dicts[lang].summaryPowerMWhUnit} · `);
      expect(shown.note).toContain("%");
    }
    expect(row.hint).toBe(ru.utilWastePowerNote);
  });
});

describe("шаг 6в: раскладка, электричество, подсказка мусорной ЭС, скважины", () => {
  const css = readFileSync("src/styles/app.css", "utf8");
  const sel = { ...uranium, wastePath: { incinerator: "vanilla:incinerator_powerplant", dump: "vanilla:waste_storage_basic_big", primarySorting: false, primarySortingBio: false } } as ChainInput;

  it("раскладка: три колонки одной высоты (stretch), уже 1200 px — одна колонка; нет растянутой последней карточки", () => {
    expect(css).toMatch(/\.connect-cards \{ display: grid; grid-template-columns: repeat\(3, minmax\(0, 1fr\)\); align-items: stretch;/);
    expect(css).toMatch(/@media \(max-width: 1199px\) \{ \.connect-cards \{ grid-template-columns: minmax\(0, 1fr\); \}/);
    expect(css).not.toMatch(/\.connect-cards > \.connect-card \{[^}]*flex: 1/);
  });
  it("иконка электричества — из игры (как у МВт в таблице); у воды тоже", () => {
    const vm = vmOf(uranium);
    expect(vm.connect.cards[0]!.icon).toBe(vm.icons.power);
    expect(vm.connect.cards[0]!.icon).toBeTruthy();
    expect(vm.connect.cards[1]!.icon).toBe(vm.icons.drinking);
  });
  it("«Вода и стоки»: подблоки «Вода» и «Стоки»; скважины и водоочистные — строками ×N в подблоке «Вода»", () => {
    const vm = vmOf({ targets: [{ resource: "boards", perDay: 50 }], year: 1960, quality: 0.6, recipe: {}, imports: [], excludeRaw: false, water: { treat: true, quality: 0.7 } });
    const rows = vm.connect.cards[1]!.rows;
    const subs = rows.filter((r) => r.sub).map((r) => [r.sub, r.id]);
    expect(subs.map((x) => x[0])).toEqual([ru.connectSubWater, ru.connectSubSewage]);
    expect(subs[1]![1]).toBe("sewage");
    const wellRows = rows.filter((r) => r.id.startsWith("well:") || r.id.startsWith("treat:"));
    expect(wellRows.length).toBeGreaterThan(0);
    expect(rows.indexOf(wellRows.at(-1)!)).toBeLessThan(rows.findIndex((r) => r.id === "sewage"));
    expect(wellRows.every((r) => r.icon && /^×\d+$/.test(r.count!))).toBe(true);
  });
  it("подсказка цепочки поясняет только минимальное потребление, в том числе при выбранной мусорной ЭС", () => {
    const vm = vmOf(sel);
    const hint = vm.connect.cards[0]!.rows[0]!.hint!;
    expect(hint).toBe(ru.powerMinNote);
    expect(vmOf(uranium).connect.cards[0]!.rows[0]!.hint).toBe(ru.powerMinNote);
    // То же пояснение — у справочной строки раздела «Электричество».
    expect(ru.utilWastePowerNote).toContain("партиями");
    expect(dicts.en.utilWastePowerNote).toMatch(/batches.*substation.*highest consumption priority/);
  });
  it("разделы: плитки, подблоки; строки «подпись — значение» простым текстом убраны", () => {
    const p = tab("power");
    expect(p).toContain("util-tiles");
    expect(p).toContain(ru.utilCapacityShare);
    expect(p).toContain("util-capacity");
    expect(p).toContain("card util-tile");
    expect(p).not.toContain('class="card-note" aria-hidden');
    const sewage = tab("water").split('data-block="sewage"')[1]!;
    expect(sewage.split("</article>")[0]).toContain(ru.connectChemSkipped);
    expect(sewage).not.toContain('<ul class="util-inputs">');
    expect(p).not.toContain("util-facts");
    const w = tab("water", vmOf({ targets: [{ resource: "boards", perDay: 50 }], year: 1960, quality: 0.6, recipe: {}, imports: [], excludeRaw: false, water: { treat: true, quality: 0.7 } }));
    expect(w).toContain('data-block="water"');
    expect(w).toContain('data-block="sewage"');
    expect(w.indexOf('data-block="water"')).toBeLessThan(w.indexOf('data-block="sewage"'));
    expect(w).toContain("util-tiles");
  });
  it("скважины: строки — не в таблице «Здания», а в разделе «Вода» (с выбором типа производителя); в итог не входят", () => {
    const input: ChainInput = { targets: [{ resource: "food", perDay: 20 }], year: 1960, quality: 0.6, recipe: {}, imports: [], excludeRaw: false };
    const r = calculateChain(data, input);
    const vm = toViewModel(r, data, "ru");
    const wells = vm.buildings.filter((x) => x.well);
    expect(wells.length).toBeGreaterThan(0);
    expect(wells.every((x) => x.id!.includes("water_well"))).toBe(true);
    const main = render(<BuildingsTable t={ru} vm={vm} nameMode="iconName" onProducer={noop} onResetProducer={noop} onExactRow={noop} onWater={noop} />);
    for (const w of wells) expect(main).not.toContain(w.name);
    expect(main).toContain("table-comm");
    const only = render(<BuildingsTable t={ru} vm={vm} only="wells" nameMode="iconName" onProducer={noop} onResetProducer={noop} onExactRow={noop} />);
    for (const w of wells) expect(only).toContain(w.name);
    expect(only).not.toContain("<table");
    expect(only).toContain("utility-water");
    // Выбор типа — тот же, что в таблице (список производителей воды).
    expect(wells[0]!.producers?.length ?? 0).toBeGreaterThan(1);
    expect(only).not.toContain("sel-static"); // выбор типа — кнопка выбора производителя, как в таблице
    expect(r.buildings[wells[0]!.id!]!.count).toBeGreaterThan(0);
    expect(Number(String(vm.total.count).replace(/\D/g, ""))).toBe(r.totals.count - wells.reduce((s, x) => s + Number(x.count), 0));
  });
});

const css = readFileSync("src/styles/app.css", "utf8");
describe("Водоснабжение и производство", () => {
  function scenario(resources: string[], excludeRaw = false) {
    const input = buildChainInput({
      targets: resources.map((resource, i) => ({ resource, perDay: i ? 10 : 25 })),
      year: 1960, quality: 0.6, settings: emptySettings(),
      recipe: { fuel: "vanilla:oil_rafinery_v2", bitumen: "vanilla:oil_rafinery_v2" },
    });
    const result = calculateChain(data, { ...input, exactLoad: true, excludeRaw });
    return { result, vm: toViewModel(result, data, "ru") };
  }

  it("НПЗ и служебная станция имеют разные итоги, сумма мощности учитывает обоих", () => {
    const { result, vm } = scenario(["fuel", "bitumen"], true);
    expect(result.totals).toMatchObject({ count: 2, workers: 105 });
    expect(vm.total).toMatchObject({ count: "1", workers: "100", water: "2,00", sewage: "2,00" });
    expect(vm.staffing.rows.slice(0, 2).map(row => row.people)).toEqual(["100 / 500", "5 / 5"]);
    const rows = vm.connect.cards.find(c => c.id === "power")!.rows;
    expect(rows.find(r => r.id === "chain")?.value).toContain("0,09");
    expect(rows.find(r => r.id === "waterSupply")?.value).toBeTruthy();
    expect(rows.find(r => r.id === "sum")?.value).toContain("0,10");
  });

  it("при включённой добыче отдельно учитываются и скважина, и станция", () => {
    const { result, vm } = scenario(["fuel", "bitumen"]);
    expect(vm.buildings.filter(b => b.well || b.treatment)).toHaveLength(2);
    expect(vm.total.count).toBe(String(result.totals.count - 2));
  });

  it("поверхностный водозабор тоже обслуживает производство", () => {
    const vm = vmOf({ targets: [{ resource: "food", perDay: 20 }], year: 1960, quality: 0.6,
      recipe: { water: "vanilla:water_to_water" }, imports: [], excludeRaw: false });
    expect(vm.buildings.find(b => b.well)?.id).toBe("vanilla:water_to_water");
    expect(vm.total.count).toBe("1");
  });

  for (const targets of [["water"], ["drinking_water"], ["water", "drinking_water"]]) {
    it("в таблице остаются производители целей " + targets.join(", "), () => {
      const { result, vm } = scenario(targets);
      const visible = vm.buildings.filter(b => !b.well && !b.treatment);
      expect(visible.map(b => b.id).sort()).toEqual(targets.map(key => result.nodes[key]!.producerId).sort());
      expect(vm.total.count).toBe(String(targets.length));
      if (targets.includes("drinking_water")) {
        expect(vm.total).toMatchObject({ workers: "5", water: "0,10", sewage: "0,10" });
        const drinking = vm.waterEstimates!.drinking.rows;
        expect(drinking.some(r => r.label === ru.estimateTreatment)).toBe(false);
        expect(drinking.at(-1)?.value).toBe("0,54"); // 0,10 + очистка стоков 0,40 + переработка 0,04
        expect(vm.staffing.rows[0]!.people).toBe("5 / 5");
      }
    });
  }
});

describe("правки по итогам просмотра шага 6в", () => {
  const water: ChainInput = { targets: [{ resource: "food", perDay: 20 }], year: 1960, quality: 0.6, recipe: {}, imports: [], excludeRaw: false, water: { treat: true, quality: 0.7 } };
  it("надписи «Что подключить» нет (остаётся aria-label блока); у карточки нет title — браузерная подсказка не мешает", () => {
    const h = render(<Summary t={ru} vm={vmOf(uranium)} connect={{ onSection: noop }} />);
    expect(h).not.toContain(`>${ru.connectTitle}<`);
    expect(h).toContain(`aria-label="${ru.connectTitle}"`);
    expect(h).not.toMatch(/class="card connect-card connect-link"[^>]*title=/);
  });
  it("водоочистные — с выбором станции (BuildingsTable only=\"treatment\"), тот же список производителей, что в таблице", () => {
    const vm = vmOf(water);
    const rows = vm.buildings.filter((r) => r.treatment);
    expect(rows.length).toBeGreaterThan(0);
    const h = render(<BuildingsTable t={ru} vm={vm} only="treatment" nameMode="iconName" onProducer={noop} onResetProducer={noop} onExactRow={noop} />);
    for (const r of rows) expect(h).toContain(r.name);
    expect(h).not.toContain("<tfoot");
    expect(rows[0]!.producers).toBeTruthy();
  });
  it("«Вода и стоки»: плитки — всего воды до очистки, очищаемая, грязная; всего = очищаемая + грязная = спрос узла «Вода»", () => {
    const r = calculateChain(data, water);
    const n = waterNeed(r);
    expect(n.total).toBeCloseTo(n.purified + n.dirty, 9);
    expect(n.dirty).toBeCloseTo(r.totals.techWaterPerDay - r.purifiedWater.productionPerDay, 9);
    expect(n.dirty).toBeGreaterThan(0);
    expect(n.total).toBeCloseTo(r.nodes.water!.demand, 6);
    const vm = toViewModel(r, data, "ru");
    expect(vm.utilities!.water.need!.treated).toBe(true);
    const h = tab("water", vm);
    expect(h).toContain(ru.utilTileWaterNeed);
    expect(h).toContain(ru.utilTilePurify);
    expect(h).toContain(ru.utilTileDirty);
  });
  it("сводка: вместо строк «работникам» и «производству» — «Воды всего (до очистки)», разбивка в подсказке", () => {
    const rows = vmOf(water).connect.cards[1]!.rows;
    expect(rows.some((x) => x.id === "workers" || x.id === "technical")).toBe(false);
    const need = rows.find((x) => x.id === "need")!;
    expect(need.label).toBe(ru.connectWaterNeed);
    expect(need.hint).toContain("грязная вода зданий без очистки");
    expect(need.sub).toBe(ru.connectSubWater);
    expect(rows.findIndex((x) => x.id === "need")).toBeLessThan(rows.findIndex((x) => x.id === "purified"));
  });
  it("выбор станции — в карточке, отдельного списка над ней нет; без станции строка остаётся с прочерками", () => {
    for (const sec of ["power", "water"] as const) {
      const h = tab(sec, vmOf(water));
      expect(h).toContain("station-card");
      expect(h).not.toContain("<table");
      expect(h).toContain("processing-metrics");
      expect(h).not.toMatch(/class="field waste-pick"/);
    }
    const empty = vmOf({ targets: [], year: 1990, quality: 1, recipe: {}, imports: [] });
    if (empty.utilities) expect(tab("power", empty)).toContain("station-card");
  });
  it("«Стоки»: плитки с иконкой стоков", () => {
    const vm = vmOf(water);
    const h = render(<UtilitiesTab t={ru} lang="ru" data={data} section="water" onSection={noop} view={vm.utilities!} utilityOptions={DEFAULT_UTILITY_OPTIONS} onUtilityOptions={noop} icons={{ sewage: "icons/x-sewage.webp" }} />);
    const sew = h.slice(h.indexOf('data-block="sewage"'));
    expect(sew).toContain(ru.utilSewageTitle);
    expect(sew.split("x-sewage.webp").length - 1).toBeGreaterThanOrEqual(4);
  });
  it("«Мусор»: у плитки подсказка о составе; схема — после таблицы нужд", () => {
    const vm = vmOf(uranium);
    const h = render(<UtilitiesTab t={ru} lang="ru" data={data} section="waste" onSection={noop} view={vm.utilities!} utilityOptions={DEFAULT_UTILITY_OPTIONS} onUtilityOptions={noop} waste={vm.waste!} path={vm.wastePath!} scheme={vm.wasteScheme!} wasteOptions={{ incinerator: "vanilla:incinerator_big", dump: "vanilla:waste_storage_basic_big", primarySorting: false, primarySortingBio: false }} onWasteOptions={noop} />);
    expect(h).toContain("hc-trigger");
    expect(h.indexOf("waste-needs")).toBeGreaterThan(-1);
    expect(h.indexOf("waste-needs")).toBeLessThan(h.indexOf("waste-scheme"));
  });
  it("css: метка ES идёт сразу после текста названия (строчно), не отдельным блоком", () => {
    expect(css).toMatch(/\.sel-opt-name \{ display: block;/);
    expect(css).toMatch(/\.sel-opt-name > \.badge \{ margin-inline-start: 6px;/);
  });
  it("порядок каждого раздела: название → плитки → таблица с выбором", () => {
    const idx = (h: string, x: string) => h.indexOf(x);
    const p = tab("power");
    expect(idx(p, "util-block-title")).toBeLessThan(idx(p, "util-tiles"));
    expect(idx(p, "util-tiles")).toBeLessThan(idx(p, "station-card"));
    const w = tab("water", vmOf(water));
    const sew = w.slice(w.indexOf('data-block="sewage"'));
    expect(sew.indexOf("util-block-title")).toBeLessThan(sew.indexOf("util-tiles"));
    expect(sew.indexOf("util-tiles")).toBeLessThan(sew.indexOf("station-card"));
    const wat = w.slice(w.indexOf('data-block="water"'), w.indexOf('data-block="sewage"'));
    expect(wat.indexOf("util-block-title")).toBeLessThan(wat.indexOf("util-tiles"));
  });
});
