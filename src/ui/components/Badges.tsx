import type { Dict } from "../../i18n";

/** Значок «♻» — здание переработки отходов. */
export function RecycleBadge({ t }: { t: Dict }) {
  return <span class="recycle" role="img" title={t.recycling} aria-label={t.recycling}>♻</span>;
}
