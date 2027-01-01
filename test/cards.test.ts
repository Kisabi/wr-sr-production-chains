import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculateChain, type GameData } from "../src/core";
import { placeCard } from "../src/ui/components/HoverCard";
import { buildingCard, machineCard } from "../src/ui/viewModel";

const real = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const opts = { year: 1960, quality: 0.6, wellQuality: 0.7 };

describe("карточки", () => {
  it("машина: название, навык, годы, страна на языке интерфейса, иконка", () => {
    const c = machineCard(real, "vanilla:service_exvacator_e10011", "ru");
    expect(c.country).toBe("СССР");
    expect(machineCard(real, "vanilla:service_exvacator_e10011", "en").country).toBe("Soviet Union");
    expect(c.icon).toMatch(/^icons\/vehicles\/.+\.webp$/);
    expect(Number(c.skill)).toBeGreaterThan(0);
    expect(c.years).toBeDefined();
  });

  it("у всех машин в data.json есть иконка и страна", () => {
    for (const v of Object.values(real.vehicles ?? {})) {
      expect(v.icon, v.id).toBeDefined();
      expect(v.country?.en, v.id).toBeTruthy();
    }
  });

  it("здание: выпуск и входы одного здания в день, электричество процесса", () => {
    const r = calculateChain(real, { targets: [{ resource: "steel", perDay: 10 }], year: 1960, quality: 0.6, recipe: {}, imports: [], excludeRaw: true });
    const c = buildingCard(real, "vanilla:steel_mill_v2", r, opts, "ru")!;
    expect(c.outputs.map((f) => f.resource)).toContain("steel");
    expect(c.inputs.map((f) => f.resource)).toEqual(expect.arrayContaining(["coal", "iron"]));
    expect(c.outputs[0]!.text).toMatch(/ т$/);
    expect(c.processMW).not.toBe("—");
    expect(c.machines).toBeUndefined();
  });

  it("карьер: техника как в расчёте; требуемое качество воды — у здания с требованием", () => {
    const r = calculateChain(real, { targets: [{ resource: "rawgravel", perDay: 50 }], year: 1960, quality: 0.6, recipe: {}, imports: [], excludeRaw: false });
    const [id] = Object.keys(r.machines);
    const c = buildingCard(real, id!, r, opts, "ru")!;
    expect(c.machines?.count).toBe(r.machines[id!]!.count);
    expect(c.machines?.groups[0]?.card.name).toBeTruthy();
    const withQ = Object.values(real.buildings).find((b) => (b.water?.requiredQuality ?? 0) > 0)!;
    expect(buildingCard(real, withQ.id, r, opts, "ru")!.requiredQuality).toMatch(/%$/);
  });
});

describe("placeCard", () => {
  const view = { width: 1280, height: 800 };
  const card = { width: 300, height: 200 };
  it("высокую карточку размещает слева от числа, на узком экране удерживает в окне", () => {
    const tall = { width: 300, height: 450 };
    const p = placeCard({ left: 950, top: 380, right: 1000, bottom: 420 }, tall, view);
    expect(p.left + tall.width).toBeLessThan(950);
    const narrow = placeCard({ left: 10, top: 250, right: 60, bottom: 270 }, tall, { width: 320, height: 560 });
    expect(narrow.top + tall.height).toBeLessThanOrEqual(552);
  });
  it("справа от элемента, если помещается — не перекрывает элемент", () => {
    const p = placeCard({ left: 100, top: 100, right: 140, bottom: 140 }, card, view);
    expect(p.left).toBeGreaterThanOrEqual(140);
    expect(p.top).toBe(100);
  });
  it("узкий экран: снизу, иначе сверху; внутри окна по горизонтали", () => {
    const narrow = { width: 375, height: 700 };
    const below = placeCard({ left: 300, top: 100, right: 340, bottom: 140 }, card, narrow);
    expect(below.top).toBeGreaterThanOrEqual(140);
    expect(below.left + card.width).toBeLessThanOrEqual(375);
    const above = placeCard({ left: 100, top: 600, right: 140, bottom: 640 }, card, narrow);
    expect(above.top + card.height).toBeLessThanOrEqual(600);
  });
});
