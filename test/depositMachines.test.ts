// S-51 (V1): своя машина у группы залежей и у «остальных» шахт (журнал решений 2.5, план 2.5.0 §3.1).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculateChain, groupMachine, normalizeDeposits, outputPerBuilding, resolveMachines, type GameData } from "../src/core";
import { parseDepositArgs } from "../scripts/lib/chainArgs";
import { addGroup, depositSummary, depositsFromSaved, depositsToSaved, resolveDeposits, setGroupMachine, setRestMachine } from "../src/ui/deposits";
import { parseSavedDeposits } from "../src/ui/storage";

const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;

const BAUXITE = "vanilla:bauxite_mine";
const COAL = "vanilla:coal_mine";
const CAT = "vanilla:service_caterpilar_big"; // навык 37
const E10011 = "vanilla:service_exvacator_e10011"; // навык 33
const settings = { [BAUXITE]: { vehicleId: E10011, count: 3, noWorkers: true } };
const withCat = { [BAUXITE]: { vehicleId: CAT, count: 3, noWorkers: true } };

const out = (machines: Record<string, { vehicleId: string; count: number; noWorkers: boolean }>, quality: number, deposits?: Parameters<typeof normalizeDeposits>[1]) =>
  outputPerBuilding(data, BAUXITE, "rawbauxite", { year: 1960, quality, machines, ...(deposits ? { deposits: normalizeDeposits(data, deposits) } : {}) });
const run = (perDay: number, deposits: Parameters<typeof normalizeDeposits>[1]) =>
  calculateChain(data, { targets: [{ resource: "rawbauxite", perDay }], year: 1960, quality: 0.6, recipe: {}, imports: [], machines: settings, deposits, producerMode: "fixed" });

describe("S-51: расчёт", () => {
  it("считает персонал отдельно для групп и остальных шахт", () => {
    const groups = [{ count: 2, quality: 0.6, noWorkers: false }, { count: 1, quality: 0.6 }];
    const r = run(1000, { [BAUXITE]: { groups, restNoWorkers: true } });
    const row = r.buildings[BAUXITE]!;
    const dep = r.nodes.rawbauxite!.deposits!;
    expect(dep.groups[0]!.outPerBuilding).toBeGreaterThan(dep.groups[1]!.outPerBuilding);
    expect(row.workers).toBe(2 * data.buildings[BAUXITE]!.workers);
    expect(row.waterPerDay).toBeGreaterThan(0);
    const rest = run(1000, { [BAUXITE]: { groups: [], restNoWorkers: false } }).buildings[BAUXITE]!;
    expect(rest.workers).toBe(rest.count * data.buildings[BAUXITE]!.workers);
    const saved = { [BAUXITE]: { groups: [{ count: 1, quality: 60, noWorkers: false }], restNoWorkers: true } };
    expect(depositsToSaved(depositsFromSaved(parseSavedDeposits(saved)))).toEqual(saved);
  });
  it("разные модели, пустое место и отдельная техника остальных шахт", () => {
    const slots = [CAT, "", E10011];
    const base = resolveMachines(data, BAUXITE, settings[BAUXITE])!;
    expect(groupMachine(data, BAUXITE, base, slots).skillTotal).toBe(70);
    expect(groupMachine(data, BAUXITE, base, ["", "", ""]).skillTotal).toBe(0);
    const d = { [BAUXITE]: { groups: [{ count: 1, quality: 0.6, machine: slots }], restMachine: ["", CAT, ""] } };
    const dep = run(1000, d).nodes.rawbauxite!.deposits!;
    expect(dep.groups[0]!.machine).toEqual(slots);
    expect(dep.machines).toBe(2 + dep.extra.count);
    expect(dep.extra.machine).toEqual(["", CAT, ""]);
    expect(dep.groups[0]!.outPerBuilding / dep.extra.outPerBuilding).toBeCloseTo(70 / 37);
    expect(out(settings, 0.6, d)).toBeCloseTo(dep.extra.outPerBuilding);
  });
  it("группа со своей машиной считается с её навыком; группа без поля — «как в Настройках»", () => {
    const r = run(1, { [BAUXITE]: { groups: [{ count: 2, quality: 0.8, machine: CAT }, { count: 1, quality: 0.4 }] } });
    const [a, b] = r.nodes.rawbauxite!.deposits!.groups;
    expect(a!.outPerBuilding).toBeCloseTo(out(withCat, 0.8), 9);
    expect(a!.machine).toBe(CAT);
    expect(b!.outPerBuilding).toBeCloseTo(out(settings, 0.4), 9);
    expect(b!.machine).toBeUndefined();
    expect(out(withCat, 0.8)).toBeGreaterThan(out(settings, 0.8));
  });

  it("без поля machine результат тот же, что до S-51", () => {
    const plain = run(1, { [BAUXITE]: { groups: [{ count: 2, quality: 0.8 }] } });
    const withSame = run(1, { [BAUXITE]: { groups: [{ count: 2, quality: 0.8, machine: E10011 }] } });
    expect(withSame.nodes.rawbauxite!.deposits!.groups[0]!.outPerBuilding).toBeCloseTo(plain.nodes.rawbauxite!.deposits!.groups[0]!.outPerBuilding, 9);
    expect(plain.nodes.rawbauxite!.deposits!.groups[0]!.machine).toBeUndefined();
  });

  it("restMachine: выпуск «дополнительной» шахты и их число; число слотов — из Настроек", () => {
    const big = 1000;
    const base = run(big, { [BAUXITE]: { groups: [{ count: 1, quality: 0.8 }], rest: 0.5 } });
    const own = run(big, { [BAUXITE]: { groups: [{ count: 1, quality: 0.8 }], rest: 0.5, restMachine: CAT } });
    const nb = base.nodes.rawbauxite!;
    const no = own.nodes.rawbauxite!;
    expect(no.deposits!.extra.outPerBuilding).toBeCloseTo(out(withCat, 0.5), 9);
    expect(no.deposits!.extra.machine).toBe(CAT);
    expect(no.outPerBuilding).toBeCloseTo(out(withCat, 0.5), 9);
    expect(no.built).toBeLessThan(nb.built);
    expect(nb.deposits!.extra.machine).toBeUndefined();
    // Слотов в Настройках 2 из 3: у группы со своей машиной тоже 2.
    const two = { [BAUXITE]: { vehicleId: E10011, count: 2, noWorkers: true } };
    const m = resolveMachines(data, BAUXITE, two[BAUXITE])!;
    expect(groupMachine(data, BAUXITE, m, CAT).skillTotal).toBe(2 * 37);
  });

  it("число машин узла — занятые слоты × шахты (группы + дополнительные)", () => {
    const r = run(1000, { [BAUXITE]: { groups: [{ count: 2, quality: 0.8, machine: CAT }], rest: 0.5 } });
    const n = r.nodes.rawbauxite!;
    expect(n.deposits!.machines).toBe(n.built * 3);
    expect(n.built).toBeGreaterThan(2);
  });

  it("selectedProducer/buildingOutput: выпуск одной «остальной» шахты с restMachine", () => {
    expect(out(settings, 0.5, { [BAUXITE]: { groups: [], rest: 0.5, restMachine: CAT } })).toBeCloseTo(out(withCat, 0.5), 9);
  });

  it("неизвестная машина → как в Настройках + предупреждение", () => {
    for (const machine of ["vanilla:no_such_machine", "dlc3:no_such_machine"]) {
      const r = run(1, { [BAUXITE]: { groups: [{ count: 1, quality: 0.8, machine }] } });
      const g = r.nodes.rawbauxite!.deposits!.groups[0]!;
      expect(g.outPerBuilding).toBeCloseTo(out(settings, 0.8), 9);
      expect(g.machine).toBeUndefined();
      expect(r.warnings.some((w) => w.code === "unknownDepositVehicle" && w.resource === "rawbauxite")).toBe(true);
    }
  });

  it("normalizeDeposits: у шахты без техники поле machine отбрасывается", () => {
    const n = normalizeDeposits(data, {
      [COAL]: { groups: [{ count: 1, quality: 0.5, machine: CAT }], restMachine: CAT },
      [BAUXITE]: { groups: [{ count: 1, quality: 0.5, machine: "" }], restMachine: CAT },
    });
    expect(n[COAL]).toEqual({ groups: [{ count: 1, quality: 0.5 }] });
    expect(n[BAUXITE]).toEqual({ groups: [{ count: 1, quality: 0.5 }], restMachine: CAT });
  });
});

describe("S-51: хранение и ввод", () => {
  it("сохранённые залежи: машина группы и restMachine читаются и пишутся; старый формат читается молча", () => {
    const saved = parseSavedDeposits({ [BAUXITE]: { groups: [{ count: 2, quality: 80, machine: CAT }, { count: 1, quality: 40 }], rest: 60, restMachine: E10011 } });
    expect(saved[BAUXITE]).toEqual({ groups: [{ count: 2, quality: 80, machine: CAT }, { count: 1, quality: 40 }], rest: 60, restMachine: E10011 });
    expect(parseSavedDeposits({ [BAUXITE]: { groups: [{ count: 2, quality: 80 }], rest: 60 } })[BAUXITE]).toEqual({ groups: [{ count: 2, quality: 80 }], rest: 60 });
    expect(parseSavedDeposits({ [BAUXITE]: { groups: [{ count: 2, quality: 80, machine: 5 }], restMachine: "" } })[BAUXITE]).toEqual({ groups: [{ count: 2, quality: 80 }] });
    expect(depositsToSaved(depositsFromSaved(saved))).toEqual(saved);
  });

  it("поля ввода: выбор машины группы и «остальных»; «Как в настройках» убирает поле", () => {
    let input = addGroup({}, BAUXITE, "60");
    input = setGroupMachine(input, BAUXITE, 0, CAT);
    input = setRestMachine(input, BAUXITE, E10011);
    const r = resolveDeposits(data, input);
    expect(r.deposits[BAUXITE]).toEqual({ groups: [{ count: 1, quality: 0.6, machine: CAT }], restMachine: E10011 });
    input = setRestMachine(setGroupMachine(input, BAUXITE, 0, ""), BAUXITE, "");
    expect(input[BAUXITE]).toEqual({ groups: [{ count: "1", quality: "60" }], rest: "" });
  });

  it("сводка строки: название машины только у залежей со своей машиной", () => {
    const d = { groups: [{ count: "2", quality: "80", machine: CAT }, { count: "1", quality: "40" }], rest: "", restMachine: E10011 };
    const name = (id: string) => (id === CAT ? "Cat" : "E10");
    expect(depositSummary(d, "60", "ru", name)).toBe("2 × 80 % · Cat, 1 × 40 %, остальные 60 % · E10");
    expect(depositSummary(d, "60", "ru")).toBe("2 × 80 %, 1 × 40 %, остальные 60 %");
  });

  it("CLI: dep:<здание>=<N>x<%>@<машина>", () => {
    expect(parseDepositArgs([`dep:${BAUXITE}=2x80@${CAT},1x40`])).toEqual({ [BAUXITE]: { groups: [{ count: 2, quality: 80, machine: CAT }, { count: 1, quality: 40 }] } });
    for (const a of [`dep:${BAUXITE}=2x80@`, `dep:${BAUXITE}=2x80@a@b`]) expect(typeof parseDepositArgs([a])).toBe("string");
  });
});
