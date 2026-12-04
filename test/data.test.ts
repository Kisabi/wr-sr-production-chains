import { describe, expect, it } from "vitest";
import { checkSchema } from "../src/ui/data";

describe("checkSchema", () => {
  it("schemaVersion 1 — ок", () => expect(checkSchema({ schemaVersion: 1, resources: {}, buildings: {} }).ok).toBe(true));
  it("другая версия или мусор — ошибка", () => {
    expect(checkSchema({ schemaVersion: 2 })).toEqual({ ok: false, error: "schema", got: "2" });
    expect(checkSchema(null)).toEqual({ ok: false, error: "schema", got: "undefined" });
  });
});

describe("public/data/data.json: исключённые здания", async () => {
  const { readFileSync } = await import("node:fs");
  const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as { buildings: Record<string, { production: { resource: string }[] }> };
  const excluded = JSON.parse(readFileSync("scripts/config/excluded-buildings.json", "utf8")) as string[];

  it("здания из excluded-buildings.json в data.json не попадают", () => {
    for (const id of excluded) expect(data.buildings[id], id).toBeUndefined();
  });

  it("асфальт, бетон и удобрения больше никто не производит (уходят в импорт); цемент производится", () => {
    const made = new Set(Object.values(data.buildings).flatMap((b) => b.production.map((f) => f.resource)));
    expect(made.has("asphalt")).toBe(false);
    expect(made.has("concrete")).toBe(false);
    expect(made.has("fertiliser")).toBe(false);
    expect(made.has("cement")).toBe(true);
  });
});

describe("public/data/data.json: здания cwc", async () => {
  const { readFileSync } = await import("node:fs");
  const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as { buildings: Record<string, { workers: number; source: { kind: string; dlc?: string }; icon?: string }> };
  const cwc = Object.keys(data.buildings).filter((id) => id.startsWith("cwc:")).sort();

  it("попали цементный завод, химзавод, ткацкая фабрика и лесозаготовка", () => {
    expect(cwc).toEqual(["cwc:CementPlant", "cwc:chemical_plant_big", "cwc:fabric_factory", "cwc:woodcutting_post_big"]);
    expect(data.buildings["cwc:chemical_plant_big"]!.workers).toBe(700);
    for (const id of cwc) expect(data.buildings[id]!.source).toMatchObject({ kind: "dlc", dlc: "cwc" });
    for (const id of cwc) expect(data.buildings[id]!.icon, id).toBe(`icons/buildings/${id.replace(":", "-")}.webp`);
  });
});

describe("public/data/data.json: названия, заданные вручную (Q-13)", async () => {
  const { readFileSync } = await import("node:fs");
  const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as { resources: Record<string, { names: { en?: string; ru?: string } }> };

  it("керосин: строки .btf нет, название из scripts/data/resources.json", () => {
    expect(data.resources.kerosene!.names).toEqual({ en: "Kerosene", ru: "Керосин" });
  });
});
