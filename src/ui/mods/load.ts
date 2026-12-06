// Загрузка модов: найденные папки → разбор (core/workshop.ts) → иконки → моды для хранилища и отчёт загрузки.
import { nameIndex, parseWorkshopMod, decodeIni, type GameData, type ModSkipReason } from "../../core";
import type { ModSource } from "./files";
import { toStoredMod } from "./merge";
import type { StoredMod } from "./store";
import wasteResources from "../../../scripts/config/waste-resources.json";

/** Ресурсы-отходы — тот же список, что у сборки данных (scripts/config/waste-resources.json). */
export const WASTE_RESOURCES: ReadonlySet<string> = new Set(wasteResources as string[]);

/** Причина пропуска в отчёте: причины разбора и «не прочитан workshopconfig.ini». */
export type LoadSkipReason = ModSkipReason | "noConfig";

export interface LoadSkip {
  /** Папка мода (путь от брошенной папки). */
  root: string;
  itemId?: string;
  itemName?: string;
  /** Папка здания; у причин всего мода — нет. */
  folder?: string;
  reason: LoadSkipReason;
  detail?: string;
}

export interface ModLoadReport {
  /** Найдено workshopconfig.ini. */
  found: number;
  added: { itemId: string; itemName: string; buildings: number }[];
  /** Заменены (тот же ITEM_ID уже был в хранилище или встретился раньше в этой загрузке). */
  replaced: { itemId: string; itemName: string }[];
  skipped: LoadSkip[];
  /** Неизвестные токены building.ini по всем модам: ключ, вхождений, модов. */
  unknownTokens: { key: string; uses: number; mods: number }[];
  /** Ресурсы, которых нет в data.json (предупреждение: в обычной игре моды ресурсов не добавляют). */
  unknownResources: { itemId: string; buildingId: string; resource: string }[];
  /** Длительность, мс. */
  ms: number;
}

export interface LoadContext {
  /** Данные data.json (без модов): словарь имён по nameId и ресурсы. */
  data: GameData;
  /** Мод с тем же ITEM_ID в хранилище: его вкл./выкл. сохраняется при замене. */
  previous: (itemId: string) => StoredMod | undefined;
  /** png → data:-URL иконки размера сайта; не удалось — undefined (запасная иконка). */
  makeIcon: (bytes: Uint8Array) => Promise<string | undefined>;
  now?: () => Date;
  /** Часы для отчёта (мс). */
  clock?: () => number;
}

/** Отчёт об ошибке самой загрузки (чтение файлов, обход папки): показывается пользователю, а не глотается. */
export function loadErrorReport(e: unknown): ModLoadReport {
  return { found: 0, added: [], replaced: [], skipped: [{ root: "", reason: "parseError", detail: e instanceof Error ? e.message : String(e) }], unknownTokens: [], unknownResources: [], ms: 0 };
}

/** Разбор найденных модов. Ошибка одного мода не останавливает остальные. */
export async function loadMods(sources: readonly ModSource[], ctx: LoadContext): Promise<{ mods: StoredMod[]; report: ModLoadReport }> {
  const clock = ctx.clock ?? (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
  const start = clock();
  const names = nameIndex(ctx.data);
  const report: ModLoadReport = { found: sources.length, added: [], replaced: [], skipped: [], unknownTokens: [], unknownResources: [], ms: 0 };
  const byId = new Map<string, StoredMod>();
  const tokens = new Map<string, { uses: number; mods: number }>();

  for (const src of sources) {
    let configBytes: Uint8Array | undefined;
    try {
      configBytes = await src.readConfig();
    } catch (e) {
      report.skipped.push({ root: src.root, reason: "parseError", detail: e instanceof Error ? e.message : String(e) });
      continue;
    }
    if (!configBytes) {
      report.skipped.push({ root: src.root, reason: "noConfig" });
      continue;
    }
    try {
      const parsed = await parseWorkshopMod(decodeIni(configBytes), src.files, { names, resources: ctx.data.resources, waste: WASTE_RESOURCES, fallbackItemId: src.folder });
      const who = { root: src.root, itemId: parsed.itemId || undefined, itemName: parsed.itemName || undefined };
      for (const s of parsed.report.skipped) report.skipped.push({ ...who, ...s });
      for (const u of parsed.report.unknownTokens) {
        const t = tokens.get(u.key) ?? { uses: 0, mods: 0 };
        tokens.set(u.key, { uses: t.uses + u.uses, mods: t.mods + 1 });
      }
      for (const r of parsed.report.unknownResources) report.unknownResources.push({ itemId: parsed.itemId, ...r });
      if (parsed.buildings.length === 0) continue;

      // Иконки: одна картинка может быть у нескольких зданий (previewimage.png) — читается и уменьшается один раз.
      const cache = new Map<string, Promise<string | undefined>>();
      const icons: Record<string, string> = {};
      for (const { building, icon } of parsed.buildings) {
        if (!icon) continue;
        let p = cache.get(icon);
        if (!p) {
          p = src.files.read(icon).then((bytes) => (bytes ? ctx.makeIcon(bytes) : undefined)).catch(() => undefined);
          cache.set(icon, p);
        }
        const url = await p;
        if (url) icons[building.id] = url;
      }

      const previous = byId.get(parsed.itemId) ?? ctx.previous(parsed.itemId);
      if (previous) report.replaced.push({ itemId: parsed.itemId, itemName: parsed.itemName });
      if (byId.has(parsed.itemId)) report.added = report.added.filter((a) => a.itemId !== parsed.itemId);
      byId.set(parsed.itemId, toStoredMod(parsed, icons, previous, ctx.now?.() ?? new Date()));
      report.added.push({ itemId: parsed.itemId, itemName: parsed.itemName, buildings: parsed.buildings.length });
    } catch (e) {
      report.skipped.push({ root: src.root, reason: "parseError", detail: e instanceof Error ? e.message : String(e) });
    }
  }

  report.unknownTokens = [...tokens].map(([key, v]) => ({ key, ...v })).sort((a, b) => b.mods - a.mods || (a.key < b.key ? -1 : 1));
  report.ms = Math.max(0, clock() - start);
  return { mods: [...byId.values()], report };
}
