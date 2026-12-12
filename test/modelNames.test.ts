// S-84 (Q13): одинаковые названия моделей в окне выбора различаются суффиксом — только у дублей.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dicts } from "../src/i18n";
import { pickName } from "../src/ui/names";
import { duplicateSuffixes, filterPicker, pickerItems, CAT_ALL } from "../src/ui/vehiclePicker";
import type { VehiclesFile } from "../src/ui/vehiclesData";

const catalog = JSON.parse(readFileSync("public/data/vehicles.json", "utf8")) as VehiclesFile;

for (const lang of ["ru", "en"] as const) {
  describe(`названия моделей, ${lang}`, () => {
    const t = dicts[lang];
    const items = pickerItems(catalog, t, lang);
    const base = new Map(catalog.vehicles.map((v) => [v.id, pickName(v, v.id, lang)]));
    const count = new Map<string, number>();
    for (const n of base.values()) count.set(n, (count.get(n) ?? 0) + 1);
    const dupIds = new Set([...base].filter(([, n]) => count.get(n)! > 1).map(([id]) => id));

    it("есть дубли; одинаковые названия остаются только внутри одной группы фильтра", () => {
      expect(dupIds.size).toBeGreaterThan(0);
      const byName = new Map<string, Set<string>>();
      for (const i of items) byName.set(i.name, (byName.get(i.name) ?? new Set()).add(catalog.vehicles.find((v) => v.id === i.id)!.cats[0] ?? ""));
      const names = items.map((i) => i.name);
      for (const n of names) expect(byName.get(n)!.size, n).toBe(1);
    });
    it("суффикс — только название группы: ни типа груза, ни DLC, ни id", () => {
      for (const [id, s] of duplicateSuffixes(catalog, t, lang)) expect(s, id).not.toMatch(/PASSANGER|vanilla:|dlc\d?:|cwc:|,/);
    });
    it("суффикс — только у дублей; у остальных название без изменений", () => {
      for (const i of items) {
        if (dupIds.has(i.id)) expect(i.name.startsWith(base.get(i.id)!)).toBe(true);
        else expect(i.name).toBe(base.get(i.id));
      }
      expect(duplicateSuffixes(catalog, t, lang).size).toBeLessThanOrEqual(dupIds.size);
    });
    it("поиск по названию игры находит и дубль с суффиксом", () => {
      const id = [...dupIds][0]!;
      const view = filterPicker(items, { tab: items.find((i) => i.id === id)!.tab, cat: CAT_ALL, query: base.get(id)!, year: null, sort: "name", lang });
      expect(view.list.some((i) => i.id === id)).toBe(true);
    });
  });
}

describe("суффикс дублей", () => {
  it("только группа фильтра; дубли одной группы — без подписи (синтетический каталог)", () => {
    const m = (id: string, cats: string[], transport: string | undefined, src: string) =>
      ({ id, group: "g", traction: null, units: [], status: "ok", src, cats, years: null, names: { en: "Truck", ru: "Грузовик" }, ...(transport ? { transport } : {}) });
    const cat = { names: { en: "A" }, tab: "vehicle" as const };
    const cat2 = { names: { en: "B" }, tab: "vehicle" as const };
    const c = {
      costModel: {}, lineKinds: {}, cats: { a: cat, b: cat2 },
      cargo: { source: "x", rules: {}, types: { OPEN: { names: { en: "Open" } }, OIL: { names: { en: "Oil" } } } },
      vehicles: [
        m("v:1", ["a"], "OPEN", "vanilla"), m("v:2", ["b"], "OPEN", "vanilla"),   // разные группы → группа
        m("v:3", ["a"], "OIL", "vanilla"),                                       // группа a совпала с v:1 → тип груза
        m("v:4", ["a"], "OPEN", "dlc3"),                                         // группа и груз как у v:1 → DLC
        m("v:5", ["a"], "OPEN", "dlc3"),                                         // всё как у v:4 → id
      ],
    } as unknown as VehiclesFile;
    const s = duplicateSuffixes(c, dicts.en, "en");
    expect(s.get("v:2")).toBe("B");
    for (const id of ["v:1", "v:3", "v:4", "v:5"]) expect(s.get(id)).toBe("A");
    // Все дубли в одной группе — подписи нет вовсе.
    const same = { ...c, vehicles: c.vehicles.filter((v) => v.id !== "v:2") } as unknown as VehiclesFile;
    expect(duplicateSuffixes(same, dicts.en, "en").size).toBe(0);
  });
});
