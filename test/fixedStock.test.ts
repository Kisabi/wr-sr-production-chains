import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { calculateChain, parseStatsRecords, summarizeStats, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { buildChainInput } from "../src/ui/chainInput";
import { mergeLibrary } from "../src/ui/chainWrites";
import { effectiveStock, freezeStock, stockConditions, stockWarnings } from "../src/ui/fixedStock";
import {
  emptyChainState, exportChainText, exportBundleText, importChains, makeSnapshot, parseImportText,
  parseSavedChains, serializeSavedChains, type ChainSnapshotState,
} from "../src/ui/savedChains";
import { emptySettings } from "../src/ui/settings";
import { statsLayer } from "../src/ui/stats/fill";
import { defaultTarget } from "../src/ui/targets";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const settings = emptySettings();
const conditions = stockConditions(data, settings);
const ctx = { now: new Date(), newId: () => "one" };
const stats = statsLayer(summarizeStats(parseStatsRecords(readFileSync("test/fixtures/stats/4231.ini", "latin1")),
  new Set(Object.keys(data.resources)))!, false);
const state = { ...emptyChainState(), targets: [{ ...defaultTarget(), targetMode: "perDay" as const, perDay: "3.75" }], year: "1960" };
function run(s: ChainSnapshotState, local: Record<string, number>) {
  return calculateChain(data, buildChainInput({
    targets: s.targets.map(t => ({ resource: t.resource, perDay: Number(t.perDay) })),
    year: Number(s.year), quality: Number(s.quality) / 100, settings, recipe: s.recipe,
    modes: s.modeByResource, stats: effectiveStock(s.fixedStock, local), excludeRaw: s.excludeRaw,
    exactLoad: s.exactLoad, exactLoadOverrides: s.exactLoadByResource, excludeTreatmentChemicals: s.excludeTreatmentChemicals,
    wastePath: s.wastePath, utilities: s.utilities,
  }));
}
const before = run(state, stats);
const fixedStock = freezeStock(before, stats, conditions);
const fixed = makeSnapshot({ ...state, fixedStock }, "A", ctx);
const dynamic = makeSnapshot(state, "A", { ...ctx, newId: () => "two" });

it("A10.6 · формат 5 сохраняет очередь с повторами и зафиксированные остатки в файле и пакете", () => {
  const model = "vanilla:personal_f125";
  const queue = [model, "vanilla:open_t813_6x6tp", model].map((model, i) => ({ model, count: i + 1 }));
  const withLine = makeSnapshot({ ...state, fixedStock, vehicleTargets: [{ model, period: "buildings", amount: "1", queue }] }, "L", ctx);
  for (const text of [exportChainText(withLine), exportBundleText([withLine, dynamic])]) {
    expect(JSON.parse(text).version).toBe(5);
    const parsed = parseImportText(text, data, ctx);
    if (!parsed.ok) throw Error(parsed.error.kind);
    const stored = parseSavedChains(serializeSavedChains(parsed.value), ctx).chains;
    expect(stored[0]!.state.vehicleTargets[0]!.queue).toEqual(queue);
    expect(stored[0]!.state.fixedStock).toEqual(fixedStock);
    if (stored.length > 1) expect(stored[1]!.version).toBe(4);
  }
});

it("4231 · файл и пакет воспроизводят весь физический расчёт в чистом и другом профиле", () => {
  expect(fixedStock.amounts).toEqual({ steel: 5.81 });
  expect(before.existing).toContainEqual({ resource: "steel", available: 5.81, used: 1.5 });
  expect(before.staffing.required.total).toBe(639);
  expect(run(state, {}).staffing.required.total).toBe(1290);
  for (const text of [exportChainText(fixed), exportBundleText([fixed, dynamic])]) {
    expect(JSON.parse(text).version).toBe(4);
    expect(text).not.toMatch(/4231|stats.ini|history|prices|autoProducers/);
    const imported = parseImportText(text, data, ctx);
    if (!imported.ok) throw Error(imported.error.kind);
    const restored = imported.value[0]!.state;
    for (const local of [{} as Record<string, number>, { steel: 0.1, ecomponents: 100, chemicals: 400 }]) {
      expect(run(restored, local)).toEqual(before);
    }
    const copy = importChains([dynamic], imported.value, () => "copy", "Untitled").added[0]!;
    expect(copy.name).not.toBe(dynamic.name);
    expect(copy.state.fixedStock).toEqual(fixedStock);
    if (imported.value.length > 1) expect(imported.value[1]!.state.fixedStock).toBeUndefined();
  }
});

it("ручной режим главнее, новые ресурсы без местных остатков, пустая фиксация тоже изолирована", () => {
  const local = { steel: 999, coal: 999 };
  const manual = run({ ...fixed.state, modeByResource: { steel: { mode: "build" } } }, local);
  expect(manual.existing).toEqual([]);
  expect(freezeStock(manual, stats, conditions).amounts.steel).toBe(5.81);
  const extended = { ...fixed.state, targets: [...state.targets, { ...state.targets[0]!, resource: "coal" }] };
  expect(run(extended, local)).toEqual(run(extended, {}));
  expect(run({ ...state, fixedStock: { ...fixedStock, amounts: {} } }, local)).toEqual(run(state, {}));
});

it("повреждённую фиксацию нельзя молча заменить местной", () => {
  for (const bad of [null, {}, ...[-1, "5", null, 0].map(steel => ({ ...fixedStock, amounts: { steel } }))]) {
    const broken = { ...fixed, state: { ...state, fixedStock: bad } };
    expect(parseImportText(JSON.stringify(broken), data, ctx).ok).toBe(false);
    const bundle = parseImportText(JSON.stringify({ ...JSON.parse(exportBundleText([])), chains: [broken, dynamic] }), data, ctx);
    expect(bundle).toMatchObject({ ok: true, value: [dynamic], warnings: [{ kind: "skippedChain" }] });
  }
  expect(parseImportText(JSON.stringify({ ...fixed, version: 3 }), data, ctx).ok).toBe(false);
});

it("разные условия дают предупреждение, оформление таблицы не меняет расчёт", () => {
  const t = dicts.ru;
  expect(stockWarnings(t, fixedStock, stockConditions(data, { ...settings, table: { ...settings.table, detail: !settings.table.detail } }))).toBe("");
  const other = stockConditions({ ...data, gameBuild: "other" }, { ...settings, dlcs: [], modsInAuto: !settings.modsInAuto });
  const warning = stockWarnings(t, fixedStock, other);
  for (const text of [t.stockSettings, t.stockDlc, t.stockCatalog]) expect(warning).toContain(text);
});

it("две вкладки сохраняют обе версии при конфликте источников", () => {
  const disk = parseSavedChains(serializeSavedChains([fixed]), ctx).chains;
  const remote = { ...fixed, state: state };
  const local = { ...fixed, name: "B" };
  const merged = mergeLibrary(disk, [local], [remote], "Untitled");
  expect(merged.conflict).toBe(true);
  expect(merged.chains).toHaveLength(2);
  expect(merged.chains.find(c => c.id === fixed.id)?.state.fixedStock).toEqual(fixedStock);
  expect(merged.chains.find(c => c.id !== fixed.id)?.state.fixedStock).toBeUndefined();
});
