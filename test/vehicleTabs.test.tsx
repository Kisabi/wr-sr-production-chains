// Вкладки результата с целями-техникой (этап «Техника», шаг 4, этап 5; план 2.2.0, п. 4.4, тесты п. 7): «Здания» (строка линии,
// «Выпуск» — модели в шт/период, подсказка с трудоднями), «Ресурсы» без line:*, «Мусор» (строка линии с составом), «Схема»
// (узел цели-техники на модель, баланс трудодней и толщина по массе), «Справка», «Производители». Настоящие data.json и
// vehicles.json; цепочка: три модели на двух линиях + цель-ресурс.
import { existsSync, readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, resolveVehicleTargets, unitsPerDay, type ChainResult, type GameData, type VehiclePeriod } from "../src/core";
import { dicts } from "../src/i18n";
import { buildChainInput } from "../src/ui/chainInput";
import { Help, helpTopics } from "../src/ui/components/Help";
import { BuildingsTable, WasteTab } from "../src/ui/components/Results";
import { Scheme } from "../src/ui/components/Scheme";
import { buildingLabels, dailyFlow } from "../src/ui/names";
import { sankeyModel } from "../src/ui/sankey";
import { layoutSankey } from "../src/ui/sankeyLayout";
import { emptySettings, producerChoices } from "../src/ui/settings";
import { setOverride } from "../src/ui/targets";
import { vehicleCard } from "../src/ui/vehicleCard";
import { amountText, formatVehicleAmount, formatWorkdays, lineOutput, vehicleOutputs, vehicleShows } from "../src/ui/vehicleOutput";
import type { VehiclesFile } from "../src/ui/vehiclesData";
import { toViewModel } from "../src/ui/viewModel";

const ru = dicts.ru;
const en = dicts.en;
const noop = () => {};
const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);

describe("форматы выпуска техники", () => {
  it("штук за период без хвостовых нулей; трудодни с формой слова", () => {
    expect(formatVehicleAmount(30, "ru")).toBe("30");
    expect(formatVehicleAmount(0.5, "ru")).toBe("0,5");
    expect(formatVehicleAmount(2.4666, "en")).toBe("2.47");
    expect(formatVehicleAmount(0.004, "ru")).toBe("0,004");
    expect(amountText(unitsPerDay(30, "month"), "month", "ru")).toBe("30 шт/мес");
    expect(amountText(unitsPerDay(12, "year"), "month", "ru")).toBe("1 шт/мес");
    expect(amountText(unitsPerDay(12, "year"), "year", "en")).toBe("12 units/yr");
    expect(amountText(unitsPerDay(1, "year"), "year", "en")).toBe("1 unit/yr");
    expect(amountText(unitsPerDay(1.001, "month"), "month", "en")).toBe("1 unit/mo");
    expect(amountText(unitsPerDay(2, "month"), "month", "en")).toBe("2 units/mo");
    expect(amountText(1, "buildings", "en")).toBe("1 unit/day");
    expect(formatWorkdays(87.09, "ru")).toBe("87 трудодней");
    expect(formatWorkdays(1, "ru")).toBe("1,0 трудодня");
    expect(formatWorkdays(21, "ru")).toBe("21 трудодень");
    expect(formatWorkdays(2.5, "en")).toBe("2.5 workdays");
  });
});

const VEH = "public/data/vehicles.json";
const DATA = "public/data/data.json";
describe.skipIf(!existsSync(VEH) || !existsSync(DATA))("вкладки результата с целями-техникой", () => {
  const data = JSON.parse(readFileSync(DATA, "utf8")) as GameData;
  const catalog = JSON.parse(readFileSync(VEH, "utf8")) as VehiclesFile;
  const F125 = "vanilla:personal_f125";
  const T813 = "vanilla:open_t813_6x6tp";
  const AN12 = "vanilla:an12";
  type Row = { model: string; amount: number; period: VehiclePeriod };
  const ROWS: Row[] = [
    { model: F125, amount: 30, period: "month" },
    { model: T813, amount: 12, period: "year" },
    { model: AN12, amount: 1, period: "month" },
  ];
  const run = (rows: Row[] = ROWS, p: { recipe?: Record<string, string>; targets?: { resource: string; perDay: number }[]; showWaterTreat?: boolean } = {}) => {
    const { demands } = resolveVehicleTargets(catalog, rows.map((v) => ({ model: v.model, unitsPerDay: unitsPerDay(v.amount, v.period) })));
    const settings = { ...emptySettings(), producerMode: "fixed" as const };
    const result = calculateChain(data, buildChainInput({ targets: p.targets ?? [{ resource: "cement", perDay: 20 }], year: 1960, quality: 0.6, settings, recipe: p.recipe ?? {}, vehicles: demands, lineWaste: catalog.lineWaste }));
    const shows = vehicleShows(catalog, rows, "ru");
    return { result, shows };
  };
  const { result, shows } = run();
  const vm = toViewModel(result, data, "ru", { vehicles: shows, flow: { year: 1960, quality: 0.6 } });
  const lineRow = (id: string) => vm.buildings.find((b) => b.id === id)!;

  describe("«Здания»", () => {
    it.each(["month", "year"] as const)("ЗиУ-10 · 1 шт. за %s — загрузка линии и доля модели", period => {
      const { result, shows } = run([{ model: "vanilla:bust_ziu10", amount: 1, period }], { targets: [] });
      const vehicle = result.vehicles![0]!;
      for (const lang of ["ru", "en"] as const) {
        const output = toViewModel(result, data, lang, { vehicles: shows }).buildings.find(b => b.id === vehicle.producerId)!.output!;
        expect(output.vehiclesHead).toContain(formatVehicleAmount(vehicle.workDaysPerDay, lang));
        expect(output.vehiclesHead).toContain(output.load);
        expect(output.vehiclesTable![0]!.share).toBe(lang === "ru" ? "100 %" : "100%");
      }
    });

    it.each(["ru", "en"] as const)("материалы каждой линии совпадают с её входами и потоками схемы · %s", (lang) => {
      for (const rows of [ROWS, [{ model: F125, amount: 1, period: "year" as const }], [{ model: F125, amount: 360, period: "month" as const }]]) {
        const { result, shows } = run(rows);
        const links = sankeyModel(result, data, { showWater: true }).links;
        const buildings = toViewModel(result, data, lang, { vehicles: shows }).buildings;
        const lines = buildings.filter(b => b.output?.vehicles);
        expect(lines).toHaveLength(rows === ROWS ? 2 : 1);
        for (const b of lines) {
          const models = result.vehicles!.filter(v => v.producerId === b.id);
          const inputs = result.nodes[`line:${models[0]!.line}`]!.inputs;
          const needs = b.output!.lineNeeds!;
          expect(needs.map(f => f.resource).sort()).toEqual(inputs.filter(i => i.perDay > 0).map(i => i.resource).sort());
          for (const f of needs) {
            const total = sum(models.map(v => v.resources[f.resource] ?? 0));
            expect(inputs.find(i => i.resource === f.resource)!.perDay).toBeCloseTo(total, 9);
            expect(sum(links.filter(l => l.target === "b:" + b.id && l.resource === f.resource).map(l => l.perDay))).toBeCloseTo(total, 9);
            expect(f.text).toBe(dailyFlow(data, f.resource, total, lang));
          }
        }
      }
    });
    it("недоступная модель без производителя не попадает в потребности действующей линии", () => {
      const missing = { ...result.vehicles![0]!, model: "missing", producerId: null, resources: { steel: 500 } };
      const withMissing = toViewModel({ ...result, vehicles: [...result.vehicles!, missing] }, data, "ru", { vehicles: shows });
      const id = "vanilla:production_vehicle";
      expect(withMissing.buildings.find(b => b.id === id)!.output!.lineNeeds).toEqual(lineRow(id).output!.lineNeeds);
    });
    it("собственная сталь меняет поставщика, а не потребность линии", () => {
      const { demands } = resolveVehicleTargets(catalog, [{ model: F125, unitsPerDay: 1 }]);
      const base = buildChainInput({ targets: [], year: 1960, quality: 0.6, settings: emptySettings(), recipe: {}, vehicles: demands });
      const get = (own: boolean) => {
        const result = calculateChain(data, own ? { ...base, existing: { steel: "all" } } : base);
        if (own) expect(result.nodes.steel!.existing).toBeGreaterThan(0);
        return toViewModel(result, data, "ru", { vehicles: shows }).buildings.find(b => b.output?.vehicles)?.output?.lineNeeds;
      };
      const needs = get(false);
      expect(needs?.some(f => f.resource === "steel")).toBe(true);
      expect(get(true)).toEqual(needs);
    });
    it("линия — строка здания: ×N, работники + инженеры, вода, МВт, выбор vanilla / ES, без «Без излишков»", () => {
      const r = lineRow("vanilla:production_vehicle");
      expect(r.count).toBe("1");
      const days = result.nodes["line:vehicle"]!.demand;
      expect(r.workers).toBe(String(Math.ceil(days)));
      expect(r.professors?.text).toContain(String(Math.ceil(days / 4)));
      expect(r.water).not.toBe("—");
      expect(r.exactLoad).toBeUndefined();
      expect(r.resource).toBe("line:vehicle");
      expect(r.resourceName).toBe("Автозавод");
      expect(r.producers?.map((p) => p.id).sort()).toEqual(["dlc3:production_vehicle", "vanilla:production_vehicle"]);
      // У остальных зданий переключатель на месте.
      expect(vm.buildings.some((b) => b.exactLoad !== undefined)).toBe(true);
    });

    it("«Выпуск» — по строке на модель; разные периоды у моделей линии → шт/мес; один период — он", () => {
      const r = lineRow("vanilla:production_vehicle");
      expect(r.output?.main).toEqual([]);
      // S-86: загрузка линии — в ячейке, как у зданий «без излишков» (та же, что в подсказке).
      expect(r.output?.load).toBe(`${String(Math.round(result.buildings["vanilla:production_vehicle"]!.load * 1000) / 10).replace(".", ",")} %`);
      expect(r.output?.vehicles?.map((v) => v.model)).toEqual([F125, T813]);
      expect(r.output?.vehicles?.map((v) => v.amount)).toEqual(["30 шт/мес", "1 шт/мес"]);
      expect(r.output?.vehicles?.[0]?.name).toBe("Ф-125П");
      expect(r.output?.vehicles?.[0]?.text).toBe("Ф-125П — 30 шт/мес");
      expect(r.output?.vehicles?.[0]?.icon).toBe("icons/models/vanilla-personal_f125.webp");
      // Авиазавод: одна модель в месяц.
      expect(lineRow("vanilla:production_airplane").output?.vehicles?.map((v) => v.amount)).toEqual(["1 шт/мес"]);
      // Все модели линии в год — шт/год.
      const y = run([{ model: F125, amount: 24, period: "year" }, { model: T813, amount: 12, period: "year" }]);
      const lo = lineOutput(y.result, "vanilla:production_vehicle", y.shows, "ru")!;
      expect(lo.items.map((v) => v.amount)).toEqual(["24 шт/год", "12 шт/год"]);
    });

    it("подсказка — мини-таблица: шапка «Загрузка линии: N из M трудодней в сутки (X %)» и строки по моделям (в сутки / месяц / год / доля)", () => {
      const r = lineRow("vanilla:production_vehicle");
      const node = result.nodes["line:vehicle"]!;
      const wd = sum(result.vehicles!.filter((v) => v.line === "vehicle").map((v) => v.workDaysPerDay));
      expect(node.demand).toBeCloseTo(wd, 9);
      const load = String(Math.round(result.buildings["vanilla:production_vehicle"]!.load * 1000) / 10).replace(".", ",");
      expect(r.output!.vehiclesHead).toBe(`Загрузка линии: ${formatVehicleAmount(wd, "ru")} из 400 трудодней в сутки (${load} %)`);
      const rows = r.output!.vehiclesTable!;
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({ model: F125, name: "Ф-125П", perDay: "0,99", perMonth: "30", perYear: "360" });
      expect(rows[1]).toMatchObject({ model: T813, name: "Т-813 6х6 (бортовой)", perDay: "0,033", perMonth: "1", perYear: "12" });
      // Доли трудодней — от занятых трудодней линии: сумма 100 % (загрузка линии — в шапке).
      const shares = rows.map((x) => Number(x.share.replace(",", ".").replace(" %", "")));
      expect(shares[0]! + shares[1]!).toBeCloseTo(100, 0);
      // Текст для скринридера — то же одной строкой.
      expect(r.output!.vehiclesTip![0]).toBe(r.output!.vehiclesHead);
      expect(r.output!.vehiclesTip).toHaveLength(3);
    });

    it("разметка ячейки «Выпуск»: только иконки моделей и загрузка; названий в ячейке нет; подпись для скринридера полная", () => {
      const html = render(<BuildingsTable t={ru} vm={vm} nameMode="iconName" onProducer={noop} onResetProducer={noop} onExactRow={noop} />);
      expect(html).toContain("out-veh-cell");
      expect(html).toContain("out-veh-icons");
      expect(html).toContain("model-icon");
      expect(html).not.toContain("out-veh-name");
      expect(html).toContain("aria-label=\"Выпуск: Ф-125П — 30 шт/мес, ");
      expect(html).toMatch(/aria-label="Выпуск: Ф-125П — 30 шт\/мес, [^"]*, загрузка \d+(,\d)? %\./);
      expect(html).toMatch(/<span class="out-load">\d+(,\d)? %<\/span>/);
      // Название ресурса-линии — название здания линии, без приписки «Трудодни:» (итерация 3, п. 2.2).
      expect(html).not.toContain("Трудодни: ");
    });

    it("одна модель — количество в периоде строки цели рядом с иконкой; несколько — иконки без чисел", () => {
      const one = lineRow("vanilla:production_airplane");
      expect(one.output!.vehicles).toHaveLength(1);
      expect(one.output!.vehicles![0]!.ownAmount).toBe("1 шт/мес");
      const html = render(<BuildingsTable t={ru} vm={vm} nameMode="iconName" onProducer={noop} onResetProducer={noop} onExactRow={noop} />);
      expect((html.match(/out-veh-amount/g) ?? []).length).toBe(1);
    });

    it("уровень строки линии — первый (как у производителя цели-ресурса); «Итого» включает линии", () => {
      const goal = vm.buildings.find((b) => b.id === result.targets[0]!.producerId)!;
      expect(goal.level).toBe(0);
      expect(lineRow("vanilla:production_vehicle").level).toBe(0);
      expect(lineRow("vanilla:production_airplane").level).toBe(0);
      const lines = ["vanilla:production_vehicle", "vanilla:production_airplane"].map((id) => result.buildings[id]!);
      expect(result.totals.count).toBeGreaterThanOrEqual(sum(lines.map((l) => l.count)) + 1);
      expect(result.totals.workers).toBeGreaterThan(sum(lines.map((l) => l.workers)));
      expect(result.totals.waterPerDay).toBeGreaterThan(sum(lines.map((l) => l.waterPerDay)) - 1e-9);
    });

    it("выбор ES в ячейке → recipe[\"line:vehicle\"]; материалы не меняются", () => {
      const opts = { year: 1960, quality: 0.6 };
      const recipe = setOverride(data, {}, "line:vehicle", "dlc3:production_vehicle", {}, opts, "fixed");
      expect(recipe).toEqual({ "line:vehicle": "dlc3:production_vehicle" });
      const es = run(ROWS, { recipe });
      expect(es.result.buildings["dlc3:production_vehicle"]).toBeDefined();
      expect(es.result.buildings["vanilla:production_vehicle"]).toBeUndefined();
      expect(es.result.vehicles!.find((v) => v.model === F125)!.producerId).toBe("dlc3:production_vehicle");
      expect(es.result.nodes.steel?.demand).toBeCloseTo(result.nodes.steel!.demand, 9);
      const esVm = toViewModel(es.result, data, "ru", { vehicles: es.shows, overrides: recipe });
      const r = esVm.buildings.find((b) => b.id === "dlc3:production_vehicle")!;
      expect(r.overridden).toBe(true);
      expect(r.output?.vehicles).toHaveLength(2);
      expect(r.output?.vehiclesHead).toMatch(/из 200 трудодней/);
    });
  });

  it("«Ресурсы»: строк line:* нет; потребность от техники — в «нужно» у стали", () => {
    expect(vm.resources.some((r) => r.resource.startsWith("line:"))).toBe(false);
    const steelFromVehicles = sum(result.vehicles!.map((v) => v.resources.steel ?? 0));
    expect(steelFromVehicles).toBeGreaterThan(0);
    const steel = vm.resources.find((r) => r.resource === "steel")!;
    expect(steel.bar.need).toBeGreaterThanOrEqual(steelFromVehicles - 1e-9);
    expect(steel.goal).toBe(false);
  });

  it("«Мусор»: линии — строки зданий; у авиазавода в составе лом алюминия; итоги контейнеров — общим кодом", () => {
    const w = vm.waste!;
    const air = w.rows.find((r) => r.id === "vanilla:production_airplane")!;
    const car = w.rows.find((r) => r.id === "vanilla:production_vehicle")!;
    expect(air.mixed.composition.map((c) => c.kind)).toContain("aluminium");
    expect(car.mixed.composition.map((c) => c.kind)).not.toContain("aluminium");
    expect(sum(w.rows.map((r) => r.mixed.value))).toBeCloseTo(w.mixed.value, 9);
    const html = render(<WasteTab t={ru} w={w} />);
    expect(html).toContain("Авиастроительный завод");
  });

  describe("«Схема»", () => {
    const outputs = vehicleOutputs(result, shows, "ru");
    for (const showWater of [false, true]) {
      it(`узел цели на модель, баланс трудодней, толщина — масса материалов (вода ${showWater ? "показана" : "скрыта"})`, () => {
        const m = sankeyModel(result, data, { showWater });
        const veh = m.nodes.filter((n) => n.model !== undefined);
        expect(veh.map((n) => n.id)).toEqual([`veh:${F125}`, `veh:${T813}`, `veh:${AN12}`]);
        expect(veh.every((n) => n.kind === "target")).toBe(true);
        // Порядок: после целей-ресурсов (result.targets, включая внутренние line:*).
        expect(veh.map((n) => n.order)).toEqual([0, 1, 2].map((j) => result.targets.length + j));
        for (const k of ["vehicle", "air"] as const) {
          const node = result.nodes[`line:${k}`]!;
          const out = m.links.filter((l) => l.resource === `line:${k}`);
          // Баланс line:* — в трудоднях: выход линии = Σ трудодней моделей = спрос узла = произведено линией.
          expect(sum(out.map((l) => l.perDay))).toBeCloseTo(node.demand, 9);
          const produced = result.buildings[node.producerId!]!.produced.find((p) => p.resource === `line:${k}`)!.perDay;
          expect(sum(out.map((l) => l.perDay))).toBeCloseTo(produced, 9);
          for (const l of out) {
            const v = result.vehicles!.find((x) => x.model === l.vehicle!.model)!;
            expect(l.source).toBe(`b:${node.producerId}`);
            expect(l.layoutValue).toBeCloseTo(sum(Object.values(v.resources)), 9);
          }
        }
        // Линия не пропадает: вход и выход на месте.
        expect(m.nodes.some((n) => n.id === "b:vanilla:production_vehicle")).toBe(true);
        expect(m.links.some((l) => l.target === "b:vanilla:production_vehicle")).toBe(true);
        expect(m.nodes.some((n) => n.kind === "surplus" && n.resource?.startsWith("line:"))).toBe(false);
        const lay = layoutSankey(m, 1200);
        for (const n of lay.nodes) expect(Number.isFinite(n.y0) && Number.isFinite(n.y1)).toBe(true);
        expect(lay.nodes.find((n) => n.id === `veh:${F125}`)!.x0).toBe(Math.max(...lay.nodes.map((n) => n.x0)));
      });
    }

    it("отрисовка: подпись «30 шт/мес» + название, лента «≈ 0,99 шт/сут (30 шт/мес)»", () => {
      const labels = buildingLabels(data, "ru");
      const lookup = { resource: (id: string) => ({ name: id }), building: (id: string) => ({ name: labels[id]?.short ?? id }) };
      const card = (id: string) => vehicleCard(catalog.vehicles.find((v) => v.id === id)!, catalog, lookup, ru, "ru");
      const html = render(
        <Scheme t={ru} lang="ru" data={data} result={result} cards={{}} nameMode="iconName" showWater={false} onShowWater={noop} initialSize={{ width: 1200, height: 800 }} vehicles={{ outputs, card }} />,
      );
      expect(html).toContain(">30 шт/мес<");
      expect(html).toContain(">Ф-125П<");
      expect(html).toContain("Ф-125П: Автозавод → Ф-125П (цель), ≈ 0,99 шт/сут (30 шт/мес)");
      expect(html).toContain("icons/models/vanilla-personal_f125.webp");
      expect(outputs.find((v) => v.model === T813)!.amount).toBe("12 шт/год");
    });
  });

  it("«Производители»: строки трудодней трёх линий с выбором vanilla / ES; док — только в «Все ресурсы»", () => {
    const opts = { year: 1960, quality: 0.6 };
    const choice = producerChoices(data, emptySettings(), opts, "ru").filter((c) => c.resource.startsWith("line:"));
    expect(choice.map((c) => c.name).sort()).toEqual(["Авиастроительный завод", "Автозавод", "Железнодорожный завод"]);
    for (const c of choice) expect(c.options.map((o) => o.id).sort().map((id) => id.split(":")[0])).toEqual(["dlc3", "vanilla"]);
    expect(choice.find((c) => c.resource === "line:vehicle")!.icon).toBe(data.buildings["vanilla:production_vehicle"]!.icon);
    const all = producerChoices(data, emptySettings(), opts, "ru", undefined, true).filter((c) => c.resource.startsWith("line:"));
    const dock = all.find((c) => c.resource === "line:dock")!;
    expect(dock.single).toBe(true);
    // Трудодни — целые (решение автора 2026-12-10).
    expect(dock.options[0]!.side?.output?.text).toBe("400 трудодней");
  });
});

describe("«Справка»: группа «Техника»", () => {
  it("ru и en, порядок «что считается → что не учитывается → в какую сторону игра»", () => {
    for (const t of [ru, en]) {
      const g = helpTopics(t).find(item => item.id === 'vehicles')!.details![0]!;
      expect(g[1]).toEqual([t.howVehicles1, t.howVehicles2, t.howVehicles3]);
    }
    expect(ru.howVehicles1).toContain("365/12");
    expect(ru.howVehicles2).toContain("0,0125");
    expect(en.howVehicles2).toContain("0.0125");
    expect(ru.howVehicles3).toMatch(/^Не учитываются/);
    expect(render(<Help t={ru} hash="#help-vehicles" />)).toContain(">Техника</h3>");
  });
});

describe("без целей-техники — как раньше", () => {
  const data = JSON.parse(readFileSync(DATA, "utf8")) as GameData;
  it("ни выпуска моделей, ни узлов veh:*", () => {
    const result: ChainResult = calculateChain(data, buildChainInput({ targets: [{ resource: "cement", perDay: 20 }], year: 1960, quality: 0.6, settings: emptySettings() }));
    expect(result.vehicles).toBeUndefined();
    const vm = toViewModel(result, data, "ru");
    expect(vm.buildings.some((b) => b.output?.vehicles !== undefined)).toBe(false);
    const m = sankeyModel(result, data, { showWater: true });
    expect(m.nodes.some((n) => n.model !== undefined || n.id.startsWith("veh:"))).toBe(false);
    expect(m.links.some((l) => l.vehicle !== undefined)).toBe(false);
  });
});
