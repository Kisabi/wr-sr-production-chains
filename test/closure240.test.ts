// Закрытие этапа 2.4.0 (шаг 7): числа замеров 2026-12-13, у которых не было теста по данным фикстуры, — ёмкости свалок (C2),
// ветер как справка (C2, C12), правило половины штата (C4, M-51), насосные и скважины (C5, M-50, M-53).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { GameData } from "../src/core";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const m = JSON.parse(readFileSync("test/fixtures/measurements-2026-12-13.json", "utf8")) as {
  dumpCapacityCard: Record<string, number>;
  ashLossPerTickWind: Record<string, { slope: number; intercept: number }>;
  ashLossPerDay: Record<string, { perDay: number }>;
  partialStaff: { id: string; workersFull: number; outputPercentByWorkers: Record<string, number>; slope: number; cap: number };
  waterPumps: { cards: { id: string; kW: number; engineSpeed: number; certain: boolean }[] };
  waterWells: Record<string, { m3PerDay?: number; workers?: number; reservoirM3: number }>; // ключ _comment пропускается
};

describe("C2: ёмкости свалок — карточка игры = ini = data.json", () => {
  it("5 типов: ёмкость карточки совпадает с wasteInfra", () => {
    for (const [id, card] of Object.entries(m.dumpCapacityCard)) {
      const b = data.wasteInfra!.find((x) => x.id === `vanilla:${id}`);
      expect(b?.capacity, id).toBe(card);
    }
    expect(data.wasteInfra!.filter((x) => x.role === "dump")).toHaveLength(Object.keys(m.dumpCapacityCard).length);
  });
});

describe("C2 / C12: ветер — справка, в расчёт не входит", () => {
  // потеря за сутки = 6 тактов × (slope·w + intercept) → ветер, при котором формула даёт среднюю потерю т/сут
  const impliedWind = (id: string) => (m.ashLossPerDay[id]!.perDay / 6 - m.ashLossPerTickWind[id]!.intercept) / m.ashLossPerTickWind[id]!.slope;

  it("средняя потеря средней и ж/д свалки отвечает одному ветру ≈ 8.4–8.6 м/с (формулы согласованы между собой)", () => {
    const a = impliedWind("waste_storage_basic_big");
    const b = impliedWind("waste_storage_crane_big_rail");
    expect(a).toBeGreaterThan(8);
    expect(b).toBeLessThan(9);
    expect(Math.abs(a - b)).toBeLessThan(0.5);
  });
  it("в data.json потеря — одно число на тип (т/сут), без ветра и заполнения", () => {
    for (const b of data.wasteInfra!.filter((x) => x.role === "dump")) {
      expect(typeof b.ashLossPerDay, b.id).toBe("number");
      expect(b.ashLossPerDay!, b.id).toBeGreaterThan(0);
      expect(Object.keys(b).filter((k) => /wind/i.test(k)), b.id).toEqual([]);
    }
  });
});

describe("C4 / M-51: правило половины штата — наблюдение, не модель", () => {
  const p = m.partialStaff;
  it("точки замера ложатся на min(100 %, 2.07 × доля штата) в пределах 2.5 п. п.", () => {
    for (const [n, pct] of Object.entries(p.outputPercentByWorkers)) {
      const model = Math.min(p.cap, p.slope * (Number(n) / p.workersFull) * 100);
      expect(Math.abs(model - pct), `${n} раб.`).toBeLessThanOrEqual(2.5);
    }
  });
  it("в расчёте станция берётся с полным штатом: выработка = $PRODUCTION eletric × штат, без поправки на неполный штат", () => {
    const b = data.utilityInfra!.find((x) => x.id === p.id);
    // мусорная ЭС — роль wastePower; выработка карточки 660 МВт·ч/сут = 33 × 20
    expect(b?.workers).toBe(p.workersFull);
    expect(b?.outputPerDay).toBe(660);
  });
});

describe("C5 / M-50, M-53: насосные не моделируются; скважины — числа карточки = ini", () => {
  it("мощность насосной ≈ 50 + 10 × ENGINE_SPEED кВт (4 карточки, ±1 кВт); пропускной на карточке нет — в данных коммуникаций насосных нет", () => {
    for (const c of m.waterPumps.cards) expect(Math.abs(c.kW - (50 + 10 * c.engineSpeed)), c.id).toBeLessThanOrEqual(1);
    expect(data.utilityInfra!.some((b) => /pump/.test(b.id))).toBe(false);
  });
  it("скважины: вода (м³/сут), штат и резервуар из data.json = карточке", () => {
    for (const [id, w] of Object.entries(m.waterWells).filter(([k]) => !k.startsWith("_"))) {
      const b = data.buildings[id];
      expect(b, id).toBeTruthy();
      expect(b!.storage?.find((s) => s.kind === "RESOURCE_TRANSPORT_WATER")?.capacity, `${id} резервуар`).toBe(w.reservoirM3);
      if (w.m3PerDay !== undefined) expect(b!.production.find((f) => f.resource === "water")?.perWorkerDay, `${id} вода`).toBe(w.m3PerDay);
      if (w.workers !== undefined) expect(b!.workers, `${id} штат`).toBe(w.workers);
    }
  });
});
