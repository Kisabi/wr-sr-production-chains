// Иконка мода в браузере: png → квадрат размера иконок зданий сайта (contain, прозрачные поля) → data:-URL.
// previewimage.png бывает 400+ КБ — в хранилище кладётся уменьшенная копия (как webp сборки данных, 64 px).

import { decodeDds, opaqueBox } from "../../core";

/** Сторона иконки здания и техники Workshop (как ICON_SIZE.buildings). */
export const MOD_ICON_SIZE = 64;
const QUALITY = 0.85;

/** Уменьшить картинку; нет canvas / createImageBitmap или картинка не читается — undefined (запасная иконка). */
export async function makeModIcon(bytes: Uint8Array, size = MOD_ICON_SIZE): Promise<string | undefined> {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return undefined;
  try {
    const bmp = await createImageBitmap(new Blob([bytes as BlobPart], { type: "image/png" }));
    const k = Math.min(size / bmp.width, size / bmp.height, 1);
    const w = Math.max(1, Math.round(bmp.width * k));
    const h = Math.max(1, Math.round(bmp.height * k));
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const g = canvas.getContext("2d");
    if (!g) return undefined;
    g.imageSmoothingQuality = "high";
    g.drawImage(bmp, Math.floor((size - w) / 2), Math.floor((size - h) / 2), w, h);
    bmp.close();
    const webp = canvas.toDataURL("image/webp", QUALITY);
    // Браузер без кодировщика webp отдаёт png — тоже годится.
    return webp.startsWith("data:image/") ? webp : undefined;
  } catch {
    return undefined;
  }
}

/** Декодировать preview.dds, обрезать прозрачные поля и сохранить квадратную WebP-иконку. */
export async function makeVehicleModIcon(bytes: Uint8Array, size = MOD_ICON_SIZE): Promise<string | undefined> {
  if (typeof document === "undefined") return undefined;
  try {
    const image = decodeDds(bytes);
    const box = opaqueBox(image);
    const source = document.createElement("canvas");
    source.width = image.width;
    source.height = image.height;
    const sourceContext = source.getContext("2d");
    if (!sourceContext) return undefined;
    const pixels = sourceContext.createImageData(image.width, image.height);
    pixels.data.set(image.data);
    sourceContext.putImageData(pixels, 0, 0);

    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) return undefined;
    const scale = Math.min(size / box.width, size / box.height);
    const width = box.width * scale;
    const height = box.height * scale;
    context.imageSmoothingQuality = "high";
    context.drawImage(source, box.left, box.top, box.width, box.height, (size - width) / 2, (size - height) / 2, width, height);
    const webp = canvas.toDataURL("image/webp", QUALITY);
    return webp.startsWith("data:image/") ? webp : undefined;
  } catch {
    return undefined;
  }
}
