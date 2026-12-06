import type { Dict } from "../../i18n";
import { dlcName, type Dlc } from "../names";

/** Значок «♻» — здание переработки отходов. */
export function RecycleBadge({ t }: { t: Dict }) {
  return <span class="recycle" role="img" title={t.recycling} aria-label={t.recycling}>♻</span>;
}

/** Метки здания рядом с названием: DLC или «мод», затем «Гужевой транспорт». */
export function SourceBadges({ t, dlc, horse }: { t: Dict; dlc?: Dlc; horse?: boolean }) {
  return (
    <>
      {dlc && <span class="badge">{dlcName(t, dlc)}</span>}
      {horse && <span class="badge">{t.horseBadge}</span>}
    </>
  );
}
