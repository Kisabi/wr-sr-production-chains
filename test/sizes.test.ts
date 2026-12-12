// Размеры моделей из bbox.bin (S-116): замеры автора 2026-12-12 против настоящего vehicles.json и разбор формата bbox.bin.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseBbox, roundMeters, sizeOfUnits, type Bbox } from "../scripts/lib/bbox";
import { buildVehicles, type VehicleIniFile } from "../scripts/lib/vehicleBuild";
import { parseIni } from "../src/core/parseIni";
import { dicts } from "../src/i18n";
import { vehicleCard, type VehicleCardLookup } from "../src/ui/vehicleCard";
import type { VehiclesFile } from "../src/ui/vehiclesData";

type M = { id: string; m: number; note: string };
const fx = JSON.parse(readFileSync("test/fixtures/sizes-2026-12-12.json", "utf8")) as { length: M[]; width: M[]; height: M[] };
const catalog = JSON.parse(readFileSync("public/data/vehicles.json", "utf8")) as VehiclesFile;
const model = (id: string) => catalog.vehicles.find((v) => v.id === id)!;
const lookup: VehicleCardLookup = { resource: (id) => ({ name: id }), building: (id) => ({ name: id }) };
const card = (id: string, t = dicts.ru) => vehicleCard(model(id), catalog, lookup, t, t === dicts.ru ? "ru" : "en");

const bytes = (v: number[]) => {
  const b = new DataView(new ArrayBuffer(v.length * 4));
  v.forEach((x, i) => b.setFloat32(i * 4, x, true));
  return new Uint8Array(b.buffer);
};

describe("bbox.bin: формат и округление", () => {
  it("24 байта = 6 float32 little-endian: min x y z, max x y z", () => {
    expect(parseBbox(bytes([-1, -2, -3, 4, 5, 6]))).toEqual([-1, -2, -3, 4, 5, 6]);
    expect(parseBbox(bytes([-1, -2, -3, 4, 5, 6, 7]))).toEqual([-1, -2, -3, 4, 5, 6]);
  });
  it("короче 24 байт и не числа — нет габаритов", () => {
    expect(parseBbox(new Uint8Array(23))).toBeNull();
    expect(parseBbox(bytes([0, 0, 0, 0, 0, Number.NaN]))).toBeNull();
  });
  it("метры целые, как в игре: 92,1 → 92; 44,5 → 45; 3,9 → 4", () => {
    expect([92.1, 44.5, 3.9, 10.2, 9.5].map(roundMeters)).toEqual([92, 45, 4, 10, 10]);
  });
  it("длина состава — сумма по единицам с одним округлением в конце; ширина — самая широкая единица; высота — max y", () => {
    const a: Bbox = [-1, -1, 0, 1, 3, 8.9];
    const b: Bbox = [-2, -7, -8, 2, 40.1, 8];
    expect(sizeOfUnits([a, b, b, b, b])).toEqual({ l: 73 });
    expect(sizeOfUnits([a, b], { w: true, h: true })).toEqual({ l: 25, w: 4, h: 40 });
    expect(sizeOfUnits([])).toBeNull();
  });
});

describe("сборка: размеры в vehicles.json", () => {
  const ini = (text: string, folder: string, bbox?: Bbox): VehicleIniFile => ({ src: "vanilla", folder, path: `${folder}/script.ini`, tokens: parseIni(text), ...(bbox && { bbox }) });
  const opts = { costModel: catalog.costModel, locale: { en: new Map(), ru: new Map(), pl: new Map() }, ignoredTokens: new Set<string>() };
  const head = "$TYPE VEHICLETYPE_RAIL_LOCOMOTIVE\n$TRAINSET part\n";
  const part = "$TYPE VEHICLETYPE_RAIL_VAGON\n$PURCHASE_EXCLUDE\n";

  it("состав: длина — голова + части; нет bbox.bin у части — размера нет, строка в отчёте", () => {
    const box: Bbox = [-1, 0, 0, 1, 1, 10];
    const ok = buildVehicles([ini(head, "h", box), ini(part, "part", box)], opts);
    expect(ok.vehicles[0]!.size).toEqual({ l: 20 });
    expect(ok.report.noBbox).toEqual([]);
    const bad = buildVehicles([ini(head, "h", box), ini(part, "part")], opts);
    expect(bad.vehicles[0]!.size).toBeUndefined();
    expect(bad.report.noBbox).toEqual([{ model: "vanilla:h", folders: ["part"] }]);
  });
  it("ширина — у самолётов, ширина и высота — у судов; у остальных только длина", () => {
    const box: Bbox = [-3, -2, -5, 3, 4, 5];
    const size = (type: string) => buildVehicles([ini(`$TYPE VEHICLETYPE_${type}\n`, "x", box)], opts).vehicles[0]!.size;
    expect(size("AIRPLANE")).toEqual({ l: 10, w: 6 });
    expect(size("SHIP")).toEqual({ l: 10, w: 6, h: 4 });
    expect(size("ROAD")).toEqual({ l: 10 });
  });
});

describe("замеры автора 2026-12-12: размеры совпадают с карточками игры", () => {
  for (const x of fx.length) it(`длина ${x.note}: ${x.m} м`, () => expect(model(x.id).size?.l).toBe(x.m));
  for (const x of fx.width) it(`ширина / размах ${x.note}: ${x.m} м`, () => expect(model(x.id).size?.w).toBe(x.m));
  for (const x of fx.height) it(`высота ${x.note}: ${x.m} м`, () => expect(model(x.id).size?.h).toBe(x.m));

  it("ширина — только у самолётов и судов, высота — только у судов", () => {
    for (const v of catalog.vehicles) {
      if (v.size?.w !== undefined) expect(["AIRPLANE", "SHIP"], v.id).toContain((v as unknown as { type: string }).type);
      if (v.size?.h !== undefined) expect((v as unknown as { type: string }).type, v.id).toBe("SHIP");
    }
  });
  it("у всех моделей, кроме одной, есть длина (dlc3:h_combine без bbox.bin — в отчёте сборки)", () => {
    expect(catalog.vehicles.filter((v) => !v.size).map((v) => v.id)).toEqual(["dlc3:h_combine"]);
  });
});

describe("карточка: строки «Длина», «Ширина», «Высота»", () => {
  const tile = (id: string, k: string, t = dicts.ru) => card(id, t).tiles.find((x) => x.id === k);
  it("танкер без ширины: только длина; самолёт — длина и ширина; судно — длина, ширина, высота", () => {
    expect(card("vanilla:bus_ikr_260").tiles.map((x) => x.id)).toContain("length");
    expect(tile("vanilla:bus_ikr_260", "width")).toBeUndefined();
    expect(tile("dlc5:an22", "length")).toMatchObject({ label: "Длина", value: "58 м" });
    expect(tile("dlc5:an22", "width")).toMatchObject({ label: "Ширина", value: "64 м" });
    expect(tile("dlc5:an22", "height")).toBeUndefined();
    expect(tile("vanilla:container_ship", "height")).toMatchObject({ label: "Высота", value: "40 м" });
    expect(tile("vanilla:container_ship", "length", dicts.en)).toMatchObject({ label: "Length", value: "169 m" });
  });
  it("модель без размера — без строк; длины разбега, кроме $TAKEOFF_DISTANCE, нет", () => {
    expect(card("dlc3:h_combine").tiles.some((x) => x.id === "length")).toBe(false);
  });
});

describe("валюта покупки: $COST_RUB / $COST_USD головы", () => {
  const cur = (id: string) => (model(id) as { currency?: string }).currency;
  it("рубли и доллары; у каждой модели валюта определена", () => {
    expect(cur("vanilla:personal_f125")).toBe("rub");
    expect(cur("vanilla:container_ship")).toBe("usd");
    expect(catalog.vehicles.filter((v) => !(v as { currency?: string }).currency)).toEqual([]);
  });
  it("карточка: строка «Покупка» — «Рубли ₽» / «Доллары $»", () => {
    const value = (id: string, t = dicts.ru) => card(id, t).tiles.find((x) => x.id === "currency")?.value;
    expect(value("vanilla:personal_f125")).toBe("Рубли ₽");
    expect(value("vanilla:container_ship")).toBe("Доллары $");
    expect(value("vanilla:container_ship", dicts.en)).toBe("Dollars $");
  });
});
