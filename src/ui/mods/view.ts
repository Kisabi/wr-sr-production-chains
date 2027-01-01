// Раздел «Моды» в настройках: список модов и отчёт последней загрузки — чистые функции (тесты без DOM).
import type { GameData } from "../../core";
import { fill, dicts, type Lang } from "../../i18n";
import { pickName } from "../names";
import { fallbackIcon, modInfo } from "./merge";
import { requiredMods } from "./pending";
import type { LoadSkip, ModLoadReport } from "./load";
import type { StoredMod } from "./store";

export interface ModBuildingView {
  id: string;
  name: string;
  icon?: string;
  /** Тип из ini ($TYPE): «TYPE_MINE_COAL». */
  type: string;
}

export interface ModView {
  itemId: string;
  name: string;
  enabled: boolean;
  /** Иконка мода — иконка первого здания. */
  icon?: string;
  buildings: ModBuildingView[];
  vehicleModels: number;
  /** «зданий: 2». */
  count: string;
}

/** Список модов из хранилища (по имени, как ModStore.list). */
export function modViews(mods: readonly StoredMod[], base: Pick<GameData, "resources">, lang: Lang): ModView[] {
  const t = dicts[lang];
  return mods.map((m) => {
    const buildings = m.buildings
      .map((b): ModBuildingView => ({ id: b.id, name: pickName(b, b.id, lang), icon: m.icons[b.id] ?? fallbackIcon(base, b), type: b.typeToken }))
      .sort((a, b) => a.name.localeCompare(b.name, lang));
    const models = new Set([...(m.vehicles ?? []), ...(m.miningVehicles ?? [])].map((v) => v.id)).size;
    const count = [fill(t.modsBuildingsCount, { n: m.buildings.length }), ...(models > 0 ? [fill(t.modsVehiclesCount, { n: models })] : [])].join(", ");
    return { itemId: m.itemId, name: m.itemName || m.itemId, enabled: m.enabled, icon: buildings[0]?.icon, buildings, vehicleModels: models, count };
  });
}

/**
 * Загрузка сохранённой цепочки: моды из requiredMods, которых нет или они выключены, — «Нужны моды: …»
 * и «Включить «…»» у сохранённых, но выключенных. Все включены — undefined.
 */
export function neededModsNotice(
  state: { recipe: Record<string, string>; deposits: Record<string, unknown>; vehicleTargets?: readonly { model: string; models?: readonly { model: string }[]; queue?: readonly { model: string }[] }[] },
  mods: readonly StoredMod[],
  lang: Lang,
): { text: string; enable: { itemId: string; label: string }[] } | undefined {
  const t = dicts[lang];
  const need = requiredMods(state).map((id) => ({ id, ...modInfo(mods, id) })).filter((m) => !m.enabled);
  if (need.length === 0) return undefined;
  return {
    text: fill(t.chainsNeedMods, { list: need.map((m) => (m.stored ? `${m.name} (${m.id})` : m.id)).join(", ") }),
    enable: need.filter((m) => m.stored).map((m) => ({ itemId: m.id, label: fill(t.chainsEnableMod, { name: m.name }) })),
  };
}

export interface ReportView {
  /** «Добавлено модов: N, зданий: M…» или «не найдено ни одного workshopconfig.ini». */
  summary: string;
  replaced?: string;
  skippedTitle?: string;
  /** «Химзавод (3797725827) · nii2: не тот тип (TYPE_…)». Без пропусков «нет building.ini» — они в broken. */
  skipped: string[];
  /** «Пропущено из-за ошибок в моде: N» — ссылка $OBJECT_BUILDING на папку без building.ini (ошибка самого мода). */
  brokenTitle?: string;
  /** «мод (ITEM_ID) · папка». */
  broken: string[];
  tokensTitle?: string;
  tokens: string[];
  resourcesTitle?: string;
  resources: string[];
}

function skipReason(s: LoadSkip, lang: Lang): string {
  const t = dicts[lang];
  const detail = s.detail ?? "";
  switch (s.reason) {
    case "notSupportedType": return fill(t.modsSkipNotSupportedType, { detail });
    case "noItemId": return t.modsSkipNoItemId;
    case "noBuildingIni": return t.modsSkipNoBuildingIni;
    case "noVehicleIni": return t.modsSkipNoVehicleIni;
    case "parseError": return fill(t.modsSkipParseError, { detail });
    case "notChainBuilding": return fill(t.modsSkipNotChain, { detail });
    case "vehicleExcluded": return fill(t.modsSkipVehicleExcluded, { detail });
    case "unresolvedVehiclePart": return fill(t.modsSkipVehiclePart, { detail });
    case "noConfig": return t.modsSkipNoConfig;
  }
}

const who = (s: LoadSkip) => {
  const mod = s.itemName && s.itemId ? `${s.itemName} (${s.itemId})` : s.itemId ?? s.root;
  return s.folder ? `${mod} · ${s.folder}` : mod;
};

/** Отчёт последней загрузки текстом. */
export function reportView(r: ModLoadReport, lang: Lang): ReportView {
  const t = dicts[lang];
  const buildings = r.added.reduce((n, a) => n + a.buildings, 0);
  const vehicles = r.added.reduce((n, a) => n + a.vehicles, 0);
  // Пропуски «нет building.ini» — ошибки самих модов: одной строкой с раскрытием, остальные причины — как есть.
  const broken = r.skipped.filter((s) => s.reason === "noBuildingIni");
  const other = r.skipped.filter((s) => s.reason !== "noBuildingIni");
  const seconds = (r.ms / 1000).toLocaleString(lang, { maximumFractionDigits: 1 });
  return {
    summary: r.found === 0 ? t.modsReportNone : fill(t.modsReportAdded, { mods: r.added.length, buildings, vehicles, found: r.found, seconds }),
    ...(r.replaced.length > 0 ? { replaced: fill(t.modsReportReplaced, { list: r.replaced.map((x) => `${x.itemName} (${x.itemId})`).join(", ") }) } : {}),
    ...(other.length > 0 ? { skippedTitle: fill(t.modsReportSkipped, { n: other.length }) } : {}),
    skipped: other.map((s) => `${who(s)}: ${skipReason(s, lang)}`),
    ...(broken.length > 0 ? { brokenTitle: fill(t.modsReportBroken, { n: broken.length }) } : {}),
    broken: broken.map(who),
    ...(r.unknownTokens.length > 0 ? { tokensTitle: fill(t.modsReportUnknownTokens, { n: r.unknownTokens.length }) } : {}),
    tokens: r.unknownTokens.map((u) => fill(t.modsTokenUses, { key: u.key, mods: u.mods, uses: u.uses })),
    ...(r.unknownResources.length > 0 ? { resourcesTitle: fill(t.modsReportUnknownResources, { n: r.unknownResources.length }) } : {}),
    resources: r.unknownResources.map((u) => fill(t.modsUnknownResource, { building: u.buildingId, resource: u.resource })),
  };
}
