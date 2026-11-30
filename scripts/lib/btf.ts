/**
 * Файл локализации игры (.btf), как load_btf в tools/extract.py вагонного сайта.
 * Заголовок 12 байт (первые 4 — число строк n), затем n записей по 10 байт:
 * id uint32, offset uint32, length uint16 (всё big-endian). Строки начинаются с 12 + n*10,
 * offset и length — в UTF-16-символах, кодировка UTF-16BE. Чистая функция, без fs.
 */
export function readBtf(bytes: Uint8Array): Map<number, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = view.getUint32(0, false);
  const base = 12 + n * 10;
  const decoder = new TextDecoder("utf-16be");
  const out = new Map<number, string>();
  for (let k = 0; k < n; k++) {
    const rec = 12 + k * 10;
    const id = view.getUint32(rec, false);
    const offset = view.getUint32(rec + 4, false);
    const length = view.getUint16(rec + 8, false);
    const start = base + offset * 2;
    out.set(id, decoder.decode(bytes.subarray(start, start + length * 2)));
  }
  return out;
}
