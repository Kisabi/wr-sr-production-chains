// DLC игрока (S-79): какие дополнения есть. cwc (бесплатные обновления) — не DLC: переключателя и проверки у него нет.
// Чистые функции без DOM и fs. Список включённых DLC — аргумент расчёта (ChainInput.dlcs), нет списка — «всё включено».
import type { Building } from "./types";

/** DLC с переключателем: dlc3 — Early Start, dlc5 — Space Program. */
export type DlcId = "dlc3" | "dlc5";
export const DLC_IDS: readonly DlcId[] = ["dlc3", "dlc5"];

/** DLC здания; undefined — vanilla, cwc или мод (проверке не подлежат). Правило меток: dlc5 → dlc5, cwc → нет, остальное в папках DLC → dlc3. */
export function buildingDlc(b: Pick<Building, "source">): DlcId | undefined {
  const s = b.source;
  if (s.kind !== "dlc") return undefined;
  return s.dlc === "dlc5" ? "dlc5" : s.dlc === "cwc" ? undefined : "dlc3";
}

/** DLC модели техники по полю src каталога (vanilla, cwc, dlc3, dlc5); остальное — без DLC. */
export const vehicleSrcDlc = (src: string | undefined): DlcId | undefined => (src === "dlc3" || src === "dlc5" ? src : undefined);

/** Включён ли DLC: нет DLC — да; нет списка (умолчание) — да. */
export const dlcEnabled = (dlc: DlcId | undefined, enabled?: readonly DlcId[]): boolean => dlc === undefined || enabled === undefined || enabled.includes(dlc);

/** Здание можно брать автовыбором: его DLC (если есть) включён. */
export const buildingDlcOn = (b: Pick<Building, "source">, enabled?: readonly DlcId[]): boolean => dlcEnabled(buildingDlc(b), enabled);
