// Чтение DDS (DXT1 / DXT3 / DXT5 и несжатый RGB(A) 24/32 бита, первый mip-уровень) в RGBA — для превью машин (preview.dds).
// Только для scripts/: sharp не читает DDS, поэтому декодируем сами и отдаём ему сырые пиксели.

export interface Rgba {
  width: number;
  height: number;
  /** width × height × 4 байт, построчно сверху вниз. */
  data: Uint8Array;
}

const DDS_MAGIC = 0x20534444; // "DDS "
const FOURCC = { DXT1: 0x31545844, DXT3: 0x33545844, DXT5: 0x35545844 } as const;

/** RGB565 → [r, g, b]. */
function rgb565(c: number): [number, number, number] {
  const r = (c >> 11) & 0x1f;
  const g = (c >> 5) & 0x3f;
  const b = c & 0x1f;
  return [(r << 3) | (r >> 2), (g << 2) | (g >> 4), (b << 3) | (b >> 2)];
}

/** Четыре цвета блока; dxt1 — с режимом «3 цвета + прозрачный» при c0 ≤ c1. */
function palette(c0: number, c1: number, dxt1: boolean): [number, number, number, number][] {
  const a = rgb565(c0);
  const b = rgb565(c1);
  const mix = (p: number, q: number, w: number) => Math.round((p * (3 - w) + q * w) / 3);
  if (!dxt1 || c0 > c1) {
    return [
      [...a, 255],
      [...b, 255],
      [mix(a[0], b[0], 1), mix(a[1], b[1], 1), mix(a[2], b[2], 1), 255],
      [mix(a[0], b[0], 2), mix(a[1], b[1], 2), mix(a[2], b[2], 2), 255],
    ];
  }
  return [
    [...a, 255],
    [...b, 255],
    [Math.round((a[0] + b[0]) / 2), Math.round((a[1] + b[1]) / 2), Math.round((a[2] + b[2]) / 2), 255],
    [0, 0, 0, 0],
  ];
}

/** Альфа DXT5 для 16 пикселей блока. */
function alphaDxt5(buf: Uint8Array, o: number): number[] {
  const a0 = buf[o]!;
  const a1 = buf[o + 1]!;
  const table = [a0, a1];
  if (a0 > a1) for (let i = 1; i <= 6; i++) table.push(Math.round(((7 - i) * a0 + i * a1) / 7));
  else {
    for (let i = 1; i <= 4; i++) table.push(Math.round(((5 - i) * a0 + i * a1) / 5));
    table.push(0, 255);
  }
  // 48 бит индексов, по 3 бита на пиксель, младшие — первыми.
  let bits = 0n;
  for (let i = 0; i < 6; i++) bits |= BigInt(buf[o + 2 + i]!) << BigInt(8 * i);
  const out: number[] = [];
  for (let i = 0; i < 16; i++) out.push(table[Number((bits >> BigInt(3 * i)) & 7n)]!);
  return out;
}

/** Позиция и ширина канала по битовой маске: 0xff0000 → сдвиг 16, 8 бит; маска 0 → нет канала. */
function channel(mask: number): { shift: number; bits: number } | null {
  if (!mask) return null;
  let shift = 0;
  while (((mask >>> shift) & 1) === 0) shift++;
  let bits = 0;
  while (((mask >>> (shift + bits)) & 1) === 1) bits++;
  return { shift, bits };
}

/** Несжатый DDS (DDPF_RGB, 24 или 32 бита на пиксель, маски каналов из заголовка) → RGBA. */
function decodeUncompressed(file: Uint8Array, view: DataView, width: number, height: number): Rgba {
  const pfFlags = view.getUint32(80, true);
  const bitCount = view.getUint32(88, true);
  if (!(pfFlags & 0x40) || (bitCount !== 32 && bitCount !== 24)) {
    throw new Error(`формат DDS не поддержан (flags 0x${pfFlags.toString(16)}, ${bitCount} бит)`);
  }
  const bytes = bitCount / 8;
  if (file.byteLength < 128 + width * height * bytes) throw new Error("DDS обрезан");
  const ch = [92, 96, 100, 104].map((o) => channel(view.getUint32(o, true)));
  const hasAlpha = (pfFlags & 0x1) !== 0 && ch[3] !== null;
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const o = 128 + i * bytes;
    let px = file[o]! | (file[o + 1]! << 8) | (file[o + 2]! << 16);
    if (bytes === 4) px = (px | (file[o + 3]! << 24)) >>> 0;
    for (let c = 0; c < 4; c++) {
      const k = ch[c];
      if (c === 3 && !hasAlpha) data[i * 4 + 3] = 255;
      else if (!k) data[i * 4 + c] = 0;
      else {
        const raw = (px >>> k.shift) & ((1 << k.bits) - 1);
        data[i * 4 + c] = k.bits === 8 ? raw : Math.round((raw * 255) / ((1 << k.bits) - 1));
      }
    }
  }
  return { width, height, data };
}

/** DDS → RGBA. Другой формат (BC7 и т. п.) → исключение с понятным текстом. */
export function decodeDds(file: Uint8Array): Rgba {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (file.byteLength < 128 || view.getUint32(0, true) !== DDS_MAGIC) throw new Error("не DDS");
  const height = view.getUint32(12, true);
  const width = view.getUint32(16, true);
  const fourCC = view.getUint32(84, true);
  if (fourCC === 0) return decodeUncompressed(file, view, width, height);
  const kind = fourCC === FOURCC.DXT1 ? "dxt1" : fourCC === FOURCC.DXT3 ? "dxt3" : fourCC === FOURCC.DXT5 ? "dxt5" : null;
  if (!kind) throw new Error(`формат DDS не поддержан (fourCC 0x${fourCC.toString(16)})`);
  const blockBytes = kind === "dxt1" ? 8 : 16;
  const bw = Math.max(1, Math.ceil(width / 4));
  const bh = Math.max(1, Math.ceil(height / 4));
  if (file.byteLength < 128 + bw * bh * blockBytes) throw new Error("DDS обрезан");
  const data = new Uint8Array(width * height * 4);
  let o = 128;
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      let alpha: number[] | null = null;
      if (kind === "dxt5") alpha = alphaDxt5(file, o);
      else if (kind === "dxt3") {
        alpha = [];
        for (let i = 0; i < 8; i++) {
          const v = file[o + i]!;
          alpha.push((v & 0x0f) * 17, (v >> 4) * 17);
        }
      }
      const c = o + (kind === "dxt1" ? 0 : 8);
      const pal = palette(view.getUint16(c, true), view.getUint16(c + 2, true), kind === "dxt1");
      const idx = view.getUint32(c + 4, true);
      for (let i = 0; i < 16; i++) {
        const x = bx * 4 + (i % 4);
        const y = by * 4 + Math.floor(i / 4);
        if (x >= width || y >= height) continue;
        const p = pal[(idx >>> (2 * i)) & 3]!;
        const d = (y * width + x) * 4;
        data[d] = p[0];
        data[d + 1] = p[1];
        data[d + 2] = p[2];
        data[d + 3] = alpha ? alpha[i]! : p[3];
      }
      o += blockBytes;
    }
  }
  return { width, height, data };
}

/** Рамка непрозрачных пикселей (alpha > threshold) с полями pad; всё прозрачное → вся картинка. */
export function opaqueBox(img: Rgba, pad = 2, threshold = 8): { left: number; top: number; width: number; height: number } {
  let l = img.width;
  let t = img.height;
  let r = -1;
  let b = -1;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (img.data[(y * img.width + x) * 4 + 3]! > threshold) {
        if (x < l) l = x;
        if (x > r) r = x;
        if (y < t) t = y;
        if (y > b) b = y;
      }
    }
  }
  if (r < 0) return { left: 0, top: 0, width: img.width, height: img.height };
  const left = Math.max(0, l - pad);
  const top = Math.max(0, t - pad);
  return { left, top, width: Math.min(img.width, r + pad + 1) - left, height: Math.min(img.height, b + pad + 1) - top };
}
