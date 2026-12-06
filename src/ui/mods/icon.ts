// Иконка мода в браузере: png → квадрат размера иконок зданий сайта (contain, прозрачные поля) → data:-URL.
// previewimage.png бывает 400+ КБ — в хранилище кладётся уменьшенная копия (как webp сборки данных, 64 px).

/** Сторона иконки здания (как ICON_SIZE.buildings в scripts/lib/icons.ts). */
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
