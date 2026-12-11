// Трудодни линий (line:*) и линии (kind productionLine) в data.json не «протекают» в интерфейс (этап «Техника», шаг 4, этап 1; план п. 4.6).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculateChain, isLineResource, type GameData } from "../src/core";
import { isProducingBuilding } from "../src/core/buildBuilding";
import { producersOf } from "../src/core/chain";
import { depositsView } from "../src/ui/deposits";
import { resourceGroups } from "../src/ui/resourceGroups";
import { chainStateOf, checkState } from "../src/ui/savedChains";
import { emptySettings, producerChoices } from "../src/ui/settings";
import { statsResources } from "../src/ui/stats/load";
import { noProducerResources } from "../src/ui/targets";

const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;
const lineIds = Object.keys(data.resources).filter((r) => isLineResource(r));
const lines = Object.values(data.buildings).filter((b) => b.kind === "productionLine");

describe("isLineResource", () => {
  it("по id и по записи ресурса", () => {
    expect(isLineResource("line:vehicle")).toBe(true);
    expect(isLineResource("steel")).toBe(false);
    expect(isLineResource({ id: "x", line: "air" })).toBe(true);
    expect(isLineResource(data.resources.steel!)).toBe(false);
    for (const id of lineIds) expect(isLineResource(data.resources[id]!), id).toBe(true);
  });

  it("в data.json есть 4 ресурса трудодней и линии (иначе тесты ниже ничего не проверяют)", () => {
    expect(lineIds.sort()).toEqual(["line:air", "line:dock", "line:rail", "line:vehicle"]);
    expect(lines.length).toBe(8);
  });
});

describe("ни один список выбора не содержит line:*", () => {
  const opts = { year: 1960, quality: 0.6 };

  it("сетка выбора ресурса цели (resourceGroups)", () => {
    const all = Object.values(resourceGroups(data)).flat();
    expect(all.length).toBeGreaterThan(30);
    expect(all.filter((r) => isLineResource(r))).toEqual([]);
  });

  it("Настройки → «Производители»: строки «Трудодни: <линия>» (S-75, этап 5) — список производителей, не выбор ресурса", () => {
    const choice = producerChoices(data, emptySettings(), opts, "ru", undefined, false).filter((r) => isLineResource(r.resource));
    expect(choice.map((r) => r.resource).sort()).toEqual(["line:air", "line:rail", "line:vehicle"]);
    const all = producerChoices(data, emptySettings(), opts, "ru", undefined, true).filter((r) => isLineResource(r.resource));
    expect(all.map((r) => r.resource).sort()).toEqual(["line:air", "line:dock", "line:rail", "line:vehicle"]);
    // Линии — только в строках трудодней; устаревшей vanilla:production_train нет.
    const rows = producerChoices(data, emptySettings(), opts, "ru", undefined, true);
    for (const r of rows.filter((x) => !isLineResource(x.resource))) expect(r.options.filter((o) => data.buildings[o.id]?.kind === "productionLine"), r.resource).toEqual([]);
    expect(all.flatMap((r) => r.options.map((o) => o.id))).not.toContain("vanilla:production_train");
  });

  it("режим «Импорт» по умолчанию (ресурсы без производителя) — без line:*", () => {
    expect([...noProducerResources(data)].filter((r) => isLineResource(r))).toEqual([]);
  });

  it("статистика сохранения не заполняет line:*", () => {
    const known = statsResources(data);
    expect([...known].filter((r) => isLineResource(r))).toEqual([]);
    expect(known.has("steel")).toBe(true);
  });

  it("«Добавить шахту…» — без линий", () => {
    const v = depositsView(data, {}, [], "", {}, {}, "ru");
    expect(v.addOptions.filter((o) => data.buildings[o.id]?.kind === "productionLine")).toEqual([]);
  });

  it("снимок цепочки: цель и режимы по line:* — неизвестный ресурс", () => {
    const state = chainStateOf(
      { year: 1960, quality: 60, excludeRaw: true, exactLoad: false, excludeTreatmentChemicals: false, deposits: {} } as never,
      { targets: [{ resource: "line:vehicle", targetMode: "perDay", perDay: "100", buildings: "1" }, { resource: "steel", targetMode: "perDay", perDay: "10", buildings: "1" }], recipe: {}, exactLoad: { "line:air": true }, modes: { "line:rail": { mode: "import" } } },
    );
    const r = checkState(data, state);
    expect(r.state.targets.map((t) => t.resource)).toEqual(["steel"]);
    expect(r.state.modeByResource).toEqual({});
    expect(r.state.exactLoadByResource).toEqual({});
    expect(r.warnings).toContainEqual({ kind: "unknownResource", resource: "line:vehicle" });
  });
});

describe("линии не видны выбору производителя, автовыбору, мусору и воде", () => {
  it("isProducingBuilding линий не возвращает; producersOf — линии только для line:* (этап 2), без устаревшей", () => {
    for (const b of lines) expect(isProducingBuilding(b), b.id).toBe(false);
    for (const r of lineIds) {
      const kind = data.resources[r]!.line;
      expect(producersOf(data, r, { includeObsolete: true }).map((b) => b.id), r).toEqual(lines.filter((b) => b.line?.kind === kind).map((b) => b.id).sort());
      expect(producersOf(data, r).some((b) => b.obsolete), r).toBe(false);
    }
    for (const r of Object.keys(data.resources).filter((x) => !isLineResource(x))) expect(producersOf(data, r, { includeObsolete: true }).some((b) => b.kind === "productionLine"), r).toBe(false);
  });

  it("цепочки (автовыбор «меньше всего работников», вода, мусор) — без линий и line:*", () => {
    for (const resource of ["ecomponents", "steel", "eletronics", "plastics"]) {
      const res = calculateChain(data, {
        targets: [{ resource, perDay: 100 }], year: 1960, quality: 0.6, recipe: {}, imports: [], excludeRaw: false, producerMode: "minWorkers",
        water: { treat: true, quality: 0.9, skipTreatmentConsumables: true },
      });
      expect(Object.keys(res.buildings).filter((id) => data.buildings[id]?.kind === "productionLine"), resource).toEqual([]);
      expect(Object.keys(res.nodes).filter((r) => isLineResource(r)), resource).toEqual([]);
      expect(res.imports.filter((i) => isLineResource(i.resource)), resource).toEqual([]);
    }
  });
});
