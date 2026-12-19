// Габариты модели из bbox.bin (лежит рядом с script.ini). Формат — как bbox_size в tools/extract.py вагонного сайта:
// 24 байта = 6 float32 little-endian: min x, min y, min z, max x, max y, max z (метры). Ось z — вдоль модели, x — поперёк, y — вверх.
// Чистые функции, без fs.

export type Bbox = readonly [number, number, number, number, number, number];

/** 6 float32 LE из первых 24 байт; короче 24 байт или не конечные числа — null. */
export function parseBbox(bytes: Uint8Array): Bbox | null {
  if (bytes.byteLength < 24) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const v = Array.from({ length: 6 }, (_, i) => view.getFloat32(i * 4, true));
  return v.every(Number.isFinite) ? (v as unknown as Bbox) : null;
}

/** Метры целыми, как в игре (92,1 → 92; 44,5 → 45). */
export const roundMeters = (m: number): number => Math.round(m);

export interface ModelSize {
  /** Длина, м: сумма (max z − min z) по единицам состава. */
  l: number;
  /** Ширина (у самолёта — размах крыла), м: max x − min x; у состава — самая широкая единица. */
  w?: number;
  /** Высота над ватерлинией, м: max y (у судов). */
  h?: number;
}

/**
 * Размер модели по габаритам её единиц (голова и части $TRAINSET*, в порядке состава). Длина — сумма, ширина — максимум по единицам,
 * высота — max y. Единиц нет — null. Округление — один раз, после суммирования (КЖ-461: 92,1 → 92, не 9 + 4·16 + 18).
 * Ширина и высота — только по запросу (want): карточка игры показывает их у самолётов (ширина) и судов (ширина, высота).
 */
export function sizeOfUnits(boxes: readonly Bbox[], want: { w?: boolean; h?: boolean } = {}): ModelSize | null {
  if (boxes.length === 0) return null;
  const l = boxes.reduce((s, b) => s + (b[5] - b[2]), 0);
  return {
    l: roundMeters(l),
    ...(want.w && { w: roundMeters(Math.max(...boxes.map((b) => b[3] - b[0]))) }),
    ...(want.h && { h: roundMeters(Math.max(...boxes.map((b) => b[4]))) }),
  };
}
