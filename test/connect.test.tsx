// Сводка «Что подключить» (2.4.0, шаг 4; шаг 6б — только показ, без выбора типа): модель блока, режимы, итоги, свёртывание.
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, type ChainInput, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { Summary } from "../src/ui/components/Results";
import { parseSaved } from "../src/ui/storage";
import { toViewModel } from "../src/ui/viewModel";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const ru = dicts.ru;
const uranium: ChainInput = { targets: [{ resource: "yellowcake", perDay: 1.71 }], year: 1990, quality: 1, recipe: { yellowcake: "vanilla:uranium_processing" }, imports: [] };
const vmOf = (input: ChainInput) => toViewModel(calculateChain(data, input), data, "ru");

describe("«Что подключить»: модель", () => {
  const vm = vmOf(uranium);
  // Есть очистка воды — «очищенная» отдельной строкой; нет — вода работникам без очистки.
  // Шаг 6б: скважин нет; очистные — после стоков.
  const dwRows = calculateChain(data, uranium).drinkingWater ? ["need", "purified", "sewage", "sewagePlants"] : ["need", "sewage", "sewagePlants"];
  const card = (id: string) => vm.connect.cards.find((c) => c.id === id)!;

  it("A2 — малая мощность в сводке, полное число в подсказке", () => {
    const row = card("power").rows[0]!;
    const power = { ...card("power"), rows: [{ ...row, value: "≥ 0,0046375", note: "≥ 0,027825 МВт·ч/день" }] };
    const html = render(<Summary t={ru} vm={{ ...vm, connect: { ...vm.connect, cards: [power] } }} />);
    expect(html).toContain("≥ 0,0046<");
    expect(html).toContain('aria-label="≥ 0,0046375"');
    expect(html).toContain("≥ 0,027 МВт·ч/день");
  });

  it("три карточки: электричество, вода и стоки, мусор", () => {
    expect(vm.connect.cards.map((c) => c.id)).toEqual(["power", "water", "waste"]);
    expect(vm.connect.hasPath).toBe(true);
    expect(vm.connect.notModeled).toBe(ru.connectNotModeled);
    expect(ru.connectNotModeled).toMatch(/ЛЭП.*трансформатор.*насосные.*труб.*не моделируются/);
  });

  it("электричество: цепочка + переработка = итого; переработка помечена «в итоги цепочки не входит»", () => {
    const r = calculateChain(data, uranium);
    const proc = r.wastePath!.processing;
    expect(proc.maxMW).toBeGreaterThan(0);
    const rows = card("power").rows;
    expect(rows.map((x) => x.id)).toEqual(["chain", "processing", "sum", "plants"]);
    const num = (s: string) => Number(s.replace(/[^\d,]/g, "").replace(",", "."));
    expect(num(rows[0]!.value!)).toBeCloseTo(r.totals.maxMW, 2);
    expect(num(rows[1]!.value!)).toBeCloseTo(proc.maxMW, 2);
    expect(num(rows[2]!.value!)).toBeCloseTo(r.totals.maxMW + proc.maxMW, 1);
    expect(rows[1]!.note).toContain(ru.connectPowerProcessingNote);
    expect(rows[2]!.total).toBe(true);
    expect(rows[0]!.value).toBe(vm.total.totalMW.text);
  });

  it("вода и стоки: те же числа, что в таблице; «×N» — только у очистных (шаг 6б)", () => {
    const rows = card("water").rows;
    expect(rows.map((x) => x.id)).toEqual(dwRows);
    if (dwRows.includes("purified")) expect(rows.find((x) => x.id === "purified")!.value).toBe(vm.purified.total);
    expect(rows.find((x) => x.id === "sewage")!.value).toBe(vm.total.sewage);
    expect(rows.find((x) => x.id === "sewage")!.note).toContain(vm.total.sewagePollution);
    expect(rows.filter((x) => x.count !== undefined).map((x) => x.id)).toEqual(["sewagePlants"]);
    expect(card("power").rows.filter((x) => x.count !== undefined).map((x) => x.id)).toEqual(["plants"]);
  });

  it("мусор: контейнеры, здания ×N, печь и свалка выбранные", () => {
    const rows = card("waste").rows;
    expect(rows.slice(0, 2).map((x) => x.id)).toEqual(["mixed", "hazardous"]);
    expect(rows.slice(0, 2).map((x) => x.value)).toEqual([vm.waste!.mixed.text, vm.waste!.hazardous.text]);
    const p = calculateChain(data, uranium).wastePath!;
    const counted = rows.filter((x) => x.count);
    expect(counted.map((x) => x.id)).toEqual([p.sorting!.id, p.hazardousPlant!.id, p.incinerator!.id]);
    expect(counted.map((x) => x.count)).toEqual([p.sorting!.count, p.hazardousPlant!.count, p.incinerator!.count].map((n) => `×${n}`));
    const dump = rows.at(-1)!;
    expect(dump.id).toBe(p.dump!.id);
    expect(dump.note).toBeTruthy();
    expect(rows.every((x) => x.icon)).toBe(true);
  });

  it("первичная сортировка: вместо мусоросортировочного завода — строка «Первичная сортировка»", () => {
    const v = vmOf({ ...uranium, wastePath: { incinerator: "vanilla:incinerator_big", dump: "vanilla:waste_storage_basic_big", primarySorting: true, primarySortingBio: false } });
    const rows = v.connect.cards.find((c) => c.id === "waste")!.rows;
    expect(rows.some((x) => x.id === "primary" && x.label === ru.wastePathPrimary && x.count === undefined)).toBe(true);
    expect(rows.some((x) => x.id === "vanilla:waste_generalseparation")).toBe(false);
  });

  it("«Одной достаточно» и «в год ≈ N, чтобы не заполнялись: N»", () => {
    const rows = (v: typeof vm) => v.connect.cards.find((c) => c.id === "waste")!.rows;
    const a = rows(vm).at(-1)!;
    const p = calculateChain(data, uranium).wastePath!;
    if (p.dump!.notFilling) expect(a.note).toBe(ru.wasteDumpEnoughShort);
    else expect(a.note).toMatch(/^В год ≈ .*Чтобы не заполнялись: \d+$/);
    // Огромный приток против малой свалки не заполняется только при выветривании больше притока — проверяем обе ветки по данным.
    const big = vmOf({ targets: [{ resource: "yellowcake", perDay: 40 }], year: 1990, quality: 1, recipe: { yellowcake: "vanilla:uranium_processing" }, imports: [] });
    expect(rows(big).at(-1)!.note).toBeTruthy();
  });

  it("с очисткой воды: вода работникам, очищенная и стоки", () => {
    const steel = vmOf({ targets: [{ resource: "boards", perDay: 50 }], year: 1960, quality: 0.6, recipe: {}, imports: [], water: { treat: true, quality: 0.7 } });
    expect(steel.connect.cards.find((c) => c.id === "water")!.rows.map((x) => x.id)).toEqual(expect.arrayContaining(["need", "purified", "sewage"]));
  });

  it("пустая цепочка: блок показывает нули, как остальные итоги", () => {
    const v = vmOf({ targets: [], year: 1990, quality: 1, recipe: {}, imports: [] });
    expect(v.connect.cards.find((c) => c.id === "power")!.rows).toHaveLength(1);
    expect(v.connect.hasPath).toBe(false);
    expect(render(<Summary t={ru} vm={v} />)).toContain(ru.connectTitle);
  });
});

describe("«Что подключить»: показ", () => {
  const vm = vmOf(uranium);
  const noop = () => {};

  it("шаг 6в: карточки видны всегда (кнопки сворачивания нет); с обработчиком — ссылки-карточки, кнопок «Коммуникации →» нет", () => {
    const open = render(<Summary t={ru} vm={vm} connect={{ onSection: noop }} />);
    const connect = open.slice(open.indexOf('class="connect"'));
    expect(connect).toContain("connect-cards");
    expect(connect).not.toContain("aria-expanded");
    expect(open).not.toContain("connect-toggle on");
    expect(open.split('role="link"')).toHaveLength(4);
    expect(open.split('tabindex="0"').length).toBeGreaterThanOrEqual(4);
    expect(open).toContain("connect-link");
    expect(open.indexOf("connect-cards")).toBeLessThan(open.indexOf(ru.connectNotModeled));
    expect(open).not.toContain("connect-path");
    // Без обработчика карточки не кликаются; без пути переработки мусорная карточка не ссылка.
    const plain = render(<Summary t={ru} vm={vm} connect={{}} />);
    expect(plain).not.toContain('role="link"');
    expect(plain).toContain("connect-card");
    const noState = render(<Summary t={ru} vm={vm} />);
    expect(noState).toContain("connect-card");
  });

  it("сохранённое состояние сворачивания игнорируется (connectOpen не читается)", () => {
    expect(parseSaved(JSON.stringify({ connectOpen: false }))).not.toHaveProperty("connectOpen");
  });

  it("шаг 6б: сводка — только показ: ни выбора, ни пояснений; «здание ×N» у станции и очистных", () => {
    const rows = [...vm.connect.cards[0]!.rows, ...vm.connect.cards[1]!.rows];
    for (const x of rows) {
      expect(x).not.toHaveProperty("pick");
      expect(x).not.toHaveProperty("notes");
      expect(x).not.toHaveProperty("countNote");
    }
    const plant = rows.find((x) => x.id === "plants")!;
    expect(plant.count).toMatch(/^×\d+$/);
    expect(plant.icon).toBeTruthy();
    expect(rows.some((x) => x.id === "wells")).toBe(false);
    // Выбор — только на вкладке «Коммуникации»; кнопка карточки ведёт в её раздел.
    const sections: string[] = [];
    render(<Summary t={ru} vm={vm} connect={{ onSection: (s) => sections.push(s) }} />);
    expect(vm.connect.cards.map((c) => c.id)).toEqual(["power", "water", "waste"]);
    expect(render(<Summary t={ru} vm={vm} connect={{ onSection: noop }} />)).not.toContain("connect-pick");
  });

  it("шаг 6: химикаты очистных — у «!» кнопки при включённой, «в спросе цепочки» при выключенной", () => {
    const water = (skip: boolean) => ({ treat: true, quality: 0.9, skipTreatmentConsumables: skip });
    const on = vmOf({ ...uranium, water: water(true) });
    expect(on.skippedChemicals!.flows.some((f) => f.name === ru.skippedSourceSewage)).toBe(true);
    const off = vmOf({ ...uranium, water: water(false) });
    expect(off.skippedChemicals?.flows.some((f) => f.name === ru.skippedSourceSewage) ?? false).toBe(false);
    expect(calculateChain(data, { ...uranium, water: water(false) }).utilities!.sewage?.chemicalsInDemand).toBe(true);
  });

  it("en: все строки блока переведены", () => {
    for (const k of Object.keys(ru).filter((x) => x.startsWith("connect")) as (keyof typeof ru)[]) expect(dicts.en[k]).toBeTruthy();
  });
});
