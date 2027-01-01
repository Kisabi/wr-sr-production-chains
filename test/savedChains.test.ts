// Сохранённые цепочки (v2, этап 2): снимок, разбор, список в localStorage, действия, «изменено», экспорт.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import type { GameData } from "../src/core";
import {
  applySnapshot,
  bundleFileName,
  checkVehicles,
  BUNDLE_FORMAT,
  chainFileName,
  chainStateOf,
  CHAIN_FORMAT,
  defaultChainName,
  exportBundleText,
  exportChainText,
  groupedWarningItems,
  importChains,
  isChainModified,
  makeSnapshot,
  overwriteChain,
  parseErrorText,
  parseImportText,
  parseSavedChains,
  parseSnapshot,
  readSavedChains,
  removeChain,
  renameChain,
  requiredMods,
  resolveSnapshot,
  resolveSnapshotVehicles,
  saveAsNew,
  SAVED_CHAINS_KEY,
  serializeSavedChains,
  sortChains,
  warningText,
  writeSavedChains,
  type ChainSnapshot,
  type ChainSnapshotState,
} from "../src/ui/savedChains";
import { en } from "../src/i18n/en";
import { ru } from "../src/i18n/ru";
import { parseSaved, type Saved } from "../src/ui/storage";
import { DEFAULT_UTILITY_OPTIONS } from "../src/ui/utilityOptions";
import { DEFAULT_WASTE_OPTIONS } from "../src/ui/wasteOptions";
import { parseChain, type VehicleTargetInput } from "../src/ui/targets";
import type { VehiclesFile } from "../src/ui/vehiclesData";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const NOW = new Date("2026-12-05T10:00:00.000Z");
let n = 0;
const ctx = () => ({ now: NOW, newId: () => `id-${++n}`, dataBuild: data.gameBuild });

const state = (patch: Partial<ChainSnapshotState> = {}): ChainSnapshotState => ({
  targets: [
    { resource: "steel", targetMode: "perDay", perDay: "43.2", buildings: "1" },
    { resource: "ecomponents", targetMode: "buildings", perDay: "10", buildings: "2" },
  ],
  recipe: { steel: "vanilla:steel_mill_v2" },
  exactLoadByResource: { steel: true },
  modeByResource: {},
  excludeRaw: false,
  exactLoad: false,
  excludeTreatmentChemicals: true,
  year: "1975",
  quality: "70",
  deposits: { "vanilla:coal_mine": { groups: [{ count: 2, quality: 80 }], rest: 40 }, "workshop:999/mine": { groups: [{ count: 1, quality: 50 }] } },
  vehicleTargets: [],
  wastePath: { ...DEFAULT_WASTE_OPTIONS },
  utilities: { ...DEFAULT_UTILITY_OPTIONS },
  ...patch,
});
const roundTrip = (s: ChainSnapshot) => JSON.parse(JSON.stringify(s)) as unknown;

describe("снимок", () => {
  it("поля снимка: format, version, id, имя, даты ISO, dataBuild из data.json, requiredMods, state", () => {
    const s = makeSnapshot(state(), "  Сталь  ", ctx());
    expect(s).toMatchObject({ format: CHAIN_FORMAT, version: 4, name: "Сталь", createdAt: NOW.toISOString(), updatedAt: NOW.toISOString(), dataBuild: data.gameBuild });
    expect(s.requiredMods).toEqual(["999"]);
    expect(makeSnapshot(state(), "x", { now: NOW, newId: () => "a" })).not.toHaveProperty("dataBuild");
  });

  it("круг: снимок → JSON → разбор → то же состояние, без предупреждений", () => {
    const s = makeSnapshot(state(), "Сталь", ctx());
    const p = parseSnapshot(roundTrip(s), ctx());
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.warnings).toEqual([]);
    const r = resolveSnapshot(data, p.value);
    expect(r.warnings).toEqual([]);
    expect(r.snapshot).toEqual(s);
    // и через файл экспорта
    const f = parseImportText(exportChainText(s), data, ctx());
    expect(f.ok && f.value[0]).toEqual(s);
  });

  it("слоты залежей и остальных шахт сохраняют порядок и пустые места", () => {
    const a = "vanilla:service_exvacator_e10011";
    const b = "vanilla:service_caterpilar_big";
    const deposits = { "vanilla:bauxite_mine": { groups: [{ count: 1, quality: 60, machine: [b, "", a], noWorkers: false }], restNoWorkers: true, restMachine: ["", a, ""] } };
    const p = parseSnapshot(roundTrip(makeSnapshot(state({ deposits }), "Карьеры", ctx())), ctx());
    expect(p.ok && p.value.state.deposits).toEqual(deposits);
    expect(p.ok && p.warnings).toEqual([]);
  });

  it("S-51: машина группы залежей переживает круг; снимок без поля читается молча, version 4", () => {
    const deposits = { "vanilla:bauxite_mine": { groups: [{ count: 2, quality: 80, machine: "vanilla:service_caterpilar_big" }, { count: 1, quality: 40 }], rest: 60, restMachine: "vanilla:service_exvacator_e10011" } };
    const s = makeSnapshot(state({ deposits }), "Бокситы", ctx());
    expect(s.version).toBe(4);
    const p = parseSnapshot(roundTrip(s), ctx());
    expect(p.ok && p.value.state.deposits).toEqual(deposits);
    expect(p.ok && p.warnings).toEqual([]);
    const old = parseSnapshot(roundTrip(makeSnapshot(state({ deposits: { "vanilla:bauxite_mine": { groups: [{ count: 2, quality: 80 }] } } }), "Старый", ctx())), ctx());
    expect(old.ok && old.warnings).toEqual([]);
  });

  it("состояние разбирается существующими парсерами хранилища: те же формы, что в targets.v2 и wrsr-chains:v1", () => {
    const st = state();
    const chain = parseChain(JSON.stringify({ targets: st.targets, recipe: st.recipe, exactLoad: st.exactLoadByResource }));
    expect(chain).toEqual({ targets: st.targets, recipe: st.recipe, exactLoad: st.exactLoadByResource, modes: st.modeByResource });
    const v1 = parseSaved(JSON.stringify({ year: st.year, quality: st.quality, excludeRaw: st.excludeRaw, exactLoad: st.exactLoad, excludeTreatmentChemicals: st.excludeTreatmentChemicals, deposits: st.deposits }));
    expect(chainStateOf(v1, chain)).toEqual(st);
  });
});

describe("requiredMods", () => {
  it("ITEM_ID модов Workshop из переопределений и залежей, по алфавиту, без повторов; vanilla, DLC и cwc — не моды", () => {
    expect(requiredMods({ recipe: { steel: "vanilla:steel_mill", coal: "dlc3:coal_processing", cement: "cwc:CementPlant" }, deposits: { "vanilla:coal_mine": { groups: [] } } })).toEqual([]);
    expect(
      requiredMods({ recipe: { a: "workshop:2/plant", b: "workshop:1/x", c: "workshop:2/other" }, deposits: { "workshop:2914240581/kopalnia_wegiel": { groups: [] }, nocolon: { groups: [] } } }),
    ).toEqual(["1", "2", "2914240581"]);
  });
});

it("очереди требуют формат 5 только в затронутых снимках и пакетах", () => {
  const F125 = "vanilla:personal_f125", T813 = "vanilla:open_t813_6x6tp";
  const queue = [F125, T813, F125].map((model, i) => ({ model, count: i + 1 }));
  const withQueue = makeSnapshot(state({ vehicleTargets: [{ model: F125, amount: "1", period: "buildings", queue }] }), "Очередь", ctx());
  const usual = makeSnapshot(state(), "Без очереди", ctx());
  expect(withQueue.version).toBe(5);
  expect(usual.version).toBe(4);
  const text = exportBundleText([usual, withQueue]);
  expect(JSON.parse(text).version).toBe(5);
  expect(JSON.parse(exportBundleText([usual])).version).toBe(4);
  const parsed = parseImportText(text, data, ctx());
  expect(parsed.ok).toBe(true);
  if (parsed.ok) expect(parsed.value[1]!.state.vehicleTargets[0]!.queue).toEqual(queue);
});

describe("разбор: отказы", () => {
  it("version 6 — отказ с понятным текстом", () => {
    const s = { ...(roundTrip(makeSnapshot(state(), "x", ctx())) as object), version: 6 };
    const p = parseSnapshot(s, ctx());
    expect(p).toEqual({ ok: false, error: { kind: "version", version: 6 } });
    const f = parseImportText(JSON.stringify(s), data, ctx());
    expect(f.ok).toBe(false);
    if (!f.ok) expect(parseErrorText(f.error, "ru")).toContain("5");
    const b = parseImportText(JSON.stringify({ format: BUNDLE_FORMAT, version: 6, chains: [] }), data, ctx());
    expect(b).toEqual({ ok: false, error: { kind: "version", version: 6 } });
  });

  it("файл не того формата — отказ с текстом; не JSON — отказ", () => {
    for (const text of [JSON.stringify({ targets: [] }), JSON.stringify({ format: "wrsr-wagons/x", version: 1 }), JSON.stringify({ format: CHAIN_FORMAT, version: 1 }), "[1]"]) {
      const f = parseImportText(text, data, ctx());
      expect(f).toEqual({ ok: false, error: { kind: "format" } });
    }
    expect(parseErrorText({ kind: "format" }, "ru")).toMatch(/не файл цепочки/);
    expect(parseImportText("{oops", data, ctx())).toEqual({ ok: false, error: { kind: "notJson" } });
    expect(parseErrorText({ kind: "notJson" }, "en")).toMatch(/JSON/);
  });
});

describe("разбор: что отбрасывается", () => {
  it("цель с неизвестным ресурсом и переопределение на неизвестное здание vanilla — с предупреждением; выбор на здании мода «в ожидании» сохраняется", () => {
    const st = state({
      targets: [...state().targets, { resource: "unobtainium", targetMode: "buildings", perDay: "1", buildings: "1" }],
      recipe: { steel: "vanilla:steel_mill_v2", ecomponents: "workshop:404/plant", plastics: "vanilla:steel_mill" },
      deposits: { "workshop:777:deep": { groups: [{ count: 3, quality: 70 }] }, "vanilla:gone_mine": { groups: [{ count: 1, quality: 50 }] } },
    });
    const s = makeSnapshot(st, "x", ctx());
    const f = parseImportText(exportChainText(s), data, ctx());
    expect(f.ok).toBe(true);
    if (!f.ok) return;
    const got = f.value[0]!.state;
    expect(got.targets.map((t) => t.resource)).toEqual(["steel", "ecomponents"]);
    expect(got.recipe).toEqual({ steel: "vanilla:steel_mill_v2", ecomponents: "workshop:404/plant" });
    expect(got.deposits).toEqual({ "workshop:777:deep": { groups: [{ count: 3, quality: 70 }] } });
    expect(f.warnings).toEqual([
      { kind: "unknownResource", resource: "unobtainium" },
      { kind: "unknownBuilding", resource: "plastics", building: "vanilla:steel_mill" },
      { kind: "unknownDepositBuilding", building: "vanilla:gone_mine" },
    ]);
    expect(warningText(f.warnings[0]!, data, "ru")).toContain("unobtainium");
    expect(warningText(f.warnings[1]!, data, "ru")).toContain("vanilla:steel_mill");
    expect(warningText(f.warnings[2]!, data, "ru")).toContain("vanilla:gone_mine");
  });

  it("неверные поля state — по правилам парсеров хранилища, каждое — предупреждение", () => {
    const raw = {
      format: CHAIN_FORMAT, version: 1, id: "a", name: "x", createdAt: "вчера", requiredMods: ["m", 5],
      state: {
        targets: [{ resource: "steel", targetMode: "perDay", perDay: "5", buildings: "1" }, { resource: "" }, 7],
        recipe: { steel: 5, ecomponents: "vanilla:eletronic_components_factory" },
        exactLoadByResource: "yes",
        excludeRaw: "no", exactLoad: true, excludeTreatmentChemicals: false, year: 1960, quality: "55",
        deposits: { "vanilla:coal_mine": { groups: [{ count: 0, quality: 50 }, { count: 2, quality: 60 }], rest: 200 } },
      },
    };
    const p = parseSnapshot(raw, ctx());
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    const s = p.value;
    expect(s.createdAt).toBe(NOW.toISOString());
    expect(s.requiredMods).toEqual(["m"]);
    expect(s.state).toMatchObject({
      targets: [{ resource: "steel", targetMode: "perDay", perDay: "5", buildings: "1" }],
      recipe: { ecomponents: "vanilla:eletronic_components_factory" },
      exactLoadByResource: {},
      excludeRaw: true, exactLoad: true, excludeTreatmentChemicals: false, year: "1960", quality: "55",
      deposits: { "vanilla:coal_mine": { groups: [{ count: 2, quality: 60 }] } },
    });
    expect(p.warnings).toEqual(expect.arrayContaining([
      { kind: "badTargets", count: 2 },
      { kind: "badField", field: "recipe" },
      { kind: "badField", field: "exactLoadByResource" },
      { kind: "badField", field: "excludeRaw" },
      { kind: "badField", field: "year" },
      { kind: "badDeposits", building: "vanilla:coal_mine" },
    ]));
    expect(warningText({ kind: "badField", field: "year" }, data, "ru")).toContain("Год");
  });

  it("пачка: неверная цепочка пропускается с предупреждением, остальные читаются", () => {
    const a = makeSnapshot(state(), "A", ctx());
    const text = JSON.stringify({ format: BUNDLE_FORMAT, version: 1, chains: [a, { format: CHAIN_FORMAT, version: 9, state: {} }, "x"] });
    const f = parseImportText(text, data, ctx());
    expect(f.ok && f.value.map((c) => c.name)).toEqual(["A"]);
    expect(f.ok && f.warnings).toEqual([
      { kind: "skippedChain", index: 1, error: { kind: "version", version: 9 } },
      { kind: "skippedChain", index: 2, error: { kind: "format" } },
    ]);
  });
});

describe("список в localStorage", () => {
  const store = new Map<string, string>();
  let writes = 0;
  let quota = false;
  const fake = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (quota) throw new Error("QuotaExceededError");
      writes++;
      store.set(k, v);
    },
    removeItem: (k: string) => store.delete(k),
  };
  const g = globalThis as { localStorage?: unknown };
  afterEach(() => {
    delete g.localStorage;
    store.clear();
    writes = 0;
    quota = false;
  });

  it("нет ключа → пусто и не «испорчен»; испорченный → пусто, unreadable", () => {
    expect(parseSavedChains(null, ctx())).toEqual({ chains: [], unreadable: false });
    expect(parseSavedChains("{oops", ctx())).toEqual({ chains: [], unreadable: true });
    expect(parseSavedChains(JSON.stringify({ list: [] }), ctx())).toEqual({ chains: [], unreadable: true });
    const a = makeSnapshot(state(), "A", ctx());
    const partly = parseSavedChains(JSON.stringify({ chains: [a, { format: "x" }] }), ctx());
    expect(partly.chains.map((c) => c.id)).toEqual([a.id]);
    expect(partly.unreadable).toBe(true);
  });

  it("испорченный ключ не перезаписывается чтением — только явной записью", () => {
    g.localStorage = fake;
    store.set(SAVED_CHAINS_KEY, "{oops");
    const r = readSavedChains();
    expect(r).toEqual({ chains: [], unreadable: true });
    expect(writes).toBe(0);
    expect(store.get(SAVED_CHAINS_KEY)).toBe("{oops");
    // первое явное сохранение пользователя
    const { chains } = saveAsNew(r.chains, state(), "A", ctx());
    expect(writeSavedChains(chains)).toBe(true);
    expect(parseSavedChains(store.get(SAVED_CHAINS_KEY)!, ctx())).toEqual({ chains, unreadable: false });
  });

  it("ошибка записи (квота) → false, список в памяти не трогается; localStorage недоступен — пусто, не «испорчен»", () => {
    g.localStorage = fake;
    quota = true;
    const { chains } = saveAsNew([], state(), "A", ctx());
    expect(writeSavedChains(chains)).toBe(false);
    expect(chains).toHaveLength(1);
    delete g.localStorage;
    expect(readSavedChains()).toEqual({ chains: [], unreadable: false });
    expect(writeSavedChains(chains)).toBe(false);
  });

  it("serializeSavedChains — { chains: [...] }", () => {
    const a = makeSnapshot(state(), "A", ctx());
    expect(JSON.parse(serializeSavedChains([a]))).toEqual({ chains: [roundTrip(a)] });
  });
});

describe("действия", () => {
  it("сохранить как новую — в начало; перезаписать — тот же id и createdAt, новый updatedAt и состояние", () => {
    const a = saveAsNew([], state(), "A", ctx());
    const b = saveAsNew(a.chains, state({ year: "2000" }), "B", ctx());
    expect(b.chains.map((c) => c.name)).toEqual(["B", "A"]);
    const later = new Date("2026-12-06T08:00:00.000Z");
    const over = overwriteChain(b.chains, a.snapshot.id, state({ year: "1990" }), { ...ctx(), now: later });
    const got = over.find((c) => c.id === a.snapshot.id)!;
    expect(got).toMatchObject({ id: a.snapshot.id, name: "A", createdAt: NOW.toISOString(), updatedAt: later.toISOString() });
    expect(got.state.year).toBe("1990");
    expect(sortChains(over).map((c) => c.name)).toEqual(["A", "B"]);
  });

  it("переименовать (updatedAt не меняется, пустое имя — без изменений), удалить", () => {
    const { chains, snapshot } = saveAsNew([], state(), "A", ctx());
    expect(renameChain(chains, snapshot.id, "  Новое ")[0]).toMatchObject({ name: "Новое", updatedAt: snapshot.updatedAt });
    expect(renameChain(chains, snapshot.id, "  ")[0]!.name).toBe("A");
    expect(removeChain(chains, snapshot.id)).toEqual([]);
  });

  it("имя по умолчанию — две цели и число остальных, до 40 символов", () => {
    expect(defaultChainName(data, [{ resource: "steel" }, { resource: "ecomponents" }], "ru")).toBe("Сталь, Электродетали");
    const long = defaultChainName(data, ["steel", "ecomponents", "eletronics", "plastics", "chemicals"].map((resource) => ({ resource })), "ru");
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long).toBe("Сталь, Электродетали +3");
    expect(defaultChainName(data, [], "ru", ["А".repeat(60), "Б".repeat(55), "В"])).toMatch(/^А+…, Б+… \+1$/);
  });

  it("имя одной цели учитывает режим и единицы", () => {
    const steel = { resource: "steel", targetMode: "perDay" as const, perDay: "45,5" };
    expect(defaultChainName(data, [steel], "ru")).toBe("Сталь — 45,5 т/день");
    expect(defaultChainName(data, [steel], "en")).toBe("Steel — 45.5 t/day");
    expect(defaultChainName(data, [{ ...steel, perDay: "1.125" }], "ru")).toBe("Сталь — 1,125 т/день");
    expect(defaultChainName(data, [{ ...steel, perDay: "1e90" }], "ru").length).toBeLessThanOrEqual(40);
    expect(defaultChainName(data, [{ ...steel, resource: "water" }], "ru")).toBe("Вода — 45,5 м³/сут.");
    expect(defaultChainName(data, [{ ...steel, perDay: "" }], "ru")).toBe("Сталь");
    const buildings = { resource: "steel", targetMode: "buildings" as const, buildings: "2" };
    expect(defaultChainName(data, [buildings], "ru")).toBe("Сталь — 2 завода");
    expect(defaultChainName(data, [{ ...buildings, resource: "oil" }], "ru")).toBe("Нефть — 2 здания");
    const model = { model: "test", period: "month" as const, amount: "3" };
    expect(defaultChainName(data, [], "ru", ["Ф-125П"], [model])).toBe("Ф-125П — 3 шт/мес");
    const name = defaultChainName(data, [], "ru", ["А".repeat(80)], [{ ...model, period: "year" }]);
    expect(name.length).toBe(40);
    expect(name.endsWith("… — 3 шт/год")).toBe(true);
  });

  it("импорт: совпал id — новый id; совпало имя — «Имя (2)», «Имя (3)»", () => {
    const a = makeSnapshot(state(), "Сталь", { ...ctx(), newId: () => "same" });
    const list = [a];
    const incoming = [{ ...a }, { ...a, id: "other" }];
    const r = importChains(list, incoming, () => `new-${++n}`);
    expect(r.added.map((c) => c.name)).toEqual(["Сталь (2)", "Сталь (3)"]);
    expect(r.added[0]!.id).not.toBe("same");
    expect(r.added[1]!.id).toBe("other");
    expect(new Set(r.chains.map((c) => c.id)).size).toBe(3);
  });
});

describe("уникальные имена (2.3.0, S-52, P-15)", () => {
  it("«Сохранить как…» с занятым именем — «Имя (2)», «Имя (3)»", () => {
    const a = saveAsNew([], state(), "Сталь", ctx());
    const b = saveAsNew(a.chains, state(), "Сталь", ctx());
    const c = saveAsNew(b.chains, state(), " Сталь ", ctx());
    expect(b.snapshot.name).toBe("Сталь (2)");
    expect(c.snapshot.name).toBe("Сталь (3)");
    expect(saveAsNew(c.chains, state(), "Другая", ctx()).snapshot.name).toBe("Другая");
  });
  it("пустое имя — запасное «Без названия», тоже с номером; безымянная в списке занимает запасное имя", () => {
    const first = saveAsNew([], state(), "", ctx(), "Без названия");
    expect(first.snapshot.name).toBe("Без названия");
    expect(saveAsNew(first.chains, state(), "  ", ctx(), "Без названия").snapshot.name).toBe("Без названия (2)");
    const nameless = [makeSnapshot(state(), "", ctx())];
    expect(saveAsNew(nameless, state(), "", ctx(), "Без названия").snapshot.name).toBe("Без названия (2)");
  });
  it("без запасного имени пустое остаётся пустым (прежнее поведение)", () => {
    expect(saveAsNew([], state(), "", ctx()).snapshot.name).toBe("");
  });
  it("импорт безымянных: «Без названия», «Без названия (2)»", () => {
    const empty = makeSnapshot(state(), "", ctx());
    const r = importChains([], [empty, { ...empty, id: "x" }], () => `n-${++n}`, "Без названия");
    expect(r.added.map((c) => c.name)).toEqual(["Без названия", "Без названия (2)"]);
    expect(importChains([], [empty], () => "z").added[0]!.name).toBe("");
  });
});

describe("«изменено»", () => {
  const v1: Saved = { lang: "ru", theme: "dark", tab: "buildings", showWater: false, year: "1975", quality: "70", excludeRaw: false, exactLoad: false, excludeTreatmentChemicals: true, deposits: state().deposits };
  const chain = { targets: state().targets, recipe: state().recipe, exactLoad: state().exactLoadByResource };
  const saved = makeSnapshot(chainStateOf(v1, chain), "A", ctx()).state;

  it("то же состояние → не изменено; порядок ключей не важен", () => {
    const shuffled = { ...saved, deposits: Object.fromEntries(Object.entries(saved.deposits).reverse()), recipe: { ...saved.recipe } };
    expect(isChainModified(chainStateOf(v1, chain), saved)).toBe(false);
    expect(isChainModified(shuffled, saved)).toBe(false);
  });

  it("меняется при правке цели, года, залежей", () => {
    expect(isChainModified(chainStateOf(v1, { ...chain, targets: [{ ...chain.targets[0]!, perDay: "50" }, chain.targets[1]!] }), saved)).toBe(true);
    expect(isChainModified(chainStateOf({ ...v1, year: "1976" }, chain), saved)).toBe(true);
    expect(isChainModified(chainStateOf({ ...v1, deposits: {} }, chain), saved)).toBe(true);
  });

  it("не меняется при смене темы, языка, вкладки, воды на схеме, техники карьеров, качества воды скважин", () => {
    // Техника карьеров и качество воды — в settings.v1, в состояние цепочки не входят вовсе.
    const other: Saved = { ...v1, lang: "en", theme: "light", tab: "scheme", showWater: true, schemePanelCollapsed: false, machines: { "vanilla:gravelmine": { vehicleId: "x", count: 3 } } };
    expect(isChainModified(chainStateOf(other, chain), saved)).toBe(false);
  });

  it("переопределение, совпавшее с умолчанием (pruneRecipe), и «без излишков», совпавшее с общим, — не изменение", () => {
    const withDefault = chainStateOf(v1, { ...chain, recipe: { ...chain.recipe, plastics: "vanilla:plastics_factory" } });
    const prune = (r: Record<string, string>) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "plastics"));
    expect(isChainModified(withDefault, saved)).toBe(true);
    expect(isChainModified(withDefault, saved, prune)).toBe(false);
    expect(isChainModified(chainStateOf(v1, { ...chain, exactLoad: { ...chain.exactLoad, plastics: false } }), saved)).toBe(false);
  });
});

describe("загрузка в хранилище", () => {
  it("меняются только поля снимка и currentChainId; остальные поля wrsr-chains:v1 не трогаются", () => {
    const v1: Saved = {
      lang: "en", theme: "dark", tab: "scheme", showWater: true, schemePanelCollapsed: false, machines: { m: { vehicleId: "v", count: 2 } },
      year: "1960", quality: "60", excludeRaw: true, exactLoad: true, excludeTreatmentChemicals: false, deposits: {}, currentChainId: "old",
    };
    const s = makeSnapshot(state(), "A", ctx());
    const { v1: next, targetsV2 } = applySnapshot(v1, s);
    expect(next).toEqual({
      lang: "en", theme: "dark", tab: "scheme", showWater: true, schemePanelCollapsed: false, machines: { m: { vehicleId: "v", count: 2 } },
      year: "1975", quality: "70", excludeRaw: false, exactLoad: false, excludeTreatmentChemicals: true, deposits: s.state.deposits, wastePath: s.state.wastePath, utilities: s.state.utilities, currentChainId: s.id,
    });
    expect(parseChain(targetsV2)).toEqual({ targets: s.state.targets, recipe: s.state.recipe, exactLoad: s.state.exactLoadByResource, modes: s.state.modeByResource });
    // и обратно: v1 + targets.v2 → то же состояние, что в снимке
    expect(chainStateOf(parseSaved(JSON.stringify(next)), parseChain(targetsV2))).toEqual(s.state);
    expect(parseSaved(JSON.stringify(next)).currentChainId).toBe(s.id);
  });
});

describe("экспорт", () => {
  it("имя файла: буквы любого языка, цифры, пробел, «-», «_»; пробелы → «-»", () => {
    expect(chainFileName("Сталь, электроника: 2 зд.")).toBe("wrsr-chain-Сталь-электроника-2-зд.json");
    expect(chainFileName("Steel_mill -  v2")).toBe("wrsr-chain-Steel_mill---v2.json");
    expect(chainFileName("Ocel č. 1")).toBe("wrsr-chain-Ocel-č-1.json");
    expect(chainFileName("!!!")).toBe("wrsr-chain.json");
    expect(bundleFileName(new Date(2026, 11, 5, 23, 59))).toBe("wrsr-chains-2026-12-05.json");
  });

  it.each([1, 2, 3])("S-127: импорт снимка и пакета версии %i, повторная запись в версии 4", version => {
    const snapshot = { ...makeSnapshot(state(), "A", ctx()), version };
    for (const payload of [snapshot, { format: BUNDLE_FORMAT, version, chains: [snapshot] }]) {
      const parsed = parseImportText(JSON.stringify(payload), data, ctx());
      if (!parsed.ok) throw new Error(parsed.error.kind);
      expect(parsed.value).toHaveLength(1);
      expect(JSON.parse(exportChainText(parsed.value[0]!)).version).toBe(4);
      expect(JSON.parse(exportBundleText(parsed.value)).version).toBe(4);
    }
  });

  it("одна цепочка — сам снимок; все — пачка; импорт принимает оба вида", () => {
    const a = makeSnapshot(state(), "A", ctx());
    const b = makeSnapshot(state({ year: "2000" }), "B", ctx());
    expect(JSON.parse(exportChainText(a))).toEqual(roundTrip(a));
    const bundle = JSON.parse(exportBundleText([a, b])) as { format: string; version: number; chains: unknown[] };
    expect(bundle).toMatchObject({ format: BUNDLE_FORMAT, version: 4 });
    expect(bundle.chains).toHaveLength(2);
    const f = parseImportText(exportBundleText([a, b]), data, ctx());
    expect(f.ok && f.value).toEqual([a, b]);
  });
});

// ---------------------------------------------------------------------------
// Цели-техника в снимке (2.2.0, этап «Техника», шаг 4, этап 6; план п. 5, 7)
// ---------------------------------------------------------------------------

describe("цели-техника в снимке", () => {
  const catalog = JSON.parse(readFileSync("public/data/vehicles.json", "utf8")) as VehiclesFile;
  const F125 = "vanilla:personal_f125";
  const T813 = "vanilla:open_t813_6x6tp";
  const HORSE = "dlc3:h_bus1";
  const veh = (model: string, amount = "30", period: VehicleTargetInput["period"] = "month"): VehicleTargetInput => ({ model, amount, period });
  const withVeh = (vehicleTargets: VehicleTargetInput[], patch: Partial<ChainSnapshotState> = {}) => state({ vehicleTargets, recipe: { steel: "vanilla:steel_mill_v2", "line:vehicle": "dlc3:production_vehicle" }, ...patch });
  /** Снимок, у которого state заменён «сырым» объектом (как в файле). */
  const rawSnap = (st: Record<string, unknown>) => ({ ...roundTrip(makeSnapshot(state(), "X", ctx())) as object, state: st });
  const rawState = (patch: Record<string, unknown>) => ({ ...(roundTrip(makeSnapshot(state(), "X", ctx())) as { state: Record<string, unknown> }).state, ...patch });

  it("модели фикстур есть в каталоге: F 125p и T 813 считаются, гужевой автобус — нет", () => {
    expect(catalog.vehicles.find((v) => v.id === F125)?.status).toBe("ok");
    expect(catalog.vehicles.find((v) => v.id === T813)?.status).toBe("ok");
    expect(catalog.vehicles.find((v) => v.id === HORSE)?.status).not.toBe("ok");
  });

  it("старый снимок 2.1.0 без vehicleTargets → [], без предупреждений", () => {
    const old = rawSnap(rawState({}));
    delete (old.state as Record<string, unknown>).vehicleTargets;
    expect("vehicleTargets" in old.state).toBe(false);
    const p = parseSnapshot(old, ctx());
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.warnings).toEqual([]);
    expect(p.value.state.vehicleTargets).toEqual([]);
    expect(resolveSnapshot(data, p.value).warnings).toEqual([]);
    expect(checkVehicles(catalog, p.value.state)).toEqual({ state: p.value.state, warnings: [] });
  });

  it("режим «зданий» сохраняется и читается; старые month / year грузятся без изменений", () => {
    const list = [veh(F125, "2", "buildings"), veh(T813, "30", "month"), veh(T813, "12", "year")];
    const p = parseSnapshot(rawSnap(rawState({ vehicleTargets: list })), ctx());
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.warnings).toEqual([]);
    expect(p.value.state.vehicleTargets).toEqual([veh(F125, "2", "buildings"), veh(T813, "30", "month"), veh(T813, "12", "year")]);
    const s = makeSnapshot(withVeh([{ ...veh(F125, "2", "buildings"), key: 1 } as VehicleTargetInput]), "A", ctx());
    expect(s.state.vehicleTargets).toEqual([veh(F125, "2", "buildings")]);
  });

  it("снимок пишет vehicleTargets той же формы, что targets.v2.vehicles (лишние поля строк отбрасываются); версия формата — 4", () => {
    const s = makeSnapshot(withVeh([{ ...veh(F125), key: 7 } as VehicleTargetInput]), "A", ctx());
    expect(s.version).toBe(4);
    expect(s.state.vehicleTargets).toEqual([veh(F125)]);
    expect(JSON.parse(applySnapshot({}, s).targetsV2)).toMatchObject({ vehicles: [veh(F125)] });
  });

  it("круг: сохранить → экспорт → импорт → то же состояние (с техникой и recipe line:k)", () => {
    const st = withVeh([veh(F125), veh(T813, "12", "year")]);
    const a = makeSnapshot(st, "Техника", ctx());
    const f = parseImportText(exportChainText(a), data, ctx());
    expect(f.ok).toBe(true);
    if (!f.ok) return;
    expect(f.warnings).toEqual([]);
    expect(f.value).toEqual([a]);
    expect(f.value[0]!.state.recipe["line:vehicle"]).toBe("dlc3:production_vehicle");
    const v = resolveSnapshotVehicles(catalog, f.value[0]!);
    expect(v.warnings).toEqual([]);
    expect(v.snapshot).toBe(f.value[0]);
    // и пачкой
    const b = parseImportText(exportBundleText([a]), data, ctx());
    expect(b.ok && b.value).toEqual([a]);
    // и через хранилище текущей цепочки
    const { v1, targetsV2 } = applySnapshot({}, a);
    expect(chainStateOf(v1, parseChain(targetsV2))).toEqual(a.state);
  });

  it("поле не список → badField: vehicleTargets, целей-техника нет", () => {
    const p = parseSnapshot(rawSnap(rawState({ vehicleTargets: { model: F125 } })), ctx());
    expect(p.ok && p.warnings).toEqual([{ kind: "badField", field: "vehicleTargets" }]);
    expect(p.ok && p.value.state.vehicleTargets).toEqual([]);
    expect(warningText({ kind: "badField", field: "vehicleTargets" }, data, "ru")).toBe("«Цели-техника»: неверное значение, взято по умолчанию");
  });

  it("неверные записи отбрасываются → badVehicleTargets: N; число в amount приводится к строке", () => {
    const list = [veh(F125), { model: "", amount: "1", period: "month" }, { model: T813, amount: "1", period: "week" }, { model: T813, amount: true, period: "month" }, null, { model: T813, amount: 2, period: "year" }];
    const p = parseSnapshot(rawSnap(rawState({ vehicleTargets: list })), ctx());
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.warnings).toEqual([{ kind: "badVehicleTargets", count: 4 }]);
    expect(p.value.state.vehicleTargets).toEqual([veh(F125), veh(T813, "2", "year")]);
    expect(warningText(p.warnings[0]!, data, "ru")).toBe("неверных целей-техники: 4");
  });

  it("больше 10 → обрезка + tooManyVehicleTargets", () => {
    const ids = catalog.vehicles.filter((v) => v.status === "ok").slice(0, 12).map((v) => v.id);
    const p = parseSnapshot(rawSnap(rawState({ vehicleTargets: ids.map((id) => veh(id)) })), ctx());
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.warnings).toEqual([{ kind: "tooManyVehicleTargets", max: 10 }]);
    expect(p.value.state.vehicleTargets.map((v) => v.model)).toEqual(ids.slice(0, 10));
    expect(warningText(p.warnings[0]!, data, "en")).toBe("more than 10 vehicle targets, the rest dropped");
  });

  it("неизвестная модель → удалена + unknownVehicle; «не считается» → остаётся + vehicleNotComputed", () => {
    const st = withVeh([veh("vanilla:no_such_model"), veh(HORSE, "2"), veh(F125)]);
    const r = checkVehicles(catalog, st);
    expect(r.state.vehicleTargets).toEqual([veh(HORSE, "2"), veh(F125)]);
    expect(r.state.targets).toEqual(st.targets);
    expect(r.warnings).toEqual([
      { kind: "unknownVehicle", model: "vanilla:no_such_model" },
      { kind: "vehicleNotComputed", model: HORSE, codes: ["noFormula"] },
    ]);
    expect(warningText(r.warnings[0]!, data, "ru")).toBe("Модели vanilla:no_such_model нет в данных игры — цель удалена.");
    expect(warningText(r.warnings[1]!, data, "ru", { name: () => "Автобус", reason: () => "гужевой транспорт: формулы расхода нет" })).toBe(
      "Автобус: расход не известен (гужевой транспорт: формулы расхода нет), цель не учтена.",
    );
    // Сверка с данными игры (checkState) цели-технику не трогает: каталог — отдельно.
    expect(resolveSnapshot(data, makeSnapshot(st, "A", ctx())).snapshot.state.vehicleTargets).toEqual(st.vehicleTargets);
  });

  it("цепочка только из техники: сохраняется и читается без цели по умолчанию; все модели неизвестны — цель по умолчанию + noTargets", () => {
    const only = withVeh([veh(F125)], { targets: [] });
    const a = makeSnapshot(only, "", ctx());
    const p = parseSnapshot(roundTrip(a), ctx());
    expect(p.ok && p.warnings).toEqual([]);
    expect(p.ok && p.value.state.targets).toEqual([]);
    const r = p.ok ? resolveSnapshot(data, p.value) : null;
    expect(r?.warnings).toEqual([]);
    expect(r?.snapshot.state.targets).toEqual([]);
    expect(r?.snapshot.state.vehicleTargets).toEqual([veh(F125)]);
    const gone = checkVehicles(catalog, withVeh([veh("vanilla:no_such_model")], { targets: [] }));
    expect(gone.state.vehicleTargets).toEqual([]);
    expect(gone.state.targets).toEqual([{ resource: "ecomponents", targetMode: "buildings", perDay: "10", buildings: "1" }]);
    expect(gone.warnings.map((w) => w.kind)).toEqual(["unknownVehicle", "noTargets"]);
    // Ни ресурсов, ни техники в файле — как раньше: цель по умолчанию + noTargets.
    const none = parseSnapshot(rawSnap(rawState({ targets: [], vehicleTargets: [] })), ctx());
    expect(none.ok && none.warnings).toEqual([{ kind: "noTargets" }]);
  });

  it("«изменено» видит смену количества, периода, модели и порядка; то же — не изменено", () => {
    const saved = makeSnapshot(withVeh([veh(F125), veh(T813, "1")]), "A", ctx()).state;
    const cur = (vs: VehicleTargetInput[]) => withVeh(vs);
    expect(isChainModified(cur([veh(F125), veh(T813, "1")]), saved)).toBe(false);
    expect(isChainModified(cur([veh(F125, "31"), veh(T813, "1")]), saved)).toBe(true);
    expect(isChainModified(cur([veh(F125, "30", "year"), veh(T813, "1")]), saved)).toBe(true);
    expect(isChainModified(cur([veh(HORSE), veh(T813, "1")]), saved)).toBe(true);
    expect(isChainModified(cur([veh(T813, "1"), veh(F125)]), saved)).toBe(true);
    expect(isChainModified(cur([veh(F125)]), saved)).toBe(true);
    // Снимок 2.1.0 (поля нет) и текущее состояние без техники — не изменено.
    const old = { ...state() } as Partial<ChainSnapshotState>;
    delete old.vehicleTargets;
    expect(isChainModified(state(), old as ChainSnapshotState)).toBe(false);
  });

  it("имя по умолчанию: названия целей-ресурсов, затем моделей, через «, »; только техника — модели", () => {
    expect(defaultChainName(data, [{ resource: "steel" }], "ru", ["Ф-125П", "Т-813"])).toBe("Сталь, Ф-125П +1");
    expect(defaultChainName(data, [], "ru", ["Ф-125П"])).toBe("Ф-125П");
    expect(defaultChainName(data, [{ resource: "steel" }, { resource: "ecomponents" }], "ru", ["Ф-125П", "Т-813 6х6 (бортовой)"])).toBe("Сталь, Электродетали +2");
  });
});

describe("заголовки предупреждений загрузки", () => {
  const ws = [
    { kind: "unknownVehicle", model: "a" },
    { kind: "vehicleNotComputed", model: "b" },
    { kind: "tooManyVehicleTargets", max: 3 },
  ] as const;
  for (const [name, t] of [["ru", ru], ["en", en]] as const) {
    it(`${name}: «не считается» — под своим заголовком, не под «отброшено»`, () => {
      const items = groupedWarningItems(ws, t, (w) => w.kind);
      expect(items).toEqual([t.chainsWarnTitle, "unknownVehicle", "tooManyVehicleTargets", t.chainsKeptTitle, "vehicleNotComputed"]);
      expect(t.chainsKeptTitle).not.toBe(t.chainsWarnTitle);
    });
  }
  it("пустая группа — без заголовка", () => {
    expect(groupedWarningItems([{ kind: "vehicleNotComputed", model: "b" }], ru, () => "x")).toEqual([ru.chainsKeptTitle, "x"]);
    expect(groupedWarningItems([{ kind: "unknownVehicle", model: "a" }], ru, () => "x")).toEqual([ru.chainsWarnTitle, "x"]);
  });
});

describe("путь переработки мусора в снимке (формат 2, 2.4.0)", () => {
  const v1Snapshot = () => {
    const s = roundTrip(makeSnapshot(state(), "Старая", ctx())) as { version: number; state: Record<string, unknown> };
    s.version = 1;
    delete s.state.wastePath;
    delete s.state.utilities;
    return s;
  };

  it("миграция: снимок формата 1 без wastePath — значения по умолчанию, без предупреждений; после сохранения — версия 4", () => {
    const p = parseSnapshot(v1Snapshot(), ctx());
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.warnings).toEqual([]);
    expect(p.value.version).toBe(4);
    expect(p.value.state.wastePath).toEqual({ incinerator: "vanilla:incinerator_big", dump: "vanilla:waste_storage_basic_big", primarySorting: false, primarySortingBio: false });
    // Старое сохранение не выглядит изменённым: путь по умолчанию совпадает с текущим по умолчанию.
    expect(isChainModified(p.value.state, state())).toBe(false);
    // Старый список в localStorage читается целиком.
    expect(parseSavedChains(JSON.stringify({ chains: [v1Snapshot()] }), ctx()).unreadable).toBe(false);
  });

  it("выбор сохраняется и читается обратно", () => {
    const wastePath = { incinerator: "dlc3:incinerator", dump: "vanilla:waste_storage_crane_big_rail", primarySorting: true, primarySortingBio: true };
    const s = makeSnapshot(state({ wastePath }), "A", ctx());
    const p = parseImportText(exportChainText(s), data, ctx());
    expect(p.ok && p.value[0]!.state.wastePath).toEqual(wastePath);
    expect(p.ok && p.warnings).toEqual([]);
    // Текущее состояние (wrsr-chains:v1) — то же.
    expect(parseSaved(JSON.stringify({ wastePath })).wastePath).toEqual(wastePath);
    expect(isChainModified(state({ wastePath }), state())).toBe(true);
  });

  it("неверное поле — по умолчанию и предупреждение; неизвестная печь — по умолчанию и «нет в данных»", () => {
    const bad = roundTrip(makeSnapshot(state(), "B", ctx())) as { state: Record<string, unknown> };
    bad.state.wastePath = { incinerator: 5, primarySorting: true };
    const p = parseSnapshot(bad, ctx());
    expect(p.ok && p.value.state.wastePath).toEqual({ incinerator: "vanilla:incinerator_big", dump: "vanilla:waste_storage_basic_big", primarySorting: true, primarySortingBio: false });
    expect(p.ok && p.warnings).toEqual([{ kind: "badField", field: "wastePath" }]);
    expect(warningText({ kind: "badField", field: "wastePath" }, data, "ru")).toContain("Переработка мусора");

    const unknown = makeSnapshot(state({ wastePath: { incinerator: "x:none", dump: "vanilla:muddy_landfill", primarySorting: false, primarySortingBio: false } }), "C", ctx());
    const r = resolveSnapshot(data, unknown);
    expect(r.snapshot.state.wastePath).toEqual({ incinerator: "vanilla:incinerator_big", dump: "vanilla:waste_storage_basic_big", primarySorting: false, primarySortingBio: false });
    expect(r.warnings).toEqual([{ kind: "unknownWasteBuilding", building: "x:none" }, { kind: "unknownWasteBuilding", building: "vanilla:muddy_landfill" }]);
    expect(warningText(r.warnings[0]!, data, "en")).toContain("x:none");
  });

  it("parseSaved: неверный wastePath — нет поля", () => {
    expect(parseSaved(JSON.stringify({ wastePath: "big" })).wastePath).toBeUndefined();
  });
});

describe("здания сводки «Что подключить» в снимке (формат 3, шаг 6)", () => {
  const v2Snapshot = () => {
    const s = roundTrip(makeSnapshot(state(), "Старая", ctx())) as { version: number; state: Record<string, unknown> };
    s.version = 2;
    delete s.state.utilities;
    return s;
  };
  const DEF = { power: "vanilla:powerplant_coal_v2", sewage: "vanilla:sewage_treatment_big" };

  it("миграция: снимок формата 2 без utilities — по умолчанию (угольная vanilla, большая очистная), без предупреждений", () => {
    const p = parseSnapshot(v2Snapshot(), ctx());
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.warnings).toEqual([]);
    expect(p.value.version).toBe(4);
    expect(p.value.state.utilities).toEqual(DEF);
    expect(isChainModified(p.value.state, state())).toBe(false);
    expect(parseSavedChains(JSON.stringify({ chains: [v2Snapshot()] }), ctx()).unreadable).toBe(false);
  });

  it("выбор сохраняется и читается обратно (снимок и текущее состояние)", () => {
    const utilities = { power: "dlc3:power_plant_nuclear_single_reactor", sewage: "vanilla:sewage_treatment_small" };
    const s = makeSnapshot(state({ utilities }), "A", ctx());
    const p = parseImportText(exportChainText(s), data, ctx());
    expect(p.ok && p.value[0]!.state.utilities).toEqual(utilities);
    expect(p.ok && p.warnings).toEqual([]);
    expect(parseSaved(JSON.stringify({ utilities })).utilities).toEqual(utilities);
    expect(isChainModified(state({ utilities }), state())).toBe(true);
  });

  it("неверное поле — по умолчанию и предупреждение; ветряк и неизвестное здание — по умолчанию и «нет в данных»", () => {
    const bad = roundTrip(makeSnapshot(state(), "B", ctx())) as { state: Record<string, unknown> };
    bad.state.utilities = { power: 7, sewage: "vanilla:sewage_treatment_small" };
    const p = parseSnapshot(bad, ctx());
    expect(p.ok && p.value.state.utilities).toEqual({ ...DEF, sewage: "vanilla:sewage_treatment_small" });
    expect(p.ok && p.warnings).toEqual([{ kind: "badField", field: "utilities" }]);
    expect(warningText({ kind: "badField", field: "utilities" }, data, "ru")).toContain("Коммуникации");

    const unknown = makeSnapshot(state({ utilities: { power: "vanilla:powerplant_wind2", sewage: "x:none" } }), "C", ctx());
    const r = resolveSnapshot(data, unknown);
    expect(r.snapshot.state.utilities).toEqual(DEF);
    expect(r.warnings).toEqual([{ kind: "unknownUtilityBuilding", building: "vanilla:powerplant_wind2" }, { kind: "unknownUtilityBuilding", building: "x:none" }]);
    expect(warningText(r.warnings[0]!, data, "en")).toContain("powerplant_wind2");
  });

  it("миграция (шаг 6б): прежнее поле скважины `well` игнорируется без предупреждения; вкладка «disposal» читается как «utilities»", () => {
    const s = roundTrip(makeSnapshot(state(), "W", ctx())) as { state: Record<string, unknown> };
    s.state.utilities = { power: "vanilla:powerplant_gas", sewage: "vanilla:sewage_treatment_small", well: "dlc3:water_well" };
    const p = parseSnapshot(s, ctx());
    expect(p.ok && p.warnings).toEqual([]);
    expect(p.ok && p.value.state.utilities).toEqual({ power: "vanilla:powerplant_gas", sewage: "vanilla:sewage_treatment_small" });
    expect(parseSaved(JSON.stringify({ utilities: s.state.utilities })).utilities).toEqual({ power: "vanilla:powerplant_gas", sewage: "vanilla:sewage_treatment_small" });
    // Название вкладки не хранится: только id; старый id «disposal» — это «Коммуникации», раздел запоминается отдельно.
    expect(parseSaved(JSON.stringify({ tab: "disposal" })).tab).toBe("utilities");
    expect(parseSaved(JSON.stringify({ tab: "utilities", utilitiesSection: "water" }))).toMatchObject({ tab: "utilities", utilitiesSection: "water" });
    expect(parseSaved(JSON.stringify({ utilitiesSection: "wells" })).utilitiesSection).toBeUndefined();
    expect(parseSaved(JSON.stringify({})).utilitiesSection).toBeUndefined();
  });

  it("parseSaved: неверный utilities — нет поля", () => {
    expect(parseSaved(JSON.stringify({ utilities: "coal" })).utilities).toBeUndefined();
  });
});
