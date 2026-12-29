// Автовыбор 2.1a: окно допуска ε по людям, правило шахт, S-57, консоль = сайт (SPEC, «Автовыбор производителя»).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { AUTO_PEOPLE_TOLERANCE, calculateChain, outputPerBuilding, rankCandidates, selectedProducer, type Building, type GameData } from "../src/core";
import { buildChainInput } from "../src/ui/chainInput";
import { emptySettings } from "../src/ui/settings";
import { DEFAULT_QUALITY, DEFAULT_YEAR } from "../src/ui/storage";
import { autoReason, toViewModel } from "../src/ui/viewModel";

const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;
const ES_CHEM = "dlc3:chemical_plant";
const CWC_CHEM = "cwc:chemical_plant_big";

/** Глинозёмные заводы: N зданий базового производителя, условия сайта (60 %, сырьё исключено, очистка воды 90 %). */
function alumina(n: number) {
  const o = { year: 1960, quality: 0.6 };
  const p = selectedProducer(data, "alumina", {}, o)!;
  const perDay = n * outputPerBuilding(data, p.id, "alumina", o);
  return calculateChain(data, { targets: [{ resource: "alumina", perDay }], ...o, recipe: { alumina: p.id }, imports: [], excludeRaw: true, producerMode: "minWorkers", water: { treat: true, quality: 0.9, skipTreatmentConsumables: true } });
}

describe("окно допуска ε (заводы)", () => {
  it("константа: 5 %", () => expect(AUTO_PEOPLE_TOLERANCE).toBe(0.05));

  it("глинозёмные заводы 6 / 5 / 4 → химзавод Early Start; 7 → cwc (принято, не «чинить»)", () => {
    for (const n of [4, 5, 6]) expect(alumina(n).nodes.chemicals!.producerId, `N=${n}`).toBe(ES_CHEM);
    const five = alumina(5);
    expect(five.nodes.chemicals).toMatchObject({ producerId: ES_CHEM, built: 5 });
    expect(five.totals.count).toBe(19);
    expect(five.totals.workers + five.totals.professors).toBe(3030);
    expect(alumina(4).nodes.chemicals).toMatchObject({ producerId: ES_CHEM, built: 4 });
    expect(alumina(7).nodes.chemicals!.producerId).toBe(CWC_CHEM);
  });

  // Синтетика: спрос 10; «a» 2 здания × 100 = 200 человек (минимум), «b» 1 здание.
  const b = (id: string, workers: number, out: number, extra: Partial<Building> = {}): Building => ({
    id, source: { kind: "vanilla", path: id }, kind: "factory", typeToken: "TYPE_FACTORY", obsolete: false, names: {}, workers,
    production: [{ resource: "X", perWorkerDay: out / workers }], consumption: [], electricity: { processMW: 1, workerFactors: { living: 1 }, totalAccuracy: "exact" }, ...extra,
  });
  const outOf = (g: GameData) => (x: Building) => g.buildings[x.id]!.production[0]!.perWorkerDay * x.workers;
  const g = (peopleB: number, pro = 0): GameData => ({
    schemaVersion: 1, generatedAt: "t", resources: {},
    buildings: { "vanilla:a": b("vanilla:a", 100, 5), "vanilla:b": b("vanilla:b", peopleB - pro, 10, { professors: pro }) },
  });
  const order = (gd: GameData) => rankCandidates(gd, "X", 10, outOf(gd)).map((c) => `${c.buildingId}:${c.workers}`);

  it("ровно 5 % — внутри окна: меньше зданий важнее людей", () => {
    expect(order(g(210))).toEqual(["vanilla:b:210", "vanilla:a:200"]);
  });
  it("чуть больше 5 % — вне окна: по людям", () => {
    expect(order(g(211))).toEqual(["vanilla:a:200", "vanilla:b:211"]);
  });
  it("профессора — такие же люди (при полном штате)", () => {
    expect(order(g(210, 60))).toEqual(["vanilla:b:210", "vanilla:a:200"]);
    expect(rankCandidates(g(210, 60), "X", 10, outOf(g(210, 60)))[0]).toMatchObject({ workers: 210, professors: 60 });
    expect(order(g(211, 60))).toEqual(["vanilla:a:200", "vanilla:b:211"]);
  });
  it("внутри окна: машины → здания → базовая игра → id", () => {
    // Все четыре: 2 здания × 100 людей, равные по людям, машин и зданий → базовая игра (vanilla, cwc) раньше дополнений, затем id.
    const gd = g(200);
    const base = { ...gd, buildings: { "vanilla:a": gd.buildings["vanilla:a"]!, "cwc:c": b("cwc:c", 100, 5, { source: { kind: "dlc", dlc: "cwc", path: "c" } }), "dlc3:c": b("dlc3:c", 100, 5, { source: { kind: "dlc", dlc: "dlc3", path: "c" } }), "dlc3:a": b("dlc3:a", 100, 5, { source: { kind: "dlc", dlc: "dlc3", path: "a" } }) } };
    expect(rankCandidates(base, "X", 10, outOf(base), undefined, { mods: true }).map((c) => c.buildingId).slice(0, 4)).toEqual(["cwc:c", "vanilla:a", "dlc3:a", "dlc3:c"]);
  });
  it("подсказка авто: окно, профессора в «в т. ч.»", () => {
    const gd = g(210, 60);
    const candidates = rankCandidates(gd, "X", 10, outOf(gd));
    const text = autoReason({ demand: 10, candidates, rule: "people" }, gd, "ru");
    expect(text).toMatch(/зданий 1 против 2/);
    const far = rankCandidates(g(300, 60), "X", 10, outOf(g(300, 60)));
    expect(autoReason({ demand: 10, candidates: far, rule: "people" }, g(300, 60), "ru")).toMatch(/работников 200 против 300 \(из них с высшим образованием 60\)/);
  });
});

describe("правило шахт", () => {
  const run = (resource: string, extra = {}) => calculateChain(data, { targets: [{ resource, perDay: 100 }], year: 1960, quality: 0.6, recipe: {}, imports: [], excludeRaw: false, producerMode: "minWorkers", ...extra });
  it("rawcoal 100 и rawiron 100 при «Исключить сырьё» выкл. → vanilla-шахта", () => {
    expect(run("rawcoal").nodes.rawcoal!.producerId).toBe("vanilla:coal_mine");
    expect(run("rawiron").nodes.rawiron!.producerId).toBe("vanilla:iron_mine");
    expect(run("rawcoal").autoProducers.rawcoal!.rule).toBe("mine");
  });
  it("скважина — по критерию людей: water_well_small", () => {
    const r = run("water");
    expect(r.nodes.water!.producerId).toBe("vanilla:water_well_small");
    expect(r.autoProducers.water!.rule).toBe("people");
  });
  it("явный выбор и залежи не затронуты", () => {
    expect(run("rawcoal", { recipe: { rawcoal: "dlc3:mine_coal" } }).nodes.rawcoal!.producerId).toBe("dlc3:mine_coal");
    expect(run("rawcoal", { deposits: { "dlc3:mine_coal": { groups: [{ count: 1, quality: 0.9 }] } } }).nodes.rawcoal!.producerId).toBe("dlc3:mine_coal");
  });
});

describe("S-57: dlc5:refinery не тронут", () => {
  it("топливо 10 и 30 → dlc5 (450 против 500 людей: вне окна), 100 → vanilla", () => {
    const run = (d: number) => calculateChain(data, { targets: [{ resource: "fuel", perDay: d }], year: 1960, quality: 0.6, recipe: {}, imports: [], excludeRaw: true, producerMode: "minWorkers" });
    expect(run(10).nodes.fuel!.producerId).toBe("dlc5:refinery");
    expect(run(30).nodes.fuel!.producerId).toBe("dlc5:refinery");
    expect(run(100).nodes.fuel!.producerId).toBe("vanilla:oil_rafinery_v2");
  });
});

describe("консоль = сайт", () => {
  it("умолчания из одного места: год, богатство, сырьё исключено", () => {
    const input = buildChainInput({ targets: [{ resource: "alumina", perDay: 1 }], year: Number(DEFAULT_YEAR), quality: Number(DEFAULT_QUALITY) / 100, settings: emptySettings() });
    expect(input).toMatchObject({ excludeRaw: true, exactLoad: false, quality: 0.6, producerMode: "minWorkers", water: { treat: true, quality: 0.9, skipTreatmentConsumables: true } });
  });
  it("alumina:5b — те же здания и те же итоги, что на сайте", () => {
    const cwd = fileURLToPath(new URL("..", import.meta.url));
    const text = execFileSync(process.execPath, ["--import", "tsx", "scripts/chain.ts", "alumina:5b", "--en"], { cwd, encoding: "utf8" });
    const site = calculateChain(data, buildChainInput({ targets: [{ resource: "alumina", perDay: 5 * outputPerBuilding(data, "vanilla:alumina_plant", "alumina", { year: 1960, quality: 0.6 }) }], year: 1960, quality: 0.6, settings: emptySettings(), recipe: { alumina: "vanilla:alumina_plant" } }));
    const vm = toViewModel(site, data, "en");
    for (const row of vm.buildings) expect(text, row.id ?? "").toContain(`[${row.id}]`);
    expect(text).toMatch(new RegExp(`Total \\*\\s+${vm.total.count}\\s+${vm.total.workers}`));
    expect(vm.rawInputs.length).toBeGreaterThan(0);
    for (const r of vm.rawInputs) expect(text).toContain(`[${r.resource}]`);
  }, 30000);
});
