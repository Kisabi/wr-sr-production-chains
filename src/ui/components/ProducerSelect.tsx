// Выбор производителя ресурса: кнопка «иконка + название + шеврон» и список из Select.
// Один компонент для таблицы (строка здания) и панели целей («по зданию»).
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { fill, type Dict } from "../../i18n";
import { dlcName } from "../names";
import type { BuildingRow, ProducerPick, TargetProducerView } from "../viewModel";
import { RecycleBadge } from "./Badges";
import { BuildingCardView } from "./Cards";
import { useHoverCard } from "./HoverCard";
import { Icon, WorkerIcon } from "./Icon";
import { Select, type SelectOption } from "./Select";

/** Пункт списка: иконка, название, значки; рабочие (или машины карьера «Без рабочих», S-21) — мелкой строкой. */
export function producerOptions(t: Dict, producers: ProducerPick[]): SelectOption[] {
  return producers.map((o) => ({
    id: o.id,
    icon: o.icon,
    detail: o.card ? <BuildingCardView t={t} c={o.card} /> : undefined,
    name: o.name,
    title: o.title,
    badges: (
      <>
        {o.recycling && <RecycleBadge t={t} />}
        {o.dlc && <span class="badge">{dlcName(t, o.dlc)}</span>}
      </>
    ),
    sub: o.machines ? (
      <span class="sel-workers" title={`${o.machines.name} ×${o.machines.count}`}>
        <span class="sr-only">{t.cardMachines}: {o.machines.name}</span>
        <span aria-hidden="true">×{o.machines.count}</span>
        <Icon icon={o.machines.icon} alt="" size={16} />
      </span>
    ) : (
      <span class="sel-workers">
        <WorkerIcon />
        <span class="sr-only">{t.colWorkers}:</span> {o.workers}
      </span>
    ),
  }));
}

interface Props {
  t: Dict;
  r: Pick<BuildingRow | TargetProducerView, "id" | "name" | "icon" | "recycling" | "dlc" | "producers">;
  resourceName: string;
  onPick: (id: string) => void;
  /** Размер иконки на кнопке, px: в таблице 40 (48 в режиме «только иконка»), в панели 24. */
  iconSize: number;
  /** Режим «только иконка»: название остаётся для скринридера. */
  iconOnly?: boolean;
  /** Метка «авто» с пояснением (только таблица). */
  auto?: { badge: string; hint: string };
  /** Карточка здания при наведении мышью (только таблица). */
  hoverContent?: () => ComponentChildren;
}

export function ProducerSelect({ t, r, resourceName, onPick, iconSize, iconOnly, auto, hoverContent }: Props) {
  const [listOpen, setListOpen] = useState(false);
  const { trigger, card, hide } = useHoverCard(hoverContent ?? (() => null), false);
  const hover = hoverContent
    ? { ref: trigger.ref, onPointerEnter: trigger.onPointerEnter, onPointerLeave: trigger.onPointerLeave }
    : {};
  const label = fill(t.producerOf, { resource: resourceName, building: r.name });
  return (
    <span class="sel-wrap" {...(hover as Record<string, unknown>)}>
      <Select
        options={producerOptions(t, r.producers!)}
        value={r.id ?? ""}
        label={label}
        noTitle={!!hoverContent}
        onPick={onPick}
        onOpenChange={(v) => {
          setListOpen(v);
          if (v) hide();
        }}
      >
        <span class="nc-icon"><Icon icon={r.icon} alt="" size={iconSize} /></span>
        <span class="nc-labels">
          {iconOnly ? <span class="sr-only">{r.name}</span> : <span class="nc-name">{r.name}</span>}
          {r.recycling && <RecycleBadge t={t} />}
          {r.dlc && <span class="badge">{dlcName(t, r.dlc)}</span>}
          {auto && (
            <span class="badge badge-muted has-tip" title={auto.hint}>
              {auto.badge}
              <span class="sr-only">: {auto.hint}</span>
            </span>
          )}
        </span>
      </Select>
      {hoverContent && !listOpen && card}
    </span>
  );
}
