import { describe, expect, it } from "vitest";
import { readBtf } from "../scripts/lib/btf";

/** Собирает .btf: заголовок 12 байт, таблица по 10 байт, строки UTF-16BE (offset/length в символах). */
function makeBtf(entries: [number, string][]): Uint8Array {
  const n = entries.length;
  const chars = entries.reduce((s, [, t]) => s + t.length, 0);
  const bytes = new Uint8Array(12 + n * 10 + chars * 2);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, n, false);
  let offset = 0;
  entries.forEach(([id, text], k) => {
    const rec = 12 + k * 10;
    view.setUint32(rec, id, false);
    view.setUint32(rec + 4, offset, false);
    view.setUint16(rec + 8, text.length, false);
    for (let i = 0; i < text.length; i++) view.setUint16(12 + n * 10 + (offset + i) * 2, text.charCodeAt(i), false);
    offset += text.length;
  });
  return bytes;
}

describe("readBtf", () => {
  it("читает строки с кириллицей и польскими буквами", () => {
    const m = readBtf(makeBtf([[527, "Электродетали"], [6355, "Zakład elektroniki źółć"], [7, "Steel"]]));
    expect(m.size).toBe(3);
    expect(m.get(527)).toBe("Электродетали");
    expect(m.get(6355)).toBe("Zakład elektroniki źółć");
    expect(m.get(7)).toBe("Steel");
  });

  it("пустая строка и пустой файл", () => {
    expect(readBtf(makeBtf([[1, ""]])).get(1)).toBe("");
    expect(readBtf(makeBtf([])).size).toBe(0);
  });

  it("работает с подмассивом (byteOffset ≠ 0)", () => {
    const inner = makeBtf([[42, "Ж"]]);
    const outer = new Uint8Array(inner.length + 5);
    outer.set(inner, 5);
    expect(readBtf(outer.subarray(5)).get(42)).toBe("Ж");
  });
});
