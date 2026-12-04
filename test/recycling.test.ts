// Переработка отходов: recycling = true у зданий со входом-отходом; в выборе по умолчанию — последними.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { defaultProducer, isRecycling, markRecycling, producersOf, type Building, type GameData } from "../src/core";

const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;
const waste = new Set(JSON.parse(readFileSync(new URL("../scripts/config/waste-resources.json", import.meta.url), "utf8")) as string[]);

const b = (id: string, p: Partial<Building>): Building =>
  ({ id, source: { kind: "vanilla", path: "" }, kind: "factory", typeToken: "TYPE_FACTORY", obsolete: false, names: {}, workers: 10, production: [], consumption: [], electricity: { processMW: 0, workerFactors: { living: 1 }, totalAccuracy: "exact" }, ...p }) as Building;

describe("markRecycling", () => {
  it("хоть один вход из списка отходов → recycling", () => {
    const list = [
      b("vanilla:r", { consumption: [{ resource: "chemicals", perWorkerDay: 1 }, { resource: "waste_steel", perWorkerDay: 1 }] }),
      b("vanilla:f", { consumption: [{ resource: "iron", perWorkerDay: 1 }], recycling: true }),
    ];
    expect(markRecycling(list, waste)).toEqual(["vanilla:r"]);
    expect(list[0]!.recycling).toBe(true);
    expect(list[1]!.recycling).toBeUndefined();
    expect(isRecycling({ consumption: [] }, waste)).toBe(false);
  });

  it("все ресурсы списка есть в data.json", () => {
    for (const r of waste) expect(data.resources[r], r).toBeDefined();
  });

  it("в data.json помечены заводы переработки", () => {
    const marked = Object.values(data.buildings).filter((x) => x.recycling).map((x) => x.id).sort();
    expect(marked).toEqual([
      "dlc3:waste_gravel",
      "vanilla:waste_aluminiumrecycling",
      "vanilla:waste_gravelrecycling",
      "vanilla:waste_plasticrecycling",
      "vanilla:waste_steelrecycling",
    ]);
  });
});

describe("defaultProducer: переработка — последней", () => {
  it("гравий, сталь, алюминий, пластик — не из отходов", () => {
    for (const r of ["gravel", "steel", "aluminium", "plastics"]) {
      expect(defaultProducer(producersOf(data, r, { includeObsolete: true }), r)?.recycling, r).toBeUndefined();
    }
  });

  it("vanilla-переработка проигрывает DLC-заводу; единственный производитель — переработка", () => {
    const rec = b("vanilla:a_rec", { production: [{ resource: "X", perWorkerDay: 1 }], recycling: true });
    const dlc = b("dlc3:z_plant", { source: { kind: "dlc", path: "", dlc: "dlc3" }, production: [{ resource: "X", perWorkerDay: 1 }] });
    expect(defaultProducer([rec, dlc], "X")?.id).toBe("dlc3:z_plant");
    expect(defaultProducer([rec], "X")?.id).toBe("vanilla:a_rec");
    // Другой производитель скрыт или с выпуском 0 — берётся переработка.
    expect(defaultProducer([rec, { ...dlc, obsolete: true }], "X")?.id).toBe("vanilla:a_rec");
    expect(defaultProducer([rec, dlc], "X", (x) => (x.id === dlc.id ? 0 : 1))?.id).toBe("vanilla:a_rec");
  });

  it("переработка с ресурсом в побочном выходе не обгоняет обычный завод с ним же первой строкой — и наоборот", () => {
    const rec = b("vanilla:a_rec", { production: [{ resource: "X", perWorkerDay: 1 }], recycling: true });
    const side = b("vanilla:b_side", { production: [{ resource: "Y", perWorkerDay: 1 }, { resource: "X", perWorkerDay: 1 }] });
    expect(defaultProducer([rec, side], "X")?.id).toBe("vanilla:b_side");
  });
});
