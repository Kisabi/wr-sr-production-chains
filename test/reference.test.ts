// Эталонные тесты из notes/SPEC.md, раздел «Эталонные тесты»: год 2053, одно здание, полный штат.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { defaultProducer, producersOf } from "../src/core/chain";
import { buildingFlows } from "../src/core/flows";
import { buildingPower } from "../src/core/power";
import type { Building, GameData } from "../src/core/types";

const T_TOL = 0.05; // т: панель округляет до десятых
const MW_TOL = 0.01;
const FLOAT = 1e-9;

function near(got: number | undefined, expected: number, tol: number) {
  expect(got, `ожидалось ${expected} ± ${tol}, получилось ${got}`).toBeDefined();
  expect(Math.abs(got! - expected), `ожидалось ${expected} ± ${tol}, получилось ${got}`).toBeLessThanOrEqual(tol + FLOAT);
}

const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;
const opts = { year: 2053, quality: 1 };

function producerFromData(resource: string): Building {
  const b = defaultProducer(producersOf(data, resource), resource);
  if (!b) throw new Error(`в data.json нет производителя ${resource}`);
  return b;
}

describe("электродетали (data.json)", () => {
  const b = producerFromData("ecomponents");
  const f = buildingFlows(b, opts);

  it("150 рабочих", () => expect(b.workers).toBe(150));
  it("выпуск 1.125 (панель 1.1)", () => {
    near(f.outputs.get("ecomponents"), 1.125, T_TOL);
    near(f.outputs.get("ecomponents"), 1.1, T_TOL);
  });
  it("пластик / сталь / химия = 2.55 / 2.55 / 2.04", () => {
    near(f.inputs.get("plastics"), 2.55, T_TOL);
    near(f.inputs.get("steel"), 2.55, T_TOL);
    near(f.inputs.get("chemicals"), 2.04, T_TOL);
  });
});

describe("электроника (data.json)", () => {
  const b = producerFromData("eletronics");
  const f = buildingFlows(b, opts);

  it("выпуск ≈ 1.4", () => near(f.outputs.get("eletronics"), 1.4, T_TOL));
  it("три входа 2.9 / 4.3 / 2.9", () => {
    const order = b.consumption.map((c) => f.inputs.get(c.resource));
    near(order[0], 2.9, T_TOL);
    near(order[1], 4.3, T_TOL);
    near(order[2], 2.9, T_TOL);
  });
});

function synthetic(partial: Partial<Building> & Pick<Building, "id" | "workers" | "electricity">): Building {
  return {
    source: { kind: "workshop", path: "test" },
    kind: "factory",
    typeToken: "TYPE_FACTORY",
    obsolete: false,
    names: {},
    production: [],
    consumption: [],
    ...partial,
  };
}

describe("алюминиевый завод мода (синтетика, 350 раб.)", () => {
  const p = buildingPower(
    synthetic({ id: "workshop:aluminium", workers: 350, electricity: { processMW: 2.35, workerFactors: { living: 1 }, totalAccuracy: "exact" } }),
  );
  it("процесс 2.35 МВт = 141 МВт·ч", () => {
    near(p.processMW, 2.35, MW_TOL);
    near(p.processMWhPerDay, 141, MW_TOL * 60);
  });
  it("макс. 2.525 МВт, exact", () => {
    near(p.maxMW, 2.525, MW_TOL);
    expect(p.accuracy).toBe("exact");
  });
  it("вода 7.00 м³", () => near(p.waterPerDay, 7.0, FLOAT));
});

describe("мод сборных панелей (синтетика, 200 раб., токен погрузки)", () => {
  const p = buildingPower(
    synthetic({
      id: "workshop:prefab",
      workers: 200,
      electricity: { processMW: 0.3, workerFactors: { living: 1 }, loading: { loadingFactor: 1 }, totalAccuracy: "estimate" },
    }),
  );
  it("процесс 0.3 МВт = 18 МВт·ч", () => {
    near(p.processMW, 0.3, MW_TOL);
    near(p.processMWhPerDay, 18, MW_TOL * 60);
  });
  it("макс. 0.4 МВт, estimate", () => {
    near(p.maxMW, 0.4, MW_TOL);
    expect(p.accuracy).toBe("estimate");
  });
  it("вода 4.00 м³", () => near(p.waterPerDay, 4.0, FLOAT));
});

describe("хранилища", () => {
  // Формула погрузки неизвестна.
  it.skip("свалка с краном: 1.259 МВт", () => {});
  // Формула погрузки неизвестна.
  it.skip("силос для цемента: 0.26 МВт", () => {});
  // Формула погрузки неизвестна.
  it.skip("станция разгрузки навалочных: 0.499 МВт", () => {});
});
