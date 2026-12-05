// Техника в карьерах (SPEC, «Формулы» → «Техника в карьерах»):
// out = perWorkerDay × q × fProd(y) × (workers + Σ skill машин).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildVehicle, vehicleId } from "../src/core/buildVehicle";
import { calculateChain, defaultProducer, producersOf, type ChainInput } from "../src/core/chain";
import { buildingFlows } from "../src/core/flows";
import { defaultMachines, resolveMachines } from "../src/core/machines";
import { parseIni } from "../src/core/parseIni";
import type { Building, GameData } from "../src/core/types";
import { machinesViewModel } from "../src/ui/viewModel";

const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;

const BIG = "vanilla:gravel_mine_big";
const BAUXITE = "vanilla:bauxite_mine";
const E10011 = "vanilla:service_exvacator_e10011"; // навык 33
const EO302B = "vanilla:service_exvacator_eo302b"; // навык 22
const CAT330B = "vanilla:service_caterpilar_big"; // навык 37

/** Допуск ±1 %: панель игры округляет качество месторождения. */
function withinPercent(got: number, expected: number, pct = 1) {
  expect(Math.abs(got - expected) / expected, `ожидалось ${expected} ± ${pct} %, получилось ${got}`).toBeLessThanOrEqual(pct / 100);
}

function out(buildingId: string, resource: string, quality: number, machines?: ChainInput["machines"]): number {
  const r = calculateChain(data, {
    targets: [{ resource, perDay: 1 }],
    year: 2053,
    quality,
    recipe: { [resource]: buildingId },
    imports: [],
    ...(machines ? { machines } : {}),
  });
  expect(r.nodes[resource]!.producerId).toBe(buildingId);
  return r.nodes[resource]!.outPerBuilding;
}

describe("данные", () => {
  it("карьеры и бокситы считают навык добычи, лесопункты — нет", () => {
    for (const id of ["vanilla:gravelmine", BIG, BAUXITE]) expect(data.buildings[id]!.vehicles?.miningSkill).toBe("gravelMining");
    expect(data.buildings["vanilla:woodcutting_post"]!.vehicles).toEqual({ workingNeeded: 3 });
  });

  it("машины из замеров и машина по умолчанию", () => {
    expect(data.defaultVehicle).toBe(E10011);
    expect(data.vehicles?.[E10011]).toMatchObject({ names: { en: "Э-10011Д excavator", ru: "Э-10011Д (экскаватор)" }, skills: { gravelMining: 33 }, available: { from: 1959, to: 1982 } });
    expect(data.vehicles?.[EO302B]?.skills.gravelMining).toBe(22);
    expect(data.vehicles?.[CAT330B]).toMatchObject({ skills: { gravelMining: 37 }, available: { from: 1992 } });
    expect(data.vehicles?.[CAT330B]?.available?.to).toBeUndefined();
  });
});

describe("замеры в игре: большой гравийный карьер, q 0.98, с рабочими", () => {
  // Без машин игра показывает 312.84, а не 343: это продуктивность рабочих ниже 100 %, калькулятор считает 100 %.
  const base = out(BIG, "rawgravel", 0.98, { [BIG]: { vehicleId: E10011, count: 0, noWorkers: false } });

  it("0 машин → 343.0", () => expect(base).toBeCloseTo(343.0, 6));

  it("+1 Э-10011Д (33) → +113.19 (в игре +113.21 / +113.10)", () => {
    const d = out(BIG, "rawgravel", 0.98, { [BIG]: { vehicleId: E10011, count: 1, noWorkers: false } }) - base;
    expect(d).toBeCloseTo(113.19, 2);
    withinPercent(d, 113.21);
    withinPercent(d, 113.1);
  });

  it("3 × ЭО-302Б (22) → +226.38 (в игре 227.37)", () => {
    const d = out(BIG, "rawgravel", 0.98, { [BIG]: { vehicleId: EO302B, count: 3, noWorkers: false } }) - base;
    expect(d).toBeCloseTo(226.38, 2);
    withinPercent(d, 227.37);
  });

  it("3 × Э7.2 (навык 37) → +380.73 (в игре 382.4)", () => {
    const d = out(BIG, "rawgravel", 0.98, { [BIG]: { vehicleId: CAT330B, count: 3, noWorkers: false } }) - base;
    expect(d).toBeCloseTo(380.73, 2);
    withinPercent(d, 382.4);
  });

  it("все слоты Э-10011Д и рабочие", () => {
    expect(out(BIG, "rawgravel", 0.98, { [BIG]: { vehicleId: E10011, count: 3, noWorkers: false } })).toBeCloseTo(base + 3 * 113.19, 1);
  });
});

describe("замеры в игре: бокситовый рудник, q 0.40", () => {
  it("3 × Э7.2 → вклад машин 22.20 (в игре 22.39)", () => {
    const base = out(BAUXITE, "rawbauxite", 0.4, { [BAUXITE]: { vehicleId: CAT330B, count: 0, noWorkers: false } });
    const d = out(BAUXITE, "rawbauxite", 0.4, { [BAUXITE]: { vehicleId: CAT330B, count: 3, noWorkers: false } }) - base;
    expect(d).toBeCloseTo(22.2, 2);
    withinPercent(d, 22.39);
  });
});

describe("ограничения и запасные варианты", () => {
  it("count обрезается до workingNeeded и до 0", () => {
    expect(resolveMachines(data, BIG, { vehicleId: CAT330B, count: 10 })).toMatchObject({ count: 3, skillTotal: 111, max: 3, noWorkers: true, warnings: [] });
    expect(resolveMachines(data, BIG, { vehicleId: CAT330B, count: -2 })).toMatchObject({ count: 0, skillTotal: 0 });
    expect(out(BIG, "rawgravel", 1, { [BIG]: { vehicleId: CAT330B, count: 10, noWorkers: false } })).toBeCloseTo((100 + 111) * 3.5, 6);
    expect(out(BIG, "rawgravel", 1, { [BIG]: { vehicleId: CAT330B, count: -2, noWorkers: false } })).toBeCloseTo(100 * 3.5, 6);
    expect(out(BIG, "rawgravel", 1, { [BIG]: { vehicleId: CAT330B, count: 10 } })).toBeCloseTo(111 * 3.5, 6);
  });

  it("неизвестный vehicleId → по умолчанию + предупреждение", () => {
    const r = calculateChain(data, {
      targets: [{ resource: "rawgravel", perDay: 1 }], year: 2053, quality: 1, recipe: { rawgravel: BIG }, imports: [],
      machines: { [BIG]: { vehicleId: "vanilla:nope", count: 1, noWorkers: false } },
    });
    expect(r.machines[BIG]).toEqual({ vehicleId: E10011, count: 3, noWorkers: false, skill: 33, slots: [E10011, E10011, E10011], skillTotal: 99, max: 3 });
    expect(r.nodes.rawgravel!.outPerBuilding).toBeCloseTo((100 + 99) * 3.5, 6);
    expect(r.warnings.map((w) => w.code)).toEqual(["unknownVehicle"]);
    expect(r.nodes.rawgravel!.warnings).toEqual(["unknownVehicle"]);
  });

  it("defaultMachines: все слоты, модель по умолчанию, без рабочих; без неё — наибольший навык + предупреждение", () => {
    expect(defaultMachines(data, "vanilla:gravelmine")).toEqual({ vehicleId: E10011, count: 1, noWorkers: true, warnings: [] });
    expect(defaultMachines(data, "vanilla:woodcutting_post")).toBeNull();
    const noDefault: GameData = { ...data, defaultVehicle: "vanilla:missing" };
    expect(defaultMachines(noDefault, BIG)).toEqual({ vehicleId: CAT330B, count: 3, noWorkers: true, warnings: ["defaultVehicleMissing"] });
    const r = calculateChain(noDefault, { targets: [{ resource: "rawgravel", perDay: 1 }], year: 2053, quality: 1, recipe: { rawgravel: BIG }, imports: [] });
    expect(r.warnings.map((w) => w.code)).toEqual(["defaultVehicleMissing"]);
    expect(r.nodes.rawgravel!.outPerBuilding).toBeCloseTo(111 * 3.5, 6);
  });

  it("лесопункт с $WORKING_VEHICLES_NEEDED выпуск не меняет", () => {
    const post = data.buildings["vanilla:woodcutting_post"]!;
    const plain = buildingFlows(post, { year: 2053, quality: 1 }).outputs.get("wood");
    expect(buildingFlows(post, { year: 2053, quality: 1, machineSkill: 111 }).outputs.get("wood")).toBe(plain);
    const r = calculateChain(data, {
      targets: [{ resource: "wood", perDay: 1 }], year: 2053, quality: 1, recipe: { wood: post.id }, imports: [],
      machines: { [post.id]: { vehicleId: CAT330B, count: 3 } },
    });
    expect(r.nodes.wood!.outPerBuilding).toBe(plain);
    expect(r.machines).toEqual({});
  });

  it("техника не меняет потребление", () => {
    const b: Building = { ...data.buildings[BIG]!, consumption: [{ resource: "x", perWorkerDay: 1 }] };
    expect(buildingFlows(b, { year: 2053, quality: 1, machineSkill: 111 }).inputs.get("x")).toBe(100);
  });
});

describe("hidden", () => {
  it("hidden-здание не входит в producersOf и не выбирается по умолчанию", () => {
    const hidden = data.buildings["vanilla:fertilizer_liquid"]!;
    expect(hidden.hidden).toBe(true);
    const resource = hidden.production[0]!.resource;
    const visible = producersOf(data, resource);
    expect(visible.map((b) => b.id)).not.toContain(hidden.id);
    expect(visible.map((b) => b.id)).toContain("vanilla:fertilizer_liquid_v2");
    const all = producersOf(data, resource, { includeObsolete: true });
    expect(all.map((b) => b.id)).toContain(hidden.id);
    expect(defaultProducer(all, resource)?.id).not.toBe(hidden.id);
    expect(calculateChain(data, { targets: [{ resource, perDay: 1 }], year: 1960, quality: 1, recipe: {}, imports: [] }).nodes[resource]!.producerId).not.toBe(hidden.id);
  });
});

describe("buildVehicle", () => {
  const src = { kind: "vanilla" as const, path: "media_soviet/vehicles/service_x/script.ini" };

  it("берёт навык, имя и годы; to ≥ 3000 → без to", () => {
    const tokens = parseIni('$NAME_STR "Экскаватор X"\n$NAME 5367\n$SKILL_GRAVELMINING 25\n$AVAILABLE 1987 3000\n$SKILL_CONSTRUCTION_GROUNDWORKS 25\n');
    expect(buildVehicle(tokens, src)).toEqual({
      id: "vanilla:service_x", source: src, nameRaw: "Экскаватор X", nameId: 5367, names: {},
      skills: { gravelMining: 25 }, available: { from: 1987 },
    });
    expect(buildVehicle(parseIni("$SKILL_GRAVELMINING 15\n$AVAILABLE 1919\t1935\n"), src)?.available).toEqual({ from: 1919, to: 1935 });
  });

  it("$COUNTRY → countryId (номер строки .btf); нет токена — нет поля", () => {
    expect(buildVehicle(parseIni("$SKILL_GRAVELMINING 15\n$COUNTRY 39011\n"), src)?.countryId).toBe(39011);
    expect(buildVehicle(parseIni("$SKILL_GRAVELMINING 15\n"), src)).not.toHaveProperty("countryId");
  });

  it("без навыка или с закомментированным навыком — null", () => {
    expect(buildVehicle(parseIni('$NAME_STR "ГАЗ-53 мусоровоз"\n--$SKILL_GRAVELMINING 27\n'), src)).toBeNull();
  });

  it("id: vanilla:<папка> / dlc3:<папка>", () => {
    expect(vehicleId({ kind: "dlc", dlc: "dlc3", path: "media_soviet/dlc3/vehicles/yag_excavator/script.ini" })).toBe("dlc3:yag_excavator");
  });
});

describe("machinesViewModel", () => {
  it("здания с техникой, модели с навыком и годами", () => {
    const r = calculateChain(data, { targets: [{ resource: "rawgravel", perDay: 650 }], year: 2053, quality: 1, recipe: {}, imports: [] });
    const [row] = machinesViewModel(r, data, "ru");
    expect(row).toMatchObject({ buildingId: r.nodes.rawgravel!.producerId, slots: [E10011, E10011, E10011], max: 3 });
    expect(row!.options[0]).toMatchObject({ id: CAT330B, label: "Э7.2 (экскаватор) — навык 37", name: "Э7.2 (экскаватор)", skill: "навык 37", years: "с 1992" });
    expect(row!.options.find((o) => o.id === E10011)).toMatchObject({ id: E10011, label: "Э-10011Д (экскаватор) — навык 33", name: "Э-10011Д (экскаватор)", skill: "навык 33", years: "1959–1982" });
    expect(row!.options).toHaveLength(Object.keys(data.vehicles!).length);
  });

  it("названия техники en/ru из $NAME; у yag_excavator ru нет — en; nameRaw не используется", () => {
    const r = calculateChain(data, { targets: [{ resource: "rawgravel", perDay: 650 }], year: 2053, quality: 1, recipe: {}, imports: [] });
    for (const lang of ["en", "ru"] as const) {
      const [row] = machinesViewModel(r, data, lang);
      for (const o of row!.options) {
        const v = data.vehicles![o.id]!;
        expect(v.nameRaw).toBeUndefined();
        expect(o.name).toBe(v.names[lang] ?? v.names.en);
      }
    }
    const [en] = machinesViewModel(r, data, "en");
    const [ru] = machinesViewModel(r, data, "ru");
    expect(en!.options.find((o) => o.id === "vanilla:service_exvacator_t815")!.name).toBe("T815-UDS excavator");
    expect(ru!.options.find((o) => o.id === "vanilla:service_exvacator_t815")!.name).toBe("Т-815 УДС (экскаватор)");
    expect(ru!.options.find((o) => o.id === "dlc3:yag_excavator")!.name).toBe("YaG DA-0.25 excavator");
  });
});

describe("слоты техники: своя модель в каждом слоте", () => {
  const T815 = "vanilla:service_exvacator_t815"; // навык 27
  const run = (choice: Parameters<typeof resolveMachines>[2]) =>
    calculateChain(data, { targets: [{ resource: "rawgravel", perDay: 1 }], year: 2053, quality: 1, recipe: { rawgravel: BIG }, imports: [], machines: { [BIG]: choice! } });

  it("Σ навыков по слотам: 37 + 27 + 33, выпуск — как у 97 рабочих-эквивалентов", () => {
    const r = resolveMachines(data, BIG, { vehicleId: CAT330B, count: 3, noWorkers: true, slots: [CAT330B, T815, E10011] })!;
    expect(r).toMatchObject({ slots: [CAT330B, T815, E10011], count: 3, skillTotal: 97, vehicleId: CAT330B, warnings: [] });
    const full = run({ vehicleId: CAT330B, count: 3, noWorkers: true, slots: [CAT330B, T815, E10011] });
    const uniform = run({ vehicleId: E10011, count: 3, noWorkers: true });
    expect(full.nodes.rawgravel!.outPerBuilding).toBeCloseTo(97 * 3.5, 6);
    expect(uniform.nodes.rawgravel!.outPerBuilding).toBeCloseTo(99 * 3.5, 6);
  });

  it("пустые слоты не дают навыка; все пусты → выпуск 0", () => {
    const r = resolveMachines(data, BIG, { vehicleId: "", count: 0, slots: ["", E10011, ""] })!;
    expect(r).toMatchObject({ slots: ["", E10011, ""], count: 1, skillTotal: 33, vehicleId: E10011 });
    expect(resolveMachines(data, BIG, { vehicleId: "", count: 0, slots: [] })).toMatchObject({ slots: ["", "", ""], count: 0, skillTotal: 0, vehicleId: "" });
  });

  it("слотов больше max — лишние отбрасываются; неизвестная модель в слоте → по умолчанию + предупреждение", () => {
    expect(resolveMachines(data, BIG, { vehicleId: E10011, count: 4, slots: [E10011, E10011, E10011, E10011] })!.slots).toHaveLength(3);
    const r = resolveMachines(data, BIG, { vehicleId: E10011, count: 2, slots: ["vanilla:nope", T815, ""] })!;
    expect(r.slots).toEqual([E10011, T815, ""]);
    expect(r.warnings).toEqual(["unknownVehicle"]);
  });

  it("без slots — прежний формат: vehicleId × count в первых слотах", () => {
    expect(resolveMachines(data, BIG, { vehicleId: T815, count: 2 })!.slots).toEqual([T815, T815, ""]);
  });
});
