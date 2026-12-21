import { describe, expect, it } from "vitest";
import { checkSchema } from "../src/ui/data";
import { readFileSync } from "node:fs";

describe("checkSchema", () => {
  const data = JSON.parse(readFileSync("public/data/data.json", "utf8"));
  it("открывает текущий каталог", () => expect(checkSchema(data).ok).toBe(true));
  it("отклоняет неполный каталог с верным номером схемы", () => {
    for (const patch of [{ resources: {} }, { buildings: [] }, { buildings: { a: null } }, { resources: { a: {} } }]) {
      expect(checkSchema({ ...data, ...patch })).toEqual({ ok: false, error: "structure" });
    }
    expect(checkSchema({ schemaVersion: 1 })).toEqual({ ok: false, error: "structure" });
  });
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

describe("public/data/data.json: производственные линии и трудодни (этап «Техника», шаг 4, этап 1)", async () => {
  const { readFileSync } = await import("node:fs");
  type B = { id: string; kind: string; line?: { kind: string }; obsolete: boolean; names: { en?: string; ru?: string }; workers: number; professors?: number; production: { resource: string; perWorkerDay: number }[]; consumption: unknown[]; electricity: { processMW: number; totalAccuracy: string }; icon?: string };
  type R = { id: string; names: { en?: string; ru?: string }; unit: string; line?: string; icon?: string };
  const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as { buildings: Record<string, B>; resources: Record<string, R> };
  const lines = Object.values(data.buildings).filter((b) => b.kind === "productionLine");

  it("7 линий в охвате + устаревшая vanilla:production_train; ракетных цехов и гужевых мастерских нет", () => {
    expect(lines.filter((b) => !b.obsolete).map((b) => [b.id, b.line?.kind])).toEqual([
      ["dlc3:production_airplane", "air"],
      ["dlc3:production_train", "rail"],
      ["dlc3:production_vehicle", "vehicle"],
      ["vanilla:drydock", "dock"],
      ["vanilla:production_airplane", "air"],
      ["vanilla:production_train2", "rail"],
      ["vanilla:production_vehicle", "vehicle"],
    ]);
    expect(lines.filter((b) => b.obsolete).map((b) => b.id)).toEqual(["vanilla:production_train"]);
    expect(Object.keys(data.buildings).filter((id) => id.startsWith("dlc5:production_") || id.startsWith("dlc3:h_carpenter") || id.startsWith("dlc3:h_stud"))).toEqual([]);
  });

  it("выпуск — line:<вид> по 1 на работника; consumption пустой; процесс 0 МВт; погрузка у 6 из 7, у дока — нет; иконка есть", () => {
    for (const b of lines) {
      expect(b.consumption, b.id).toEqual([]);
      expect(b.production, b.id).toEqual([{ resource: `line:${b.line!.kind}`, perWorkerDay: 1 }]);
      expect(b.electricity.processMW, b.id).toBe(0);
      expect(b.icon, b.id).toBeTruthy();
    }
    const inScope = lines.filter((b) => !b.obsolete);
    expect(inScope.filter((b) => b.electricity.totalAccuracy === "estimate").length).toBe(6);
    expect(data.buildings["vanilla:drydock"]!.electricity.totalAccuracy).toBe("exact");
  });

  it("line:*: 4 ресурса, unit workday, поле line, значок рабочих игры; имя — название vanilla-линии без приписки «Трудодни:»", () => {
    const res = Object.values(data.resources).filter((r) => r.id.startsWith("line:"));
    expect(res.map((r) => [r.id, r.unit, r.line, r.icon])).toEqual([
      ["line:air", "workday", "air", "icons/resources/workers.webp"],
      ["line:dock", "workday", "dock", "icons/resources/workers.webp"],
      ["line:rail", "workday", "rail", "icons/resources/workers.webp"],
      ["line:vehicle", "workday", "vehicle", "icons/resources/workers.webp"],
    ]);
    expect((data as { uiIcons?: { workers?: string } }).uiIcons?.workers).toBe("icons/resources/workers.webp");
    expect(data.resources["line:vehicle"]!.names).toEqual({ en: "Vehicle production line", ru: "Автозавод" });
    expect(data.resources["line:dock"]!.names).toEqual({ en: "Dry dock (big)", ru: "Большой сухой док" });
    for (const r of res) {
      expect(r.names.ru, r.id).toBe(`${data.buildings[`vanilla:${{ vehicle: "production_vehicle", rail: "production_train2", air: "production_airplane", dock: "drydock" }[r.line!]}`]!.names.ru}`);
    }
  });

  it("unit workday — только у line:*", () => {
    for (const r of Object.values(data.resources)) expect(r.unit === "workday", r.id).toBe(r.id.startsWith("line:"));
  });
});
