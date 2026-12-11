import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findVehiclePng, syncIcons, toWebp } from "../scripts/lib/icons";

let dir: string;
const png = (w: number, h: number, alpha = true) =>
  sharp({ create: { width: w, height: h, channels: alpha ? 4 : 3, background: { r: 200, g: 40, b: 40, alpha: 1 } } }).png().toBuffer();

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "icons-test-"));
  writeFileSync(join(dir, "big.png"), await png(256, 256));
  writeFileSync(join(dir, "wide.png"), await png(96, 48, false));
  writeFileSync(join(dir, "res.png"), await png(48, 48));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("toWebp", () => {
  it("256×256 → webp 64×64", async () => {
    const out = await toWebp(join(dir, "big.png"), 64);
    const m = await sharp(out!).metadata();
    expect([m.format, m.width, m.height]).toEqual(["webp", 64, 64]);
  });

  it("не квадрат вписывается в квадрат с прозрачными полями", async () => {
    const out = await toWebp(join(dir, "wide.png"), 32);
    const { data, info } = await sharp(out!).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height, info.channels]).toEqual([32, 32, 4]);
    expect(data[3]).toBe(0); // левый верхний угол — поле
    expect(data[(16 * 32 + 16) * 4 + 3]).toBe(255); // центр — картинка
  });

  it("нет исходника → undefined без исключения", async () => {
    await expect(toWebp(join(dir, "nope.png"), 64)).resolves.toBeUndefined();
  });
});

describe("syncIcons", () => {
  it("пишет, не перезаписывает неизменённое, удаляет лишнее, отмечает отсутствующие", async () => {
    const publicDir = join(dir, "public");
    const manifestPath = join(dir, "manifest.json");
    const jobs = [
      { kind: "buildings" as const, name: "vanilla-big", src: join(dir, "big.png") },
      { kind: "resources" as const, name: "res", src: join(dir, "res.png") },
      { kind: "vehicles" as const, name: "vanilla-car", src: undefined },
    ];
    const first = await syncIcons(jobs, { publicDir, manifestPath });
    expect(first.icons.get("buildings/vanilla-big")).toBe("icons/buildings/vanilla-big.webp");
    expect(first.written).toHaveLength(2);
    expect(first.missing.map((j) => j.name)).toEqual(["vanilla-car"]);
    // через буфер: sharp по пути держит файл открытым (кэш libvips), и на Windows его потом нельзя перезаписать
    expect((await sharp(readFileSync(join(publicDir, "icons/resources/res.webp"))).metadata()).width).toBe(32);

    const out = join(publicDir, "icons/buildings/vanilla-big.webp");
    const mtime = statSync(out).mtimeMs;
    writeFileSync(join(publicDir, "icons/resources/old.webp"), "x");
    const second = await syncIcons(jobs, { publicDir, manifestPath });
    expect(second.written).toEqual([]);
    expect(second.unchanged).toBe(2);
    expect(second.removed).toEqual(["icons/resources/old.webp"]);
    expect(statSync(out).mtimeMs).toBe(mtime);
    expect(Object.keys(JSON.parse(readFileSync(manifestPath, "utf8")))).toEqual(["icons/buildings/vanilla-big.webp", "icons/resources/res.webp"]);

    writeFileSync(join(dir, "res.png"), await png(48, 48, false)); // исходник изменился
    const third = await syncIcons(jobs, { publicDir, manifestPath });
    expect(third.written).toEqual(["icons/resources/res.webp"]);
  });

  it("findVehiclePng: нет png → undefined", () => {
    expect(findVehiclePng(join(dir, "no-such-dir"))).toBeUndefined();
    expect(existsSync(dir)).toBe(true);
    // Произвольный png (текстура модели, например DefaultMaterial_2D_View.png) не берётся — только imagegui.png.
    expect(findVehiclePng(dir)).toBeUndefined();
    writeFileSync(join(dir, "ImageGui.png"), Buffer.alloc(1));
    expect(findVehiclePng(dir)).toBe(join(dir, "ImageGui.png"));
  });
});
