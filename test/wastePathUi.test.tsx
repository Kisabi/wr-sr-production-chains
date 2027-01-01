// Вкладка «Утилизация» (этап 2.4.0, шаг 3б): схема пути мусора (модель, колонки, баланс лент), узел свалки (три числа),
// выбор печи и свалки (Select, без <select>), карточки «Нужды переработки», ссылки между вкладками, тексты.
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, dumpFill, type ChainInput, type GameData, type WasteComposition } from "../src/core";
import { dicts } from "../src/i18n";
import { helpTopics } from "../src/ui/components/Help";
import { WasteTab } from "../src/ui/components/Results";
import { fitLabel } from "../src/ui/components/Scheme";
import { WasteNeedsBlock, DisposalTab, dumpNodeLines } from "../src/ui/components/WastePath";
import { schemeColumns } from "../src/ui/sankey";
import { layoutSankey } from "../src/ui/sankeyLayout";
import { TABS } from "../src/ui/storage";
import { toViewModel } from "../src/ui/viewModel";
import { DEFAULT_WASTE_OPTIONS, type WasteOptions } from "../src/ui/wasteOptions";
import { GENERATING_INCINERATORS, wasteInfraNames, wasteOptionViews, wastePathView } from "../src/ui/wastePathView";
import { nodeFlows, wasteSchemeModel, type WasteSchemeModel } from "../src/ui/wasteScheme";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const ru = dicts.ru;
const en = dicts.en;
const noop = () => {};
const SIZE = { width: 1200, height: 700 };

const steel = (wastePath?: Partial<WasteOptions>): ChainInput => ({
  targets: [{ resource: "steel", perDay: 43 }], year: 1990, quality: 1, recipe: { steel: "vanilla:steel_mill_v2" }, imports: ["coal", "iron"],
  ...(wastePath ? { wastePath: { ...DEFAULT_WASTE_OPTIONS, ...wastePath } } : {}),
});
const chem = (wastePath?: Partial<WasteOptions>): ChainInput => ({
  targets: [{ resource: "chemicals", perDay: 0.81 }], year: 1990, quality: 1, recipe: { chemicals: "vanilla:chemical_plant" }, imports: ["gravel", "wood", "plants", "oil"],
  water: { treat: false, skipTreatmentConsumables: true, wells: false } as unknown as ChainInput["water"],
  ...(wastePath ? { wastePath: { ...DEFAULT_WASTE_OPTIONS, ...wastePath } } : {}),
});
const calc = (input: ChainInput) => calculateChain(data, input);
const vmOf = (input: ChainInput, lang: "ru" | "en" = "ru") => toViewModel(calc(input), data, lang);
const sum = (c: WasteComposition | undefined) => Object.values(c ?? {}).reduce((s, v) => s + (v ?? 0), 0);

/** Баланс: у каждого узла, кроме источников и конечных, входящие ленты (без расходников) = исходящие. */
it("A2 — лесозаготовительная база, 4,3 кг на схеме и тонны в таблице", () => {
  const result = calculateChain(data, { targets: [{ resource: "wood", perDay: 1 }], year: 1990,
    quality: 1, recipe: { wood: "vanilla:woodcutting_post" }, imports: [], wastePath: DEFAULT_WASTE_OPTIONS });
  const vm = toViewModel(result, data, "ru");
  expect(vm.waste!.mixed.value).toBeCloseTo(0.0043, 10);
  expect(vm.connect.cards.find(c => c.id === "waste")!.rows[0]).toMatchObject({ value: "4,3", unit: "кг/день" });
  expect(vm.waste!.mixed.text).toBe("0,0043");
  const html = render(<DisposalTab t={ru} lang="ru" data={data} path={vm.wastePath} scheme={vm.wasteScheme} initialSize={SIZE} />);
  expect(html).toContain("4,3 кг/день");
});

function expectBalanced(m: WasteSchemeModel) {
  for (const n of m.nodes) {
    const f = nodeFlows(m, n.id);
    const ins = m.links.filter((l) => l.target === n.id);
    const outs = m.links.filter((l) => l.source === n.id);
    if (ins.length === 0 || outs.length === 0) continue;
    expect(Math.abs(f.in.total - f.out.total), n.id).toBeLessThan(1e-9);
  }
  // Лента с составом: сумма состава = поток ленты.
  for (const l of m.links) if (l.composition) expect(Math.abs(sum(l.composition) - l.perDay), `${l.source}→${l.target}`).toBeLessThan(1e-9);
}

describe("модель схемы: без первичной сортировки", () => {
  const r = calc(steel());
  const m = wasteSchemeModel(r.wastePath!, r.waste!);
  const role = (id: string) => m.nodes.find((n) => n.id === id)?.role;

  it("узлы: смешанный → сортировочный завод → печь → свалка; отсортированный металлолом; сожжено", () => {
    expect(m.nodes.map((n) => n.id).sort()).toEqual(
      ["b:vanilla:incinerator_big", "b:vanilla:waste_generalseparation", "dump:vanilla:waste_storage_basic_big", "out:burned", "out:metal", "src:mixed", "src:workers"].sort(),
    );
    expect(role("src:mixed")).toBe("mixed");
    expect(role("b:vanilla:waste_generalseparation")).toBe("sorting");
    expect(role("dump:vanilla:waste_storage_basic_big")).toBe("dump");
    // Опасного мусора у стали нет — ни источника, ни завода.
    expect(m.nodes.some((n) => n.role === "hazardous" || n.role === "hazardousPlant")).toBe(false);
  });

  it("суммы лент = числа пути: смешанный = мусор цепочки, металлолом = отсортировано, зола → свалка, сожжено", () => {
    const p = r.wastePath!;
    const out = (id: string) => m.links.filter((l) => l.source === id).reduce((s, l) => s + l.perDay, 0);
    const into = (id: string) => m.links.filter((l) => l.target === id).reduce((s, l) => s + l.perDay, 0);
    expect(out("src:mixed")).toBeCloseTo(r.waste!.mixed, 9);
    expect(into("out:metal")).toBeCloseTo(p.sorted.total.metal!, 9);
    expect(into("dump:vanilla:waste_storage_basic_big")).toBeCloseTo(p.ash.total, 9);
    expect(into("out:burned")).toBeCloseTo(p.incinerator!.burned, 9);
    expect(into("b:vanilla:incinerator_big")).toBeCloseTo(p.incinerator!.inputPerDay, 9);
    expectBalanced(m);
  });

  it("узел здания: ×N и загрузка = поток / (пропускная × N)", () => {
    const s = m.nodes.find((n) => n.role === "sorting")!;
    expect(s.built).toBe(1);
    expect(s.load).toBeCloseTo(r.wastePath!.sorting!.inputPerDay / 50, 9);
  });

  it("колонки: источники 0, сортировка и мусор работников 1, печь и виды 2, свалка и «сожжено» 3", () => {
    const { layer, columns } = schemeColumns(m);
    expect(columns).toBe(4);
    expect(Object.fromEntries(m.nodes.map((n) => [n.id, layer.get(n.id)]))).toEqual({
      "src:mixed": 0,
      "b:vanilla:waste_generalseparation": 1,
      "src:workers": 1,
      "b:vanilla:incinerator_big": 2,
      "out:metal": 2,
      "dump:vanilla:waste_storage_basic_big": 3,
      "out:burned": 3,
    });
    const lay = layoutSankey(m, 1200, 700);
    expect(lay.nodes).toHaveLength(m.nodes.length);
    expect(lay.links).toHaveLength(m.links.length);
  });

  it("цвет лент: смешанный и зола", () => {
    expect(new Set(m.links.map((l) => l.stream))).toEqual(new Set(["mixed", "ash"]));
  });
});

describe("модель схемы: первичная сортировка", () => {
  it("площадка у производства между смешанным и печью; сортировочного завода нет", () => {
    const r = calc(steel({ primarySorting: true }));
    const m = wasteSchemeModel(r.wastePath!, r.waste!);
    expect(m.nodes.some((n) => n.role === "sorting")).toBe(false);
    const site = m.nodes.find((n) => n.role === "site")!;
    expect(site.kind).toBe("building");
    expect(m.links.filter((l) => l.target === "site").map((l) => l.source)).toEqual(["src:mixed"]);
    expect(m.links.filter((l) => l.source === "site").map((l) => l.target).sort()).toEqual(["b:vanilla:incinerator_big", "out:metal"]);
    expect(m.links.find((l) => l.target === "out:metal")!.perDay).toBeCloseTo(r.wastePath!.primarySorted.metal!, 9);
    expectBalanced(m);
    const { layer } = schemeColumns(m);
    expect([layer.get("src:mixed"), layer.get("site"), layer.get("b:vanilla:incinerator_big")]).toEqual([0, 1, 2]);
  });
});

describe("модель схемы: опасный мусор", () => {
  const r = calc(chem());
  const m = wasteSchemeModel(r.wastePath!, r.waste!);

  it("опасный → завод утилизации (химикаты — входом) → виды, «уничтожено», смешанный выход — в печь", () => {
    const plant = "b:vanilla:waste_treatment_plant_v2";
    expect(m.links.filter((l) => l.target === plant).map((l) => [l.source, l.stream])).toEqual([
      ["src:hazardous", "hazardous"],
      ["src:chem:chemicals", "chemicals"],
    ]);
    const outs = m.links.filter((l) => l.source === plant).map((l) => l.target);
    expect(outs).toContain("out:destroyed");
    expect(outs).toContain("b:vanilla:incinerator_big");
    expect(m.links.find((l) => l.source === "src:chem:chemicals")!.perDay).toBeCloseTo(r.wastePath!.processing.consumables[0]!.perDay, 9);
    expect(m.links.find((l) => l.target === "out:destroyed")!.perDay).toBeCloseTo(r.wastePath!.hazardousPlant!.destroyed, 9);
    expect(m.links.find((l) => l.source === "src:hazardous")!.perDay).toBeCloseTo(r.waste!.hazardous, 9);
    expectBalanced(m);
  });

  it("мусор работников переработки — малый источник в печь; виды с нулём не показаны", () => {
    expect(m.links.find((l) => l.source === "src:workers")!.perDay).toBeCloseTo(r.wastePath!.processing.workersWaste, 9);
    for (const n of m.nodes.filter((x) => x.role === "sorted")) expect(r.wastePath!.sorted.total[n.wasteKind!]!).toBeGreaterThan(0);
  });

  it("состав входа и выхода узла по видам (карточка): вход завода = состав опасного контейнера", () => {
    const f = nodeFlows(m, "b:vanilla:waste_treatment_plant_v2");
    for (const [k, v] of Object.entries(r.waste!.hazardousComposition)) expect(f.in.composition[k as keyof WasteComposition]).toBeCloseTo(v!, 9);
    expect(f.in.other.map((l) => l.resource)).toEqual(["chemicals"]);
    // Химикаты не входят в массу входа.
    expect(f.in.total).toBeCloseTo(r.waste!.hazardous, 9);
  });
});

describe("узел свалки: три числа", () => {
  it("пример автора: зола 13.12 т/день, средняя 220 т, потеря 0.27 — 17 дн., в год 22, чтобы не заполнялись 49", () => {
    const r = calc(steel());
    const dumpB = data.wasteInfra!.find((b) => b.id === "vanilla:waste_storage_basic_big")!;
    const p = { ...r.wastePath!, dump: dumpFill(dumpB, 13.12) };
    expect(wastePathView({ ...p, dump: dumpFill(dumpB, 2979.99) }, data, "ru").dump!.days).toBe(ru.wasteDumpUnderDay);
    const d = wastePathView(p, data, "ru").dump!;
    expect(d).toMatchObject({ name: "Средняя свалка", capacity: "220 т", loss: "0,27 т/день", inflow: "13,12 т/день", days: "Одна заполнится за 17 дн.", perYear: "В год ≈ 22 свалки", toNotFill: "Чтобы не заполнялись: 49" });
    expect(d.enough).toBeUndefined();
    const e = wastePathView(p, data, "en").dump!;
    expect([e.days, e.perYear, e.toNotFill]).toEqual(["Days to fill one dump: 17", "Per year ≈ 22 dumps", "So that none fills up: 49"]);
  });

  it("сталь 43 т/день: зола 2,22 — одна за 112 дн., в год 4, чтобы не заполнялись 9; в подписи узла — дни", () => {
    const vm = vmOf(steel());
    const d = vm.wastePath!.dump!;
    expect([d.inflow, d.days, d.perYear, d.toNotFill]).toEqual(["2,22 т/день", "Одна заполнится за 112 дн.", "В год ≈ 4 свалки", "Чтобы не заполнялись: 9"]);
    const html = render(<DisposalTab t={ru} lang="ru" data={data} path={vm.wastePath} scheme={vm.wasteScheme} initialSize={SIZE} />);
    expect(html).toContain(">Одна заполнится за 112 дн.<");
  });

  it("приток ≤ выветривания — «Одной достаточно: …», без трёх чисел и без «∞»", () => {
    const d = vmOf(chem()).wastePath!.dump!;
    expect(d.days).toBeUndefined();
    expect(d.perYear).toBeUndefined();
    expect(d.enough).toMatch(/^Одной достаточно: выветривание 0,27 т\/день больше притока 0,\d\d т\/день$/);
    expect(vmOf(chem(), "en").wastePath!.dump!.enough).toMatch(/^One is enough: wind loss 0\.27 t\/day exceeds the inflow of 0\.\d\d t\/day$/);
    const vm = vmOf(chem());
    const html = render(<DisposalTab t={ru} lang="ru" data={data} path={vm.wastePath} scheme={vm.wasteScheme} initialSize={SIZE} />);
    // В подписи узла — коротко, полный текст — в карточке узла.
    expect(html).toContain(">Одной достаточно<");
    expect(html).not.toContain("∞");
  });
});

describe("вкладки «Мусор» и «Коммуникации»", () => {
  it("вкладка «Коммуникации» — после «Мусор»", () => {
    expect(TABS).toEqual(["scheme", "buildings", "resources", "waste", "utilities"]);
    expect([ru.tabUtilities, en.tabUtilities]).toEqual(["Коммуникации", "Utilities"]);
  });

  it("«Мусор»: только таблица по зданиям и ссылка «Путь мусора →»; блока переработки нет", () => {
    const vm = vmOf(steel());
    const html = render(<WasteTab t={ru} w={vm.waste!} onPath={noop} />);
    expect(html).toContain("waste-table");
    expect(html).toContain(ru.wastePathLink);
    expect(ru.wastePathLink).toBe("Коммуникации →");
    expect(html).toMatch(/<button[^>]*class="btn btn-sm"[^>]*>Коммуникации →/);
    expect(html).not.toContain("waste-options");
    expect(html).not.toContain(ru.wasteNeedsTitle);
    expect(render(<WasteTab t={ru} w={vm.waste!} />)).not.toContain(ru.wastePathLink);
  });

  it("«Утилизация»: выбор → схема → нужды; у источников «по зданиям →»; без <select>; легенда цветов", () => {
    const vm = vmOf(chem());
    const html = render(<DisposalTab t={ru} lang="ru" data={data} path={vm.wastePath} scheme={vm.wasteScheme} options={DEFAULT_WASTE_OPTIONS} onOptions={noop} onByBuildings={noop} initialSize={SIZE} />);
    expect(html).not.toContain("<select");
    const cards = html.match(/<article[\s\S]*?<\/article>/g) ?? [];
    const stove = cards.find(c => c.includes(ru.wasteNeedsWorkersWasteNote));
    expect(stove).toContain("info-tip");
    expect(stove).not.toContain("processing-included");
    expect(cards.some(c => c.includes(data.resources.waste_toxic!.icon!))).toBe(true);
    expect(stove).toContain(ru.wasteIncineratorLabel + ":");
    const dump = cards.find(c => c.includes("dump-card"));
    expect(dump).toContain(ru.wasteDumpLabel + ":");
    expect(dump).toContain(vm.wastePath!.dump!.inflow);
    expect(html.indexOf("waste-options")).toBeLessThan(html.indexOf("waste-needs"));
    // Шаг 6г: схема — в конце, под карточками нужд.
    expect(html.indexOf("waste-needs")).toBeLessThan(html.indexOf("waste-scheme"));
    expect(html.split(ru.wasteByBuildings).length - 1).toBe(2);
    expect(html).toMatch(/<g[^>]*class="scheme-action"/);
    expect(html).not.toContain("<a ");
    expect(html).toContain('aria-label="Схема пути мусора:');
    expect(html).toContain("flow-waste-mixed");
    expect(html).toContain("flow-waste-hazardous");
    expect(html).toContain("flow-waste-ash");
    expect(html).toContain("wbar-ash");
    // «×N» у зданий пути.
    expect(html).toContain('aria-label="Завод утилизации опасных отходов, ×1"');
    expect(html).toContain('aria-label="Большой мусоросжигательный завод, ×1"');
  });

  it("без «по зданиям →», если перехода нет; нет мусора — «Мусора нет»", () => {
    const vm = vmOf(steel());
    expect(render(<DisposalTab t={ru} lang="ru" data={data} path={vm.wastePath} scheme={vm.wasteScheme} initialSize={SIZE} />)).not.toContain(ru.wasteByBuildings);
    const none = vmOf({ targets: [{ resource: "rawgravel", perDay: 0 }], year: 1990, quality: 1, recipe: {}, imports: [] });
    expect(none.wastePath).toBeUndefined();
    expect(none.wasteScheme).toBeUndefined();
    expect(render(<DisposalTab t={ru} lang="ru" data={data} />)).toContain(ru.wasteNone);
  });
});

describe("выбор печи и свалки", () => {
  it("5 печей и 5 свалок (без «Бесплатной»): иконка, штат, справа пропускная / вместимость, карточка здания", () => {
    const o = wasteOptionViews(data, "ru");
    expect(o.incinerators.map((x) => x.id)).toEqual(["vanilla:incinerator_small", "vanilla:incinerator_big", "vanilla:incinerator_heat", "vanilla:incinerator_powerplant", "dlc3:incinerator"]);
    expect(o.dumps.map((x) => x.name)).toEqual(["Малая свалка", "Средняя свалка", "Малая свалка с грейферным краном", "Большая свалка с грейферным краном", "Свалка с грейферным краном и ж/д путями"]);
    for (const x of [...o.incinerators, ...o.dumps]) expect(x.icon).toMatch(/^icons\/buildings\/.+\.webp$/);
    const big = o.incinerators[1]!;
    expect([big.side, big.hint, big.workers]).toEqual(["58,75 т/день", "Пропускная способность 58,75 т/день", "25"]);
    expect(big.card.rates[0]!.title).toBe(ru.wasteCardBurns);
    expect(big.card.rates[0]!.rows.length).toBeGreaterThan(0);
    expect(big.card.ashRest).toBe(true);
    const mid = o.dumps[1]!;
    expect([mid.side, mid.hint, mid.card.capacity, mid.card.loss]).toEqual(["220 т", "Вместимость 220 т, выветривание 0,27 т/день", "220 т", "0,27 т/день"]);
    expect(mid.card.throughput).toBeUndefined();
    expect(o.incinerators.find((x) => x.id === "dlc3:incinerator")!.dlc).toBe("dlc3");
  });

  it("теплостанция и электростанция — «выработка … не считается» в карточке", () => {
    expect(Object.keys(GENERATING_INCINERATORS)).toEqual(["vanilla:incinerator_heat", "vanilla:incinerator_powerplant"]);
    const o = wasteOptionViews(data, "ru");
    expect(o.incinerators.find((x) => x.id === "vanilla:incinerator_heat")!.card.note).toBe(ru.wasteIncNoHeat);
    expect(o.incinerators.find((x) => x.id === "vanilla:incinerator_powerplant")!.card.note).toBe(ru.wasteIncNoPower);
  });

  it("кнопки выбора — общий Select (иконка, название, шеврон); «Био-отходы тоже отдельно» неактивна без первичной сортировки", () => {
    const vm = vmOf(steel());
    const off = render(<DisposalTab t={ru} lang="ru" data={data} path={vm.wastePath} scheme={vm.wasteScheme} options={DEFAULT_WASTE_OPTIONS} onOptions={noop} initialSize={SIZE} />);
    expect(off).toContain('aria-label="Печь: Большой мусоросжигательный завод"');
    expect(off).toContain('aria-label="Свалка: Средняя свалка"');
    expect(off).toMatch(/<label class="switch switch-off"><input type="checkbox" role="switch" disabled/);
    const on = render(<DisposalTab t={ru} lang="ru" data={data} path={vm.wastePath} scheme={vm.wasteScheme} options={{ ...DEFAULT_WASTE_OPTIONS, primarySorting: true }} onOptions={noop} initialSize={SIZE} />);
    expect(on).toMatch(/<label class="switch"><input type="checkbox" role="switch"[^>]*\/><span[^>]*class="switch-track"/);
  });

  it("A7: дубль названия печи — без суффикса, различие значком ES; у свалок работников нет", () => {
    const ruNames = wasteInfraNames(data.wasteInfra!, "ru");
    expect(ruNames.get("dlc3:incinerator")).toBe("Малый мусоросжигательный завод");
    expect(ruNames.get("vanilla:incinerator_small")).toBe("Малый мусоросжигательный завод");
    expect(wasteInfraNames(data.wasteInfra!, "en").get("dlc3:incinerator")).toBe("Incinerator (small)");
    expect(vmOf(steel({ incinerator: "dlc3:incinerator" })).wastePath!.names["dlc3:incinerator"]).toBe("Малый мусоросжигательный завод");
    const o = wasteOptionViews(data, "ru");
    const es = o.incinerators.find((x) => x.id === "dlc3:incinerator")!;
    const van = o.incinerators.find((x) => x.id === "vanilla:incinerator_small")!;
    expect([es.dlc, van.dlc]).toEqual(["dlc3", undefined]);
    expect(es.card.name).toBe("Малый мусоросжигательный завод");
    expect(es.workers).toBe("10");
    for (const d of o.dumps) expect([d.workers, d.card.workers]).toEqual([undefined, undefined]);
    const vm = vmOf(steel({ incinerator: "dlc3:incinerator" }));
    const html = render(<DisposalTab t={ru} lang="ru" data={data} path={vm.wastePath} scheme={vm.wasteScheme} options={{ ...DEFAULT_WASTE_OPTIONS, incinerator: "dlc3:incinerator" }} onOptions={noop} />);
    expect(html).toContain(">ES<");
    expect(html).not.toContain("раб.)");
  });

  it("узел свалки: на подписи три числа; приток не больше выветривания — «Одной достаточно»", () => {
    const t = ru;
    expect(dumpNodeLines({ days: "Одна заполнится за 17 дн.", perYear: "В год ≈ 22 свалки", toNotFill: "Чтобы не заполнялись: 49" }, t)).toEqual({
      sub: "Одна заполнится за 17 дн.",
      more: ["В год ≈ 22 свалки", "Чтобы не заполнялись: 49"],
    });
    expect(dumpNodeLines({}, t)).toEqual({ sub: t.wasteDumpEnoughShort });
    const lines = fitLabel({ name: "Средняя свалка", sub: "Одна заполнится за 17 дн.", more: ["В год ≈ 22 свалки", "Чтобы не заполнялись: 49"] }, 400);
    expect(lines.lines.map((l) => l.text)).toEqual(["Средняя свалка", "Одна заполнится за 17 дн.", "В год ≈ 22 свалки", "Чтобы не заполнялись: 49"]);
  });
});

describe("нужды переработки", () => {
  it("по зданиям с иконками: число, поток и загрузка, работники, МВт; химикаты у потребителя и отдельная строка для мусора работников", () => {
    const n = vmOf(chem()).wastePath!.needs;
    expect(n.rows.map((r) => [r.name, r.count])).toEqual([
      ["Мусоросортировочный завод", "1"],
      ["Завод утилизации опасных отходов", "1"],
      ["Большой мусоросжигательный завод", "1"],
    ]);
    for (const r of n.rows) expect(r.icon).toMatch(/^icons\/buildings\//);
    expect(n.workers).toBe("3");
    expect(n.extra.map((x) => x.name)).toEqual(["Химикаты", ru.wasteNeedsWorkersWaste]);
    expect(n.extra[1]!.value).toBe("0,0012");
    const s = vmOf(steel()).wastePath!.needs.rows[0]!;
    expect([s.flow, s.load]).toEqual(["11,97", "23,9 %"]);
    const vm = vmOf(chem());
    const html = render(<DisposalTab t={ru} lang="ru" data={data} path={vm.wastePath} scheme={vm.wasteScheme} initialSize={SIZE} />);
    expect(html).not.toContain("waste-needs-table");
    expect(html.match(/class="card processing-card"/g)).toHaveLength(3);
    expect(html).toContain('class="processing-total"');
    expect(html).toContain('<dl class="processing-capacity">');
    expect(html).toContain('<dt>' + ru.wasteSpare + '</dt>');
    expect([s.capacity, s.spare]).toEqual(["50,00", "38,03"]);
    const path = vm.wastePath!;
    const one = render(<WasteNeedsBlock t={ru} path={{ ...path, needs: { ...n, rows: [n.rows[0]!] } }} />);
    expect(one).toContain("processing-card");
    expect(one).not.toContain("processing-total");
    expect(html).toContain(ru.wasteNeedsNote);
    expect(html).not.toContain('class="col-load"');
    const furnace = html.split("</article>").find(part => part.includes(ru.wasteNeedsWorkersWasteNote));
    expect(furnace).toContain(ru.wasteIncluded);
    expect(furnace).toContain("processing-flow");
    expect(html).toContain("dump-card");
    const consumer = html.split("<article").find(row => row.includes(ru.wasteNeedsChemicalsNote));
    expect(consumer).toContain("badge-warn");
    expect(consumer).toContain(vm.wastePath!.needs.rows.find(r => r.chemicals)!.name);
  });
});

describe("тексты", () => {
  it("«Справка»: путь переработки в группе «Мусор» (ru / en); выветривание — май–декабрь, округлено вниз", () => {
    const waste = helpTopics(ru).find(item => item.id === "waste")!.details!.flatMap(([, texts]) => texts);
    expect(waste).toContain(ru.howWastePath);
    for (const re of [/вкладка «Коммуникации»/, /10 % уничтожается, 90 %/, /0,049 т на 1 т/, /120 м пути/, /май–декабрь/, /январь–апрель не проверены/, /до самого опустошения потеря постоянна/, /округлено вниз/, /на карточке игры число выше/, /× 365/, /калорийность/]) expect(ru.howWastePath).toMatch(re);
    for (const re of [/Utilities tab/, /10% of the "hazardous" kind is destroyed/, /0\.049 t per 1 t/, /120 m of path/, /May–December/, /January–April were not checked/, /rounded down/, /× 365/, /game card/, /rounded up/]) expect(en.howWastePath).toMatch(re);
    expect(ru.howWastePath).not.toMatch(/июнь–октябрь/);
  });

  it("строк «опасные … не учтены» и «в итог не входит» нет", () => {
    for (const d of [ru, en]) for (const v of Object.values(d)) expect(v).not.toMatch(/в итог не входит|not part of these totals|опасные: .* не учтены/);
  });
});
