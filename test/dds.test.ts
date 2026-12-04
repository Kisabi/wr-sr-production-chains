import { describe, expect, it } from "vitest";
import { decodeDds, opaqueBox } from "../scripts/lib/dds";

/** DDS 4×4 с одним блоком. */
function dds(fourCC: string, block: number[]): Uint8Array {
  const b = new Uint8Array(128 + block.length);
  const v = new DataView(b.buffer);
  v.setUint32(0, 0x20534444, true);
  v.setUint32(4, 124, true);
  v.setUint32(12, 4, true);
  v.setUint32(16, 4, true);
  for (let i = 0; i < 4; i++) b[84 + i] = fourCC.charCodeAt(i);
  b.set(block, 128);
  return b;
}
const px = (img: ReturnType<typeof decodeDds>, x: number, y: number) => [...img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)];

describe("decodeDds", () => {
  it("DXT1: цвета 565 и индексы 2 бита", () => {
    // c0 = красный (0xF800), c1 = синий (0x001F); индексы: пиксель 0 → c0, пиксель 1 → c1, остальные → c0.
    const img = decodeDds(dds("DXT1", [0x00, 0xf8, 0x1f, 0x00, 0b0100, 0, 0, 0]));
    expect(img.width).toBe(4);
    expect(px(img, 0, 0)).toEqual([255, 0, 0, 255]);
    expect(px(img, 1, 0)).toEqual([0, 0, 255, 255]);
  });

  it("DXT1 при c0 ≤ c1: индекс 3 — прозрачный", () => {
    const img = decodeDds(dds("DXT1", [0x1f, 0x00, 0x00, 0xf8, 0b11, 0, 0, 0]));
    expect(px(img, 0, 0)[3]).toBe(0);
  });

  it("DXT5: альфа по таблице из 8 значений", () => {
    // a0 = 255, a1 = 0; индекс пикселя 0 = 1 (→ 0), пикселя 1 = 0 (→ 255).
    const img = decodeDds(dds("DXT5", [255, 0, 0b001, 0, 0, 0, 0, 0, 0xff, 0xff, 0xff, 0xff, 0, 0, 0, 0]));
    expect(px(img, 0, 0)).toEqual([255, 255, 255, 0]);
    expect(px(img, 1, 0)).toEqual([255, 255, 255, 255]);
  });

  it("не DDS и неподдержанный формат — исключение", () => {
    expect(() => decodeDds(new Uint8Array(200))).toThrow("не DDS");
    expect(() => decodeDds(dds("BC7 ", new Array(16).fill(0)))).toThrow("не поддержан");
  });

  it("opaqueBox: рамка непрозрачных пикселей с полями", () => {
    const data = new Uint8Array(10 * 10 * 4);
    data[(5 * 10 + 4) * 4 + 3] = 255;
    expect(opaqueBox({ width: 10, height: 10, data }, 1)).toEqual({ left: 3, top: 4, width: 3, height: 3 });
    expect(opaqueBox({ width: 10, height: 10, data: new Uint8Array(400) })).toEqual({ left: 0, top: 0, width: 10, height: 10 });
  });
});
