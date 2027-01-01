import { describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { fill } from "../src/i18n";
import { ru } from "../src/i18n/ru";

describe("i18n", () => {
  it("различает режим, своё покрытие, конечный выход и излишек", () => {
    expect([ru.modeExisting, ru.resColExisting, ru.resBarExisting, ru.schemeExport])
      .toEqual(["Уже есть", "Своё", "Покрыто своим", "Конечный выход"]);
    expect([en.modeExisting, en.resColExisting, en.resBarExisting, en.schemeExport])
      .toEqual(["Already have", "Own supply", "Covered by own supply", "Final output"]);
    for (const d of [ru, en]) {
      expect(d.schemeExport).not.toBe(d.schemeSurplus);
      expect(d.toggleExcludeRawHint).toContain(d.resRawInput);
      expect(d.toggleExcludeRawHint).not.toContain(d.rawInputsTitle);
      expect(d.howWaste).toContain(d.toggleExcludeTreatmentChemicals);
      expect(d.howWaste + d.howWastePath).not.toMatch(/только показ[,;)]|display only/i);
    }
  });
  it("различает суточную массу, темп техники и энергию", () => {
    expect([ru.chainMassPerDay, ru.vehUnitTPerDay, ru.vehUnitDay, ru.summaryPowerMWhUnit])
      .toEqual(["т/день", "т/день", "шт/сут", "МВт·ч/день"]);
    expect([en.chainMassPerDay, en.vehUnitTPerDay, en.vehUnitDay, en.summaryPowerMWhUnit])
      .toEqual(["t/day", "t/day", "units/day", "MWh/day"]);
  });
  it("ключи en и ru совпадают", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(ru).sort());
  });
  it("нет пустых строк", () => {
    for (const d of [en, ru]) for (const [k, v] of Object.entries(d)) expect(v.trim(), k).not.toBe("");
  });
  it("плейсхолдеры совпадают", () => {
    const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const k of Object.keys(ru) as (keyof typeof ru)[]) expect(ph(en[k]), k).toEqual(ph(ru[k]));
  });
  it("fill", () => {
    expect(fill("сборка {build}, {date}", { build: "1", date: "x" })).toBe("сборка 1, x");
    expect(fill("{a} {b}", { a: 1 })).toBe("1 {b}");
  });
});
