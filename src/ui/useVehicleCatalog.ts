import { useEffect, useMemo, useState } from "preact/hooks";
import type { GameData } from "../core";
import { dicts, fill, type Lang } from "../i18n";
import { mergeVehicleMods, workshopModLabels } from "./mods/merge";
import type { StoredMod } from "./mods/store";
import { type buildingLabels, resourceName } from "./names";
import { pickerItems } from "./vehiclePicker";
import { buildMismatch, loadVehicles, retryVehicles, VEHICLES_SCHEMA_VERSION, type VehiclesFile, type VehiclesLoadResult } from "./vehiclesData";
import { vehicleCard, type VehicleCard, type VehicleCardLookup } from "./vehicleCard";

type CatalogState =
  | { status: "idle" | "loading" }
  | { status: "ok"; catalog: VehiclesFile }
  | { status: "error"; failure: Exclude<VehiclesLoadResult, { ok: true }> };

export function useVehicleCatalog(data: GameData | null, mods: StoredMod[], lang: Lang, labels: ReturnType<typeof buildingLabels> | null) {
  const t = dicts[lang];
  const [state, setState] = useState<CatalogState>({ status: "idle" });
  const vehStatus = state.status;
  const vehCatalog = state.status === "ok" ? state.catalog : null;
  const vehFailure = state.status === "error" ? state.failure : null;
  const vehicleCatalog = useMemo(() => (vehCatalog ? mergeVehicleMods(vehCatalog, mods) : null), [vehCatalog, mods]);

  // Импорт и выбор модели используют один каталог с активными модами.
  const loadCatalog = async (): Promise<VehiclesFile | null> => {
    setState({ status: "loading" });
    const result = await (vehStatus === "error" ? retryVehicles() : loadVehicles());
    if (!result.ok) {
      setState({ status: "error", failure: result });
      return null;
    }
    setState({ status: "ok", catalog: result.data });
    return result.data;
  };
  const ensureVehicles = async () => {
    if (vehicleCatalog) return vehicleCatalog;
    const base = await loadCatalog();
    return base ? mergeVehicleMods(base, mods) : null;
  };
  const onRequestVehicles = () => {
    if (vehStatus === "idle" || vehStatus === "error") void loadCatalog();
  };
  // Сборки data.json и vehicles.json должны совпадать (коммитятся вместе): расхождение — только в консоль браузера.
  useEffect(() => {
    if (vehCatalog && data && buildMismatch(vehCatalog, data.gameBuild)) console.warn(`vehicles.json: game.build ${vehCatalog.game.build} ≠ data.json gameBuild ${data.gameBuild}`);
  }, [vehCatalog, data?.gameBuild]);

  // Окно выбора модели: пункты (один раз на каталог и язык) и карточка модели по id (кэш на каталог, язык и данные).
  const modNames = useMemo(() => workshopModLabels(mods), [mods]);
  const vehPickItems = useMemo(() => (vehicleCatalog ? pickerItems(vehicleCatalog, t, lang, modNames) : null), [vehicleCatalog, lang, modNames]);
  const vehCardOf = useMemo(() => {
    const cache = new Map<string, VehicleCard | null>();
    const reasons = new Map((vehPickItems ?? []).map((i) => [i.id, i.reasons]));
    const lookup: VehicleCardLookup = {
      resource: (id) => ({ name: data ? resourceName(data, id, lang) : id, ...(data?.resources[id]?.icon ? { icon: data.resources[id]!.icon } : {}) }),
      building: (id) => ({ name: labels?.[id]?.short ?? id, ...(labels?.[id]?.dlc ? { dlc: labels[id]!.dlc } : {}) }),
    };
    return (id: string): VehicleCard | null => {
      if (!vehicleCatalog) return null;
      if (!cache.has(id)) {
        const m = vehicleCatalog.vehicles.find((v) => v.id === id);
        cache.set(id, m ? vehicleCard(m, vehicleCatalog, lookup, t, lang, reasons.get(id), modNames) : null);
      }
      return cache.get(id)!;
    };
  }, [vehicleCatalog, vehPickItems, data, labels, lang, modNames]);
  const vehFailureText = vehFailure
    ? vehFailure.error === "fetch"
      ? fill(t.vehiclesErrFetch, { detail: vehFailure.detail })
      : vehFailure.error === "structure" ? t.vehiclesErrStructure
      : fill(t.vehiclesErrSchema, { got: vehFailure.got, expected: VEHICLES_SCHEMA_VERSION })
    : "";
  const vehPickEmpty = vehStatus === "error" ? fill(t.vehiclesLoadFailed, { reason: vehFailureText }) : vehStatus === "ok" ? t.vehNothing : t.vehiclesLoading;

  return { vehicleCatalog, vehStatus, ensureVehicles, onRequestVehicles, vehPickItems, vehCardOf, vehPickEmpty, vehFailureText };
}
