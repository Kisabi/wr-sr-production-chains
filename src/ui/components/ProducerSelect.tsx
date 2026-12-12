// Выбор производителя ресурса: кнопка «иконка + название + шеврон» и список из Select.
// Один компонент для таблицы (строка здания) и панели целей («по зданию»).
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { fill, type Dict } from "../../i18n";
import type { BuildingRow, PickSide, ProducerPick, TargetProducerView } from "../viewModel";
import { AutoBadge, NeedsDlcBadge, RecycleBadge, SourceBadges } from "./Badges";
import { BuildingCardView } from "./Cards";
import { useHoverCard } from "./HoverCard";
import { Icon, WorkerIcon } from "./Icon";
import { Select, type SelectOption } from "./Select";

/**
 * Правая часть пункта списка зданий (2.2c): значок работников и число («+ 250» — с высшим образованием), выпуск в день
 * (иконка ресурса и число). Полные подписи — для скринридера и в карточке здания рядом со списком.
 */
export function PickSideView({ t, s, noWorkers }: { t: Dict; s: PickSide; noWorkers?: boolean }) {
  return (
    <span class="pick-side">
      {!noWorkers && <span class="sel-workers">
        <WorkerIcon />
        <span class="sr-only">{t.colWorkers}:</span>
        {/* Число и «+N» — один текстовый поток, общая базовая линия (во flex-ряду с центровкой «+N» стоит на 1 px выше). */}
        <span class="pick-num">
          {s.workers}
          {s.professors && <span class="pick-prof">+{s.professors}<span class="sr-only"> {t.cardProfessors}</span></span>}
        </span>
      </span>}
      {s.output && (
        <span class="pick-out">
          <Icon icon={s.output.icon} alt="" size={16} />
          <span class="sr-only">{t.selOutputHint}, {s.output.name}:</span> {s.output.text}
        </span>
      )}
    </span>
  );
}

/** Пункт списка: иконка, название без « · N раб.», значки; справа — работники и выпуск в день (или машины карьера «Без рабочих», S-21). */
export function producerOptions(t: Dict, producers: ProducerPick[]): SelectOption[] {
  return producers.map((o) => ({
    id: o.id,
    icon: o.icon,
    detail: o.card ? <BuildingCardView t={t} c={o.card} /> : undefined,
    name: o.name,
    title: o.title,
    ...(o.needsDlc ? { muted: true } : {}),
    badges: (
      <>
        {o.recycling && <RecycleBadge t={t} />}
        <SourceBadges t={t} dlc={o.dlc} horse={o.horse} compact />
        {o.needsDlc && <NeedsDlcBadge t={t} dlc={o.needsDlc} />}
      </>
    ),
    ...(o.machines
      ? {
          sub: (
            <span class="sel-workers" title={`${o.machines.name} ×${o.machines.count}`}>
              <span class="sr-only">{t.cardMachines}: {o.machines.name}</span>
              <span aria-hidden="true">×{o.machines.count}</span>
              <Icon icon={o.machines.icon} alt="" size={16} />
            </span>
          ),
        }
      : {}),
    side: o.side ? <PickSideView t={t} s={o.side} noWorkers={o.machines !== undefined} /> : (
      <span class="sel-workers">
        <WorkerIcon />
        <span class="sr-only">{t.colWorkers}:</span> {o.workers}
      </span>
    ),
  }));
}

interface Props {
  t: Dict;
  r: Pick<BuildingRow | TargetProducerView, "id" | "name" | "icon" | "recycling" | "dlc" | "horse" | "producers">;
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
  const needsDlc = r.producers?.find((o) => o.id === r.id)?.needsDlc;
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
          <SourceBadges t={t} dlc={r.dlc} horse={r.horse} compact />
          {needsDlc && <NeedsDlcBadge t={t} dlc={needsDlc} />}
          {auto && <AutoBadge auto={auto} />}
        </span>
      </Select>
      {hoverContent && !listOpen && card}
    </span>
  );
}
