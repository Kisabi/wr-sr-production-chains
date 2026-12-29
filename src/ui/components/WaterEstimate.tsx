import { Fragment, type ComponentChildren } from "preact";
import type { WaterEstimate } from "../waterEstimate";
import { HoverCard } from "./HoverCard";

/** Одна смета для значка в сводке и числа в подвале таблицы. */
export function WaterEstimateTip({ estimate, children }: { estimate: WaterEstimate; children?: ComponentChildren }) {
  const { title, rows, note } = estimate;
  const label = [title, ...rows.map((r) => r.label + " " + r.value), note].filter(Boolean).join(". ");
  return (
    <HoverCard class={children ? "tip water-total" : "tip info-tip"} label={label} content={() => (
      <div class="hcard-body">
        <strong>{title}</strong>
        <dl class="hcard-dl water-estimate">
          {rows.map(({ label, value, total }) => (
            <Fragment key={label}>
              <dt>{total ? <strong>{label}</strong> : label}</dt>
              <dd class="num">{total ? <strong>{value}</strong> : value}</dd>
            </Fragment>
          ))}
        </dl>
        {note && <p class="hcard-line muted">{note}</p>}
      </div>
    )}>
      {children ?? <span aria-hidden="true">i</span>}
    </HoverCard>
  );
}
