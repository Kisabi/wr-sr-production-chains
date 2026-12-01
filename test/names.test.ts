import { describe, expect, it } from "vitest";
import { defaultLang, pickName } from "../src/ui/names";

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
