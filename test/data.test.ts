import { describe, expect, it } from "vitest";
import { checkSchema } from "../src/ui/data";

describe("checkSchema", () => {
  it("schemaVersion 1 — ок", () => expect(checkSchema({ schemaVersion: 1, resources: {}, buildings: {} }).ok).toBe(true));
  it("другая версия или мусор — ошибка", () => {
    expect(checkSchema({ schemaVersion: 2 })).toEqual({ ok: false, error: "schema", got: "2" });
    expect(checkSchema(null)).toEqual({ ok: false, error: "schema", got: "undefined" });
  });
});
