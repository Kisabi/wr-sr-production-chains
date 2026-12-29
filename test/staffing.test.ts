import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculateChain, type ChainInput, type GameData } from "../src/core";
import { staffGroup } from "../src/core/staffing";
import { sankeyModel, withoutSurplus } from "../src/ui/sankey";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const fabric = "vanilla:fabric_factory";
const quarry = "vanilla:gravel_mine_big";
const excavator = "vanilla:service_exvacator_e10011";
const oil = "vanilla:oil_rafinery_v2";
const target = (resource: string, perDay: number) => ({ resource, perDay });
const run = (resource: string, perDay: number, patch: Partial<ChainInput> = {}) =>
  calculateChain(data, { targets: [target(resource, perDay)], year: 1960, quality: 1, exactLoad: true, recipe: {}, imports: [], ...patch });
const group = (r: ReturnType<typeof run>, id: string) => r.staffing.chain.groups.find(g => g.buildingId === id)!;

describe("A6.3 — рабочие места и плановый штат", () => {
  it("доля спроса одинакова, но производственный план различается", () => {
    const partial = run("fabric", 7.5);
    const full = run("fabric", 7.5, { exactLoad: false });
    expect(full.buildings[fabric].load).toBe(partial.buildings[fabric].load);
    expect(group(full, fabric).required.total).toBe(200);
    const g = group(partial, fabric);
    expect(g.places.total).toBe(200);
    expect(g.required.total).toBe(150);
    expect(g.even).toEqual([{ count: 2, workers: 75, professors: 0 }]);
    expect(g.sequential.map(x => x.workers)).toEqual([100, 50]);
    expect(group(run("fabric", 4.02), fabric).required.total).toBe(81);
    expect(group(run("fabric", 7.55), fabric).even.map(x => x.workers)).toEqual([76, 75]);
    expect(staffGroup("test", 2, 100, 0, 0.804).required.total).toBe(81);
  });

  it("A6.4 — бытовая часть по целому штату, процесс по выпуску", () => {
    const row = (n: number) => run("fabric", n, { recipe: { fabric } }).buildings[fabric];
    const a = row(7.5);
    expect(a.workers).toBe(150);
    expect(a.waterPerDay).toBeCloseTo(3, 10);
    expect(a.techWaterPerDay).toBeCloseTo(16.5, 10);
    expect(a.sewagePerDay).toBeCloseTo(19.5, 10);
    expect(a.sewagePollution).toBeCloseTo((3 * 0.52 + 16.5 * 0.65) / 19.5, 10);
    expect(a.processMW).toBeCloseTo(0.27, 10);
    expect(a.maxMW).toBeCloseTo(0.345, 10);
    expect(a.maxMWhPerDay).toBeCloseTo(20.7, 10);
    expect(a.waste!.workers).toBeCloseTo(0.09, 10);
    expect(row(4).waterPerDay).toBeCloseTo(1.6, 10);
    const b = row(4.02);
    expect(b.waterPerDay).toBeCloseTo(1.62, 10);
    expect(b.maxMW).toBeCloseTo(0.18 * 0.804 + 81 * 0.0005, 10);
    expect(b.waste!.workers).toBeCloseTo(81 * 0.0006, 10);
  });

  it("A9 C3 — 80 % выпуска НПЗ требуют 400 из 500 при плановой продуктивности 100 %", () => {
    const refinery = run("fuel", 100, { recipe: { fuel: oil }, excludeRaw: true });
    expect(group(refinery, oil)).toMatchObject({ required: { total: 400 }, places: { total: 500 } });
    expect(refinery.buildings[oil]!.waterPerDay).toBeCloseTo(8);
  });

  it("A9 C4 и C6 — половина штата рудника и полный штат каждой службы", () => {
    const r = run("rawiron", 500, { utilities: {}, water: { treat: true, quality: 0.9, skipTreatmentConsumables: true } });
    expect(group(r, "vanilla:iron_mine")).toMatchObject({ required: { total: 125 }, places: { total: 250 } });
    expect(group(r, "vanilla:water_treatment_big").required.total).toBe(10);
    expect(group(r, "vanilla:water_well_big").required.total).toBe(7);
    expect(r.staffing.power.required.total).toBe(20);
    expect(r.staffing.sewage.required.total).toBe(20);
  });

  it("S-129 — совместные заказы загружают одну установку НПЗ", () => {
    const recipe = { fuel: oil, bitumen: oil };
    const r = run("fuel", 25, { recipe, targets: [target("fuel", 25), target("bitumen", 10)] });
    expect(group(r, oil)).toMatchObject({ count: 1, places: { total: 500 }, required: { total: 100 } });
    const mixed = run("fuel", 25, { recipe, targets: [target("fuel", 25), target("bitumen", 10)], exactLoadOverrides: { fuel: false } });
    expect(group(mixed, oil).required.total).toBe(500);
    expect(r.nodes.oil.demand).toBeCloseTo(50);
    expect(group(run("fuel", 100, { recipe }), oil).required.total).toBe(400);
    expect(group(run("fuel", 100, { recipe, exactLoadOverrides: { fuel: false } }), oil).required.total).toBe(500);
  });

  it("S-131 — две профессии, один перенос и несколько переносов", () => {
    const id = "vanilla:nuclear_fuel_plant";
    const g = group(run("nuclearfuel", 0.1, { recipe: { nuclearfuel: id } }), id);
    const row = run("nuclearfuel", 0.1, { recipe: { nuclearfuel: id } }).buildings[id];
    expect(row.waterPerDay).toBeCloseTo(127 * 0.02, 10);
    expect(row.maxMW - row.processMW).toBeCloseTo(127 * 0.0005 * data.buildings[id].electricity.workerFactors.living, 10);
    expect(g.required).toEqual({ workers: 53, professors: 74, total: 127 });
    expect(g.even.map(x => [x.workers, x.professors])).toEqual([[27, 38], [26, 36]]);
    expect(g.sequential.map(x => [x.workers, x.professors])).toEqual([[50, 70], [3, 4]]);
    expect(staffGroup(id, 2, 50, 70, 1.098).even.map(x => [x.workers, x.professors])).toEqual([[30, 42], [25, 35]]);
  });

  it("S-131 — все пары профессий каталога, обе схемы соблюдают вместимость и суммы", () => {
    const pairs = new Map(Object.values(data.buildings).filter(b => b.professors).map(b => [b.workers + "/" + b.professors, b]));
    let checked = 0;
    for (const { id, workers: w, professors } of pairs.values()) {
      const p = professors!;
      for (const n of [2, 3, 7]) for (let i = 1; i <= 1000; i++) {
        const units = n - 1 + i / 1000;
        const g = staffGroup(id, n, w, p, units);
        for (const plan of [g.even, g.sequential]) {
          let count = 0, workers = 0, engineers = 0, capacity = 0;
          for (const a of plan) {
            if (!(a.workers >= 0 && a.workers <= w && a.professors >= 0 && a.professors <= p &&
                a.count > 0 && [a.count, a.workers, a.professors].every(Number.isInteger))) throw Error(JSON.stringify(g));
            count += a.count;
            workers += a.workers * a.count;
            engineers += a.professors * a.count;
            capacity += a.count * Math.min(a.workers / w, a.professors / p);
          }
          if (count !== n || workers !== g.required.workers || engineers !== g.required.professors ||
              capacity + 1e-9 < units) throw Error(JSON.stringify(g));
        }
        checked++;
      }
    }
    expect(checked).toBe(24000);
  });

  it("линии — общий темп по моделям даже при полной мощности остальных заводов", () => {
    const id = "vanilla:production_vehicle";
    const r = run("", 0, { targets: [], recipe: { "line:vehicle": id }, exactLoad: false,
      vehicles: ["a", "b"].map(model => ({ model, unitsPerDay: 1, line: "vehicle", workDays: 100, resources: { steel: 1 } })) });
    expect(group(r, id).required).toEqual({ workers: 200, professors: 50, total: 250 });
    expect(group(r, id).places.total).toBe(500);
  });

  it("группы качества отдельно, нехватка остальных шахт покрывается импортом", () => {
    const id = "vanilla:coal_mine";
    const coal = (rest: number) => run("rawcoal", 840, { recipe: { rawcoal: id }, deposits: { [id]: { groups: [{ quality: 0.9, count: 1 }], rest } } });
    expect(coal(0.6).staffing.chain.groups.map(x => x.required.total)).toEqual([134, 134]);
    const mine = coal(0.6).buildings[id];
    expect(mine.waterPerDay).toBeCloseTo(268 * 0.02, 10);
    expect(mine.waste!.workers).toBeCloseTo(268 * 0.00043, 10);
    expect(coal(0).staffing.chain.required.total).toBe(220);
    expect(coal(0).imports[0].perDay).toBeCloseTo(8.4);
  });

  it("запас, импорт, исключённое сырьё и пустая цепочка не добавляют мест", () => {
    expect(run("fabric", 1, { targets: [] }).staffing.places.total).toBe(0);
    for (const patch of [{ existing: { oil: "all" as const } }, { imports: ["oil"] }, { excludeRaw: true }]) {
      const r = run("fuel", 25, { recipe: { fuel: oil }, ...patch });
      expect(r.staffing.chain.groups.map(x => x.buildingId)).not.toContain("vanilla:oil_mine");
    }
  });

  it("A6.6 — запас ткани уменьшает требуемый штат, внешняя поставка не создаёт мест", () => {
    const row = (patch: Partial<ChainInput>) => run("clothes", 1, { recipe: { fabric }, ...patch }).buildings[fabric];
    expect(row({}).workers).toBe(40);
    const partial = row({ existing: { fabric: 1 } });
    expect(partial.workers).toBe(20);
    expect(partial.waterPerDay).toBeCloseTo(0.4, 10);
    expect(partial.waste!.workers).toBeCloseTo(0.012, 10);
    expect(row({ existing: { fabric: "all" } })).toBeUndefined();
    expect(row({ imports: ["fabric"] })).toBeUndefined();
    const zero = run("rawcoal", 1, { quality: 0 });
    expect(zero.staffing.places.total).toBe(0);
    expect(zero.warnings.map(x => x.code)).toContain("zeroExtraction");
  });

  it("мусорная ЭС сохраняет резерв без отдельного справочника станций", () => {
    const { utilityInfra, ...partial } = data;
    const id = "vanilla:incinerator_powerplant";
    const r = calculateChain(partial, { targets: [target("fabric", 1)], year: 1960, quality: 1,
      exactLoad: true, recipe: {}, imports: [], wastePath: { incinerator: id } });
    expect(r.staffing.processing.groups.find(g => g.buildingId === id)?.required.total).toBe(20);
  });

  it("S-130 и M-51 — службы один раз, с инженерами и резервом", () => {
    for (const [id, people] of [["vanilla:incinerator_heat", 15], ["vanilla:incinerator_powerplant", 20]] as const) {
      const r = run("fabric", 7.5, { excludeRaw: true, water: { treat: true, quality: 0.9 },
        wastePath: { incinerator: id }, utilities: { power: "vanilla:powerplant_nuclear_single" } });
      const s = r.staffing;
      expect(s.power.required).toEqual({ workers: 40, professors: 20, total: 60 });
      expect(s.sewage.required).toEqual(s.sewage.places);
      expect(s.processing.groups.filter(g => g.buildingId === id).map(g => g.required.total)).toEqual([people]);
      expect(s.processing.required.total).toBeLessThan(s.processing.places.total);
      expect(s.chain.required.total).toBe(r.totals.workers);
      expect(s.chain.groups.filter(g => data.buildings[g.buildingId].kind === "waterTreatment").map(g => g.required.total)).toEqual([10]);
      expect(s.required.total).toBe(s.chain.required.total + s.processing.required.total + 60 + s.sewage.required.total);
      expect(s.places.total).toBe(s.chain.places.total + s.processing.places.total + 60 + s.sewage.places.total);
    }
  });
});

describe("S-128 — машины работают независимо от штата", () => {
  const gravel = (need: number, patch: Partial<ChainInput> = {}) => run("rawgravel", need, {
    recipe: { rawgravel: quarry }, machines: { [quarry]: { vehicleId: excavator, count: 1, noWorkers: false } }, ...patch,
  });
  it.each([[70, 0, 115.5], [115.5, 0, 115.5], [280, 47, 280], [465.5, 100, 465.5]])("%i т, %i рабочих", (need, workers, made) => {
    const r = gravel(need);
    expect(group(r, quarry).required.total).toBe(workers);
    const row = r.buildings[quarry];
    expect(row.produced[0].perDay).toBeCloseTo(made);
    expect(row.waterPerDay).toBe(0);
    expect(row.waste!.production).toBeCloseTo(made * data.wasteModel!.rateMine, 10);
    expect(r.surplus.find(x => x.resource === "rawgravel")?.perDay ?? 0).toBeCloseTo(made - need);
    const m = sankeyModel(r, data, { showWater: true });
    expect(m.links.find(x => x.target === "sur:rawgravel")?.perDay ?? 0).toBeCloseTo(made - need);
    const hidden = withoutSurplus(m);
    expect(hidden.links.find(x => x.target === "tgt:rawgravel")?.perDay).toBeCloseTo(need);
    expect(hidden.links.some(x => x.target === "sur:rawgravel")).toBe(false);
  });
  it("машины, свободные слоты и разные группы не смешиваются", () => {
    const r = gravel(210, { deposits: { [quarry]: { groups: [
      { count: 1, quality: 1, noWorkers: true },
      { count: 1, quality: 0.5, machine: ["", excavator, ""] },
    ] } } });
    expect(r.staffing.chain.groups.map(g => g.required.total)).toEqual([0, 21]);
    expect(r.buildings[quarry].produced[0].perDay).toBeCloseTo(210);
    const manual = gravel(70, { machines: { [quarry]: { vehicleId: excavator, count: 0, noWorkers: false } } });
    expect(manual.staffing.chain.required.total).toBe(20);
    expect(manual.buildings[quarry].produced[0].perDay).toBeCloseTo(70);
    expect(manual.surplus.find(x => x.resource === "rawgravel")).toBeUndefined();
    expect(gravel(70, { exactLoad: false }).staffing.chain.required.total).toBe(100);
  });
});
