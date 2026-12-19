// Иконки для сайта: PNG из папки игры → уменьшенный webp в public/icons/.
// Только для scripts/ (Node + sharp), в src не попадает.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import sharp from "sharp";
import { decodeDds, opaqueBox } from "../../src/core/dds";

/** models (96 px: список, строка цели) и models-lg (192 px: карточка) — иконки моделей техники для vehicles.json (build-vehicles.ts); у них свой манифест и своя папка, build-data их не трогает. */
export type IconKind = "buildings" | "resources" | "vehicles" | "models" | "models-lg";

/** Сторона квадрата иконки в пикселях. */
export const ICON_SIZE: Record<IconKind, number> = { buildings: 64, resources: 32, vehicles: 48, models: 96, "models-lg": 192 };
export const ICON_QUALITY = 85;
/** Виды, у которых картинка не растягивается выше исходника (вписывается как есть): маленький обрезанный превью не размывается. */
const NO_ENLARGE: ReadonlySet<IconKind> = new Set<IconKind>(["models-lg"]);
/** Виды иконок data.json (build-data); `models` и `models-lg` — отдельно (build-vehicles). */
export const ICON_KINDS: IconKind[] = ["buildings", "resources", "vehicles"];

const isFile = (p: string) => existsSync(p) && statSync(p).isFile();

const isDds = (p: string) => p.toLowerCase().endsWith(".dds");

/**
 * PNG (или DDS DXT1/3/5) → webp size×size: вписать с сохранением пропорций (contain), поля прозрачные.
 * DDS (превью машин) сначала обрезается по непрозрачным пикселям: в превью машина занимает малую часть кадра.
 * Нет исходника → undefined, без исключения.
 */
export async function toWebp(src: string, size: number, quality = ICON_QUALITY, opts: { noEnlarge?: boolean } = {}): Promise<Buffer | undefined> {
  if (!isFile(src)) return undefined;
  let img: ReturnType<typeof sharp>;
  if (isDds(src)) {
    const dds = decodeDds(new Uint8Array(readFileSync(src)));
    img = sharp(Buffer.from(dds.data), { raw: { width: dds.width, height: dds.height, channels: 4 } }).extract(opaqueBox(dds));
  } else img = sharp(readFileSync(src));
  return img
    .ensureAlpha()
    .resize({ width: size, height: size, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 }, ...(opts.noEnlarge ? { withoutEnlargement: true } : {}) })
    .webp({ quality })
    .toBuffer();
}

export interface IconJob {
  kind: IconKind;
  /** Имя файла без расширения: "vanilla-gravelmine", "steel". */
  name: string;
  /** Абсолютный путь к PNG; undefined или нет файла → иконки нет. */
  src: string | undefined;
  /** Как показать исходник в манифесте (путь относительно папки игры). */
  srcLabel?: string;
}

interface ManifestEntry { src: string; bytes: number; sha256: string; settings: string }
type Manifest = Record<string, ManifestEntry>;

export interface IconResult {
  /** Путь относительно public ("icons/resources/steel.webp") для каждого задания с иконкой; ключ — `${kind}/${name}`. */
  icons: Map<string, string>;
  written: string[];
  unchanged: number;
  removed: string[];
  missing: IconJob[];
  /** Суммарный размер public/icons/<kind> после сборки, байт. */
  bytes: Record<IconKind, number>;
  count: Record<IconKind, number>;
}

export const iconKey = (kind: IconKind, name: string) => `${kind}/${name}`;

/**
 * Пишет иконки в <publicDir>/icons/<kind>/<name>.webp.
 * Исходник того же размера и хеша и те же настройки (по манифесту), файл на месте → не перезаписывается.
 * Файлы в icons/<kind>/ (виды из opts.kinds, по умолчанию ICON_KINDS), для которых нет задания, удаляются.
 */
export async function syncIcons(jobs: IconJob[], opts: { publicDir: string; manifestPath: string; kinds?: IconKind[] }): Promise<IconResult> {
  const old: Manifest = isFile(opts.manifestPath) ? (JSON.parse(readFileSync(opts.manifestPath, "utf8")) as Manifest) : {};
  const next: Manifest = {};
  const res: IconResult = {
    icons: new Map(),
    written: [],
    unchanged: 0,
    removed: [],
    missing: [],
    bytes: { buildings: 0, resources: 0, vehicles: 0, models: 0, "models-lg": 0 },
    count: { buildings: 0, resources: 0, vehicles: 0, models: 0, "models-lg": 0 },
  };
  const expected = new Set<string>();

  for (const job of jobs) {
    const key = iconKey(job.kind, job.name);
    const rel = `icons/${job.kind}/${job.name}.webp`;
    const out = join(opts.publicDir, rel);
    if (!job.src || !isFile(job.src)) {
      res.missing.push(job);
      continue;
    }
    const srcBytes = readFileSync(job.src);
    const entry: ManifestEntry = {
      src: job.srcLabel ?? job.src,
      bytes: srcBytes.length,
      sha256: createHash("sha256").update(srcBytes).digest("hex"),
      settings: `${ICON_SIZE[job.kind]}px q${ICON_QUALITY} contain${NO_ENLARGE.has(job.kind) ? " no-enlarge" : ""}${isDds(job.src) ? " dds-crop" : ""}`,
    };
    const prev = old[rel];
    const same = prev && prev.bytes === entry.bytes && prev.sha256 === entry.sha256 && prev.settings === entry.settings;
    if (same && isFile(out)) {
      res.unchanged++;
    } else {
      const webp = await toWebp(job.src, ICON_SIZE[job.kind], ICON_QUALITY, { noEnlarge: NO_ENLARGE.has(job.kind) });
      if (!webp) {
        res.missing.push(job);
        continue;
      }
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, webp);
      res.written.push(rel);
    }
    next[rel] = entry;
    expected.add(rel);
    res.icons.set(key, rel);
  }

  for (const kind of opts.kinds ?? ICON_KINDS) {
    const dir = join(opts.publicDir, "icons", kind);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) {
      const rel = `icons/${kind}/${f}`;
      const p = join(dir, f);
      if (!expected.has(rel)) {
        rmSync(p, { recursive: true, force: true });
        res.removed.push(rel);
      } else {
        res.bytes[kind] += statSync(p).size;
        res.count[kind]++;
      }
    }
  }

  mkdirSync(dirname(opts.manifestPath), { recursive: true });
  const sorted = Object.fromEntries(Object.entries(next).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  writeFileSync(opts.manifestPath, JSON.stringify(sorted, null, 1) + "\n");
  return res;
}

/**
 * Иконка машины: только imagegui.png в папке машины; нет → undefined. Произвольный png брать нельзя: в папках моделей лежат
 * текстуры (например DefaultMaterial_2D_View.png у Цементовоза Raj — размытая развёртка без прозрачности).
 */
export function findVehiclePng(vehicleDir: string): string | undefined {
  if (!existsSync(vehicleDir)) return undefined;
  const pick = readdirSync(vehicleDir).find((f) => f.toLowerCase() === "imagegui.png");
  return pick ? join(vehicleDir, pick) : undefined;
}

/** Исходник иконки машины: imagegui.png (findVehiclePng), иначе preview.dds; нет → undefined. */
export function findVehicleImage(vehicleDir: string): string | undefined {
  const png = findVehiclePng(vehicleDir);
  if (png) return png;
  if (!existsSync(vehicleDir)) return undefined;
  const dds = readdirSync(vehicleDir).find((f) => f.toLowerCase() === "preview.dds");
  return dds ? join(vehicleDir, dds) : undefined;
}
