// Файлы модов из браузера: перетаскивание папки (FileSystemEntry API) и <input type="file" webkitdirectory>.
// Можно бросить один мод или всю папку 784150: каждый найденный workshopconfig.ini — один мод.
// Читаются только workshopconfig.ini, нужные building.ini / script.ini и изображения imagegui.png, previewimage.png, preview.dds; у остальных файлов
// File не запрашивается вовсе (у перетаскивания — даже не перечисляются папки внутри мода).
import { WORKSHOP_CONFIG, type ModFiles } from "../../core";

/** Один найденный мод: корень (путь для отчёта), запасной id (имя папки) и доступ к файлам. */
export interface ModSource {
  root: string;
  /** Имя папки мода — ITEM_ID, если в workshopconfig.ini его нет. */
  folder: string;
  readConfig(): Promise<Uint8Array | undefined>;
  files: ModFiles;
}

const lower = (s: string) => s.toLowerCase();
const join = (a: string, b: string) => (a === "" ? b : `${a}/${b}`);
const baseName = (p: string) => p.slice(p.lastIndexOf("/") + 1);

// ---------------------------------------------------------------------------
// <input type="file" webkitdirectory>: плоский список с webkitRelativePath
// ---------------------------------------------------------------------------

/** Файл со своим путём (webkitRelativePath) и ленивым чтением. */
export interface IndexedFile {
  path: string;
  read(): Promise<Uint8Array>;
}

/** Файлы input в индекс путей (без чтения содержимого). */
export const indexFileList = (files: Iterable<File>): IndexedFile[] =>
  [...files].map((f) => ({ path: f.webkitRelativePath || f.name, read: async () => new Uint8Array(await f.arrayBuffer()) }));

/** Моды из плоского списка файлов: корень — папка с workshopconfig.ini (регистр имён не важен). */
export function sourcesFromIndex(files: readonly IndexedFile[]): ModSource[] {
  const byPath = new Map<string, IndexedFile>();
  for (const f of files) byPath.set(lower(f.path.replace(/\\/g, "/")), f);
  const roots: string[] = [];
  for (const f of files) {
    const p = f.path.replace(/\\/g, "/");
    if (lower(baseName(p)) === WORKSHOP_CONFIG) roots.push(p.slice(0, Math.max(0, p.length - WORKSHOP_CONFIG.length - 1)));
  }
  return roots.sort().map((root) => {
    const get = (rel: string) => byPath.get(lower(join(root, rel)));
    return {
      root,
      folder: baseName(root),
      readConfig: async () => get(WORKSHOP_CONFIG)?.read(),
      files: { read: async (rel) => get(rel)?.read(), has: (rel) => get(rel) !== undefined },
    };
  });
}

// ---------------------------------------------------------------------------
// Перетаскивание: DataTransferItem.webkitGetAsEntry, обход каталогов
// ---------------------------------------------------------------------------

/** Минимум FileSystemEntry API, который нужен обходу (для тестов — свои заглушки). */
export interface DirEntry {
  isDirectory: true;
  isFile: false;
  name: string;
  fullPath: string;
  createReader(): { readEntries(ok: (e: AnyEntry[]) => void, err?: (e: unknown) => void): void };
  getFile(path: string, opts: object, ok: (e: FileEntry) => void, err?: (e: unknown) => void): void;
}
export interface FileEntry {
  isDirectory: false;
  isFile: true;
  name: string;
  fullPath: string;
  file(ok: (f: File) => void, err?: (e: unknown) => void): void;
}
export type AnyEntry = DirEntry | FileEntry;

async function readAll(dir: DirEntry): Promise<AnyEntry[]> {
  const reader = dir.createReader();
  const out: AnyEntry[] = [];
  // readEntries отдаёт порциями (Chrome — по 100): читать до пустой.
  for (;;) {
    const batch = await new Promise<AnyEntry[]>((ok, err) => reader.readEntries(ok, err));
    if (batch.length === 0) return out;
    out.push(...batch);
  }
}

const fileEntry = (dir: DirEntry, path: string): Promise<FileEntry | undefined> =>
  new Promise((ok) => dir.getFile(path, {}, (e) => ok(e), () => ok(undefined)));

const readEntry = async (e: FileEntry): Promise<Uint8Array> => {
  const f = await new Promise<File>((ok, err) => e.file(ok, err));
  return new Uint8Array(await f.arrayBuffer());
};

function sourceFromDir(dir: DirEntry, config: FileEntry): ModSource {
  return {
    root: dir.fullPath.replace(/^\//, ""),
    folder: dir.name,
    readConfig: () => readEntry(config),
    files: {
      read: async (rel) => {
        const e = await fileEntry(dir, rel);
        return e ? readEntry(e) : undefined;
      },
      // Наличие — по записи каталога, сам File не запрашивается.
      has: async (rel) => (await fileEntry(dir, rel)) !== undefined,
    },
  };
}

/** Глубина поиска модов от брошенной папки: мод (0), 784150 (1), content (2), workshop (3). */
export const MAX_SEARCH_DEPTH = 3;

/**
 * Моды из брошенных записей: папка с workshopconfig.ini — мод (внутрь не спускаемся, файлы берутся по путям);
 * иначе ищем в подпапках не глубже MAX_SEARCH_DEPTH. Брошенный сам workshopconfig.ini без папки не читается.
 */
export async function sourcesFromEntries(entries: readonly AnyEntry[]): Promise<ModSource[]> {
  const out: ModSource[] = [];
  const walk = async (dir: DirEntry, depth: number) => {
    const children = await readAll(dir);
    const config = children.find((c): c is FileEntry => c.isFile && lower(c.name) === WORKSHOP_CONFIG);
    if (config) {
      out.push(sourceFromDir(dir, config));
      return;
    }
    if (depth >= MAX_SEARCH_DEPTH) return;
    for (const c of children) if (c.isDirectory) await walk(c, depth + 1);
  };
  for (const e of entries) if (e.isDirectory) await walk(e, 0);
  return out.sort((a, b) => (a.root < b.root ? -1 : a.root > b.root ? 1 : 0));
}

// ---------------------------------------------------------------------------
// Кнопка «Выбрать папку…»
// ---------------------------------------------------------------------------

/**
 * Файлы из input — копией, затем value сбрасывается (иначе повторный выбор той же папки не даёт change).
 * Список копируется до сброса: input.value = "" очищает живой FileList.
 */
export function takePickedFiles(input: { files: ArrayLike<File> | null; value: string }): File[] {
  const files = input.files ? Array.from(input.files) : [];
  input.value = "";
  return files;
}

/** Атрибуты выбора папки. Preact ставит webkitdirectory свойством (`in dom`), а "" для булева свойства — false: ставим атрибутом. */
export function markDirectoryPicker(input: Pick<HTMLInputElement, "setAttribute"> | null): void {
  input?.setAttribute("webkitdirectory", "");
  input?.setAttribute("directory", "");
}

/** Один кадр (запасной таймер — вкладка в фоне не получает кадров): интерфейс успевает показать «Читаю моды…». */
export const nextFrame = (): Promise<void> =>
  new Promise((ok) => {
    let done = false;
    const go = () => {
      if (!done) {
        done = true;
        ok();
      }
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => setTimeout(go, 0));
    setTimeout(go, 100);
  });
