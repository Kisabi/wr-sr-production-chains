import { describe, expect, it } from "vitest";
import { buildingLabels, defaultLang, isSelectable, labelText, pickName } from "../src/ui/names";

describe("pickName: язык → другой язык → nameRaw → id", () => {
  const full = { names: { en: "Steel", ru: "Сталь" }, nameRaw: "raw" };
  it("язык интерфейса", () => {
    expect(pickName(full, "steel", "ru")).toBe("Сталь");
    expect(pickName(full, "steel", "en")).toBe("Steel");
  });
  it("другой язык", () => {
    expect(pickName({ names: { en: "Steel" }, nameRaw: "raw" }, "steel", "ru")).toBe("Steel");
    expect(pickName({ names: { ru: "Сталь" } }, "steel", "en")).toBe("Сталь");
  });
  it("пустая строка считается отсутствием", () => {
    expect(pickName({ names: { ru: " ", en: "Steel" } }, "steel", "ru")).toBe("Steel");
  });
  it("nameRaw", () => expect(pickName({ names: {}, nameRaw: "Mod Factory" }, "workshop:1:x", "en")).toBe("Mod Factory"));
  it("id", () => {
    expect(pickName({ names: {} }, "kerosene", "ru")).toBe("kerosene");
    expect(pickName(undefined, "missing", "en")).toBe("missing");
  });
});

describe("defaultLang", () => {
  it("ru, если navigator.language начинается с ru", () => {
    expect(defaultLang("ru")).toBe("ru");
    expect(defaultLang("ru-RU")).toBe("ru");
  });
  it("иначе en", () => {
    expect(defaultLang("en-US")).toBe("en");
    expect(defaultLang("uk-UA")).toBe("en");
    expect(defaultLang(undefined)).toBe("en");
  });
});

describe("buildingLabels: правила названий зданий", () => {
  type B = Parameters<typeof buildingLabels>[0]["buildings"][string];
  const b = (id: string, ru: string, workers: number, extra: Partial<B> = {}): B => ({
    id, names: { ru, en: ru + " EN" }, workers, obsolete: false,
    source: id.startsWith("dlc3:") ? { kind: "dlc", dlc: "dlc3", path: "" } : { kind: "vanilla", path: "" },
    ...extra,
  });
  const data = {
    buildings: Object.fromEntries(
      [
        b("vanilla:gravelmine", "Гравийный карьер", 40),
        b("vanilla:gravel_mine_big", "Гравийный карьер", 100),
        b("vanilla:coal_mine", "Угольная шахта", 220),
        b("dlc3:mine_coal", "Угольная шахта", 100),
        b("dlc3:distillery_old", "Ликёрка", 100),
        b("dlc3:distillery_small", "Ликёрка", 35),
        b("vanilla:fertilizer", "Удобрения", 50, { hidden: true }),
        b("vanilla:fertilizer_v2", "Удобрения", 60),
        b("vanilla:brick_old", "Кирпичный завод", 100, { obsolete: true }),
        b("vanilla:brick", "Кирпичный завод", 75),
      ].map((x) => [x.id, x]),
    ),
  };
  const ru = buildingLabels(data, "ru");

  it("дубли одного источника — « · N раб.»", () => {
    expect(ru["vanilla:gravelmine"]!.name).toBe("Гравийный карьер · 40 раб.");
    expect(ru["vanilla:gravel_mine_big"]!.name).toBe("Гравийный карьер · 100 раб.");
    expect(ru["dlc3:distillery_small"]!.name).toBe("Ликёрка · 35 раб.");
    expect(buildingLabels(data, "en")["vanilla:gravelmine"]!.name).toBe("Гравийный карьер EN · Workers: 40");
    // short — без различителя (таблица, где рабочие в своей колонке).
    expect(ru["vanilla:gravelmine"]!.short).toBe("Гравийный карьер");
  });

  it("здание cwc: без метки DLC, дубли ищутся вместе с vanilla", () => {
    const cwc = (id: string, workers: number) => b(id, "Завод", workers, { source: { kind: "dlc", dlc: "cwc", path: "" } });
    const l = buildingLabels({ buildings: { "vanilla:p": b("vanilla:p", "Завод", 10), "cwc:p": cwc("cwc:p", 700) } }, "ru");
    expect(l["cwc:p"]!.dlc).toBeUndefined();
    expect(l["cwc:p"]!.name).toBe("Завод · 700 раб.");
    expect(l["vanilla:p"]!.name).toBe("Завод · 10 раб.");
    expect(labelText(l["cwc:p"]!, "ru")).toBe("Завод · 700 раб.");
  });

  it("одно имя в vanilla и DLC — не дубль: различает метка Early Start", () => {
    expect(ru["vanilla:coal_mine"]).toEqual({ name: "Угольная шахта", short: "Угольная шахта", title: "vanilla:coal_mine" });
    expect(ru["dlc3:mine_coal"]).toEqual({ name: "Угольная шахта", short: "Угольная шахта", dlc: "dlc3", title: "dlc3:mine_coal" });
    expect(labelText(ru["dlc3:mine_coal"]!, "ru")).toBe("Угольная шахта (Early Start)");
    expect(labelText(ru["vanilla:coal_mine"]!, "ru")).toBe("Угольная шахта");
  });

  it("hidden и obsolete не считаются дублями видимых зданий", () => {
    expect(ru["vanilla:fertilizer_v2"]!.name).toBe("Удобрения");
    expect(ru["vanilla:brick"]!.name).toBe("Кирпичный завод");
  });

  it("скрытое здание, попавшее в расчёт, отличается от видимого числом рабочих", () => {
    expect(ru["vanilla:brick_old"]!.name).toBe("Кирпичный завод · 100 раб.");
  });

  it("id только в title, не в названии", () => {
    for (const [id, l] of Object.entries(ru)) {
      expect(l.title).toBe(id);
      expect(l.name).not.toContain(id);
    }
  });

  it("isSelectable: obsolete и hidden в выборе не показываются", () => {
    expect(isSelectable({ obsolete: false })).toBe(true);
    expect(isSelectable({ obsolete: true })).toBe(false);
    expect(isSelectable({ obsolete: false, hidden: true })).toBe(false);
  });
});

describe("cwc — часть базовой игры", () => {
  it("isBaseGame: vanilla и cwc — да, dlc3 и моды — нет; по умолчанию vanilla впереди cwc", async () => {
    const { isBaseGame, defaultProducer } = await import("../src/core");
    const mk = (id: string, source: object) => ({ id, source, production: [{ resource: "x", perWorkerDay: 1 }] }) as never;
    expect(isBaseGame(mk("a", { kind: "vanilla", path: "" }))).toBe(true);
    expect(isBaseGame(mk("b", { kind: "dlc", dlc: "cwc", path: "" }))).toBe(true);
    expect(isBaseGame(mk("c", { kind: "dlc", dlc: "dlc3", path: "" }))).toBe(false);
    const d3 = mk("dlc3:p", { kind: "dlc", dlc: "dlc3", path: "" });
    const cwc = mk("cwc:p", { kind: "dlc", dlc: "cwc", path: "" });
    const van = mk("vanilla:p", { kind: "vanilla", path: "" });
    expect(defaultProducer([d3, cwc, van], "x")!.id).toBe("vanilla:p");
    expect(defaultProducer([d3, cwc], "x")!.id).toBe("cwc:p");
  });
});
