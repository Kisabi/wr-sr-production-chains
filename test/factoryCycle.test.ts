import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  calculateChain, factoryCycle, factoryTargets, lineWorkDays, MAX_FACTORY_QUEUE, resolveVehicleTargets,
  type FactoryBatch, type VehicleCatalog,
} from "../src/core";
import { buildChainInput } from "../src/ui/chainInput";
import { emptySettings } from "../src/ui/settings";
import { chainData } from "./vehicleFixtures";

const catalog: VehicleCatalog = JSON.parse(readFileSync("public/data/vehicles.json", "utf8"));
const A = "vanilla:personal_f125";
const B = "vanilla:snow_kaz_256b";
const C = "vanilla:open_t813_6x6tp";
const batch = (model: string, count = 1) => ({ model, count });
const queue = [batch(A), batch(B, 2), batch(C)];
function cycle(batches: FactoryBatch[], lines = 1, workers = 400) {
  const result = factoryCycle(catalog, { lines, workers, queue: batches });
  if (!result.ok) throw new Error(result.reason);
  return result.cycle;
}

describe("Q-26, Q-27 — полный повторяемый цикл производственной линии", () => {
  it("1:1:1 — равное число машин при разных трудозатратах, без округления до целых за сутки", () => {
    const c = cycle([batch(A), batch(B), batch(C)]);
    expect(c.days).toBeCloseTo(5.34785, 6);
    expect(new Set(c.demands.map(d => d.unitsPerDay)).size).toBe(1);
    expect(new Set(c.batches.map(b => b.share)).size).toBe(3);
    for (const d of c.demands) {
      expect(d.unitsPerDay).toBeGreaterThan(0);
      expect(d.unitsPerDay).toBeLessThan(1);
      expect(d.unitsPerDay * c.days!).toBeCloseTo(1, 12);
    }
  });

  it("две очереди одной линии объединяют расход, сохраняя собственную длительность", () => {
    const one = cycle([batch(A), batch(B, 2)]);
    const two = cycle([batch(A), batch(C)]);
    const result = calculateChain(chainData(), buildChainInput({
      targets: [], year: 1960, quality: 0.6, settings: emptySettings(), recipe: {},
      excludeRaw: false, exactLoad: false, vehicles: resolveVehicleTargets(catalog, [...one.demands, ...two.demands]).demands,
    }));
    expect(result.nodes["line:vehicle"]!.built).toBe(2);
    expect(one.days).not.toBe(two.days);
    expect(result.vehicles).toHaveLength(3);
    const sum = result.vehicles!.reduce((s, d) => s + (d.resources.steel ?? 0), 0);
    expect(sum).toBeCloseTo(one.resources.steel! / one.days! + two.resources.steel! / two.days!, 10);
  });

  it("Ф-125П → два Каз-256б → Т-813: первая машина входит в каждый цикл", () => {
    const c = cycle(queue);
    expect(c.workDays).toBeCloseTo(2903.14, 3);
    expect(c.days).toBeCloseTo(2903.14 / 400, 6);
    expect(c.resources.steel).toBeCloseTo(42.013, 5);
    expect(c.resources.fabric).toBeCloseTo(0.029, 6);
    expect(c.batches[1]!.share).toBeCloseTo(1528 / 2903.14, 7);
    expect(c.batches.reduce((s, b) => s + b.share, 0)).toBeCloseTo(1, 12);
    expect(c.demands.map(d => d.model)).toEqual([A, B, C]);
    c.demands.forEach((d, i) => expect(d.unitsPerDay * c.days!).toBeCloseTo(queue[i]!.count, 12));
  });

  it("A → B → A сохраняет позиции и даёт тот же средний расход, что A ×2 → B", () => {
    const c = cycle([batch(A), batch(B), batch(A)]);
    const grouped = cycle([batch(A, 2), batch(B)]);
    expect(c.batches.map(b => b.model)).toEqual([A, B, A]);
    expect(c.resources).toEqual(grouped.resources);
    expect(c.demands).toEqual(grouped.demands);
    expect(c.demands[0]!.unitsPerDay).toBe(2 * c.demands[1]!.unitsPerDay);
  });

  it("одна модель совпадает с прежним режимом, при меньшем штате цикл длиннее", () => {
    const old = factoryTargets(catalog, { workers: 400, lines: 1, models: [{ model: A, weight: 100 }] });
    expect(cycle([batch(A, 3)]).demands[0]!.unitsPerDay).toBeCloseTo(old[0]!.unitsPerDay, 12);
    expect(cycle(queue, 1, 200).days).toBe(2 * cycle(queue).days!);
  });

  it("два завода удваивают поток, сохраняя длительность цикла и баланс каждого материала", () => {
    const c = cycle(queue, 2);
    expect(c.days).toBe(cycle(queue).days);
    expect(lineWorkDays(c.demands).get("vehicle")).toBeCloseTo(800, 9);
    const result = calculateChain(chainData(), buildChainInput({
      targets: [], year: 1960, quality: 0.6, settings: emptySettings(), recipe: {},
      excludeRaw: false, exactLoad: false, vehicles: c.demands,
    }));
    expect(result.nodes["line:vehicle"]!.built).toBe(2);
    expect(result.nodes["line:vehicle"]!.load).toBeCloseTo(1, 9);
    for (const [id, tons] of Object.entries(c.resources)) {
      const daily = result.vehicles!.reduce((sum, v) => sum + (v.resources[id] ?? 0), 0);
      expect(daily).toBeCloseTo(2 * tons / c.days!, 10);
    }
  });

  it("ограничение в 24 позиции не ограничивает размер партии", () => {
    const full = Array.from({ length: 24 }, (_, i) => batch(i % 2 ? B : A, 20));
    expect(cycle(full).batches).toHaveLength(MAX_FACTORY_QUEUE);
    for (const q of [[], [...full, batch(A)]]) {
      expect(factoryCycle(catalog, { lines: 1, workers: 400, queue: q })).toEqual({ ok: false, reason: "length" });
    }
  });

  it("при нулевой мощности срок не определён и нет расхода за день", () => {
    for (const c of [cycle(queue, 0), cycle(queue, 1, 0)]) {
      expect(c.days).toBeNull();
      expect(lineWorkDays(c.demands).size).toBe(0);
      expect(c.demands.every(d => d.unitsPerDay === 0)).toBe(true);
    }
  });

  it("отсутствие модели блокирует всю её очередь без удаления, после загрузки очередь работает", () => {
    const missing = { ...catalog, vehicles: catalog.vehicles.filter(v => v.id !== B) };
    const input = { lines: 1, workers: 400, queue: [batch(A), batch(B), batch(C), batch(B)] };
    expect(factoryCycle(missing, input)).toEqual({ ok: false, reason: "models", errors: [{ model: B, reason: "unknown" }] });
    expect(input.queue.map(b => b.model)).toEqual([A, B, C, B]);
    expect(factoryCycle(missing, { ...input, queue: [batch(A)] }).ok).toBe(true);
    expect(factoryCycle(catalog, input).ok).toBe(true);
  });

  it("несовместимые модели, неверные количества и мощность не дают частичного выпуска", () => {
    const input = { lines: 1, workers: 400, queue };
    expect(factoryCycle(catalog, { ...input, queue: [batch(A), batch("vanilla:an12")] })).toEqual({ ok: false, reason: "mixedLines" });
    for (const n of [0, -1, 1.5, NaN, Infinity]) {
      expect(factoryCycle(catalog, { ...input, queue: [batch(A, n)] })).toEqual({ ok: false, reason: "quantity" });
    }
    expect(factoryCycle(catalog, { ...input, lines: -1 })).toEqual({ ok: false, reason: "capacity" });
  });
});
