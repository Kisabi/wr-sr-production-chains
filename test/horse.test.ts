// Гужевые здания (P-10): признак (префикс h_, $HORSE_WORKPLACE, include/exclude), единое правило автовыбора, метка, настройка.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applyHorseConfig,
  buildBuilding,
  calculateChain,
  defaultProducer,
  parseIni,
  rankCandidates,
  takenInAuto,
  type Building,
  type GameData,
} from "../src/core";
import { dicts } from "../src/i18n";
import { buildingLabels, labelText } from "../src/ui/names";
import { DEFAULT_HORSE_IN_AUTO, emptySettings, parseSettings, producerChoices, settingsChanged, setProducerMode, setRecipe } from "../src/ui/settings";

const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;
const vanilla = (path: string, body = "") => buildBuilding(parseIni(`$TYPE_FACTORY\n$WORKERS_NEEDED 5\n$PRODUCTION steel 1\n${body}`), { kind: "vanilla", path });
const WOOD = "dlc3:h_woodcutting_post";
const V_WOOD = "vanilla:woodcutting_post";

describe("признак horse", () => {
  it("по префиксу h_ (vanilla и DLC)", () => {
    expect(buildBuilding(parseIni("$TYPE_FACTORY"), { kind: "dlc", dlc: "dlc3", path: "media_soviet/dlc3/buildings/h_farm/building.ini" }).horse).toBe(true);
    expect(buildBuilding(parseIni("$TYPE_FACTORY"), { kind: "dlc", dlc: "dlc3", path: "media_soviet/dlc3/buildings/farm/building.ini" }).horse).toBeUndefined();
  });
  it("по токену $HORSE_WORKPLACE (в том числе без префикса); токен больше не «неизвестный»", () => {
    const b = vanilla("media_soviet/buildings_types/plain.ini", "$HORSE_WORKPLACE\n");
    expect(b.horse).toBe(true);
    expect(b.raw?.HORSE_WORKPLACE).toBeUndefined();
  });
  it("у зданий модов — только токен: префикс h_ в папке не считается", () => {
    const src = (folder: string) => ({ kind: "workshop" as const, path: `1/${folder}/building.ini`, workshopId: "1", folder });
    expect(buildBuilding(parseIni("$TYPE_FACTORY"), src("h_mine")).horse).toBeUndefined();
    expect(buildBuilding(parseIni("$TYPE_FACTORY\n$HORSE_WORKPLACE"), src("mine")).horse).toBe(true);
  });
  it("include добавляет, exclude снимает; неизвестный id — предупреждение", () => {
    const a = vanilla("media_soviet/buildings_types/a.ini");
    const h = vanilla("media_soviet/buildings_types/h_x.ini");
    const map = new Map([[a.id, a], [h.id, h]]);
    const w = applyHorseConfig(map, { include: [a.id, "vanilla:nope"], exclude: [h.id] }, "cfg.json");
    expect(a.horse).toBe(true);
    expect(h.horse).toBeUndefined();
    expect(w).toEqual(["cfg.json: include: здания vanilla:nope нет в игре"]);
  });
  it("data.json: гужевая лесозаготовка помечена", () => {
    expect(data.buildings[WOOD]!.horse).toBe(true);
    expect(data.buildings[V_WOOD]!.horse).toBeUndefined();
  });
});

describe("единое правило «берётся ли здание в автовыбор»", () => {
  const b = (patch: Partial<Building>) => ({ source: { kind: "vanilla" as const, path: "x" }, ...patch });
  it("мод — при mods; гужевое — при horse; оба признака — оба условия", () => {
    expect(takenInAuto(b({}))).toBe(true);
    expect(takenInAuto(b({ horse: true }))).toBe(false);
    expect(takenInAuto(b({ horse: true }), { horse: true })).toBe(true);
    const mod = b({ source: { kind: "workshop", path: "x" } });
    expect(takenInAuto(mod)).toBe(false);
    expect(takenInAuto(mod, { mods: true })).toBe(true);
    const horseMod = b({ source: { kind: "workshop", path: "x" }, horse: true });
    expect(takenInAuto(horseMod, { mods: true })).toBe(false);
    expect(takenInAuto(horseMod, { horse: true })).toBe(false);
    expect(takenInAuto(horseMod, { mods: true, horse: true })).toBe(true);
  });
});

describe("автовыбор и гужевые здания", () => {
  const opts = { year: 1960, quality: 1 };
  const wood = (extra = {}) => calculateChain(data, { targets: [{ resource: "wood", perDay: 20 }], ...opts, recipe: {}, imports: [], ...extra });
  it("по умолчанию не берутся: ни «фиксированный», ни «меньше всего рабочих»", () => {
    expect(wood().nodes.wood!.producerId).toBe(V_WOOD);
    expect(wood({ producerMode: "fixed" }).nodes.wood!.producerId).toBe(V_WOOD);
    const ps = Object.values(data.buildings).filter((x) => x.production.some((p) => p.resource === "wood"));
    expect(rankCandidates(data, "wood", 20, () => 1).map((c) => c.buildingId)).not.toContain(WOOD);
    expect(defaultProducer(ps, "wood", undefined, {})?.id).toBe(V_WOOD);
  });
  it("с настройкой horseInAuto — гужевое попадает в кандидаты; wood — шахта, поэтому берётся умолчание (SPEC, правило шахт)", () => {
    expect(wood({ horseInAuto: true, producerMode: "minWorkers" }).nodes.wood!.producerId).toBe(V_WOOD);
    expect(wood({ producerMode: "minWorkers" }).nodes.wood!.producerId).toBe(V_WOOD);
    expect(rankCandidates(data, "wood", 20, () => 6.25, undefined, { horse: true }).map((c) => c.buildingId)).toContain(WOOD);
  });
  it("явный выбор работает всегда", () => {
    expect(wood({ recipe: { wood: WOOD } }).nodes.wood!.producerId).toBe(WOOD);
  });
  it("в списке «Производитель по умолчанию» гужевое есть всегда, с меткой; умолчанием не помечено", () => {
    const s = emptySettings();
    const row = producerChoices(data, { ...s, producerMode: "fixed" }, opts, "ru").find((c) => c.resource === "wood")!;
    const o = row.options.find((x) => x.id === WOOD)!;
    expect(o.horse).toBe(true);
    expect(o.isDefault).toBe(false);
    expect(row.options.find((x) => x.id === V_WOOD)!.isDefault).toBe(true);
    const on = producerChoices(data, { ...s, producerMode: "fixed", horseInAuto: true }, opts, "ru").find((c) => c.resource === "wood")!;
    expect(on.options.some((x) => x.isDefault)).toBe(true);
  });
  it("explicit через setRecipe не затрагивается настройкой", () => {
    const s = setRecipe(data, { ...emptySettings(), producerMode: "fixed" }, "wood", WOOD, opts);
    expect(s.recipe).toEqual({ wood: WOOD });
  });
  it("setProducerMode(fixed) не удаляет явный выбор гужевого здания", () => {
    const s = setProducerMode(data, { ...emptySettings(), recipe: { wood: WOOD } }, "fixed", opts);
    expect(s.recipe).toEqual({ wood: WOOD });
  });
});

describe("мод с $HORSE_WORKPLACE", () => {
  it("помечен и в автовыбор без настроек не берётся", () => {
    const mod = buildBuilding(parseIni("$TYPE_FACTORY\n$WORKERS_NEEDED 1\n$PRODUCTION steel 1\n$HORSE_WORKPLACE"), { kind: "workshop", path: "7/m/building.ini", workshopId: "7", folder: "m" });
    expect(mod.horse).toBe(true);
    const labels = buildingLabels({ buildings: { [mod.id]: { ...mod, names: { ru: "Кузня" } } } }, "ru");
    expect(labels[mod.id]!.dlc).toBe("mod");
    expect(labels[mod.id]!.horse).toBe(true);
    expect(labelText(labels[mod.id]!, "ru")).toBe("Кузня (мод, Гужевой транспорт)");
    expect(takenInAuto(mod, { mods: true })).toBe(false);
  });
});

describe("настройка «Гужевые здания в автовыборе»", () => {
  it("по умолчанию выкл., сохраняется, сбрасывается вместе с остальными", () => {
    expect(DEFAULT_HORSE_IN_AUTO).toBe(false);
    expect(emptySettings().horseInAuto).toBe(false);
    expect(parseSettings(JSON.stringify({ horseInAuto: true })).horseInAuto).toBe(true);
    expect(parseSettings(JSON.stringify({ horseInAuto: "yes" })).horseInAuto).toBe(false);
    expect(parseSettings(null).horseInAuto).toBe(false);
    expect(settingsChanged({ ...emptySettings(), horseInAuto: true })).toBe(true);
    expect(settingsChanged(emptySettings())).toBe(false);
  });
  it("метка «Гужевой транспорт» / «Horse-drawn» (игровая строка 1949)", () => {
    expect(dicts.ru.horseBadge).toBe("Гужевой транспорт");
    expect(dicts.en.horseBadge).toBe("Horse-drawn");
    const l = buildingLabels(data, "ru")[WOOD]!;
    expect(l.horse).toBe(true);
    expect(l.dlc).toBe("dlc3");
    expect(labelText(l, "ru")).toContain("Early Start, Гужевой транспорт");
  });
});
