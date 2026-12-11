// Производственные линии техники: мусор производства и работников, темп, группы (SPEC, «Мусор» → «Производственные линии»,
// «Темп производственных линий»). Прогоны автора 2026-12-09…10 — test/fixtures/vehicles/line-runs.json; модели — public/data/vehicles.json.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { GameData, WasteKind } from "../src/core/types";
import { cardOf, vehicleCost, type CostModel, type CostUnit, type Traction } from "../src/core/vehicleCost";
import { addWaste, lineDailyWaste, lineKindOfGroup, linePace, lineProductionWaste, lineWorkersWaste, materialsPerUnit, wasteTotal, type LineKind, type LineKindInfo, type LineRecord, type LineWasteModel } from "../src/core/vehicleLine";
import { WASTE_KINDS } from "../src/core/waste";
import { cards } from "./vehicleFixtures";
import { buildLines, type LineConfig, type LineWasteConfig } from "../scripts/lib/lineBuild";

interface Vehicle {
  id: string;
  group: string;
  traction: Traction | null;
  units: CostUnit[];
}
interface VehiclesFile {
  costModel: CostModel;
  lineKinds: Record<LineKind, LineKindInfo>;
  lines: LineRecord[];
  lineWaste: LineWasteModel;
  vehicles: Vehicle[];
}
interface Run {
  id: string;
  line: string;
  model: string | null;
  pieces: number;
  /** null — штат на снимке не записан (бак сверяется по BIO, штат не нужен). */
  people: number | null;
  workersShift: boolean;
  tank: Partial<Record<WasteKind | "total", number>>;
  warehouse?: Record<string, [number, number]>;
  card?: Record<string, number>;
  paceObserved?: number;
  note?: string;
}
interface PaceRun {
  line: string;
  model: string;
  workers: number;
  from: number;
  to: number;
}

const data = JSON.parse(readFileSync("public/data/vehicles.json", "utf8")) as VehiclesFile;
const runsFile = JSON.parse(readFileSync("test/fixtures/vehicles/line-runs.json", "utf8")) as { runs: Run[]; pace: PaceRun[] };
const wasteModel = JSON.parse(readFileSync("scripts/config/waste-model.json", "utf8")) as { workerKg: number; workerKinds: { factory: Record<string, number> } };
const dataJson = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const byId = new Map(data.vehicles.map((v) => [v.id, v]));
const kindOf = new Map(data.lines.map((l) => [l.id, l.kind]));
const costOf = (id: string) => {
  const v = byId.get(id)!;
  return vehicleCost(v.units, v.group, data.costModel, v.traction);
};

/** Шаг округления бака игры — 0.01 т: половина шага. */
const HALF_STEP = 0.005;

describe("модель мусора линий", () => {
  it("профили — сумма 1, виды известны; работники — общее правило заводов 1/6 · 1/3 · 1/2", () => {
    for (const k of ["vehicle", "rail", "dock", "air"] as const) {
      const p = data.lineWaste.profiles[k];
      expect(Object.values(p).reduce((s, v) => s + v, 0)).toBeCloseTo(1, 12);
      for (const key of Object.keys(p)) expect(WASTE_KINDS).toContain(key);
    }
    expect(data.lineWaste.profiles.vehicle).toEqual({ metal: 0.5, plastic: 0.225, burnable: 0.075, other: 0.2 });
    expect(data.lineWaste.profiles.rail).toEqual(data.lineWaste.profiles.vehicle);
    expect(data.lineWaste.profiles.dock).toEqual(data.lineWaste.profiles.vehicle);
    expect(data.lineWaste.profiles.air).toEqual({ metal: 0.4, aluminium: 0.2, plastic: 0.18, burnable: 0.06, other: 0.16 });
    expect(data.lineWaste.rate).toBe(0.0125);
    // «лом алюминиевый» (waste_aluminium) есть в модели видов
    expect(WASTE_KINDS).toContain("aluminium");
    // работники линий = заводы: те же 0.60 кг и доли
    expect(data.lineWaste.workerKg).toBe(0.6);
    expect(data.lineWaste.workerKinds).toEqual(dataJson.wasteModel!.workerKinds.factory);
    expect(wasteModel.workerKinds.factory).toEqual(data.lineWaste.workerKinds);
    const share = (k: string) => data.lineWaste.workerKinds[k as WasteKind]! / data.lineWaste.workerKg;
    expect(share("bio")).toBeCloseTo(1 / 6, 12);
    expect(share("burnable")).toBeCloseTo(1 / 3, 12);
    expect(share("other")).toBeCloseTo(1 / 2, 12);
  });

  it("мусор производства — 0.0125 × масса материалов, профиль не зависит от состава материалов", () => {
    const w = lineProductionWaste(data.lineWaste, "vehicle", 100);
    expect(wasteTotal(w)).toBeCloseTo(1.25, 12);
    expect(w.metal).toBeCloseTo(0.625, 12);
    // кран и Ant-9 без пластика дают тот же PLAST по доле
    const crane = lineProductionWaste(data.lineWaste, "rail", materialsPerUnit(costOf("dlc3:russian_service_dampfdrehkran_v2"))!);
    expect(crane.plastic! / wasteTotal(crane)).toBeCloseTo(0.225, 12);
    const air = lineProductionWaste(data.lineWaste, "air", 100);
    expect(air.aluminium).toBeCloseTo(0.25, 12);
  });

  it("мусор работников — максимум 0.60 кг/чел/сут по долям 1/6 · 1/3 · 1/2", () => {
    const w = lineWorkersWaste(data.lineWaste, 500);
    expect(wasteTotal(w)).toBeCloseTo(0.3, 12);
    expect(w.bio).toBeCloseTo(0.05, 12);
    expect(w.burnable).toBeCloseTo(0.1, 12);
    expect(w.other).toBeCloseTo(0.15, 12);
    expect(wasteTotal(lineWorkersWaste(data.lineWaste, 500, 3))).toBeCloseTo(0.9, 12);
  });

  it("мусор линии в сутки: производство при темпе + работники; не считается — null", () => {
    const cost = costOf("vanilla:personal_f125");
    const pace = linePace(400, cost)!;
    const day = lineDailyWaste(data.lineWaste, "vehicle", cost, pace, 500)!;
    // при полном штате расход материалов в сутки = 400 ч-д / 88.3 × 1.4925 т
    expect(wasteTotal(day.production)).toBeCloseTo(0.0125 * (400 / 88.3) * materialsPerUnit(cost)!, 3);
    expect(wasteTotal(day.workers)).toBeCloseTo(0.3, 12);
    expect(lineDailyWaste(data.lineWaste, "vehicle", { computed: false, reason: "noFormula" }, 1, 500)).toBeNull();
    expect(materialsPerUnit({ computed: false, reason: "noWeight" })).toBeNull();
    expect(linePace(400, { computed: false, reason: "noWeight" })).toBeNull();
  });
});

describe("прогоны автора: материалы и бак линии", () => {
  for (const run of runsFile.runs) {
    describe(run.id, () => {
      const kind = kindOf.get(run.line)!;
      const cost = run.model ? costOf(run.model) : null;
      const per = cost ? materialsPerUnit(cost) : 0;

      it("линия найдена, модель считается", () => {
        expect(kind).toBeDefined();
        if (run.model) expect(cost!.computed).toBe(true);
      });

      if (run.warehouse) {
        it("расход склада = расход на штуку × выполнено (по каждому материалу и в сумме)", () => {
          const c = cost as Extract<typeof cost, { computed: true }>;
          let used = 0;
          for (const [res, [before, after]] of Object.entries(run.warehouse!)) {
            const spent = before - after;
            used += spent;
            const expected = (c.resources[res as keyof typeof c.resources] ?? 0) * run.pieces;
            // склад показывается с точностью 0.01: ±0.005 на каждое из двух чтений
            expect(Math.abs(spent - expected), `${run.id} ${res}`).toBeLessThanOrEqual(0.01 + 1e-9);
          }
          expect(Math.abs(used - per! * run.pieces)).toBeLessThanOrEqual(0.02 + 0.005 * Object.keys(run.warehouse!).length);
        });
      }

      it("бак: производство по профилю + мусор работников (BIO × 6) сходится в пределах округления бака", () => {
        const production = lineProductionWaste(data.lineWaste, kind, per! * run.pieces);
        const bio = run.tank.bio ?? 0;
        // состав работников 1/6 · 1/3 · 1/2: BIO : BURN : OTHER = 1 : 2 : 3
        const workers = run.workersShift ? { bio, burnable: 2 * bio, other: 3 * bio } : {};
        const predicted = addWaste(production, workers);
        // BIO округлён до 0.01, вклад в BURN / OTHER — ×2 / ×3
        const bioErr = (m: number) => (run.workersShift ? m * HALF_STEP : 0);
        const partial = run.id === "В6"; // «остальное 0»: BURN и OTHER в замере не прочитаны, сверяется бак целиком
        const kinds: [WasteKind, number][] = [["metal", 0], ["aluminium", 0], ["plastic", 0], ["burnable", 2], ["other", 3]];
        for (const [k, m] of kinds) {
          if (partial && (k === "burnable" || k === "other")) continue;
          const diff = Math.abs((run.tank[k] ?? 0) - (predicted[k] ?? 0));
          expect(diff, `${run.id} ${k}: бак ${run.tank[k] ?? 0}, расчёт ${(predicted[k] ?? 0).toFixed(4)}`).toBeLessThanOrEqual(HALF_STEP + bioErr(m) + 1e-9);
        }
        if (run.workersShift) expect(Math.abs(wasteTotal(workers) - 6 * bio)).toBeLessThan(1e-12);
        const totalDiff = Math.abs(run.tank.total! - wasteTotal(predicted));
        expect(totalDiff, `${run.id} итого: бак ${run.tank.total}, расчёт ${wasteTotal(predicted).toFixed(4)}`).toBeLessThanOrEqual(HALF_STEP + bioErr(6) + 1e-9);
      });
    });
  }

  it("карточки: кран O&K и Ant-9 — как записано автором", () => {
    const crane = runsFile.runs.find((r) => r.id === "Кран")!;
    const c = cardOf(costOf(crane.model!));
    expect(c).toMatchObject({ computed: true, workDays: crane.card!.workDays, resources: { steel: 55, plastics: 0, mcomponents: 6.2, ecomponents: 0.85, fabric: 0.025 } });
    const ant = cardOf(costOf("dlc3:ant9")) as { resources: Record<string, number>; workDays: number };
    const card = cards["dlc3:ant9"]!.card;
    expect(ant.workDays).toBe(card.workDays);
    for (const r of ["steel", "aluminium", "plastics", "fabric", "mcomponents", "ecomponents", "eletronics"]) expect(ant.resources[r], r).toBe(card[r]);
  });

  it("ожидание: масса материалов и мусор производства по прогонам (В1 13.49 → 0.169; цистерны 138.3 → 1.73; An-12 77.8 → 0.97; Zvezda 170.8 → 2.135)", () => {
    const waste = (id: string, pieces: number) => 0.0125 * materialsPerUnit(costOf(id))! * pieces;
    expect(waste("vanilla:personal_f125", 9.0422)).toBeCloseTo(0.169, 3);
    expect(waste("vanilla:open_t813_6x6tp", 0.8204)).toBeCloseTo(0.228, 3);
    expect(waste("vanilla:an12", 0.1501)).toBeCloseTo(0.073, 3);
    expect(waste("vanilla:russian_vagon_tank_15_871", 3)).toBeCloseTo(1.73, 2);
    expect(waste("vanilla:container_ship_medium", 0.2412)).toBeCloseTo(2.79, 2);
    expect(waste("vanilla:an12", 2)).toBeCloseTo(0.97, 2);
    expect(waste("dlc3:russian_service_dampfdrehkran_v2", 1)).toBeCloseTo(0.785, 3);
    expect(waste("dlc3:ant9", 3)).toBeCloseTo(0.15, 2);
    // Zvezda (сухой док, 2026-12-10): 1623.48 т материалов на штуку × 0.1052 = 170.8 т → 2.135 т
    expect(materialsPerUnit(costOf("dlc3:kamikawa"))! * 0.1052).toBeCloseTo(170.79, 2);
    expect(waste("dlc3:kamikawa", 0.1052)).toBeCloseTo(2.135, 3);
  });

  it("«по материалам», а не «по ч-д»: отношение мусор / ч-д у разных моделей отличается в разы, мусор / материалы — нет", () => {
    const rows = runsFile.runs
      .filter((r) => r.model && r.pieces >= 0.8)
      .map((r) => {
        const c = costOf(r.model!) as Extract<ReturnType<typeof costOf>, { computed: true }>;
        const waste = 0.0125 * materialsPerUnit(c)! * r.pieces;
        return { id: r.id, perMaterials: waste / (materialsPerUnit(c)! * r.pieces), perWorkDays: waste / (c.workDays * r.pieces) };
      });
    const spread = (xs: number[]) => Math.max(...xs) / Math.min(...xs);
    expect(spread(rows.map((r) => r.perMaterials))).toBeCloseTo(1, 12);
    expect(spread(rows.map((r) => r.perWorkDays))).toBeGreaterThan(3);
  });
});

describe("темп линий", () => {
  for (const p of runsFile.pace) {
    it(`${p.line}: сутки ${p.from}% → ${p.to}% ≈ $WORKERS_NEEDED = ${p.workers} ч-д/сут`, () => {
      const line = data.lines.find((l) => l.id === p.line)!;
      expect(line.workers).toBe(p.workers);
      const cost = costOf(p.model) as Extract<ReturnType<typeof costOf>, { computed: true }>;
      const observed = ((p.to - p.from) / 100) * cost.workDays;
      // в пределах 1 % от $WORKERS_NEEDED (штат на снимках 98–101 %; отклонение не объяснено, SPEC «Темп производственных линий»)
      expect(Math.abs(observed / p.workers - 1)).toBeLessThan(0.01);
      expect(linePace(p.workers, cost)).toBeCloseTo((p.workers / cost.workDays), 12);
    });
  }
  it("наблюдённый темп 397 / 403 / 503 ч-д/сут", () => {
    const rate = runsFile.pace.map((p) => {
      const c = costOf(p.model) as Extract<ReturnType<typeof costOf>, { computed: true }>;
      return Math.round(((p.to - p.from) / 100) * c.workDays);
    });
    expect(rate).toEqual([397, 403, 503]);
  });
});

describe("линии и группы техники", () => {
  it("семь линий: vanilla — по окну, dlc3 — по аналогии; OBSOLETE и ракетные цеха не входят", () => {
    expect(data.lines.map((l) => l.id)).toEqual([
      "dlc3:production_airplane",
      "dlc3:production_train",
      "dlc3:production_vehicle",
      "vanilla:drydock",
      "vanilla:production_airplane",
      "vanilla:production_train2",
      "vanilla:production_vehicle",
    ]);
    for (const l of data.lines) expect(l.groupsStatus).toBe(l.id.startsWith("vanilla:") ? "window" : "analogy");
    expect(data.lines.find((l) => l.id === "vanilla:production_airplane")).toMatchObject({ kind: "air", workers: 500, engineers: 300 });
    expect(data.lines.find((l) => l.id === "dlc3:production_airplane")).toMatchObject({ kind: "air", workers: 250, engineers: 150 });
    expect(data.lines.find((l) => l.id === "vanilla:drydock")).toMatchObject({ kind: "dock", workers: 400, engineers: 100 });
  });

  it("каждая группа техники принадлежит ровно одной линии; гужевые — линия автозавода, вне охвата", () => {
    const groups = new Set(data.vehicles.map((v) => v.group));
    for (const g of groups) expect(lineKindOfGroup(data.lineKinds, g), g).not.toBeNull();
    for (const g of Object.keys(data.costModel.groups)) {
      const owners = (["vehicle", "rail", "air", "dock"] as const).filter((k) => data.lineKinds[k].groups.includes(g));
      expect(owners.length, g).toBe(1);
    }
    expect(lineKindOfGroup(data.lineKinds, "horse")).toBe("vehicle");
    expect(data.lineKinds.vehicle.outOfScope).toEqual(["horse"]);
    expect(lineKindOfGroup(data.lineKinds, "road")).toBe("vehicle");
    expect(lineKindOfGroup(data.lineKinds, "tram")).toBe("rail");
    expect(lineKindOfGroup(data.lineKinds, "metro")).toBe("rail");
    expect(lineKindOfGroup(data.lineKinds, "track")).toBe("rail");
    expect(lineKindOfGroup(data.lineKinds, "air")).toBe("air");
    expect(lineKindOfGroup(data.lineKinds, "shipPassenger")).toBe("dock");
    expect(lineKindOfGroup(data.lineKinds, "нет такой")).toBeNull();
    // вертолёты — группа air (авиазавод)
    expect(data.vehicles.filter((v) => v.group === "air").length).toBeGreaterThan(0);
  });
});

describe("buildLines (сборка из ini)", () => {
  const tk = (...keys: (string | [string, number])[]) => keys.map((k, i) => (typeof k === "string" ? { key: k, args: [], line: i + 1 } : { key: k[0], args: [k[1]], line: i + 1 }));
  const cfg = JSON.parse(readFileSync("scripts/config/vehicle-lines.json", "utf8")) as LineConfig;
  const waste = JSON.parse(readFileSync("scripts/config/waste-model.json", "utf8")) as LineWasteConfig;
  const groups = Object.keys(data.costModel.groups);
  const file = (src: "vanilla" | "dlc3" | "dlc5", folder: string, ...t: (string | [string, number])[]) => ({ src, folder, path: folder, tokens: tk(...t) });

  it("линия — по $TYPE_PRODUCTION_LINE и $SUBTYPE_*; штат из токенов; OBSOLETE и ракетные подтипы — в отчёт", () => {
    const r = buildLines(
      [
        file("vanilla", "Production_Vehicle", "TYPE_PRODUCTION_LINE", "SUBTYPE_ROAD", ["WORKERS_NEEDED", 400], ["PROFESORS_NEEDED", 100]),
        file("vanilla", "production_train", "TYPE_PRODUCTION_LINE", "SUBTYPE_RAIL", "OBSOLETE", ["WORKERS_NEEDED", 400]),
        file("dlc5", "production_rocket_small", "TYPE_PRODUCTION_LINE", "SUBTYPE_ROCKET_ASSEMBLY", ["WORKERS_NEEDED", 400]),
        file("dlc3", "production_airplane", "TYPE_PRODUCTION_LINE", "SUBTYPE_AIRPLANE", ["WORKERS_NEEDED", 250], ["PROFESORS_NEEDED", 150]),
        file("vanilla", "farm", "SUBTYPE_ROAD"),
      ],
      cfg,
      waste,
      groups,
    );
    expect(r.lines).toEqual([
      { id: "dlc3:production_airplane", kind: "air", workers: 250, engineers: 150, groupsStatus: "analogy" },
      { id: "vanilla:production_vehicle", kind: "vehicle", workers: 400, engineers: 100, groupsStatus: "window" },
    ]);
    expect(r.report.obsolete).toEqual(["vanilla:production_train"]);
    expect(r.report.skipped).toEqual([{ id: "dlc5:production_rocket_small", subtype: "ROCKET_ASSEMBLY" }]);
    expect(r.report.warnings).toEqual([]);
    expect(r.lineWaste).toEqual(data.lineWaste);
    expect(r.lineKinds.air.subtype).toBe("AIRPLANE");
  });

  it("ошибки конфига — предупреждения, не исключения", () => {
    const bad = { ...waste, lines: { ...waste.lines, profiles: { ...waste.lines.profiles, air: { metal: 0.5, plastic: 0.4, glass: 0.1 } as never } } };
    const r = buildLines([], cfg, bad, [...groups, "newGroup"]);
    expect(r.report.warnings.some((w) => w.includes("неизвестный вид glass"))).toBe(true);
    expect(r.report.warnings.some((w) => w.includes("группы newGroup нет вида линии") || w.includes("у группы newGroup нет вида линии"))).toBe(true);
    const sum = buildLines([], cfg, { ...waste, lines: { ...waste.lines, profiles: { ...waste.lines.profiles, dock: { metal: 0.5 } } } }, groups);
    expect(sum.report.warnings.some((w) => w.includes("сумма долей 0.5"))).toBe(true);
  });
});
