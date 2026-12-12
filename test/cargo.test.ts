import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cargoLines, cargoTons } from "../src/core/cargo";
import { buildCargoRules, isShown, type CargoConfig } from "../scripts/lib/cargoRules";
import { checkSpecial, specialPairs } from "../scripts/lib/specialTokens";
import { formatGameTons } from "../src/ui/format";

const config = JSON.parse(readFileSync("scripts/config/cargo-types.json", "utf8")) as CargoConfig;
const measurements = JSON.parse(readFileSync("test/fixtures/cargo-measurements.json", "utf8")) as { models: { id: string; capacity: number; type: string; tons: Record<string, number> }[] };
const vehicles = JSON.parse(readFileSync("public/data/vehicles.json", "utf8")) as {
  cargo: { rules: Record<string, Record<string, number>>; types: Record<string, { names: { en?: string; ru?: string } }> };
  vehicles: { id: string; transport?: string; only?: string[]; container?: true; units: { C: number }[] }[];
};
const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as { resources: Record<string, unknown> | { id: string }[] };
const built = buildCargoRules(config);
const model = (id: string) => vehicles.vehicles.find((v) => v.id === id)!;
const capacityOf = (id: string) => model(id).units.reduce((s, u) => s + u.C, 0);

describe("груз по ресурсам: округление как в игре", () => {
  it("≥ 10 т — дробь отбрасывается, < 10 т — до десятых", () => {
    expect(cargoTons(17, 0.8)).toBe(13); // 13,6
    expect(cargoTons(17, 0.7)).toBe(11); // 11,9
    expect(cargoTons(17, 0.5)).toBe(8.5);
    expect(cargoTons(17, 0.4)).toBe(6.8);
    expect(cargoTons(17, 0.3)).toBe(5.1);
    expect(cargoTons(17, 0.25)).toBe(4.3); // 4,25 → 4,3
  });

  it("17 × 0,35 в float = 5,9499… — в игре 5,9 (без поправки вверх)", () => {
    expect(17 * 0.35).toBeLessThan(5.95);
    expect(cargoTons(17, 0.35)).toBe(5.9);
  });

  it("шум float у целых не роняет результат: 10 т остаются 10", () => {
    expect(cargoTons(12.5, 0.8)).toBe(10);
    expect(cargoTons(20, 0.7)).toBe(14);
  });

  it("границы: 19,8 → 19; 9,9 → 9,9; 10 → 10; 22 × 0,45 → 9,9; 29 × 0,9 → 26", () => {
    expect(cargoTons(22, 0.9)).toBe(19);
    expect(cargoTons(22, 0.45)).toBe(9.9);
    expect(cargoTons(10, 1)).toBe(10);
    expect(cargoTons(9.9, 1)).toBe(9.9);
    expect(cargoTons(29, 0.9)).toBe(26);
    expect(cargoTons(3.32, 0.75)).toBe(2.5);
    expect(cargoTons(5, 1)).toBe(5);
  });
});

describe("запись тонн: < 10 — всегда один знак, ≥ 10 — целое", () => {
  it("ru: «5,0», «2,5», «9,9», «10», «19», «69»", () => {
    expect(formatGameTons(5, "ru")).toBe("5,0");
    expect(formatGameTons(2.5, "ru")).toBe("2,5");
    expect(formatGameTons(9.9, "ru")).toBe("9,9");
    expect(formatGameTons(10, "ru")).toBe("10");
    expect(formatGameTons(19, "ru")).toBe("19");
    expect(formatGameTons(69, "ru")).toBe("69");
    expect(formatGameTons(1.5, "ru")).toBe("1,5");
    expect(formatGameTons(0.5, "ru")).toBe("0,50");
  });
  it("границы формата игры (S-117): 10; 9,96; 1; 0,995; 0,9; 0,05; 0,004; 0,0004", () => {
    expect(formatGameTons(10, "ru")).toBe("10");
    expect(formatGameTons(9.96, "ru")).toBe("10"); // 10,0 → без дроби
    expect(formatGameTons(1, "ru")).toBe("1,0");
    expect(formatGameTons(0.995, "ru")).toBe("1,0"); // 1,00 → «1,0»
    expect(formatGameTons(0.9, "ru")).toBe("0,90");
    expect(formatGameTons(0.05, "ru")).toBe("0,05");
    expect(formatGameTons(0.004, "ru")).toBe("0,004");
    expect(formatGameTons(0.0004, "ru")).toBe("0,0004");
    expect(formatGameTons(0.9, "en")).toBe("0.90");
    expect(formatGameTons(0, "ru")).toBe("0,0");
  });
  it("en: точка; шум float у целых", () => {
    expect(formatGameTons(5, "en")).toBe("5.0");
    expect(formatGameTons(28.999999999999996, "en")).toBe("29");
    expect(formatGameTons(2160, "en")).toBe("2,160");
  });
});

describe("эталон: КМЗ-5410 (крытый), вместимость 17 т", () => {
  const lines = cargoLines(capacityOf("vanilla:covered_kmz_5410"), model("vanilla:covered_kmz_5410").transport, vehicles.cargo.rules, model("vanilla:covered_kmz_5410").only);
  const tons = Object.fromEntries(lines.map((l) => [l.resource, l.tons]));

  it("все 12 значений совпадают с тултипом игры", () => {
    expect(capacityOf("vanilla:covered_kmz_5410")).toBe(17);
    expect(tons).toEqual({
      plants: 13,
      fabric: 11,
      alcohol: 8.5,
      food: 8.5,
      clothes: 8.5,
      mcomponents: 8.5,
      explosives: 6.8,
      livestock: 5.9, // скот в крытом кузове — 35 %
      ecomponents: 5.9,
      eletronics: 5.9,
      chemicals: 5.1,
      plastics: 4.3,
    });
  });

  it("порядок — по убыванию тонн", () => {
    const t = lines.map((l) => l.tons);
    expect(t).toEqual([...t].sort((a, b) => b - a));
  });
});

describe("правила по типам груза", () => {
  it("Nuclear — только контейнеры: ядерных материалов нет ни у одного типа груза", () => {
    const all = new Set(Object.values(built.rules).flatMap((r) => Object.keys(r)));
    for (const id of ["nuclearfuel", "nuclearfuelburned", "uf6"]) expect(all.has(id)).toBe(false);
  });

  it("альтернативы таблицы: отходы в сыпучем / открытом, скот в крытом, «Other» у универсальных", () => {
    expect(built.rules.GRAVEL!.waste_aluminium).toBe(0.7);
    expect(built.rules.GRAVEL!.waste_steel).toBe(0.6);
    expect(built.rules.GRAVEL!.waste_gravel).toBe(1);
    expect(built.rules.OPEN!.waste_plastic).toBe(0.8);
    expect(built.rules.COVERED!.livestock).toBe(0.35);
    expect(built.rules.LIVESTOCK!.livestock).toBe(0.75);
    expect(built.rules.COOLER!.meat).toBe(0.5);
    expect(Object.keys(built.rules.GENERAL!).sort()).toEqual(
      ["alcohol", "alumina", "aluminium", "boards", "bricks", "cement", "chemicals", "clothes", "ecomponents", "eletronics", "explosives", "fabric", "food", "livestock", "mcomponents", "meat", "plants", "plastics", "prefabpanels", "steel", "wood", "yellowcake"],
    );
    expect(built.rules.GENERAL!.waste_plastic).toBeUndefined();
  });

  it("жидкие и сыпучие с плотностью 100 % — на всю вместимость", () => {
    const gravel = cargoLines(11, "GRAVEL", built.rules);
    expect(gravel.find((l) => l.resource === "gravel")?.tons).toBe(11);
    expect(cargoLines(16, "OIL", built.rules).map((l) => l.resource).sort()).toEqual(["bitumen", "fertiliser_liquid", "fuel", "kerosene", "oil"]);
  });

  it("$RESOURCE_ALLOW_ONLY сужает список (лесовоз — только дерево)", () => {
    const wood = vehicles.vehicles.find((v) => v.only?.length === 1 && v.only[0] === "wood" && v.transport === "OPEN")!;
    expect(cargoLines(10, wood.transport, built.rules, wood.only)).toEqual([{ resource: "wood", tons: 10 }]);
    // ресурса модели нет в таблице типа груза — пусто (карточка покажет общую вместимость)
    expect(cargoLines(10, "OPEN", built.rules, ["vehicles"])).toEqual([]);
  });

  it("нет правил для типа груза (PASSANGER) или вместимости — пусто", () => {
    expect(cargoLines(10, "PASSANGER", built.rules)).toEqual([]);
    expect(cargoLines(0, "COVERED", built.rules)).toEqual([]);
    expect(cargoLines(10, undefined, built.rules)).toEqual([]);
  });

  it("контейнерные носители помечены в данных", () => {
    expect(model("vanilla:container_ship").container).toBe(true);
    expect(model("vanilla:covered_kmz_5410").container).toBeUndefined();
  });
});

describe("замеры автора (test/fixtures/cargo-measurements.json): тонны по ресурсам как в тултипе игры", () => {
  for (const m of measurements.models) {
    it(`${m.id}: ${m.capacity} т, ${m.type}`, () => {
      const v = model(m.id);
      expect(v.transport).toBe(m.type);
      expect(capacityOf(m.id)).toBe(m.capacity);
      const lines = cargoLines(capacityOf(m.id), v.transport, vehicles.cargo.rules, v.only);
      expect(Object.fromEntries(lines.map((l) => [l.resource, l.tons]))).toEqual(m.tons);
    });
  }
});

describe("данные и конфиг", () => {
  it("правила в vehicles.json — раскладка cargo-types.json (файл собран из этого конфига)", () => {
    expect(vehicles.cargo.rules).toEqual(built.rules);
  });

  it("у каждого типа конфига есть название в vehicles.json; WASTE — «Нет грузов/пассажиров» (№ 1787, как в игре)", () => {
    expect(Object.keys(vehicles.cargo.types).sort()).toEqual(Object.keys(config.types).sort());
    expect(vehicles.cargo.types.WASTE!.names.en).toBe("No cargo/passengers");
    expect(vehicles.cargo.types.SEWAGE!.names.en).toBe("Sewage tank"); // № 1820, замер V3S sewage truck 2026-12-12
    expect(vehicles.cargo.types.WATER!.names.en).toBe("Water tank"); // № 1819, по аналогии (не замерено)
    expect(vehicles.cargo.types.OIL!.names.ru).toBe("Цистерна для наливных грузов");
    expect(vehicles.cargo.types.CEMENT!.names.en).toBe("Dry bulk tank"); // № 3050 (S-105)
    expect(vehicles.cargo.types.GENERAL!.names.en).toBe("General cargo"); // № 1793
  });

  it("все ресурсы конфига есть в data.json, src — из списка", () => {
    const ids = (Array.isArray(data.resources) ? data.resources.map((r) => r.id) : Object.keys(data.resources)) as string[];
    const b = buildCargoRules(config, ids);
    expect(b.unknownResources).toEqual([]);
    expect(b.badSources).toEqual([]);
  });

  it("не подтверждённое остаётся в конфиге, но не в правилах; золы, горючих и прочих отходов нет нигде", () => {
    expect(isShown("unconfirmed")).toBe(false);
    expect(isShown("file+measure")).toBe(true);
    expect(config.types.WASTE!.resources.waste!.src).toBe("unconfirmed");
    expect(built.rules.WASTE!.waste).toBeUndefined();
    const all = new Set(Object.values(config.types).flatMap((t) => Object.keys(t.resources)));
    for (const id of ["waste_ash", "waste_burnable", "waste_other"]) expect(all.has(id)).toBe(false);
  });
});

describe("сверка со SPECIAL-токенами складов", () => {
  const ini = [
    "$STORAGE_EXPORT_SPECIAL RESOURCE_TRANSPORT_OIL 150 kerosene",
    "$STORAGE_IMPORT_SPECIAL RESOURCE_TRANSPORT_CRYO 0 lox",
    "$STORAGE_SPECIAL_TRASH_BIG RESOURCE_TRANSPORT_WASTE 0 waste_steel",
    "--$STORAGE_SPECIAL RESOURCE_TRANSPORT_OPEN 5 wood",
    "$STORAGE_EXPORT RESOURCE_TRANSPORT_OIL 150",
    "$STORAGE_FUEL RESOURCE_TRANSPORT_OIL 90.00",
  ].join("\r\n");

  it("читает только SPECIAL-токены с ресурсом, пропуская закомментированные и обычные склады", () => {
    expect(specialPairs(ini)).toEqual(["OIL/kerosene", "CRYO/lox", "WASTE/waste_steel"]);
  });

  it("расхождения: пара SPECIAL вне конфига и пара file вне SPECIAL", () => {
    const r = checkSpecial(config, ["OIL/kerosene", "OIL/unknown_res"]);
    expect(r.missingInConfig).toEqual(["OIL/unknown_res"]);
    expect(r.notInSpecial).toContain("CRYO/lox");
    expect(r.notInSpecial).not.toContain("OIL/kerosene");
  });
});
