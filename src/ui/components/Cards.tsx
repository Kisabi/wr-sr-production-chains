// Содержимое карточек при наведении: здание и машина.
// BuildingCardView — общая карточка здания (таблица, схема, списки выбора здания; позже — вики): выпуск, входы, работники
// и люди с высшим образованием отдельно, вода работникам, электричество процесса и всего.
import { RecycleBadge, SourceBadges } from "./Badges";
import { fill, type Dict } from "../../i18n";
import type { BuildingCard, CardFlow, MachineCard, SkipInfo } from "../viewModel";
import { HoverCard } from "./HoverCard";
import { Icon, WorkerIcon } from "./Icon";

/** Карточка «!»: строка 1 — предупреждение, строка 2 — иконка ресурса и количество в день. */
export function SkipCardView({ info }: { info: SkipInfo }) {
  return (
    <div class="hcard-warn">
      <p class="hcard-warn-text"><span aria-hidden="true">! </span>{info.text}</p>
      <Flows items={info.flows} />
    </div>
  );
}

export type Metric = [string, string, string?];

export function MetricTable({ title, rows, note, emphasis, symbol }: { symbol?: import('preact').ComponentChildren; emphasis?: string; title?: string; rows: Metric[]; note?: string }) {
  return (
    <div class="building-tip">
      {title && <strong class="metric-heading">{symbol}{title}</strong>}
      <table><tbody>{rows.map(([name, value, icon]) => (
        <tr key={name} class={name === emphasis ? "metric-total" : undefined}><th scope="row">{icon && <Icon icon={icon} alt="" size={16} />}{name}</th><td class="num">{value}</td></tr>
      ))}</tbody></table>
      {note && <p class="hcard-line">{note}</p>}
    </div>
  );
}

export function Flows({ items }: { items: CardFlow[] }) {
  return (
    <ul class="hcard-flows">
      {items.map((f) => (
        <li key={`${f.resource}:${f.name}`}>
          <Icon icon={f.icon} alt="" size={20} />
          <span class="hcard-flow-name">{f.name}</span>
          <span class="num">{f.text}</span>
        </li>
      ))}
    </ul>
  );
}

export function MachineCardView({ t, c }: { t: Dict; c: MachineCard }) {
  return (
    <div class="hcard-body">
      <div class="hcard-head">
        <Icon icon={c.icon} alt="" size={48} />
        <strong>{c.name}</strong>
      </div>
      {c.mod && <p class="hcard-row muted">{c.mod}</p>}
      <dl class="hcard-dl">
        <dt>{t.cardSkill}</dt>
        <dd class="num">{c.skill}</dd>
        {c.years && (
          <>
            <dt>{t.cardYears}</dt>
            <dd>{c.years}</dd>
          </>
        )}
        {c.country && (
          <>
            <dt>{t.cardCountry}</dt>
            <dd>{c.country}</dd>
          </>
        )}
      </dl>
    </div>
  );
}

/** load — «загрузка 23 %» (схема: загрузка ниже 100 %), строкой под рабочими. */
export function BuildingCardView({ t, c, load }: { t: Dict; c: BuildingCard; load?: string }) {
  const m = c.machines;
  return (
    <div class="hcard-body">
      <div class="hcard-head">
        <Icon icon={c.icon} alt="" size={64} />
        <span class="hcard-title">
          <strong>{c.name}</strong>
          <span class="hcard-badges">
            <SourceBadges t={t} dlc={c.dlc} horse={c.horse} />
            {c.recycling && <RecycleBadge t={t} />}
          </span>
        </span>
      </div>
      {c.mod && <p class="hcard-row muted">{c.mod}</p>}
      <p class="hcard-row">
        <span class="hcard-svg"><WorkerIcon /></span>
        {t.cardWorkers}: <span class="num">{c.workersPlain}</span>
      </p>
      {c.professors && (
        <p class="hcard-row">
          <span class="hcard-svg"><WorkerIcon /></span>
          {t.cardProfessors}: <span class="num">{c.professors}</span>
        </p>
      )}
      {load && <p class="hcard-row">{load}</p>}
      {c.deposits && c.deposits.length > 0 && (
        <>
          <p class="hcard-label">{t.cardDeposits}</p>
          <ul class="hcard-flows hcard-deposits">
            {c.deposits.map((d) => (
              <li key={d.text}>
                <span class="hcard-flow-name">{d.text}{d.machine && <span class="muted"> · {d.machine}</span>}</span>
                <span class="num">{d.output}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {c.lineNeeds && <>
        <strong class="hcard-sub line-materials">{t.lineNeeds}</strong>
        <Flows items={c.lineNeeds} />
      </>}
      <p class="hcard-sub">{t.cardPerBuilding}</p>
      {c.outputs.length > 0 && (
        <>
          <p class="hcard-label">{t.cardOutputs}</p>
          <Flows items={c.outputs} />
        </>
      )}
      {c.inputs.length > 0 && (
        <>
          <p class="hcard-label">{t.cardInputs}</p>
          <Flows items={c.inputs} />
        </>
      )}
      {c.skipped && <SkipCardView info={c.skipped} />}
      <dl class="hcard-dl">
        <dt>{t.cardProcessMW}</dt>
        <dd class="num">{c.processMW === "—" ? c.processMW : `${c.processMW} ${t.unitMW}`}</dd>
        <dt>{t.cardTotalMW}</dt>
        <dd class="num">{c.totalMW}</dd>
        {c.workersWater && (
          <>
            <dt>{t.cardWorkersWater}</dt>
            <dd class="num">{c.workersWater}</dd>
          </>
        )}
        {c.requiredQuality && (
          <>
            <dt>{t.cardWaterQuality}</dt>
            <dd class="num">{c.requiredQuality}</dd>
          </>
        )}
      </dl>
      {m && m.groups.length > 0 && (
        <>
          <p class="hcard-label">{t.cardMachines}</p>
          {m.groups.map((g) => (
            <p key={g.card.id} class="hcard-row">
              <Icon icon={g.card.icon} alt="" size={32} />
              <span>
                {g.card.name} × {g.count}
              </span>
            </p>
          ))}
          {m.noWorkers && <p class="muted">{t.cardNoWorkers}</p>}
        </>
      )}
    </div>
  );
}

/** Иконка машины с карточкой. */
export function MachineIcon({ t, c, size = 24 }: { t: Dict; c: MachineCard; size?: number }) {
  return (
    <HoverCard label={fill(t.cardDetails, { name: c.name })} content={() => <MachineCardView t={t} c={c} />}>
      <Icon icon={c.icon} alt="" size={size} />
    </HoverCard>
  );
}
