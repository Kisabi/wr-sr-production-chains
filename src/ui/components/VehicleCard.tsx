// Карточка модели техники — общий компонент (план 2.2.0, п. 4.3): окно выбора (справа / снизу, иконка 96 px), иконка строки цели
// (по наведению, как карточка здания, 64 px), схема. Без зависимостей от цепочки: показывает готовые данные vehicleCard.
// Вёрстка (итерация 5, п. 6): шапка (иконка, название, метки, вид; мелко — годы и линия) и тело из блоков «Характеристики»,
// «Расход», «Темп линии», «Груз · до N т»; в окне выбора прокручивается только тело (.veh-card-body), шапка видна всегда.
// Груз (итерация 6, п. 3) — список, как тултип игры: иконка | тоннаж | название, целиком (тело карточки прокручивается).
import type { ComponentChildren } from "preact";
import { fill, type Dict } from "../../i18n";
import { type VehicleCard, type VehicleCardRow } from "../vehicleCard";
import { SourceBadges } from "./Badges";
import { InfoTip } from "./HoverCard";
import { Icon, LargeIcon, WorkerIcon } from "./Icon";
import type { VehicleCostView } from "../storage";

/** Блок тела карточки: заголовок (мелкие заглавные) и содержимое; aside — справа в строке заголовка (переключатель, «i»). */
function Section({ title, aside, children, class: cls }: { title: ComponentChildren; aside?: ComponentChildren; children: ComponentChildren; class?: string }) {
  return (
    <section class={cls ? `veh-sec ${cls}` : "veh-sec"}>
      <div class="veh-sec-head">
        <h3 class="veh-sec-title">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

function CostRow({ r }: { r: VehicleCardRow }) {
  return (
    <li>
      {r.id === "workDays" && !r.icon ? <span class="hcard-svg veh-card-wd"><WorkerIcon /></span> : <Icon icon={r.icon} alt="" size={20} />}
      <span class="hcard-flow-name">{r.label}</span>
      <span class="num">{r.unit ? `${r.value} ${r.unit}` : r.value}</span>
    </li>
  );
}

/**
 * interactive — карточка в окне выбора: пояснение темпа значком «i» (наведение, фокус, нажатие), переключатель расхода.
 * В карточке при наведении (pointer-events: none) ничего не нажать — пояснение строкой под темпом.
 */
export function VehicleCardView({ t, c, iconSize = 64, interactive = false, hideReason = false, costView = "unit", onCostView }: {
  t: Dict;
  c: VehicleCard;
  iconSize?: number;
  interactive?: boolean;
  /** Расход «на штуку» / «в сутки»: переключатель — только в окне выбора (onCostView и interactive); в карточке по наведению всегда «на штуку». */
  costView?: VehicleCostView;
  onCostView?: (v: VehicleCostView) => void;
  /** Не показывать «Расход не известен» в теле карточки: окно выбора показывает причину на месте кнопки «Добавить в цели». */
  hideReason?: boolean;
}) {
  const perDay = interactive && costView === "day" && c.costDay !== undefined;
  const cost = perDay ? c.costDay! : (c.cost ?? []);
  const workDays = cost.filter((r) => r.id === "workDays");
  const materials = cost.filter((r) => r.id !== "workDays");

  return (
    <div class={interactive ? "hcard-body veh-card veh-card-win" : "hcard-body veh-card"}>
      <div class="hcard-head veh-card-head">
        {interactive ? <LargeIcon icon={c.icon} alt="" size={iconSize} /> : <Icon icon={c.icon} alt="" size={iconSize} />}
        <span class="hcard-title">
          <strong>{c.name}</strong>
          <span class="hcard-badges">
            <SourceBadges t={t} dlc={c.dlc} />
          </span>
          {c.cat && <span class="muted veh-card-cat">{c.cat}</span>}
          {c.source && <span class="muted veh-card-source">{c.source}</span>}
          <span class="muted veh-card-sub num">{c.sub}</span>
        </span>
      </div>
      <div class="veh-card-body">
        {c.notComputed && !hideReason && <p class="hcard-row veh-unknown">{c.notComputed}</p>}
        {(c.tiles.length > 0 || c.skills || c.features || c.trainset || c.cargoType) && (
          <Section title={t.vehCardSpecs} class="veh-sec-specs">
            {c.tiles.length > 0 && (
              <dl class="veh-tiles">
                {c.tiles.map((x) => (
                  <div key={x.id} class="veh-tile">
                    <dt>{x.label}</dt>
                    <dd class="num">{x.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {c.cargoType && (
              <p class="veh-card-note veh-cargo-type">
                <span class="muted">{t.vehCardCargoType}</span> {c.cargoType}
              </p>
            )}
            {(c.skills || c.features) && (
              <ul class="veh-skills">
                {c.features?.map((f) => (
                  <li key={f.id} class="veh-skill" title={f.value ? `${f.label}: ${f.value}` : f.label}>
                    {f.label}
                    {f.value && <span class="num"> · {f.value}</span>}
                  </li>
                ))}
                {c.skills?.map((s) => (
                  <li key={s.token} class="veh-skill" title={s.value ? `${s.label} — ${t.vehSkillValue}: ${s.value}` : s.label}>
                    {s.label}
                    {s.value && <span class="num"> · {s.value}</span>}
                  </li>
                ))}
              </ul>
            )}
            {c.trainset && <p class="veh-card-note muted">{c.trainset}</p>}
          </Section>
        )}
        {cost.length > 0 && (
          <Section
            title={t.vehCardCost}
            class="veh-sec-cost"
            aside={
              interactive && onCostView && c.costDay ? (
                <span class="seg veh-cost-seg" role="radiogroup" aria-label={t.vehCostView}>
                  {(["unit", "day"] as const).map((v) => (
                    <label key={v} class="seg-item">
                      <input type="radio" name="veh-cost-view" value={v} checked={costView === v} onChange={() => onCostView(v)} />
                      <span>{v === "unit" ? t.vehCostPerUnit : t.vehCostPerDay}</span>
                    </label>
                  ))}
                </span>
              ) : (
                <span class="veh-sec-aside muted">{t.vehCostPerUnit}</span>
              )
            }
          >
            {workDays.length > 0 && (
              <ul class="hcard-flows veh-rows veh-rows-wd">
                {workDays.map((r) => <CostRow key={r.id} r={r} />)}
              </ul>
            )}
            {materials.length > 0 && (
              <ul class="hcard-flows veh-rows veh-card-cost">
                {materials.map((r) => <CostRow key={r.id} r={r} />)}
              </ul>
            )}
            {perDay && <p class="veh-card-note muted">{t.vehCostPerDayHint}</p>}
          </Section>
        )}
        {c.pace && c.pace.length > 0 && (
          <Section title={t.vehCardPace} class="veh-sec-pace" aside={interactive ? <InfoTip text={t.vehCardPaceHint} label={t.vehCardPace} /> : undefined}>
            <ul class="hcard-flows veh-rows veh-card-pace">
              {c.pace.map((p) => (
                <li key={p.name + (p.dlc ?? "")}>
                  <span class="hcard-flow-name">
                    {p.name} <SourceBadges t={t} dlc={p.dlc} compact />
                  </span>
                  <span class="num">{p.value}</span>
                </li>
              ))}
            </ul>
            {!interactive && <p class="veh-card-note muted">{t.vehCardPaceHint}</p>}
          </Section>
        )}
        {c.cargo?.kind === "container" && (
          <Section title={t.vehCardCargo} class="veh-sec-cargo">
            <p class="veh-card-note num">{c.cargo.text}</p>
          </Section>
        )}
        {c.cargo?.kind === "resources" && (
          <Section title={t.vehCardCargoCarried} class="veh-sec-cargo" aside={<span class="veh-cargo-cap muted num">{fill(t.vehCargoUpTo, { n: c.cargo.capacity })}</span>}>
            <ul class="veh-cargo-list">
              {c.cargo.items.map((i) => (
                <li key={i.id} class="veh-cargo-item" title={i.title}>
                  <Icon icon={i.icon} alt="" size={20} />
                  <span class="veh-cargo-name">{i.name}</span>
                  <span class="num veh-cargo-tons">{i.tons}</span>
                  <span class="veh-cargo-bar" aria-hidden="true"><span class="veh-cargo-fill" style={{ width: `${Math.round(i.density * 1000) / 10}%` }} /></span>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </div>
  );
}
