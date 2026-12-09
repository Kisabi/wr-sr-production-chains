// Сохранённые цепочки (v2, этап 2): снимок, разбор, список в localStorage, действия, «изменено», экспорт.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import type { GameData } from "../src/core";
import {
  applySnapshot,
  bundleFileName,
  BUNDLE_FORMAT,
  chainFileName,
  chainStateOf,
  CHAIN_FORMAT,
  defaultChainName,
  exportBundleText,
  exportChainText,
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
  saveAsNew,
  SAVED_CHAINS_KEY,
  serializeSavedChains,
  sortChains,
  warningText,
  writeSavedChains,
  type ChainSnapshot,
  type ChainSnapshotState,
} from "../src/ui/savedChains";
import { parseSaved, type Saved } from "../src/ui/storage";
import { parseChain } from "../src/ui/targets";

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
  ...patch,
});
const roundTrip = (s: ChainSnapshot) => JSON.parse(JSON.stringify(s)) as unknown;

describe("снимок", () => {
  it("поля снимка: format, version, id, имя, даты ISO, dataBuild из data.json, requiredMods, state", () => {
    const s = makeSnapshot(state(), "  Сталь  ", ctx());
    expect(s).toMatchObject({ format: CHAIN_FORMAT, version: 1, name: "Сталь", createdAt: NOW.toISOString(), updatedAt: NOW.toISOString(), dataBuild: data.gameBuild });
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

describe("разбор: отказы", () => {
  it("version 2 — отказ с понятным текстом", () => {
    const s = { ...(roundTrip(makeSnapshot(state(), "x", ctx())) as object), version: 2 };
    const p = parseSnapshot(s, ctx());
    expect(p).toEqual({ ok: false, error: { kind: "version", version: 2 } });
    const f = parseImportText(JSON.stringify(s), data, ctx());
    expect(f.ok).toBe(false);
    if (!f.ok) expect(parseErrorText(f.error, "ru")).toContain("2");
    const b = parseImportText(JSON.stringify({ format: BUNDLE_FORMAT, version: 3, chains: [] }), data, ctx());
    expect(b).toEqual({ ok: false, error: { kind: "version", version: 3 } });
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

  it("имя по умолчанию — названия целей через «, », до 40 символов", () => {
    expect(defaultChainName(data, [{ resource: "steel" }, { resource: "ecomponents" }], "ru")).toBe("Сталь, Электродетали");
    const long = defaultChainName(data, ["steel", "ecomponents", "eletronics", "plastics", "chemicals"].map((resource) => ({ resource })), "ru");
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long.endsWith("…")).toBe(true);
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
      year: "1975", quality: "70", excludeRaw: false, exactLoad: false, excludeTreatmentChemicals: true, deposits: s.state.deposits, currentChainId: s.id,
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

  it("одна цепочка — сам снимок; все — пачка; импорт принимает оба вида", () => {
    const a = makeSnapshot(state(), "A", ctx());
    const b = makeSnapshot(state({ year: "2000" }), "B", ctx());
    expect(JSON.parse(exportChainText(a))).toEqual(roundTrip(a));
    const bundle = JSON.parse(exportBundleText([a, b])) as { format: string; version: number; chains: unknown[] };
    expect(bundle).toMatchObject({ format: BUNDLE_FORMAT, version: 1 });
    expect(bundle.chains).toHaveLength(2);
    const f = parseImportText(exportBundleText([a, b]), data, ctx());
    expect(f.ok && f.value).toEqual([a, b]);
  });
});
