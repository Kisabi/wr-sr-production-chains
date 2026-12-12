import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { VehicleRecord } from "../scripts/lib/vehicleBuild";
import type { GameData, LineKind } from "../src/core/types";
import type { LineKindInfo, LineRecord } from "../src/core/vehicleLine";
import { vehicleCost, type CostModel } from "../src/core/vehicleCost";

// public/data/vehicles.json собирается локально (npm run build-vehicles) и коммитится; без файла проверки пропускаются.
const FILE = "public/data/vehicles.json";
describe.skipIf(!existsSync(FILE))("public/data/vehicles.json", () => {
  const data = JSON.parse(readFileSync(FILE, "utf8")) as { schemaVersion: number; costModel: CostModel; vehicles: VehicleRecord[] };

  it("схема 1; costModel без служебного поля; у каждой группы есть статус", () => {
    expect(data.schemaVersion).toBe(1);
    expect("_comment" in data.costModel).toBe(false);
    for (const v of data.vehicles) expect(data.costModel.groups[v.group], v.id).toBeDefined();
  });

  it("охват: cwc есть; ракет, кабин и контейнеров нет; id без повторов", () => {
    expect(data.vehicles.some((v) => v.src === "cwc")).toBe(true);
    expect(data.vehicles.some((v) => v.src === "dlc5" && v.type === "CONTAINER")).toBe(false);
    expect(data.vehicles.some((v) => v.type === "CABIN" || v.type === "CONTAINER")).toBe(false);
    expect(new Set(data.vehicles.map((v) => v.id)).size).toBe(data.vehicles.length);
  });

  it("ok — только у подтверждённой группы без причин; unverified — всегда с причиной", () => {
    for (const v of data.vehicles) {
      if (v.status === "ok") {
        expect(data.costModel.groups[v.group]!.status, v.id).toBe("confirmed");
        expect(v.reasons, v.id).toBeUndefined();
      } else expect(v.reasons?.length ?? 0, v.id).toBeGreaterThan(0);
    }
  });

  it("правила шага 2 (замеры 2026-12-09) в costModel; считаются все модели, кроме гужевых", () => {
    expect(data.costModel.yearRule).toMatchObject({ from: 1945, status: "confirmed" });
    expect(data.costModel.defaultUnitWeight.value).toBe(15);
    expect(data.costModel.weightAtof.enabled).toBe(true);
    expect(data.costModel.wagonPower.excluded).toBe(true);
    for (const v of data.vehicles) {
      const c = vehicleCost(v.units, v.group, data.costModel, v.traction);
      expect(c.computed, v.id).toBe(v.group !== "horse");
    }
  });

  it("unverified: только гужевые (noFormula); суда 1929 года — ok после замеров 2026-12-10 (S-80)", () => {
    const unverified = data.vehicles.filter((v) => v.status === "unverified");
    for (const v of unverified) expect(v.reasons, v.id).toEqual(["noFormula"]);
    expect(unverified.filter((v) => v.group !== "horse")).toEqual([]);
    expect(unverified).toHaveLength(24);
    for (const id of ["dlc3:abkhazia", "dlc3:cherkessia"]) expect(data.vehicles.find((v) => v.id === id)?.status, id).toBe("ok");
  });

  it("ЭР2: ΣP 1200, ΣW 288, ΣC 416; иконки на месте", () => {
    const er2 = data.vehicles.find((v) => v.id === "vanilla:russian_set_er2")!;
    expect(er2.units.reduce((s, u) => s + u.P, 0)).toBe(1200);
    expect(er2.units.reduce((s, u) => s + (u.W as number), 0)).toBe(288);
    expect(er2.units.reduce((s, u) => s + u.C, 0)).toBe(416);
    for (const v of data.vehicles) expect(v.icon && existsSync(`public/${v.icon}`), v.id).toBe(true);
  });
});

// Линии и категории (этап «Техника», шаг 4, этап 1): data.json и vehicles.json собираются вместе и коммитятся вместе.
const DATA = "public/data/data.json";
describe.skipIf(!existsSync(FILE) || !existsSync(DATA))("vehicles.json ↔ data.json; группы фильтра игры cats", async () => {
  const { CAT_LINE, VEHICLE_CATS } = await import("../scripts/lib/vehicleBuild");
  const { lineKindOfGroup } = await import("../src/core/vehicleLine");
  type V = { game: { build: number | null }; lines: LineRecord[]; lineKinds: Record<LineKind, LineKindInfo>; vehicles: VehicleRecord[] };
  const veh = JSON.parse(readFileSync(FILE, "utf8")) as V;
  const data = JSON.parse(readFileSync(DATA, "utf8")) as GameData;

  it("линии data.json (кроме obsolete) и vehicles.json → lines: те же id, вид, workers, engineers", () => {
    const fromData = Object.values(data.buildings)
      .filter((b) => b.kind === "productionLine" && !b.obsolete)
      .map((b) => ({ id: b.id, kind: b.line!.kind, workers: b.workers, engineers: b.professors ?? 0 }))
      .sort((a, b) => (a.id < b.id ? -1 : 1));
    expect(fromData).toHaveLength(7);
    expect(fromData).toEqual(veh.lines.map(({ id, kind, workers, engineers }) => ({ id, kind, workers, engineers })));
  });

  it("game.build vehicles.json = gameBuild data.json", () => {
    expect(veh.game.build).not.toBeNull();
    expect(String(veh.game.build)).toBe(data.gameBuild);
  });

  it("у каждой модели — хотя бы одна группа из VEHICLE_CATS, без повторов, в порядке VEHICLE_CATS; непусты все группы, кроме канатной дороги", () => {
    for (const v of veh.vehicles) {
      expect(v.cats.length, v.id).toBeGreaterThan(0);
      expect(v.cats, v.id).toEqual(VEHICLE_CATS.filter((c) => v.cats.includes(c)));
    }
    const empty = VEHICLE_CATS.filter((c) => !veh.vehicles.some((v) => v.cats.includes(c)));
    expect(empty).toEqual(["cablewayCabins", "cablewayCars"]);
  });

  it("группа — вкладки (вида линии) модели; дорожные с $TRAINBOX — «Разобрано» (замер 2026-12-12)", () => {
    for (const v of veh.vehicles) for (const c of v.cats) expect(CAT_LINE[c], v.id).toBe(lineKindOfGroup(veh.lineKinds, v.group));
    expect(veh.vehicles.filter((v) => v.cats.includes("disassembled")).map((v) => v.id)).toEqual([
      "dlc3:russian_service_br_short_dis",
      "dlc3:russian_service_dis",
      "vanilla:service_trainset_agmu",
      "vanilla:service_trainset_muv69",
    ]);
  });

  it("троллейбусов 29 (ROAD + частица train_eletric / train_eletric в JOINT, все — bust_*; ЗиУ-10, Шкд-15Т, Фи-2472 — с JOINT)", () => {
    const tb = veh.vehicles.filter((v) => v.cats.includes("trolleybus"));
    expect(tb).toHaveLength(29);
    expect(veh.vehicles.filter((v) => v.cats.includes("bus")).some((v) => /^bust_/.test(v.id.split(":")[1]!))).toBe(false);
    for (const v of tb) expect(v.id.split(":")[1], v.id).toMatch(/^bust_/i);
  });
});
