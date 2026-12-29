// Мусор в интерфейсе: панель «Мусор» под таблицей (карточки, таблица по зданиям, состав по контейнерам), запоминание
// её состояния. Колонки «Мусор» в основной таблице нет. Только показ.
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, splitWaste, workerKgOf, workerShares, type ChainInput, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { BuildingsTable, Summary, WasteCompositionView, WasteTab, WasteTable } from "../src/ui/components/Results";
import { parseSaved } from "../src/ui/storage";
import { compactTableText } from "../src/ui/components/NumText";
import { formatWastePercent, formatWasteTons } from "../src/ui/format";
import { toViewModel, visibleWasteRows, wasteComposition } from "../src/ui/viewModel";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const ru = dicts.ru;
const noop = () => {};
const uranium: ChainInput = { targets: [{ resource: "yellowcake", perDay: 1.71 }], year: 1990, quality: 1, recipe: { yellowcake: "vanilla:uranium_processing" }, imports: ["uranium"] };
const fuel: ChainInput = { targets: [{ resource: "nuclearfuel", perDay: 1 }], year: 1990, quality: 1, recipe: {}, imports: [] };

describe("основная таблица", () => {
  it("колонки «Мусор» нет", () => {
    const vm = toViewModel(calculateChain(data, uranium), data, "ru");
    const html = render(<BuildingsTable t={ru} vm={vm} nameMode="iconName" onProducer={noop} onResetProducer={noop} onExactRow={noop} />);
    expect(html).not.toContain("опасн.");
    expect(html).not.toContain("with-waste");
    expect((html.match(/class="col-num /g) ?? []).length).toBe(3); // «Кратко»: работники, вода, МВт
  });
});

describe("панель «Мусор»: хранение скота — отдельной строкой", () => {
  const meat: ChainInput = { targets: [{ resource: "meat", perDay: 0.1 }], year: 1990, quality: 1, recipe: {}, imports: ["plants"] };

  it("строка есть при скоте в цепочке, «при полном складе» (уже в смешанном, B12); без скота строки нет", () => {
    const r = calculateChain(data, meat);
    // B12: хранение скота — часть смешанного контейнера.
    expect(r.waste!.livestock.bio).toBeGreaterThan(0);
    expect(r.waste!.mixedComposition.fertiliser).toBeGreaterThanOrEqual(r.waste!.livestock.fertiliser);
    const w = toViewModel(r, data, "ru").waste!;
    expect(w.livestock).toBeDefined();
    expect(w.livestock!.bioName).toBe("Биологические отходы");
    const html = render(<WasteTab t={ru} w={w} />);
    expect(html).toContain(ru.wasteLivestock);
    expect(html).toContain(w.livestock!.fertiliser);
    expect(toViewModel(calculateChain(data, uranium), data, "ru").waste!.livestock).toBeUndefined();
  });
});

describe("панель «Мусор»: составы по контейнерам", () => {
  const vm = toViewModel(calculateChain(data, uranium), data, "ru");
  const w = vm.waste!;

  it("карточки: смешанные и опасные цепочки; работников отдельно нигде нет", () => {
    expect(w.mixedName).toBe("Смешанные отходы");
    expect(w.hazardousName).toBe("Опасные отходы");
    // 3.5145 × 0.56 + 75 × 0.6 кг = 2.01; опасные 3.5145 × 0.44 = 1.55.
    expect(w.mixed.text).toBe("2,01");
    expect(w.hazardous.text).toBe("1,55");
    expect(w).not.toHaveProperty("workers");
    expect(w.total).not.toHaveProperty("workers");
  });

  it("опасный: «Опасные отходы» и «Прочие»; смешанный: мусор работников разложен по видам (био/горючие/прочие), без опасных", () => {
    expect(w.hazardous.composition.map((c) => [c.name, c.text])).toEqual([["Опасные отходы", "0,70"], ["Прочие отходы", "0,84"]]);
    expect(w.hazardous.composition.map((c) => c.share)).toEqual(["45,5 %", "54,5 %"]);
    // 1,9697 прочих + 75 × 0.6 кг (био ⅙, горючие ⅓, прочие ½ профиля работников).
    expect(w.mixed.composition.map((c) => [c.kind, c.text])).toEqual([["bio", "0,01"], ["burnable", "0,02"], ["other", "1,99"]]);
    expect(w.mixed.composition.map((c) => c.name)).not.toContain("От работников");
  });

  it("строка здания — свой состав по контейнерам", () => {
    const r = w.rows[0]!;
    expect(r.id).toBe("vanilla:uranium_processing");
    expect(r.mixed.text).toBe("2,01");
    expect(r.hazardous.composition.map((c) => c.kind)).toEqual(["hazardous", "other"]);
    expect(r).not.toHaveProperty("workers");
    expect(r.total).toBe("3,56");
  });

  it("окно состава: заголовок «Состав отходов», контейнер и здание, доли и т/день", () => {
    const html = render(<WasteCompositionView t={ru} title={w.hazardousName} sub="Завод" a={w.hazardous} unit={w.unit} />);
    expect(html).toContain(ru.wasteCompositionTitle);
    expect(html).toContain("Опасные отходы · Завод");
    expect(html).toContain("45,5 %");
    expect(html).toContain("0,84 т/день");
  });

  it("строки контейнеров — в блоке «Что подключить» (после стоков), без «от работников»; в панели карточек нет", () => {
    const sum = render(<Summary t={ru} vm={vm} />);
    expect(sum).not.toContain("от работников");
    const at = (x: string) => sum.indexOf(x);
    expect(at(ru.connectSewage)).toBeLessThan(at("Смешанные отходы"));
    expect(at("Смешанные отходы")).toBeLessThan(at("Опасные отходы"));
    expect(sum.split('class="summary-row').length - 1).toBe(1); // верхний ряд; карточки блока — сеткой (шаг 6в)
    expect(sum.split('class="card connect-card').length - 1).toBe(3);
    expect(render(<WasteTab t={ru} w={w} />)).not.toContain("connect-card");
    const { wasteModel: _m, ...bare } = data;
    expect(render(<Summary t={ru} vm={toViewModel(calculateChain(bare, uranium), bare, "ru")} />)).not.toContain('data-connect="waste"');
  });

  it("итоги смешанных и опасных — только в карточках сводки, во вкладке «Мусор» их нет (дубль убран, 2.2c)", () => {
    const html = render(<WasteTab t={ru} w={w} />);
    expect(html).not.toContain("waste-totals");
    const summary = render(<Summary t={ru} vm={vm} />);
    expect(summary).toContain(w.hazardousIcon!);
    expect(summary).toContain(w.mixed.text);
  });

  it("заголовки колонок таблицы: иконки смешанных и опасных отходов; колонки «от работников» нет", () => {
    const html = render(<WasteTab t={ru} w={w} />);
    const head = html.slice(html.indexOf("<thead"), html.indexOf("</thead>"));
    expect(w.mixedIcon).toBeDefined();
    expect(head).toContain(w.mixedIcon!);
    expect(head).toContain(w.hazardousIcon!);
    expect(head).not.toMatch(/работников/);
    expect(html).toContain("waste-total");
  });

  it("вкладка: таблица и подвал «Итого»", () => {
    const html = render(<WasteTab t={ru} w={w} />);
    expect(html).toContain("waste-table");
    expect(html).toContain(`>${ru.wasteColTotal}</th>`);
  });

  it("оговорок модели в подписях нет — только в «Как считается»", () => {
    const html = render(<WasteTab t={ru} w={w} />);
    expect(html).not.toMatch(/оценк|модел/i);
    expect(ru.howWaste).toMatch(/оценк/);
    expect(dicts.en.howWaste).toMatch(/estimate/);
  });

  it("«Как считается»: карточки и баки, максимум, мусор работников, хранение скота отдельно, моды — оценка (en и ru)", () => {
    for (const re of [/карточк/, /баков/, /максимум при полном выпуске/, /работников показан максимум отходов/, /Хранение скота/, /при полном складе/, /моделей? модов|модов — оценка/i]) expect(ru.howWaste).toMatch(re);
    for (const t of [ru, dicts.en]) expect(t.howWaste).toContain(t.wastePrimaryBio);
    expect(ru.howWaste).toMatch(/биоотходы работников уходят в отдельный контейнер/);
    expect(dicts.en.howWaste).toMatch(/bio waste from workers goes into a separate container/);
    expect(ru.howWaste).toMatch(/0,25 т/);
    expect(dicts.en.howWaste).toMatch(/0\.25 t/);
    for (const re of [/building cards/, /containers/, /maximum at full output/, /maximum waste from workers/, /Livestock storage/, /full store/, /Mods are an estimate/]) expect(dicts.en.howWaste).toMatch(re);
  });

  it("вкладка «table» из прежнего хранилища читается как «Здания»; список предупреждений запоминается", () => {
    expect(parseSaved(JSON.stringify({ tab: "table" })).tab).toBe("buildings");
    expect(parseSaved(JSON.stringify({ tab: "waste" })).tab).toBe("waste");
    expect(parseSaved(JSON.stringify({ warningsOpen: true })).warningsOpen).toBe(true);
    expect(parseSaved(JSON.stringify({})).warningsOpen).toBeUndefined();
  });
});

describe("таблица панели: сортировка и нулевые строки", () => {
  const vm = toViewModel(calculateChain(data, fuel), data, "ru");
  const w = vm.waste!;

  it("здания цепочки по убыванию «Итого»", () => {
    expect(w.rows.length).toBeGreaterThan(2);
    const totals = w.rows.map((r) => r.totalValue);
    expect(totals).toEqual([...totals].sort((a, b) => b - a));
    expect(w.rows.map((r) => r.id).sort()).toEqual(vm.buildings.map((b) => b.id).sort());
  });

  it("нулевые скрыты (нефтяная вышка: без мусора производства и работников), «показать все» — возвращает", () => {
    const zero = w.rows.find((r) => r.id === "vanilla:oil_mine")!;
    expect(zero.totalValue).toBe(0);
    expect(zero.total).toBe("—");
    expect(w.rows.at(-1)).toBe(zero);
    expect(visibleWasteRows(w.rows, false)).not.toContain(zero);
    expect(visibleWasteRows(w.rows, true)).toContain(zero);
    const hidden = render(<WasteTable t={ru} w={w} showAll={false} onShowAll={noop} />);
    expect(hidden).toContain(`Показать все (${w.rows.length})`);
    expect(hidden).not.toContain("vanilla:oil_mine");
    const shown = render(<WasteTable t={ru} w={w} showAll onShowAll={noop} />);
    expect(shown).toContain(ru.wasteHideZero);
    expect(shown).toContain("vanilla:oil_mine");
    // Нулевых нет — кнопки нет.
    const nonZero = { ...w, rows: visibleWasteRows(w.rows, false) };
    expect(render(<WasteTable t={ru} w={nonZero} showAll={false} onShowAll={noop} />)).not.toContain("Показать все");
  });

  it("без модели в данных — панели нет", () => {
    const { wasteModel: _m, ...bare } = data;
    expect(toViewModel(calculateChain(bare, uranium), bare, "ru").waste).toBeUndefined();
  });
});

describe("мусор: малые значения и мусор работников в составе", () => {
  const model = data.wasteModel!;

  it("формат: 0 → «—», 0 < x < 0,005 → «< 0,01», доли — «< 0,1 %»", () => {
    expect(formatWasteTons(0, "ru")).toBe("—");
    expect(compactTableText(formatWasteTons(0.0043, "ru"))).toBe("< 0,01");
    expect(compactTableText(formatWasteTons(0.0043, "en"))).toBe("< 0.01");
    expect(formatWasteTons(0.005, "ru")).toBe("0,01");
    expect(formatWasteTons(1.5, "ru")).toBe("1,50");
    expect(formatWastePercent(0.0002, "ru")).toBe("< 0,1 %");
    expect(formatWastePercent(0.5, "ru")).toBe("50 %");
  });

  it("лесозаготовительная база, 10 чел. × 0.43 кг: 0.0043 т/день → «< 0,01», состав — стройотходы, био, горючие, прочие", () => {
    const b = data.buildings["vanilla:woodcutting_post"]!;
    const w = splitWaste(0, {}, (10 * workerKgOf(b, model)) / 1000, model, 0, workerShares(b, model));
    expect(w.mixed).toBeCloseTo(0.0043, 12);
    expect(Object.values(w.mixedComposition).reduce((s, v) => s + v, 0)).toBeCloseTo(w.mixed, 12);
    const rows = wasteComposition(w.mixedComposition, data, "ru");
    expect(rows.map((r) => r.kind)).toEqual(["construction", "bio", "burnable", "other"]);
    expect(rows.map((r) => r.text)).toEqual(["0,0011", "0,001", "0,0012", "0,001"]);
    expect(rows.map((r) => r.share)).toEqual(["25,6 %", "23,3 %", "27,9 %", "23,3 %"]);
  });

  it("профили работников: завод 0.60 — био ⅙, горючие ⅓, прочие ½; скважина 0.20 — био и прочие по ½; суммы долей 1", () => {
    const sum = (c: Record<string, number | undefined>) => Object.values(c).reduce((s, v) => s! + (v ?? 0), 0);
    const f = workerShares(data.buildings["vanilla:uranium_processing"]!, model);
    expect(f.bio).toBeCloseTo(1 / 6, 12);
    expect(f.burnable).toBeCloseTo(1 / 3, 12);
    expect(f.other).toBeCloseTo(1 / 2, 12);
    const well = workerShares(data.buildings["vanilla:water_well_big"]!, model);
    expect(well).toEqual({ bio: 0.5, other: 0.5 });
    for (const id of ["vanilla:coal_mine", "vanilla:woodcutting_post"]) expect(sum(workerShares(data.buildings[id]!, model))).toBeCloseTo(1, 12);
  });
});
