// Цель-техника в расчёте цепочки (SPEC, «Цель-техника в цепочке»; план 2.2.0, п. 2, 3, 7 «Ядро»).
// Фикстура — урезанный GameData (7 линий + устаревшая vanilla:production_train + сталелитейный завод) и урезанный vehicles.json.
import { describe, expect, it } from "vitest";
import { calculateChain, producersOf, type ChainInput, type ChainResult } from "../src/core/chain";
import { resolveVehicleTargets, unitsPerDay, type VehicleDemand } from "../src/core/vehicleTarget";
import { baselineInput, buildChainInput } from "../src/ui/chainInput";
import { emptySettings } from "../src/ui/settings";
import { chainCatalog, chainData } from "./vehicleFixtures";

const data = chainData();
const catalog = chainCatalog();
const lineWaste = catalog.lineWaste!;

const F125 = "vanilla:personal_f125";
const T813 = "vanilla:open_t813_6x6tp";
const AN12 = "vanilla:an12";
const CHS2 = "vanilla:russian_loco_chs2";

const V_CAR = "vanilla:production_vehicle";
const V_AIR = "vanilla:production_airplane";
const ES_AIR = "dlc3:production_airplane";

const demand = (model: string, perDay: number): VehicleDemand => {
  const { demands, errors } = resolveVehicleTargets(catalog, [{ model, unitsPerDay: perDay }]);
  expect(errors).toEqual([]);
  return demands[0]!;
};

const base: ChainInput = { targets: [], year: 1960, quality: 1, recipe: {}, imports: [] };
const run = (vehicles: VehicleDemand[], extra: Partial<ChainInput> = {}): ChainResult => calculateChain(data, { ...base, vehicles, lineWaste, ...extra });
/** Искусственная модель: W трудодней на штуку, расход на штуку. */
const synthetic = (workDays: number, line: VehicleDemand["line"] = "vehicle", resources: Record<string, number> = { steel: 1 }): VehicleDemand => ({
  model: `test:${line}`,
  unitsPerDay: 1,
  line,
  workDays,
  resources,
});
const inputOf = (r: ChainResult, line: string, res: string) => r.nodes[line]!.inputs.find((e) => e.resource === res)?.perDay ?? 0;

describe("1. одна модель: F 125p, 30 шт/мес", () => {
  const d = demand(F125, unitsPerDay(30, "month"));
  const r = run([d]);
  const node = r.nodes["line:vehicle"]!;

  it("0.986 шт/сут → 87.09 трудодня/сут (сырые 88.3 на штуку) → 1 линия vanilla, загрузка 21.8 %", () => {
    expect(d.unitsPerDay).toBeCloseTo(0.98630137, 8);
    expect(node.demand).toBeCloseTo(d.unitsPerDay * d.workDays, 12);
    expect(node.demand).toBeCloseTo(87.09, 2);
    expect(node.producerId).toBe(V_CAR);
    expect(node.built).toBe(1);
    expect(node.load).toBeCloseTo(node.demand / 400, 12);
    expect(node.load).toBeCloseTo(0.2177, 4);
    // По карточке игры (88 трудодней) было бы 86.8 и 21.7 % — расчёт берёт сырое число.
    expect(0.98630137 * 88).toBeCloseTo(86.8, 1);
  });

  it("цель line:vehicle — внутренняя; разбивка по моделям в result.vehicles", () => {
    expect(r.targets).toEqual([{ resource: "line:vehicle", perDay: node.demand, producerId: V_CAR, outPerBuilding: 400, internal: true }]);
    expect(r.vehicles).toHaveLength(1);
    const v = r.vehicles![0]!;
    expect(v).toMatchObject({ model: F125, line: "vehicle", producerId: V_CAR });
    expect(v.workDaysPerDay).toBeCloseTo(node.demand, 12);
    for (const [res, x] of Object.entries(d.resources)) expect(v.resources[res]).toBeCloseTo(d.unitsPerDay * x, 12);
  });

  it("материалы = шт/сут × сырой расход на штуку (не карточка)", () => {
    for (const [res, x] of Object.entries(d.resources)) expect(inputOf(r, "line:vehicle", res)).toBeCloseTo(d.unitsPerDay * x, 12);
    expect(inputOf(r, "line:vehicle", "steel")).toBeCloseTo(0.98630137 * 1.1275, 4);
  });

  it("400 + 100 человек, вода 10 м³/сут, электричество — оценка (погрузка), процесса нет", () => {
    const row = r.buildings[V_CAR]!;
    expect(row.count).toBe(1);
    expect(row.workers).toBe(500);
    expect(row.professors).toBe(100);
    expect(row.waterPerDay).toBeCloseTo(10, 12);
    expect(row.processMW).toBe(0);
    expect(row.maxMW).toBeCloseTo(500 * 0.0005 * 6, 12);
    expect(row.accuracy).toBe("estimate");
    expect(r.totals.accuracy).toBe("estimate");
  });

  it("излишка трудодней нет; выпуск линии = спрос", () => {
    expect(r.surplus.find((s) => s.resource === "line:vehicle")).toBeUndefined();
    expect(r.buildings[V_CAR]!.produced).toEqual([{ resource: "line:vehicle", perDay: node.demand }]);
  });
});

describe("2. несколько моделей", () => {
  it("две модели одной линии: трудодни и материалы складываются", () => {
    const a = demand(F125, 1);
    const b = demand(T813, 2);
    const r = run([a, b]);
    const node = r.nodes["line:vehicle"]!;
    expect(node.demand).toBeCloseTo(a.workDays + 2 * b.workDays, 9);
    expect(node.built).toBe(Math.ceil(node.demand / 400));
    expect(inputOf(r, "line:vehicle", "steel")).toBeCloseTo(a.resources.steel! + 2 * b.resources.steel!, 12);
    expect(r.vehicles!.map((v) => v.model)).toEqual([F125, T813]);
  });

  it("ровно 400.0 трудодней → 1 линия, 400.000001 → 2", () => {
    expect(run([synthetic(400)]).nodes["line:vehicle"]!.built).toBe(1);
    expect(run([synthetic(400)]).nodes["line:vehicle"]!.load).toBe(1);
    expect(run([synthetic(400.000001)]).nodes["line:vehicle"]!.built).toBe(2);
    // Допуск float 1e-9: 400 × (1 + 1e-12) — всё ещё одна линия.
    expect(run([synthetic(400 * (1 + 1e-12))]).nodes["line:vehicle"]!.built).toBe(1);
  });

  it("модели разных линий — два узла и две цели", () => {
    const r = run([demand(F125, 1), demand(AN12, 0.1)]);
    expect(r.targets.map((t) => t.resource)).toEqual(["line:vehicle", "line:air"]);
    expect(r.nodes["line:vehicle"]!.producerId).toBe(V_CAR);
    expect(r.nodes["line:air"]!.producerId).toBe(V_AIR);
  });

  it("цели-ресурсы идут первыми, внутренние цели — после них", () => {
    const r = run([demand(F125, 1)], { targets: [{ resource: "steel", perDay: 10 }] });
    expect(r.targets.map((t) => [t.resource, t.internal ?? false])).toEqual([
      ["steel", false],
      ["line:vehicle", true],
    ]);
    // Сталь цели и сталь линии — один узел, одно округление.
    expect(r.nodes.steel!.demand).toBeCloseTo(10 + demand(F125, 1).resources.steel!, 12);
  });
});

describe("3. vanilla против ES", () => {
  it("«по умолчанию» — vanilla", () => {
    expect(run([synthetic(200, "air")]).nodes["line:air"]!.producerId).toBe(V_AIR);
    expect(run([synthetic(10, "rail")]).nodes["line:rail"]!.producerId).toBe("vanilla:production_train2");
  });

  it("«меньше всего работников»: 200 трудодней авиазавода → ES (400 человек против 800)", () => {
    const r = run([synthetic(200, "air")], { producerMode: "minWorkers" });
    expect(r.nodes["line:air"]!.producerId).toBe(ES_AIR);
    expect(r.autoProducers["line:air"]!.candidates.map((c) => [c.buildingId, c.buildings, c.workers])).toEqual([
      [ES_AIR, 1, 400],
      [V_AIR, 1, 800],
    ]);
  });

  it("«меньше всего работников»: 300 трудодней → vanilla (800 = 2 × 400, равенство → меньше зданий)", () => {
    const r = run([synthetic(300, "air")], { producerMode: "minWorkers" });
    expect(r.nodes["line:air"]!.producerId).toBe(V_AIR);
  });

  it("recipe[line:air] переопределяет выбор", () => {
    const r = run([synthetic(300, "air")], { recipe: { "line:air": ES_AIR } });
    expect(r.nodes["line:air"]!.producerId).toBe(ES_AIR);
    expect(r.nodes["line:air"]!.built).toBe(2);
  });

  it("материалы от выбора линии не зависят", () => {
    const d = [demand(AN12, 0.2)];
    const v = run(d, { recipe: { "line:air": V_AIR } });
    const es = run(d, { recipe: { "line:air": ES_AIR } });
    expect(es.nodes["line:air"]!.producerId).toBe(ES_AIR);
    expect(es.nodes["line:air"]!.inputs).toEqual(v.nodes["line:air"]!.inputs);
  });

  it("сухой док — только vanilla", () => {
    expect(producersOf(data, "line:dock").map((b) => b.id)).toEqual(["vanilla:drydock"]);
  });
});

describe("4. месяц / год", () => {
  it("12 шт/год и 1 шт/мес дают одну цепочку", () => {
    const y = run([demand(F125, unitsPerDay(12, "year"))]);
    const m = run([demand(F125, unitsPerDay(1, "month"))]);
    expect(y.nodes["line:vehicle"]!.demand).toBeCloseTo(m.nodes["line:vehicle"]!.demand, 12);
    expect(y.vehicles![0]!.unitsPerDay).toBeCloseTo(12 / 365, 15);
  });

  it("0.5 шт/мес считается", () => {
    const r = run([demand(F125, unitsPerDay(0.5, "month"))]);
    expect(r.nodes["line:vehicle"]!.built).toBe(1);
    expect(r.vehicles![0]!.unitsPerDay).toBeCloseTo(6 / 365, 15);
  });
});

describe("5. линия — всегда по загрузке", () => {
  const d = demand(F125, unitsPerDay(1, "month"));

  it("1 шт/мес: вход = расход на штуку / 30.4167, а не расход полной линии", () => {
    const r = run([d]);
    expect(inputOf(r, "line:vehicle", "steel")).toBeCloseTo(d.resources.steel! / (365 / 12), 12);
    // Полная линия съела бы 400 / 88.3 ≈ 4.5 штуки в сутки.
    expect(inputOf(r, "line:vehicle", "steel")).toBeLessThan(d.resources.steel! * 0.05);
  });

  it("«Без излишков» (общий и в строке) на line:* не действует", () => {
    const off = run([d], { exactLoad: false });
    const on = run([d], { exactLoad: true });
    const row = run([d], { exactLoadOverrides: { "line:vehicle": false } });
    for (const r of [on, row]) {
      expect(r.nodes["line:vehicle"]).toEqual(off.nodes["line:vehicle"]);
      expect(r.buildings[V_CAR]).toEqual(off.buildings[V_CAR]);
    }
    expect(off.nodes["line:vehicle"]!.exactLoad).toBe(true);
  });
});

describe("6. режимы ресурсов", () => {
  const d = demand(F125, 1);

  it("импорт стали: сталелитейного завода нет, сталь — в импорте", () => {
    const made = run([d]);
    expect(made.buildings["vanilla:steel_mill_v2"]).toBeDefined();
    const r = run([d], { imports: ["steel"] });
    expect(r.buildings["vanilla:steel_mill_v2"]).toBeUndefined();
    expect(r.imports).toContainEqual({ resource: "steel", reason: "user", perDay: expect.closeTo(d.resources.steel!, 12) });
  });

  it("«Уже есть», «Импорт», цель и «Без излишков» по line:* из входа игнорируются", () => {
    const plain = run([d]);
    const r = run([d], {
      imports: ["line:vehicle"],
      existing: { "line:vehicle": "all" },
      targets: [{ resource: "line:vehicle", perDay: 1000 }],
      exactLoadOverrides: { "line:vehicle": false },
    });
    expect(r).toEqual(plain);
  });

  it("материалы получают «Уже есть» как обычно", () => {
    const r = run([d], { existing: { steel: 0.5 } });
    expect(r.nodes.steel!.existing).toBeCloseTo(0.5, 12);
  });
});

describe("7. мусор линии", () => {
  const materials = (d: VehicleDemand) => Object.values(d.resources).reduce((s, x) => s + x, 0);

  it("производство = 0.0125 × Σ материалов × шт/сут, профиль автозавода; работники — от ⌈n⌉ × (400 + 100)", () => {
    const d = demand(F125, 1);
    const w = run([d]).buildings[V_CAR]!.waste!;
    expect(w.production).toBeCloseTo(0.0125 * materials(d), 12);
    expect(w.workers).toBeCloseTo((0.6 * 500) / 1000, 12);
    expect(w.hazardous).toBe(0);
    expect(w.mixed).toBeCloseTo(w.production + w.workers, 12);
    expect(w.mixedComposition.metal).toBeCloseTo(0.5 * w.production, 12);
    expect(w.mixedComposition.aluminium).toBeUndefined();
  });

  it("прогон В1: F 125p, 9.0422 шт → 13.49 т материалов → 0.169 т мусора производства", () => {
    const d = demand(F125, 9.0422);
    const r = run([d]);
    expect(materials(d) * 9.0422).toBeCloseTo(13.491, 3);
    expect(r.buildings[V_CAR]!.waste!.production).toBeCloseTo(0.1686, 4);
    // 9.0422 × 88.3 = 798 трудодней → 2 линии: мусор работников от двух.
    expect(r.buildings[V_CAR]!.count).toBe(2);
    expect(r.buildings[V_CAR]!.waste!.workers).toBeCloseTo((2 * 500 * 0.6) / 1000, 12);
  });

  it("авиазавод — профиль с ломом алюминия", () => {
    const d = demand(AN12, 0.1);
    const w = run([d]).buildings[V_AIR]!.waste!;
    expect(w.production).toBeCloseTo(0.0125 * materials(d) * 0.1, 12);
    expect(w.mixedComposition.aluminium).toBeCloseTo(0.2 * w.production, 12);
  });

  it("без lineWaste — только мусор работников", () => {
    const r = calculateChain(data, { ...base, vehicles: [demand(F125, 1)] });
    const w = r.buildings[V_CAR]!.waste!;
    expect(w.production).toBe(0);
    expect(w.workers).toBeCloseTo(0.3, 12);
  });
});

describe("9. устаревшая линия", () => {
  it("vanilla:production_train не выбирается ни по умолчанию, ни автовыбором", () => {
    const d = demand(CHS2, 1);
    expect(producersOf(data, "line:rail").map((b) => b.id)).toEqual(["dlc3:production_train", "vanilla:production_train2"]);
    expect(run([d]).nodes["line:rail"]!.producerId).toBe("vanilla:production_train2");
    const auto = run([synthetic(500, "rail")], { producerMode: "minWorkers" });
    expect(auto.autoProducers["line:rail"]!.candidates.map((c) => c.buildingId)).not.toContain("vanilla:production_train");
  });
});

describe("10. баланс трудодней и линии в обычных ресурсах", () => {
  it("спрос line:k = Σ трудодней моделей вида = выпуск линий", () => {
    const r = run([demand(F125, 1), demand(T813, 0.5), demand(AN12, 0.05)]);
    for (const k of ["vehicle", "air"] as const) {
      const sum = r.vehicles!.filter((v) => v.line === k).reduce((s, v) => s + v.workDaysPerDay, 0);
      const node = r.nodes[`line:${k}`]!;
      expect(node.demand).toBeCloseTo(sum, 9);
      const made = r.buildings[node.producerId!]!.produced.find((p) => p.resource === `line:${k}`)!.perDay;
      expect(made).toBeCloseTo(sum, 9);
    }
  });

  it("линии не производители обычных ресурсов", () => {
    for (const res of ["steel", "plastics", "vehicles"]) expect(producersOf(data, res, { includeObsolete: true }).some((b) => b.kind === "productionLine")).toBe(false);
  });
});

describe("как раньше без техники", () => {
  const plain: ChainInput = { ...base, targets: [{ resource: "steel", perDay: 20 }] };
  it("нет поля vehicles, пустой список и lineWaste без техники — результат тот же", () => {
    const a = calculateChain(data, plain);
    expect(a.vehicles).toBeUndefined();
    expect("vehicles" in a).toBe(false);
    expect(JSON.stringify(calculateChain(data, { ...plain, vehicles: [] }))).toBe(JSON.stringify(a));
    expect(JSON.stringify(calculateChain(data, { ...plain, vehicles: [], lineWaste }))).toBe(JSON.stringify(a));
    expect(a.targets[0]!.internal).toBeUndefined();
  });
});

describe("вход сайта", () => {
  it("buildChainInput передаёт vehicles и lineWaste; baselineInput — те же цели-техника", () => {
    const vehicles = [demand(F125, 1)];
    const state = { targets: [], year: 1960, quality: 1, settings: emptySettings(), vehicles, lineWaste };
    const input = buildChainInput(state);
    expect(input.vehicles).toBe(vehicles);
    expect(input.lineWaste).toBe(lineWaste);
    const r = calculateChain(data, input);
    const b = baselineInput(state, r);
    expect(b.vehicles).toBe(vehicles);
    expect(b.recipe["line:vehicle"]).toBe(r.nodes["line:vehicle"]!.producerId);
    expect("vehicles" in buildChainInput({ targets: [], year: 1960, quality: 1, settings: emptySettings() })).toBe(false);
  });
});


