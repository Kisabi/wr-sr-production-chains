// Ленивая загрузка vehicles.json (src/ui/vehiclesData.ts; план 2.2.0, п. 1.2): успех, ошибка сети, неверная схема,
// один запрос на страницу, «Повторить», сверка сборок.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildMismatch, checkVehiclesSchema, loadVehicles, retryVehicles } from "../src/ui/vehiclesData";

import { readFileSync } from "node:fs";

const okFile = JSON.parse(readFileSync("public/data/vehicles.json", "utf8"));
const response = (body: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;

describe("loadVehicles", () => {
  it("неполный каталог не попадает в выбор техники, повтор работает", async () => {
    const brokenKinds = { ...okFile.lineKinds, vehicle: { groups: ["road"] } };
    for (const patch of [{ game: null }, { lines: [] }, { lines: [{}] }, { lineKinds: brokenKinds }, { costModel: {} }, { vehicles: [null] }]) {
      expect(checkVehiclesSchema({ ...okFile, ...patch })).toEqual({ ok: false, error: "structure" });
    }
    expect(await retryVehicles("u", async () => response({ schemaVersion: 1 }))).toEqual({ ok: false, error: "structure" });
    expect((await retryVehicles("u", async () => response(okFile))).ok).toBe(true);
  });
  // Кэш модуля сбрасывается тем же путём, что и кнопка «Повторить».
  beforeEach(async () => {
    await retryVehicles("x", (async () => response(okFile)) as typeof fetch);
  });

  it("успех: { ok, data }", async () => {
    const fetchFn = vi.fn(async () => response(okFile));
    const r = await retryVehicles("/data/vehicles.json", fetchFn as unknown as typeof fetch);
    expect(r).toEqual({ ok: true, data: okFile });
    expect(fetchFn).toHaveBeenCalledWith("/data/vehicles.json");
  });

  it("ошибка сети и HTTP-ошибка → fetch с причиной", async () => {
    const thrown = await retryVehicles("u", (async () => {
      throw new Error("Failed to fetch");
    }) as typeof fetch);
    expect(thrown).toEqual({ ok: false, error: "fetch", detail: "Failed to fetch" });
    const http = await retryVehicles("u", (async () => response(null, 404)) as typeof fetch);
    expect(http).toEqual({ ok: false, error: "fetch", detail: "HTTP 404" });
  });

  it("schemaVersion ≠ 1 → schema", async () => {
    expect(await retryVehicles("u", (async () => response({ ...okFile, schemaVersion: 2 })) as typeof fetch)).toEqual({ ok: false, error: "schema", got: "2" });
    expect(checkVehiclesSchema(null)).toEqual({ ok: false, error: "schema", got: "undefined" });
    expect(checkVehiclesSchema(okFile).ok).toBe(true);
  });

  it("повторные вызовы — один запрос (тот же промис); ошибка тоже кэшируется до «Повторить»", async () => {
    const fail = vi.fn(async () => response(null, 500));
    const first = retryVehicles("u", fail as unknown as typeof fetch);
    const ok = vi.fn(async () => response(okFile));
    const second = loadVehicles("u", ok as unknown as typeof fetch);
    expect(second).toBe(first);
    expect((await second).ok).toBe(false);
    expect(await loadVehicles()).toEqual({ ok: false, error: "fetch", detail: "HTTP 500" });
    expect(fail).toHaveBeenCalledTimes(1);
    expect(ok).not.toHaveBeenCalled();
    // «Повторить» — новый запрос.
    expect((await retryVehicles("u", ok as unknown as typeof fetch)).ok).toBe(true);
    await loadVehicles("u", ok as unknown as typeof fetch);
    expect(ok).toHaveBeenCalledTimes(1);
  });

  it("сверка сборок: различие — true; нет сборки в одном из файлов — false", () => {
    expect(buildMismatch({ game: { build: 27009475 } }, "27009475")).toBe(false);
    expect(buildMismatch({ game: { build: 27009475 } }, "27000000")).toBe(true);
    expect(buildMismatch({ game: { build: null } }, "27009475")).toBe(false);
    expect(buildMismatch({ game: { build: 1 } }, "")).toBe(false);
  });
});
