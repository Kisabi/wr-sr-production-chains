import { fill, type Dict } from "../../i18n";
import type { DlcId } from "../../core";
import { dlcName, type Dlc } from "../names";
import { Tip } from "./HoverCard";

/** Значок «♻» — здание переработки отходов. */
export function RecycleBadge({ t }: { t: Dict }) {
  return <span class="recycle" role="img" title={t.recycling} aria-label={t.recycling}>♻</span>;
}

/** Короткая метка источника для таблиц и списков: «ES», «SP», «мод». */
export function dlcShort(t: Dict, dlc: Dlc): string {
  return dlc === "mod" ? t.modBadge : dlc === "dlc5" ? t.dlcSpaceProgramShort : t.dlcEarlyStartShort;
}

/**
 * Метка: полная («Early Start») или короткая («ES») с подсказкой полного текста (Tip: наведение, нажатие).
 * Короткие — в таблицах и списках, где ширина ограничена (2.2c); полные — в карточках.
 */
export function Badge({ full, short, muted }: { full: string; short?: string; muted?: boolean }) {
  const cls = muted ? "badge badge-muted" : "badge";
  if (short === undefined || short === full) return <span class={cls}>{full}</span>;
  return (
    <Tip class={cls} text={full} label={full} focusable={false}>
      <span aria-hidden="true">{short}</span>
    </Tip>
  );
}

/** Метки здания рядом с названием: DLC или «мод», затем «Гужевой транспорт». compact — короткие («ES», «гуж.»). */
export function SourceBadges({ t, dlc, horse, compact }: { t: Dict; dlc?: Dlc; horse?: boolean; compact?: boolean }) {
  return (
    <>
      {dlc && <Badge full={dlcName(t, dlc)} short={compact ? dlcShort(t, dlc) : undefined} />}
      {horse && <Badge full={t.horseBadge} short={compact ? t.horseBadgeShort : undefined} />}
    </>
  );
}

/** Серая метка «Нужен DLC …»: здание или модель выключенного DLC, оставленные выбором (Q2, S-79). */
export function NeedsDlcBadge({ t, dlc }: { t: Dict; dlc: DlcId }) {
  return <Badge muted full={fill(t.dlcNeeded, { dlc: dlcName(t, dlc) })} />;
}

/** Метка «авто» с пояснением выбора здания (Tip: наведение, нажатие; текст — и для скринридера). */
export function AutoBadge({ auto }: { auto: { badge: string; hint: string } }) {
  return (
    <Tip class="badge badge-muted" text={auto.hint} label={`${auto.badge}: ${auto.hint}`} focusable={false}>
      <span aria-hidden="true">{auto.badge}</span>
    </Tip>
  );
}
