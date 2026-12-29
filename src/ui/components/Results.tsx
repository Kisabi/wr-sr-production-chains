import { UtilityMetrics } from "./UtilityMetrics";
import { Fragment, type ComponentChildren } from "preact";
import { useId, useRef, useState } from "preact/hooks";
import { fill, type Dict } from "../../i18n";
import type { BuildingNameMode } from "../settings";
import { TABS, type Tab, type UtilitiesSection } from "../storage";
import { visibleWasteRows, type BuildingRow, type Cell, type NotCounted, type ResourceRow, type SkipInfo, type ViewModel, type WarningItem, type WasteAmountView, type WasteBar, type WasteView } from "../viewModel";
import { nextAutoIcon, TableWrap, type FitInfo } from "./TableWrap";
import { BuildingCardView, SkipCardView } from "./Cards";
import { HoverCard, InfoTip, Tip } from "./HoverCard";
import { compactPowerBound, compactTableText, EMPTY_NUM, NumberBody, NumText } from "./NumText";
import { CountCell, Head } from "./TableHead";
import { WaterEstimateTip } from "./WaterEstimate";
import type { WaterEstimate } from "../waterEstimate";

export { NumText };
import { AutoBadge, Badge, RecycleBadge, SourceBadges } from "./Badges";
import { ModeButton, type ModeActions } from "./ResourceMode";
import { ProducerSelect } from "./ProducerSelect";
import { MiniSwitch } from "./SettingSwitch";
import { ModelIcon } from "./ModelIcon";
import type { ConnectCard, ConnectRow, ConnectView } from "../connectView";
import type { LineTipRow } from "../vehicleOutput";
import { BoltIcon, ChevronIcon, DropIcon, GaugeDemandIcon, GaugeFullIcon, Icon, WarnIcon, WorkerIcon } from "./Icon";

export { RecycleBadge };

// --- Сводка ----------------------------------------------------------------

/**
 * Карточка сводки: значение крупно, единица мельче на той же строке, под ними подпись и вторая строка — всё по центру.
 * Вторая строка занимает место и у карточек без неё: значения стоят на одном уровне. Пояснение (hint) — в title и по фокусу/нажатию, не в тексте карточки.
 */
function Card({ icon, value, unit, label, note, hint }: { icon: () => preact.JSX.Element; value: string; unit?: string; label: string; note?: string; hint?: string | string[] }) {
  const I = icon;
  const lines = hint === undefined ? [] : typeof hint === "string" ? [hint] : hint;
  const body = (
    <>
      <span class="card-line">
        <span class="card-value">{value}</span>
        {unit && <span class="card-unit">{unit}</span>}
      </span>
      <span class="card-label"><span class="card-icon"><I /></span><span class="card-label-text">{label}</span></span>
      {note ? <span class="card-note">{note}</span> : <span class="card-note" aria-hidden="true">{" "}</span>}
    </>
  );
  return (
    <div class="card">
      {lines.length > 0 ? (
        <HoverCard class="card-main" label={`${label}: ${lines.join(" ")}`} content={() => <>{lines.map((l, i) => <p key={i} class="hcard-line">{l}</p>)}</>}>{body}</HoverCard>
      ) : (
        <span class="card-main">{body}</span>
      )}
    </div>
  );
}

/** Порядок карточек: рабочие → электричество → очищенная вода → стоки → смешанные и опасные отходы (есть модель мусора) → зданий. */
/** Значок предупреждений в сводке: раскрывает список под сводкой (WarningsList с тем же id). */
export interface WarningsToggle {
  open: boolean;
  onToggle: (open: boolean) => void;
  /** id списка (aria-controls). */
  id: string;
}

/**
 * Сводка (2.2c, итерация 4): первый ряд — рабочие, электричество, очищенная вода, стоки; второй — смешанные и опасные отходы
 * (есть модель мусора) и «⚠ N». Карточки «Зданий» нет: число зданий — в «Итого» таблиц. Каждый ряд заполняет ширину целиком.
 * Строки бывшего блока «Вода» — в подсказках карточек очищенной воды и сточных вод.
 */
/** Сводка «Что подключить» (шаг 6в): карточки видны всегда; щелчок по карточке — переход в её раздел вкладки «Коммуникации» (нет обработчика — карточки не кликаются). */
export interface ConnectToggle {
  onSection?: (section: UtilitiesSection) => void;
}

export function Summary({ t, vm, warnings, connect }: { t: Dict; vm: ViewModel; warnings?: WarningsToggle; connect?: ConnectToggle }) {
  const total = vm.total;
  const n = vm.warningItems.length;
  return (
    <section aria-label={t.summaryTitle}>
      <div class="summary">
        <div class="summary-row">
        <Card icon={WorkerIcon} value={total.workers} label={t.summaryWorkers} note={total.professors?.title} />
        {warnings && n > 0 && (
          <button
            type="button"
            class={warnings.open ? "card warn-card on" : "card warn-card"}
            aria-expanded={warnings.open}
            aria-controls={warnings.id}
            aria-label={`${fill(t.warningsBadge, { n })}. ${warnings.open ? t.warningsHide : t.warningsShow}`}
            onClick={() => warnings.onToggle(!warnings.open)}
          >
            <span class="card-main" aria-hidden="true">
              <span class="card-line"><span class="card-icon warn-icon"><WarnIcon /></span><span class="card-value">{n}</span></span>
              <span class="card-label"><span class="card-label-text">{t.warningsTitle}</span></span>
              <span class="card-note">{warnings.open ? t.warningsHide : t.warningsShow}</span>
            </span>
          </button>
        )}
        </div>
        <ConnectBlock t={t} c={vm.connect} {...(connect ? { state: connect } : {})} />
      </div>
      <p class="sr-only" aria-live="polite">{n > 0 ? fill(t.warningsBadge, { n }) : ""}</p>
    </section>
  );
}

// --- Что подключить --------------------------------------------------------

function PowerBound({ text }: { text: string }) {
  const short = compactPowerBound(text);
  return short === text ? <>{text}</> : <Tip text={text} label={text}>{short}</Tip>;
}

function ConnectRowView({ t, r }: { t: Dict; r: ConnectRow }) {
  const label = (
    <span class="connect-label">
      {r.icon && <Icon icon={r.icon} alt="" size={16} />}
      <span class="connect-name">{r.label}</span>
      {r.count && <span class="connect-count num">{r.count}</span>}
      {r.estimate ? <WaterEstimateTip estimate={r.estimate} /> : r.hint && <InfoTip text={r.hint} label={r.label} />}
    </span>
  );
  const body = (
    <>
      {label}
      {r.value !== undefined && <span class="connect-value num"><PowerBound text={r.value} />{r.unit && <span class="connect-unit"> {r.unit}</span>}</span>}
      {r.note && <span class="connect-note-line"><PowerBound text={r.note} /></span>}
    </>
  );
  return (
    <>
      {r.sub && <li class="connect-sub" role="presentation">{r.sub}</li>}
      <li class={r.total ? "connect-row total" : "connect-row"}>
        {r.amount ? <WasteAmount t={t} a={r.amount} name={r.label} unit={t.colPerDay}>{body}</WasteAmount> : body}
      </li>
    </>
  );
}

/** Щелчок внутри подсказки (значок «i», состав мусора) не уводит: подсказка показывается наведением, фокусом и касанием. */
export const insideHint = (target: EventTarget | null): boolean => target instanceof Element && target.closest(".hc-trigger") !== null;

/**
 * Карточка кликабельна целиком: щелчок или Enter / пробел на самой карточке — переход в раздел «Коммуникации». Роль — ссылка;
 * вложенные подсказки (.hc-trigger) своих щелчков и клавиш не отдают: Enter на значке «i» открывает подсказку, а не уводит.
 */
function ConnectCardView({ t, c, onSection }: { t: Dict; c: ConnectCard; onSection?: (section: UtilitiesSection) => void }) {
  const head = c.icon ? <Icon icon={c.icon} alt="" size={20} /> : c.id === "power" ? <span class="card-icon"><BoltIcon /></span> : c.id === "water" ? <span class="card-icon"><DropIcon /></span> : null;
  const hint = c.id === "power" ? t.connectMorePowerHint : c.id === "water" ? t.connectMoreWaterHint : t.connectMoreWasteHint;
  const go = onSection ? () => onSection(c.id) : undefined;
  return (
    <div
      class={go ? "card connect-card connect-link" : "card connect-card"}
      data-connect={c.id}
      {...(go
        ? {
            role: "link",
            tabIndex: 0,
            "aria-label": `${c.title}. ${hint}`,
            onClick: (e: MouseEvent) => {
              if (!insideHint(e.target)) go();
            },
            onKeyDown: (e: KeyboardEvent) => {
              if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
                e.preventDefault();
                go();
              }
            },
          }
        : {})}
    >
      <h3 class="connect-card-title">{head}<span>{c.title}</span></h3>
      <ul class="connect-rows">{c.rows.map((r, index) => <Fragment key={r.id}>
        {c.id === "waste" && index === 2 && <li class="connect-route-divider" aria-hidden="true" />}
        {r.routeMark && <li class="connect-route-mark" aria-hidden="true">{r.routeMark}</li>}
        <ConnectRowView t={t} r={r} />
      </Fragment>)}</ul>
    </div>
  );
}

/** Блок «Что подключить» над вкладками: три карточки (всегда видны); под ними строка о том, что не моделируется. */
export function ConnectBlock({ t, c, state }: { t: Dict; c: ConnectView; state?: ConnectToggle }) {
  return (
    <section class="connect" aria-label={t.connectTitle}>
      <div class="connect-cards">
        {c.cards.map((x) => <ConnectCardView key={x.id} t={t} c={x} {...(state?.onSection && (x.id !== "waste" || c.hasPath) ? { onSection: state.onSection } : {})} />)}
      </div>
      <p class="connect-warn muted">{c.notModeled}</p>
    </section>
  );
}

/** Список предупреждений под сводкой (раскрывается значком «⚠ N»). */
export function WarningsList({ t, items, id }: { t: Dict; items: WarningItem[]; id: string }) {
  return (
    <section id={id} class="box warnings" aria-label={t.warningsTitle}>
      <ul class="warn-list">
        {items.map((w, i) => (
          <li key={i}><Icon icon={w.icon} alt={w.name} /><span>{w.text}</span></li>
        ))}
      </ul>
    </section>
  );
}

// --- Мусор -----------------------------------------------------------------

/** Всплывающее окно «Состав отходов» (по образцу игры): контейнер, для чего (цепочка или здание), виды с иконкой, долей и т/день. */
export function WasteCompositionView({ t, title, sub, a, unit }: { t: Dict; title: string; sub?: string; a: WasteAmountView; unit: string }) {
  return (
    <div class="hcard-body waste-comp">
      <strong>{t.wasteCompositionTitle}</strong>
      {compactTableText(a.text) !== a.text && <span class="num">{a.text} {unit}</span>}
      <span class="hcard-label">{sub ? `${title} · ${sub}` : title}</span>
      <ul class="hcard-flows">
        {a.composition.map((k) => (
          <li key={k.kind}>
            <Icon icon={k.icon} alt="" size={20} />
            <span class="hcard-flow-name">{k.name}</span>
            <span class="num waste-comp-share">{k.share}</span>
            <span class="num waste-comp-tons">{k.text} {unit}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Значение контейнера; есть мусор — состав по наведению, фокусу и нажатию (HoverCard). */
function WasteAmount({ t, a, name, sub, unit, children }: { t: Dict; a: WasteAmountView; name: string; sub?: string; unit: string; children: ComponentChildren }) {
  if (a.composition.length === 0) return <>{children}</>;
  return (
    <HoverCard class="waste-amount" label={`${name}${sub ? ` (${sub})` : ""}: ${a.text} ${unit}. ${t.wasteCompositionTitle}`} content={() => <WasteCompositionView t={t} title={name} sub={sub} a={a} unit={unit} />}>
      {children}
    </HoverCard>
  );
}

/** Полоса «Доля»: смешанные и опасные разными цветами; минимальная ширина задаётся всей полосе. */
function WasteShareBar({ t, w, bar, share, name }: { t: Dict; w: WasteView; bar: WasteBar; share: string; name: string }) {
  const sum = bar.mixed + bar.hazardous;
  if (!(sum > BAR_EPS)) return <span class="dim">—</span>;
  const pct = (v: number) => `${(Math.min(1, v) * 100).toFixed(2)}%`;
  const label = `${name}: ${t.wasteColShare} ${share}`;
  return (
    <Tip class="wbar" text={label} label={label} focusable={false}>
      <span class="wbar-track" aria-hidden="true">
        <span class="wbar-fill" style={{ width: pct(sum) }}>
          {bar.mixed > BAR_EPS && <span class="wbar-seg wbar-mixed" style={{ width: pct(bar.mixed / sum) }} title={w.mixedName} />}
          {bar.hazardous > BAR_EPS && <span class="wbar-seg wbar-hazardous" style={{ width: pct(bar.hazardous / sum) }} title={w.hazardousName} />}
        </span>
      </span>
      <span class="wbar-text num" aria-hidden="true">{share}</span>
    </Tip>
  );
}

/** Легенда полосы «Доля» над таблицей «Мусор»: смешанные и опасные отходы. */
function WasteLegend({ w }: { w: WasteView }) {
  return (
    <p class="bal-legend" aria-hidden="true">
      <span>{w.unit}</span>
      <span class="bal-legend-item"><span class="bal-swatch wbar-mixed" /><Icon icon={w.mixedIcon} alt="" size={16} />{w.mixedName}</span>
      <span class="bal-legend-item"><span class="bal-swatch wbar-hazardous" /><Icon icon={w.hazardousIcon} alt="" size={16} />{w.hazardousName}</span>
    </p>
  );
}

const WASTE_COLS = 6;

/**
 * Таблица «Мусор» в стиле «Ресурсов» (2.2c, итерация 3): легенда сверху, колонка «Доля» с полосой, числа в колонках,
 * «Итого» внизу основной группы; хранение скота — своя группа «при полном складе» тем же видом (уже входит в смешанный и итог, B12). Нулевые строки — по кнопке.
 */
export function WasteTable({ t, w, showAll, onShowAll }: { t: Dict; w: WasteView; showAll: boolean; onShowAll: (v: boolean) => void }) {
  const rows = visibleWasteRows(w.rows, showAll);
  const zero = w.rows.length - visibleWasteRows(w.rows, false).length;
  const totalShare = w.total.bar.mixed + w.total.bar.hazardous > BAR_EPS ? "100 %" : "—";
  return (
    <>
      <WasteLegend w={w} />
      <TableWrap>
        <table class="dt waste-table">
          <caption class="sr-only">{t.wasteTableLabel}</caption>
          {/* table-layout: fixed — ширины колонок не зависят от данных (app.css). */}
          <colgroup>
            <col class="col-name" />
            <col class="col-count" />
            <col class="col-share" />
            <col class="col-num" />
            <col class="col-num" />
            <col class="col-num" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" class="th-name">{t.colBuilding}</th>
              <Head label={t.colCountShort} hint={t.colCountHint} />
              <Head label={t.wasteColShare} hint={t.wasteColShareHint} num={false} />
              <Head label={w.mixedName} hint={fill(t.wasteColAmountHint, { name: w.mixedName })} icon={w.mixedIcon} text={w.mixedName} />
              <Head label={w.hazardousName} hint={fill(t.wasteColAmountHint, { name: w.hazardousName })} icon={w.hazardousIcon} text={w.hazardousName} />
              <Head label={t.wasteColTotal} hint={t.wasteColTotalHint} />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <th scope="row" class="name">
                  <span class="name-cell">
                    <span class="sel-wrap">
                      <span class="nc-icon"><Icon icon={r.icon} alt="" size={32} /></span>
                      <span class="nc-labels">
                        <span class="nc-name" title={r.title ?? r.name}>{r.name}</span>
                        {r.recycling && <RecycleBadge t={t} />}
                        <SourceBadges t={t} dlc={r.dlc} horse={r.horse} compact />
                      </span>
                    </span>
                  </span>
                </th>
                <td class="num"><span class="mul" aria-hidden="true">×</span>{r.count}</td>
                <td class="wbar-cell"><WasteShareBar t={t} w={w} bar={r.bar} share={r.share} name={r.name} /></td>
                <td class="num"><WasteAmount t={t} a={r.mixed} name={w.mixedName} sub={r.name} unit={w.unit}><NumText text={r.mixed.text} hasTip={r.mixed.composition.length > 0} /></WasteAmount></td>
                <td class="num"><WasteAmount t={t} a={r.hazardous} name={w.hazardousName} sub={r.name} unit={w.unit}><NumText text={r.hazardous.text} hasTip={r.hazardous.composition.length > 0} /></WasteAmount></td>
                <td class="num"><NumText text={r.total} /></td>
              </tr>
            ))}
            {/* «Итого» — строка в конце основной группы (не tfoot): ниже идёт группа хранения скота (уже входит в смешанный и итог, B12). */}
            <tr class="waste-total dt-total">
              <th scope="row" class="name">{t.wasteColTotal}</th>
              <td class="num">{w.total.count}</td>
              <td class="wbar-cell"><WasteShareBar t={t} w={w} bar={w.total.bar} share={totalShare} name={t.wasteColTotal} /></td>
              <td class="num"><WasteAmount t={t} a={w.mixed} name={w.mixedName} unit={w.unit}><NumText text={w.total.mixed} hasTip={w.mixed.composition.length > 0} /></WasteAmount></td>
              <td class="num"><WasteAmount t={t} a={w.hazardous} name={w.hazardousName} unit={w.unit}><NumText text={w.total.hazardous} hasTip={w.hazardous.composition.length > 0} /></WasteAmount></td>
              <td class="num"><NumText text={w.total.total} /></td>
            </tr>
          </tbody>
          {w.livestock && (
            <tbody class="livestock-group">
              <tr class="res-group">
                <th scope="rowgroup" colSpan={WASTE_COLS}>
                  <Tip text={t.wasteLivestockHint}>{t.wasteLivestock}</Tip>
                  <span class="unit"> · {w.unit}</span>
                </th>
              </tr>
              {w.livestock.rows.map((x) => (
                <tr key={x.resource} class="livestock-row">
                  <th scope="row" class="name">
                    <span class="named"><Icon icon={x.icon} alt="" size={24} /><span class="livestock-name">{x.name}</span></span>
                  </th>
                  <td class="num"><span class="dim">—</span></td>
                  <td class="wbar-cell"><span class="dim">—</span></td>
                  <td class="num"><span class="dim">—</span></td>
                  <td class="num"><span class="dim">—</span></td>
                  <td class="num"><NumText text={x.text} /></td>
                </tr>
              ))}
            </tbody>
          )}
        </table>
      </TableWrap>
      {zero > 0 && (
        <button type="button" class="btn btn-sm waste-show-all" aria-pressed={showAll} onClick={() => onShowAll(!showAll)}>
          {showAll ? t.wasteHideZero : fill(t.wasteShowAll, { n: w.rows.length })}
        </button>
      )}
    </>
  );
}

/**
 * Вкладка «Мусор» (только показ): таблица по зданиям с группой хранения скота; под ней — кнопка «Утилизация →» на вкладку
 * «Утилизация» (путь переработки, 2.4.0 шаг 3б). Итоги контейнеров — ещё и в карточках сводки.
 */
export function WasteTab({ t, w, onPath }: { t: Dict; w: WasteView; onPath?: () => void }) {
  const [showAll, setShowAll] = useState(false);
  return (
    <div class="waste-body">
      {w.rows.length > 0 || w.livestock ? <WasteTable t={t} w={w} showAll={showAll} onShowAll={setShowAll} /> : <p class="muted">{t.wasteNone}</p>}
      {onPath && (
        <p class="waste-path-link">
          <button type="button" class="btn btn-sm" title={t.wastePathLinkHint} onClick={onPath}>{t.wastePathLink}</button>
        </p>
      )}
    </div>
  );
}

// --- Вкладки ---------------------------------------------------------------


/**
 * Метка статистики у вкладки «Ресурсы» (2.2c: текст вместо ●/○): «стат.» — статистика загружена и подставляется в «Уже есть»,
 * «стат. выкл.» — загружена, но не используется, «стат. < года» — история короче года. Полная фраза — в title и для скринридера.
 */
export interface StatsMark {
  kind: "on" | "off" | "short";
  text: string;
}

/** extra — элементы справа в строке вкладок для активной вкладки («Кратко / Подробно» у «Зданий»; 2.2c, итерация 5). */
export function Tabs({ t, tab, onTab, statsMark, extra, children }: { t: Dict; tab: Tab; onTab: (t: Tab) => void; statsMark?: StatsMark; extra?: Partial<Record<Tab, ComponentChildren>>; children: Record<Tab, ComponentChildren> }) {
  const uid = useId();
  const refs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const title: Record<Tab, string> = { scheme: t.tabScheme, buildings: t.tabBuildings, resources: t.tabResources, waste: t.tabWaste, utilities: t.tabUtilities };
  // Стрелки, Home, End: переход и активация (вкладок мало, ручная активация не нужна).
  const onKeyDown = (e: KeyboardEvent) => {
    const i = TABS.indexOf(tab);
    const next =
      e.key === "ArrowRight" ? TABS[(i + 1) % TABS.length] : e.key === "ArrowLeft" ? TABS[(i - 1 + TABS.length) % TABS.length]
      : e.key === "Home" ? TABS[0] : e.key === "End" ? TABS[TABS.length - 1] : undefined;
    if (!next) return;
    e.preventDefault();
    onTab(next);
    refs.current[next]?.focus();
  };
  return (
    <section class="tabs">
      <div class="tabs-head">
      <div role="tablist" aria-label={t.tabsLabel} onKeyDown={onKeyDown}>
        {TABS.map((k) => (
          <button
            key={k}
            ref={(el) => void (refs.current[k] = el)}
            type="button"
            role="tab"
            id={`${uid}-tab-${k}`}
            aria-selected={tab === k}
            aria-controls={`${uid}-panel-${k}`}
            tabIndex={tab === k ? 0 : -1}
            onClick={() => onTab(k)}
          >
            {title[k]}
            {k === "resources" && statsMark && (
              <span class={`stats-mark stats-mark-${statsMark.kind}`} title={statsMark.text}>
                <span aria-hidden="true">{statsMark.kind === "on" ? t.statsChipOn : statsMark.kind === "off" ? t.statsChipOff : t.statsChipShort}</span>
                <span class="sr-only">: {statsMark.text}</span>
              </span>
            )}
          </button>
        ))}
      </div>
      {extra?.[tab] != null && <div class="tabs-extra">{extra[tab]}</div>}
      </div>
      {TABS.map((k) => (
        <div key={k} role="tabpanel" id={`${uid}-panel-${k}`} aria-labelledby={`${uid}-tab-${k}`} tabIndex={0} hidden={tab !== k}>
          {tab === k && children[k]}
        </div>
      ))}
    </section>
  );
}

// --- Таблица ---------------------------------------------------------------

/** grp — последняя колонка группы: справа тонкая вертикальная линия (`grp-end`, app.css). */
const Num = ({ c, grp, estimate, digits = 2 }: { c: string | Cell; digits?: number; grp?: boolean; estimate?: WaterEstimate }) => {
  const cls = grp ? "num grp-end" : "num";
  if (estimate) return <td class={cls}><WaterEstimateTip estimate={estimate}><NumText hasTip text={typeof c === "string" ? c : c.text} /></WaterEstimateTip></td>;
  if (typeof c === "string") return <td class={cls}><NumText text={c} /></td>;
  return <td class={cls}>{c.title ? <Tip text={compactTableText(c.text, digits) === c.text ? c.title : [c.text, c.title]} label={`${c.text}. ${c.title}`}><NumText hasTip digits={digits} text={c.text} /></Tip> : <NumText digits={digits} text={c.text} />}</td>;
};

/**
 * Работники: число и, если есть люди с высшим образованием, мелкая вторая строка «+ 250» (у «Итого» — «в т. ч. 250»);
 * полная фраза — в title и для скринридера (колонка узкая, фраза в неё не помещается).
 */
function WorkersCell({ r }: { r: BuildingRow }) {
  const p = r.professors;
  if (!p) return <Num c={r.workers} grp />;
  return (
    <td class="num grp-end">
      <Tip text={p.title ?? p.text} label={`${r.workers}, ${p.title ?? p.text}`}>
        <span aria-hidden="true">{r.workers}<span class="num-sub">{p.text}</span></span>
      </Tip>
    </td>
  );
}

/** Переключатель «полная мощность / по потребности» для ресурса строки. */
function ExactToggle({ t, r, resourceName, onExactRow }: { t: Dict; r: BuildingRow; resourceName: string; onExactRow: TableActions["onExactRow"] }) {
  const on = r.exactLoad === true;
  const I = on ? GaugeDemandIcon : GaugeFullIcon;
  return (
    <button
      type="button"
      class={on ? "exact-btn on" : "exact-btn"}
      aria-pressed={on}
      aria-label={fill(t.rowExactLabel, { resource: resourceName })}
      title={on ? t.rowExactOn : t.rowExactOff}
      onClick={() => onExactRow(r.resource!, !on)}
    >
      <I />
    </button>
  );
}

function OutputCell({ t, r, resourceName, onExactRow, mode, unit, card }: { card?: boolean; t: Dict; r: BuildingRow; resourceName: string; onExactRow: TableActions["onExactRow"]; mode?: ModeActions; unit: string }) {
  const o = r.output;
  const Tag = card ? "div" : "td";
  if (!o) return <Tag class="grp-end" />;
  if (o.vehicles) return <LineOutputCell t={t} o={o} />;
  const toggle = r.exactLoad !== undefined && r.resource !== undefined;
  return (
    <Tag class="output grp-end">
      {o.main.map((m, i) => (
        <span key={m.resource} class="out-main">
          <Icon icon={m.icon} alt={m.name} size={20} />
          {/* Переключатель — сразу за иконкой ресурса: текст «N из M» не сдвигает его при смене режима. */}
          {i === 0 && toggle && <ExactToggle t={t} r={r} resourceName={resourceName} onExactRow={onExactRow} />}
          {/* Режим ресурса — рядом с «Без излишков»; у ресурса цели кнопки нет. */}
          {i === 0 && r.resource !== undefined && mode && <ModeButton t={t} actions={mode} resource={r.resource} name={resourceName} icon={m.icon} unit={unit} />}
          <span class="out-amount">
            {card ? <span class="num out-text"><NumberBody text={m.fullText ?? m.text} /></span> : m.fullText ? (
              <Tip class="num out-text out-compact" text={m.fullText} label={m.fullText}><NumText hasTip text={m.text} /></Tip>
            ) : <span class="num out-text"><NumText text={m.text} /></span>}
            {/* Загрузка — в той же строке, слот закреплён у всех строк с переключателем: режим не меняет размеры. */}
            {i === 0 && toggle && (!card || o.load) && (
              <span class="out-load">
                {o.load && (
                  <Tip text={fill(t.outputLoad, { value: o.load })} label={fill(t.outputLoad, { value: o.load })} focusable={false}>
                    <span aria-hidden="true">{o.load}</span>
                  </Tip>
                )}
              </span>
            )}
          </span>
        </span>
      ))}
      {r.existingTag && (
        <span class="out-tag">
          {card ? fill(t.rowExistingTag, { value: r.existingTag.value }) : <NumText text={fill(t.rowExistingTag, { value: r.existingTag.value })} />}
          <SrcTag t={t} src={r.existingTag.src} />
        </span>
      )}
      {o.side.length > 0 && (
        <span class="out-side">
          <span class="sr-only">{t.outputSide}</span>
          {o.side.map((m) => (
            <span key={m.resource} class="named">
              <Icon icon={m.icon} alt={m.name} size={16} />
              <span class="num"><NumText text={m.text} /></span>
            </span>
          ))}
        </span>
      )}
    </Tag>
  );
}

/**
 * «Выпуск» линии (итерация 3, п. 5): только иконки моделей (наведение — карточка модели) и итог линии — загрузка; одна модель —
 * ещё и количество в периоде строки цели. Названия и числа по моделям — в подсказке ячейки: мини-таблица «в сутки / в месяц / в год /
 * доля трудодней». Моделей нет (цель не посчитана) — пусто.
 */
function LineOutputCell({ t, o }: { t: Dict; o: NonNullable<BuildingRow["output"]> }) {
  const items = o.vehicles ?? [];
  if (items.length === 0) return <td class="output grp-end" />;
  const rows = o.vehiclesTable ?? [];
  const tip = o.vehiclesTip ?? [];
  const single = items.length === 1 ? items[0]! : null;
  const label = `${fill(t.lineOutputLabel, { list: items.map((v) => v.text).join(", ") })}${o.load ? `, ${fill(t.outputLoad, { value: o.load })}` : ""}. ${tip.join(" ")}`;
  return (
    <td class="output grp-end">
      <span class="out-veh-cell">
        <span class="out-veh-icons">
          {items.map((v) => <ModelIcon key={v.model} t={t} model={v.model} icon={v.icon} size={24} />)}
        </span>
        <HoverCard class="tip out-veh-sum" label={label} content={() => <LineTipTable t={t} head={o.vehiclesHead ?? ""} rows={rows} />}>
          <span aria-hidden="true">
            {single && <span class="num out-veh-amount"><NumText hasTip text={single.ownAmount} /></span>}
            {o.load && <span class="out-load">{o.load}</span>}
          </span>
        </HoverCard>
      </span>
    </td>
  );
}

/** Мини-таблица подсказки линии: шапка с загрузкой и строки «модель | в сутки | в месяц | в год | доля трудодней». */
function LineTipTable({ t, head, rows }: { t: Dict; head: string; rows: LineTipRow[] }) {
  return (
    <div class="line-tip">
      <p class="hcard-line">{head}</p>
      <table>
        <thead>
          <tr>
            <th scope="col">{t.lineColModel}</th>
            <th scope="col" class="num">{t.lineColDay}</th>
            <th scope="col" class="num">{t.lineColMonth}</th>
            <th scope="col" class="num">{t.lineColYear}</th>
            <th scope="col" class="num">{t.lineColShare}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.model}>
              <th scope="row"><span class="named"><Icon icon={r.icon} alt="" size={20} /><span>{r.name}</span></span></th>
              <td class="num">{r.perDay}</td>
              <td class="num">{r.perMonth}</td>
              <td class="num">{r.perYear}</td>
              <td class="num">{r.share}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Группы «Как считается»: заголовок и абзацы (порядок — от зданий к хранению). */
export function howGroups(t: Dict): [string, string[]][] {
  return [
    [t.howGroupBuildings, [t.how1, t.how2, t.howProfessors, t.how3, t.how10, t.how9, t.how6, t.how13, t.howForestry]],
    [t.howGroupPower, [t.how4, t.howConnect, t.howConnectUtilities]],
    [t.howGroupWater, [t.how5, t.how11, t.how8, t.how7, t.how12]],
    [t.howGroupModes, [t.howModes]],
    [t.howGroupWaste, [t.howWaste, t.howWastePath]],
    [t.howGroupVehicles, [t.howVehicles1, t.howVehicles2, t.howVehicles3]],
    [t.howGroupStorage, [t.how14, t.howMods]],
  ];
}

/** «Как считается» под результатом: раскрывающийся блок с группами. */
export function HowItWorks({ t }: { t: Dict }) {
  return (
    <details class="how">
      <summary>{t.howTitle}</summary>
      {howGroups(t).map(([title, items]) => (
        <section key={title} class="how-group">
          <h3>{title}</h3>
          <ul>{items.map((x) => <li key={x}>{x}</li>)}</ul>
        </section>
      ))}
    </details>
  );
}

/** Источник «Уже есть»: «стат.» / «вручную», пояснение — в подсказке. */
function SrcTag({ t, src }: { t: Dict; src: "stats" | "manual" }) {
  const hint = src === "stats" ? t.resSrcStatsHint : t.resSrcManualHint;
  const text = src === "stats" ? t.resSrcStats : t.resSrcManual;
  return (
    <Tip class="src-tag" text={hint} label={`${text}: ${hint}`} focusable={false}>
      <span aria-hidden="true">{text}</span>
    </Tip>
  );
}

/** Значок «!»: что-то не учтено в цепочке (химикаты очистки, S-35). Карточка при наведении, фокусе и нажатии: предупреждение и ресурс с количеством. */
export function SkipMark({ info }: { info: SkipInfo }) {
  return (
    <HoverCard class="badge badge-warn has-tip" label={info.label} content={() => <SkipCardView info={info} />}>
      <span aria-hidden="true">!</span>
    </HoverCard>
  );
}

/**
 * Ячейка здания: [кнопка «иконка + название + метки + шеврон» или то же без кнопки][«!»][слот «×» 20 px].
 * Есть выбор производителя — вся левая часть одна кнопка (ProducerSelect), карточка здания — при наведении мышью.
 * Иначе иконка и название показывают карточку (наведение, фокус, нажатие). Длинное название обрезается многоточием.
 */
function BuildingName({ t, r, resourceName, iconOnly, onProducer, onResetProducer }: { t: Dict; r: BuildingRow; resourceName: string; iconOnly: boolean } & Pick<TableActions, "onProducer" | "onResetProducer">) {
  const canPick = r.producers && r.resource !== undefined;
  const card = r.card;
  const iconSize = iconOnly ? 48 : 40;
  const cardView = () => <BuildingCardView t={t} c={card!} />;
  const auto = r.auto ? { badge: t.autoBadge, hint: r.auto } : undefined;
  return (
    <span class={iconOnly ? "name-cell icon-only" : "name-cell"}>
      {canPick ? (
        <ProducerSelect
          t={t}
          r={r}
          resourceName={resourceName}
          iconSize={iconSize}
          iconOnly={iconOnly}
          auto={auto}
          hoverContent={card ? cardView : undefined}
          onPick={(id) => onProducer(r.resource!, id)}
        />
      ) : (
        <span class="sel-wrap sel-static">
          {card ? (
            <HoverCard class="nc-icon" label={fill(t.cardDetails, { name: r.name })} content={cardView}><Icon icon={r.icon} alt="" size={iconSize} /></HoverCard>
          ) : (
            <span class="nc-icon" role="img" aria-label={r.name}><Icon icon={r.icon} alt="" size={iconSize} /></span>
          )}
          <span class="nc-labels">
            {iconOnly ? (
              <span class="sr-only">{r.name}</span>
            ) : card ? (
              <HoverCard class="nc-name" focusable={false} content={cardView}>{r.name}</HoverCard>
            ) : (
              <span class="nc-name" title={r.name}>{r.name}</span>
            )}
            {r.recycling && <RecycleBadge t={t} />}
            <SourceBadges t={t} dlc={r.dlc} horse={r.horse} compact />
            {auto && <AutoBadge auto={auto} />}
          </span>
          {/* Место под стрелку выбора — всегда (2.2c, итерация 4): иконка и название не съезжают у зданий без альтернатив. */}
          <span class="sel-chevron sel-chevron-empty" aria-hidden="true" />
        </span>
      )}
      {r.skipped && <SkipMark info={r.skipped} />}
      <span class="nc-slot nc-reset">
        {r.overridden && r.resource !== undefined && (
          <button type="button" class="reset-btn" title={t.producerReset} aria-label={t.producerReset} onClick={() => onResetProducer(r.resource!)}>
            <span aria-hidden="true">×</span>
          </button>
        )}
      </span>
    </span>
  );
}

export interface TableActions {
  /** Выбор производителя ресурса для этой цепочки. */
  onProducer: (resource: string, buildingId: string) => void;
  /** Вернуть производителя по умолчанию. */
  onResetProducer: (resource: string) => void;
  /** «Без излишков» для ресурса строки. */
  onExactRow: (resource: string, value: boolean) => void;
}

/**
 * Строка «Не строятся (своё или импорт): N зданий» в конце таблицы: здания, которые не строятся из-за режимов ресурсов.
 * Список — по раскрытию строки (2.2c, итерация 3; прежде — обрезанной строкой и карточкой при наведении).
 */
function NotCountedRows({ t, nc, cols, open, onToggle }: { t: Dict; nc: NotCounted; cols: number; open: boolean; onToggle: () => void }) {
  const label = fill(t.notCountedRow, { n: nc.count });
  return (
    <>
      <tr class="not-counted">
        <th scope="row" class="name" colSpan={cols}>
          <button type="button" class={open ? "nc-toggle on" : "nc-toggle"} aria-expanded={open} title={t.notCountedHint} onClick={onToggle}>
            <span class="nc-chevron" aria-hidden="true"><ChevronIcon /></span>
            <span>{label}</span>
            <span class="sr-only">. {open ? t.notCountedHide : t.notCountedShow}</span>
          </button>
        </th>
      </tr>
      {open && (
        <tr class="not-counted-list">
          <td colSpan={cols}>
            <p class="nc-hint">{t.notCountedHint}</p>
            <ul class="nc-list">
              {nc.items.map((x) => (
                <li key={x.id} class="named"><Icon icon={x.icon} alt="" size={24} /><span class="nc-item-name">{x.name}</span><span class="num"><span class="mul" aria-hidden="true">×</span>{x.count}</span></li>
              ))}
            </ul>
          </td>
        </tr>
      )}
    </>
  );
}

/** Кнопка раскрытия строки в режиме «Кратко»: остальное (вода по видам, процесс, МВт·ч) — строкой ниже. */
function ExpandButton({ t, name, open, onToggle }: { t: Dict; name: string; open: boolean; onToggle: () => void }) {
  return (
    <button type="button" class={open ? "row-exp on" : "row-exp"} aria-expanded={open} aria-label={fill(open ? t.rowCollapse : t.rowExpand, { name })} onClick={onToggle}>
      <ChevronIcon />
    </button>
  );
}

/** Переключатель «Кратко / Подробно» над таблицей «Здания». */
export function TableView({ t, detail, onDetail }: { t: Dict; detail: boolean; onDetail: (v: boolean) => void }) {
  return (
    <div class="seg table-view" role="radiogroup" aria-label={t.tableViewLabel}>
      {[false, true].map((d) => (
        <button key={String(d)} type="button" role="radio" aria-checked={detail === d} class={detail === d ? "seg-opt on" : "seg-opt"} onClick={() => onDetail(d)}>
          {d ? t.tableDetail : t.tableBrief}
        </button>
      ))}
    </div>
  );
}

/**
 * Таблица «Здания». detail — «Подробно»: шапка в два уровня (группы «Вода, м³/сут.» и «Электричество» с иконкой, под ними
 * текстовые подписи), все колонки. Иначе «Кратко»: работники, вода всего, МВт (иконка и подпись); остальное — по раскрытию
 * строки. Уровни цепочки разделены промежутком. Внизу — «Не строятся (своё или импорт): N зданий» со списком по раскрытию.
 */
export function BuildingsTable({ t, vm, nameMode, detail = false, onProducer, onResetProducer, onExactRow, mode, onWater, only }: { t: Dict; vm: ViewModel; nameMode: BuildingNameMode; detail?: boolean; mode?: ModeActions; onWater?: () => void; only?: "wells" | "treatment" } & TableActions) {
  // Таблица с названиями не помещается по ширине — «Только иконка» (2.2c, итерация 5). Ширина таблицы с названиями
  // (её min-width) запоминается для «Кратко» и «Подробно»: назад к названиям — когда обёртка снова не уже её.
  const [autoIcon, setAutoIcon] = useState(false);
  const need = useRef<Partial<Record<"brief" | "detail", number>>>({});
  const iconOnly = nameMode === "icon" || autoIcon;
  const onFit = (f: FitInfo) => {
    if (nameMode === "icon") return;
    const key = detail ? "detail" : "brief";
    const next = nextAutoIcon(autoIcon, need.current[key], f);
    need.current[key] = next.need;
    if (next.auto !== autoIcon) setAutoIcon(next.auto);
  };
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [ncOpen, setNcOpen] = useState(false);
  // Шаг 6б (решение автора, вариант «а»): водоочистные станции в таблице не показываются — они в «Коммуникации → Вода и стоки»;
  // в «Итого» (число, работники, электричество) входят.
  // Скважины цепочки (шаг 6в) — там же, с тем же выбором типа: only="wells" — таблица из их строк для раздела «Вода и стоки».
  const rows = vm.buildings.filter((r) => (only === "wells" ? r.well === true : only === "treatment" ? r.treatment === true : !r.treatment && !r.well));
  const treatment = only ? 0 : vm.buildings.length - rows.length;
  if (only && rows.length === 0) return null;
  if (rows.length === 0 && treatment === 0) return <p class="muted">{t.noBuildings}</p>;
  const ic = vm.icons;
  const cols = detail ? 10 : 6;
  const cells = (r: BuildingRow, estimates?: ViewModel["waterEstimates"]) =>
    detail ? (
      <>
        <WorkersCell r={r} />
        <Num c={r.water} estimate={estimates?.drinking} />
        <Num c={r.techWater} />
        <Num c={{ text: r.sewage, ...(r.sewageTitle ? { title: r.sewageTitle } : {}) }} grp estimate={estimates?.sewage} />
        <Num c={r.processMW} />
        <Num c={r.totalMW} />
        <Num c={r.totalMWh} digits={1} />
      </>
    ) : (
      <>
        <WorkersCell r={r} />
        <Num c={{ text: r.waterTotal, ...(r.waterTotalTitle ? { title: r.waterTotalTitle } : {}) }} grp estimate={estimates?.consumption} />
        <Num c={r.totalMW} />
      </>
    );
  const details = (r: BuildingRow) =>
    fill(t.rowDetails, { drinking: r.water, technical: r.techWater, sewage: r.sewage, process: r.processMW, mwh: r.totalMWh.text });
  const toggle = (id: string) =>
    setOpen((o) => {
      const next = new Set(o);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const resName = (r: BuildingRow) => r.output?.main.find((m) => m.resource === r.resource)?.name ?? r.resourceName ?? r.resource ?? "";
  if (only) return (
    <div class="processing-grid">
      {rows.map(r => (
        <article class="card processing-card utility-water" key={r.id} aria-label={r.name}>
          <div class="processing-heading">
            <BuildingName t={t} r={r} resourceName={resName(r)} iconOnly={false} onProducer={onProducer} onResetProducer={onResetProducer} />
            <strong class="processing-count">×{r.count}</strong>
          </div>
          <div class="processing-flow">
            <OutputCell card t={t} r={r} resourceName={resName(r)} onExactRow={onExactRow} mode={mode} unit={vm.units[r.resource ?? ""] ?? ""} />
            <span class="muted">{t.colOutput}</span>
          </div>
          <UtilityMetrics t={t} powerIcon={ic.power} values={{
            workers: r.professors ? r.workers + " " + r.professors.text : r.workers,
            mw: r.totalMW.text, mwh: r.totalMWh.text,
          }} />
          <div class="processing-extra">
            <Tip text={[r.waterTotal + " " + t.colPerDayM3, r.waterTotalTitle ?? t.colWaterTotalHint]}>{t.colWaterTotalShort} {r.waterTotal} {t.colPerDayM3}</Tip>
            <Tip text={[r.sewage + " " + t.colPerDayM3, r.sewageTitle ?? t.colSewageHint]}>{t.colSewageShort} {r.sewage} {t.colPerDayM3}</Tip>
            <Tip text={[t.colProcessMWHint, r.processMW + " " + t.unitMW]}>{t.colProcessMWShort} {r.processMW} {t.unitMW}</Tip>
          </div>
        </article>
      ))}
    </div>
  );
  const numCols = detail ? ["workers", "water", "water", "sewage", "proc", "mw", "mwh"] : ["workers", "wt", "mw"];
  // Оставляем место для жирных итогов, пробелов и знака ≥ даже при крупных целях.
  const powerWidth = (text: string, minChars: number) => `calc(${Math.max(minChars, text.length)}ch + 12px)`;
  const rs = detail ? 2 : undefined;
  /** Числовые колонки, которыми кончается группа (`grp-end`): работники, вода. */
  const grpCols = new Set(detail ? [0, 3] : [0, 1]);
  return (
    <TableWrap onFit={onFit}>
      <table class={`dt buildings ${detail ? "detail" : "brief"}${iconOnly ? " compact" : ""}${autoIcon && nameMode !== "icon" ? " auto-icon" : ""}`}
        style={{
          "--w-proc": powerWidth(vm.total.processMW, 6),
          "--w-mw": powerWidth(compactPowerBound(vm.total.totalMW.text), 8),
          "--w-mwh": powerWidth(compactPowerBound(vm.total.totalMWh.text), 9),
        }}>
        <caption class="sr-only">{t.buildingsTitle}</caption>
        {/* table-layout: fixed — для столбцов и минимальной ширины таблицы используются общие размеры. */}
        <colgroup>
          <col class="col-name" />
          <col class="col-count" />
          <col class="col-output" />
          {numCols.map((c, i) => <col key={i} class={`col-num col-${c}`} />)}
        </colgroup>
        <thead>
          <tr class={detail ? "th-groups" : undefined}>
            <th scope="col" rowSpan={rs} class={iconOnly ? "th-name th-name-icon" : "th-name"}>{t.colBuilding}</th>
            <Head label={t.colCountShort} hint={t.colCountHint} rowSpan={rs} />
            <Head label={t.colOutputShort} hint={t.colOutput} num={false} grp rowSpan={rs} />
            <Head hint={t.colWorkersHint} svg={WorkerIcon} grp rowSpan={rs} />
            {detail ? (
              <>
                {/* Иконка — только у названия группы; под ним текстовые подписи колонок. */}
                <Head hint={t.colGroupWaterHint} icon={ic.drinking} svg={DropIcon} text={t.colGroupWater} group colSpan={2} />
                <Head hint={t.colSewageHint} icon={ic.sewage} svg={DropIcon} group grp />
                <Head hint={t.colGroupPowerHint} icon={ic.power} svg={BoltIcon} text={t.colGroupPower} group colSpan={3} />
              </>
            ) : (
              <>
                <Head hint={t.colWaterTotalHint} icon={ic.drinking} svg={DropIcon} text={t.colWaterTotalShort} stack grp />
                <Head hint={t.colTotalMWHint} icon={ic.power} svg={BoltIcon} text={t.colTotalMWShort} stack />
              </>
            )}
          </tr>
          {detail && (
            <tr class="th-sub">
              <Head label={t.colDrinkingShort} hint={t.colDrinkingHint} />
              <Head label={t.colTechnicalShort} hint={t.colTechnicalHint} />
              <Head label={t.colSewageShort} hint={t.colSewageHint} grp />
              <Head label={t.colProcessMWShort} hint={t.colProcessMWHint} />
              <Head label={t.colTotalMWShort} hint={t.colTotalMWHint} />
              <Head label={t.colTotalMWhShort} hint={t.colTotalMWhHint} />
            </tr>
          )}
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const id = r.id!;
            const isOpen = !detail && open.has(id);
            // Промежуток — при смене уровня; отступов-«лесенки» нет.
            const gap = i > 0 && rows[i - 1]!.level !== r.level;
            return (
              <Fragment key={id}>
                {gap && (
                  // По ячейке на колонку: вертикальные линии групп не прерываются промежутком.
                  <tr class="lvl-gap" aria-hidden="true">
                    <td class="gap-name" />
                    <td />
                    <td class="grp-end" />
                    {numCols.map((_, k) => <td key={k} class={grpCols.has(k) ? "grp-end" : undefined} />)}
                  </tr>
                )}
                <tr>
                  <th scope="row" class={iconOnly ? "name name-icon" : "name"}>
                    <span class="name-row">
                      {!detail && <ExpandButton t={t} name={r.name} open={isOpen} onToggle={() => toggle(id)} />}
                      <BuildingName t={t} r={r} resourceName={resName(r)} iconOnly={iconOnly} onProducer={onProducer} onResetProducer={onResetProducer} />
                    </span>
                    {r.deposits && (
                      <small class="dep-breakdown" title={`${t.cardDeposits}: ${r.deposits}`}>
                        <span class="sr-only">{t.cardDeposits}: </span>
                        {r.deposits}
                      </small>
                    )}
                  </th>
                  <CountCell c={r.count} />
                  <OutputCell t={t} r={r} resourceName={resName(r)} onExactRow={onExactRow} mode={mode} unit={vm.units[r.resource ?? ""] ?? ""} />
                  {cells(r)}
                </tr>
                {isOpen && (
                  <tr class="row-details">
                    <td colSpan={cols}>{details(r)}</td>
                  </tr>
                )}
              </Fragment>
            );
          })}
          {!only && vm.notCounted && <NotCountedRows t={t} nc={vm.notCounted} cols={cols} open={ncOpen} onToggle={() => setNcOpen((o) => !o)} />}
        </tbody>
        {!only && (
          <tfoot>
            <tr>
              <th scope="row" class={iconOnly ? "name name-icon" : "name"}>{vm.total.name}</th>
              <Num c={vm.total.count} />
              <td class="grp-end" />
              {cells(vm.total, vm.waterEstimates)}
            </tr>
          </tfoot>
        )}
      </table>
      {!only && vm.total.rawPowerExcluded && <p class="table-legend">{t.rawPowerLegend}</p>}
      {treatment > 0 && (
        <p class="table-legend table-comm">
          {fill(t.tableCommNote, { n: treatment })}{" "}
          {onWater && <button type="button" class="btn btn-sm" onClick={onWater}>{t.tableCommLink}</button>}
        </p>
      )}
    </TableWrap>
  );
}

/**
 * Переключатели над таблицей: «Исключить сырьё», «Без излишков», «Не учитывать химикаты коммуникаций».
 * skippedChemicals — текст «!» рядом с последним (химикаты не учтены); нет — значка нет.
 */
export function TableOptions({ t, excludeRaw, exactLoad, excludeTreatmentChemicals, skippedChemicals, onExcludeRaw, onExactLoad, onExcludeTreatmentChemicals }: {
  t: Dict;
  excludeRaw: boolean;
  exactLoad: boolean;
  excludeTreatmentChemicals: boolean;
  skippedChemicals?: SkipInfo;
  onExcludeRaw: (v: boolean) => void;
  onExactLoad: (v: boolean) => void;
  onExcludeTreatmentChemicals: (v: boolean) => void;
}) {
  const uid = useId();
  const item = (id: string, label: string, hint: string, checked: boolean, on: (v: boolean) => void) => (
    <span class="switch-with-mark"><label class="switch">
      <input type="checkbox" role="switch" checked={checked} aria-describedby={`${uid}-${id}`} onChange={(e) => on((e.currentTarget as HTMLInputElement).checked)} />
      <span class="switch-track" aria-hidden="true" />
      <span>{label}</span>
      <span id={`${uid}-${id}`} class="sr-only">{hint}</span>
    </label><InfoTip text={hint} label={label} /></span>
  );
  return (
    <div class="table-options" role="group" aria-label={t.tableOptions}>
      {item("raw", t.toggleExcludeRaw, t.toggleExcludeRawHint, excludeRaw, onExcludeRaw)}
      {item("exact", t.toggleExactLoad, t.toggleExactLoadHint, exactLoad, onExactLoad)}
      <span class="switch-with-mark">
        {item("chem", t.toggleExcludeTreatmentChemicals, t.toggleExcludeTreatmentChemicalsHint, excludeTreatmentChemicals, onExcludeTreatmentChemicals)}
        {skippedChemicals && <SkipMark info={skippedChemicals} />}
      </span>
    </div>
  );
}

// --- Вкладка «Ресурсы» -----------------------------------------------------

/** Строка статистики над таблицей «Ресурсы»; null — статистика не загружена (пустое состояние). */
export interface StatsLineView {
  /** «Статистика на 14.10.2053 (stats.ini), среднее за 365 дн.». */
  text: string;
  /** «История N дн.: меньше года»; нет — история не короче года. */
  short?: string;
  autofill: boolean;
  onAutofill: (on: boolean) => void;
  /** «Свободный экспорт»: рядом с «Уже есть» из статистики; доступен при загруженной статистике и включённом автозаполнении. */
  exportFree: boolean;
  onExportFree: (on: boolean) => void;
}

/**
 * Ячейка с подписью под числом (2.2.0, итерация 2): высота строки фиксирована (CSS), число — по вертикальному центру ячейки
 * (как полоса баланса), подпись — одна короткая строка без переноса под числом, абсолютно позиционирована и на высоту строки
 * и положение числа не влияет. Полный текст — в подсказке подписи (tip) и в её aria-label. Нет подписи — обычная ячейка.
 */
function ResCell({ main, caption, tip, label }: { main: ComponentChildren; caption?: ComponentChildren; tip?: string[]; label?: string }) {
  if (caption === undefined || caption === null || caption === false) return <>{main}</>;
  const lines = tip ?? [];
  return (
    <div class="res-cell">
      <span class="res-cell-main">{main}</span>
      {lines.length > 0 ? (
        <Tip class="res-cap" text={lines} label={label ?? lines.join(" ")} focusable={false}>
          <span class="res-cap-in" aria-hidden="true">{caption}</span>
        </Tip>
      ) : (
        <span class="res-cap" aria-label={label}>{caption}</span>
      )}
    </div>
  );
}

/** Подпись-кнопка «↺ из статистики»: один из видов подписи под числом «Уже есть». */
function StatsButton({ t, r, mode, title }: { t: Dict; r: ResourceRow; mode: ModeActions; title?: string }) {
  return (
    <button type="button" class="link-btn res-sub" title={title ?? fill(t.resFromStatsHint, { value: r.statsValue ?? "" })} onClick={() => mode.onMode(r.resource, null)}>
      {t.resFromStats}
    </button>
  );
}

/** Значок источника «Уже есть» рядом с числом (S-89): «с» — статистика, «р» — ручной ввод; расшифровка — в title и aria-label. */
export function SrcMark({ t, src }: { t: Dict; src: "stats" | "manual" }) {
  const text = src === "stats" ? t.resSrcStats : t.resSrcManual;
  const label = `${text}: ${src === "stats" ? t.resSrcStatsHint : t.resSrcManualHint}`;
  return <span class={`src-mark src-mark-${src}`} role="img" title={label} aria-label={label}>{src === "stats" ? t.resSrcStatsMark : t.resSrcManualMark}</span>;
}

/**
 * Ячейка «Уже есть»: число; под ним одна подпись — «своб. X · взято Y» (с бейджем источника, если влезает), «всё своё» у режима
 * «Всё» или «↺ из статистики» у ручной записи при остатке в статистике. Остальное (источник, полный текст) — в подсказке.
 */
function ExistingCellView({ t, r, mode, unit }: { t: Dict; r: ResourceRow; mode?: ModeActions; unit: string }) {
  const e = r.existing;
  if (!e) {
    return (
      <td class="num res-existing">
        {r.statsValue !== undefined && mode ? <ResCell main={<span class="dim">—</span>} caption={<StatsButton t={t} r={r} mode={mode} />} /> : <span class="dim">—</span>}
      </td>
    );
  }
  const srcText = e.src === "stats" ? t.resSrcStats : t.resSrcManual;
  const srcHint = e.src === "stats" ? t.resSrcStatsHint : t.resSrcManualHint;
  const tip = [e.all ? t.resAllHint : (e.sub ?? ""), ...(!e.all && r.branchOff ? [t.resAllHint] : []), `${srcText}: ${srcHint}`].filter((x) => x !== "");
  const used = withUnit(e.used, unit);
  const shortSub = e.all ? "" : (e.subShort ?? e.sub ?? "");
  const hasTip = !!(r.statsValue !== undefined && mode) || shortSub === "";
  if (hasTip && compactTableText(used) !== used) tip.unshift(used);
  const main = (
    <>
      {e.all ? <span class="branch-off">{t.resAllLabel}</span> : <NumText text={used} hasTip={hasTip} />}
      <SrcMark t={t} src={e.src} />
    </>
  );
  const label = `${e.all ? t.resAllLabel : withUnit(e.used, unit)}. ${tip.join(" ")}`;
  let caption: ComponentChildren;
  if (r.statsValue !== undefined && mode) caption = <StatsButton t={t} r={r} mode={mode} title={`${tip.join(" ")} ${fill(t.resFromStatsHint, { value: r.statsValue })}`} />;
  else caption = shortSub !== "" ? <span class="num">{compactTableText(shortSub)}</span> : undefined;
  // Ручная запись, остаток в статистике: подпись — кнопка, число с подсказкой (полный текст) рядом.
  if (r.statsValue !== undefined && mode) {
    return (
      <td class="num res-existing">
        <div class="res-cell">
          <Tip class="res-cell-main res-main-tip" text={tip} label={label} focusable={false}>{main}</Tip>
          <span class="res-cap">{caption}</span>
        </div>
      </td>
    );
  }
  if (caption === undefined) {
    // Подписи нет: полный текст — в подсказке числа.
    return (
      <td class="num res-existing">
        <Tip class="res-cell-main res-main-tip" text={tip} label={label} focusable={false}>{main}</Tip>
      </td>
    );
  }
  return (
    <td class="num res-existing">
      <ResCell main={main} caption={caption} tip={tip} label={label} />
    </td>
  );
}

/** Число с единицей, если единица показывается у числа (в группе разные единицы); «—» — без единицы. */
function withUnit(text: string, unit: string): string {
  return unit === "" || EMPTY_NUM.test(text.trim()) ? text : `${text} ${unit}`;
}

const BAR_EPS = 1e-9;

/**
 * Полоса баланса ресурса (2.2c): длина «нужно» разбита на уже есть / сырьё на входе / производим / импорт (свои цвета),
 * излишек — выступ за отметкой «нужно». Масштаб — своя строка. Числа — в колонках и в подсказке.
 */
function BalanceBar({ t, r, unit }: { t: Dict; r: ResourceRow; unit: string }) {
  const b = r.bar;
  const parts: { key: string; v: number; label: string; text: string }[] = [
    { key: "existing", v: b.existing, label: t.resBarExisting, text: r.existing && !r.existing.all ? r.existing.used : "" },
    { key: "raw", v: b.raw, label: t.resBarRaw, text: b.rawText ?? "" },
    { key: "produced", v: b.produced, label: t.resBarProduced, text: r.produced },
    { key: "import", v: b.imported, label: t.resBarImport, text: r.importText },
  ].filter((x) => x.v > BAR_EPS);
  const covered = parts.reduce((a, x) => a + x.v, 0);
  const scale = Math.max(b.need, covered) + b.surplus;
  if (scale <= BAR_EPS) return <span class="dim">—</span>;
  const pct = (v: number) => `${((v / scale) * 100).toFixed(2)}%`;
  const u = unit === "" ? r.unit : unit;
  const lines = [
    `${t.resBarNeed}: ${withUnit(r.need, u)}`,
    ...parts.map((x) => `${x.label}: ${x.text !== "" ? withUnit(x.text, u) : ""}`.trim()),
    ...(b.surplus > BAR_EPS ? [`${t.resBarSurplus}: ${withUnit(r.surplus, u)}`] : []),
  ];
  return (
    <Tip class="bal" text={lines} label={lines.join("; ")} focusable={false}>
      <span class="bal-track" aria-hidden="true">
        {parts.map((x) => <span key={x.key} class={`bal-seg bal-${x.key}`} style={{ width: pct(x.v) }} />)}
        {b.surplus > BAR_EPS && <span class="bal-seg bal-surplus" style={{ width: pct(b.surplus) }} />}
        {b.need > BAR_EPS && <span class="bal-need" style={{ left: pct(b.need) }} />}
      </span>
    </Tip>
  );
}

/** Легенда полосы баланса над таблицей «Ресурсы». */
function BalanceLegend({ t }: { t: Dict }) {
  const items: [string, string][] = [["marker", t.resBarNeed], ["produced", t.resBarProduced], ["existing", t.resBarExisting], ["raw", t.resBarRaw], ["import", t.resBarImport], ["surplus", t.resBarSurplus]];
  return (
    <p class="bal-legend" aria-hidden="true">
      {items.map(([k, label]) => <span key={k} class="bal-legend-item"><span class={`bal-swatch bal-${k}`} />{label}</span>)}
    </p>
  );
}

/** «Покрывает нужды цепочки» у цели: колонка «Режим» строки цели (то же поле, что флажок в карточке цели на панели). */
function CoversSwitch({ t, name, on, off, onChange }: { t: Dict; name: string; on: boolean; off?: string; onChange: (on: boolean) => void }) {
  const hint = off ?? t.targetCoversHint;
  return (
    <MiniSwitch label={t.resCoversShort} title={`${t.targetCovers}. ${hint}`} ariaLabel={`${name}: ${t.targetCovers}. ${hint}`} checked={on} disabled={off !== undefined} onChange={onChange} />
  );
}

/** Переключатель «Свободный экспорт»; недоступен — подсказка объясняет почему (title и скрытый текст для скринридера). */
function ExportFreeSwitch({ t, id, checked, enabled, hint, onChange }: { t: Dict; id: string; checked: boolean; enabled: boolean; hint: string; onChange: (on: boolean) => void }) {
  return (
    <span class="switch-with-mark"><label class={enabled ? "switch" : "switch switch-off"}>
      <input type="checkbox" role="switch" checked={checked} disabled={!enabled} aria-describedby={id} onChange={(e) => onChange((e.currentTarget as HTMLInputElement).checked)} />
      <span class="switch-track" aria-hidden="true" />
      <span>{t.statsExportFree}</span>
      <span id={id} class="sr-only">{hint}</span>
    </label><InfoTip text={hint} label={t.statsExportFree} /></span>
  );
}

/**
 * Вкладка «Ресурсы»: по ресурсу — полоса баланса, нужно / производим / уже есть / импорт / излишек / режим.
 * Колонки есть всегда (пустое — «—», 2.2c, итерация 3), ширины фиксированы (colgroup, table-layout: fixed): статистика
 * и режимы не меняют ни колонки, ни длину полосы.
 */
export function ResourcesTab({ t, rows, mode, stats, settingsHref }: { t: Dict; rows: ResourceRow[]; mode?: ModeActions; stats: StatsLineView | null; settingsHref: string }) {
  const uid = useId();
  const cols = 8;
  const groupTitle: Record<ResourceRow["group"], string> = { chain: t.resGroupChain, water: t.resGroupWater, outside: t.resGroupOutside };
  // Единица — в шапке группы, если она у группы одна; иначе — у каждого числа.
  const groupUnit = (g: ResourceRow["group"]) => {
    const units = new Set(rows.filter((r) => r.group === g).map((r) => r.unit));
    return units.size === 1 ? [...units][0]! : "";
  };
  const exportOn = stats !== null && stats.autofill;
  const exportHint = exportOn ? t.statsExportFreeHint : stats === null ? t.statsExportFreeNeedFile : t.statsExportFreeNeedAutofill;
  const toSettings = <a class="btn btn-sm stats-settings" href={settingsHref}>{t.statsToSettings}</a>;
  let prev: ResourceRow["group"] | null = null;
  return (
    <div class="resources">
      {stats ? (
        <div class="stats-bar">
          <span class="muted stats-text" title={stats.text}>{stats.text}</span>
          {stats.short && <InfoTip text={stats.short} label={t.statsShortLabel} />}
          <span class="switch-with-mark"><label class="switch">
            <input type="checkbox" role="switch" checked={stats.autofill} aria-describedby={`${uid}-af`} onChange={(e) => stats.onAutofill((e.currentTarget as HTMLInputElement).checked)} />
            <span class="switch-track" aria-hidden="true" />
            <span>{t.statsAutofill}</span>
            <span id={`${uid}-af`} class="sr-only">{t.statsAutofillHint}</span>
          </label><InfoTip text={t.statsAutofillHint} label={t.statsAutofill} /></span>
          <ExportFreeSwitch t={t} id={`${uid}-ef`} checked={stats.exportFree} enabled={exportOn} hint={exportHint} onChange={stats.onExportFree} />
          {toSettings}
        </div>
      ) : (
        <div class="stats-bar">
          <span class="muted">{t.resNoStats}</span>
          <ExportFreeSwitch t={t} id={`${uid}-ef`} checked={false} enabled={false} hint={exportHint} onChange={() => {}} />
          {toSettings}
        </div>
      )}
      <BalanceLegend t={t} />
      <TableWrap>
        <table class="dt res-table">
          <caption class="sr-only">{t.resCaption}</caption>
          <colgroup>
            <col class="col-name" />
            <col class="col-bal" />
            <col class="col-need" />
            <col class="col-produced" />
            <col class="col-existing" />
            <col class="col-import" />
            <col class="col-surplus" />
            <col class="col-mode" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" class="th-name">{t.colResource}</th>
              <Head label={t.resColBalance} hint={t.resColBalanceHint} num={false} />
              <Head label={t.resColNeed} hint={t.resColNeedHint} />
              <Head label={t.resColProduced} hint={t.resColProducedHint} />
              <Head label={t.resColExisting} hint={t.resColExistingHint} />
              <th scope="col" class="th-num">{t.resColImport}</th>
              <th scope="col" class="th-num">{t.resColSurplus}</th>
              <th scope="col" class="th-mode">{t.resColMode}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const head = r.group !== prev;
              prev = r.group;
              const gu = groupUnit(r.group);
              // Единица у числа — только если в группе их несколько.
              const u = gu === "" ? r.unit : "";
              return (
                <Fragment key={r.resource}>
                  {head && (
                    <tr class="res-group">
                      <th scope="rowgroup" colSpan={cols}>
                        {r.group === "outside" ? <Tip text={t.resGroupOutsideHint}>{groupTitle[r.group]}</Tip> : groupTitle[r.group]}
                        {gu && <span class="unit"> · {gu}</span>}
                        {r.group === "outside" && mode?.onResetOutside && (
                          <button type="button" class="btn btn-sm res-reset-outside" onClick={() => mode.onResetOutside!(rows.filter((x) => x.group === "outside").map((x) => x.resource))}>
                            {t.resResetOutside}
                          </button>
                        )}
                      </th>
                    </tr>
                  )}
                  <tr class={r.group === "outside" ? "res-outside" : undefined}>
                    <th scope="row" class="name">
                      <span class="named">
                        <Icon icon={r.icon} alt="" size={24} />
                        <span class="res-name" title={r.name}>{r.name}</span>
                        {r.goal && <Badge full={t.resTarget} muted />}
                      </span>
                    </th>
                    <td class="bal-cell"><BalanceBar t={t} r={r} unit={u} /></td>
                    <td class="num"><NumText text={withUnit(r.need, u)} /></td>
                    <td class="num">
                      {r.rawInput ? <Tip class="muted" text={t.resRawInputHint}>{t.resRawInput}</Tip> : r.producedFull ? (
                        <Tip text={withUnit(r.producedFull, u)}><NumText text={withUnit(r.produced, u)} /></Tip>
                      ) : <NumText text={withUnit(r.produced, u)} />}
                    </td>
                    <ExistingCellView t={t} r={r} mode={mode} unit={u} />
                    <td class="num">
                      <ResCell
                        main={<NumText text={withUnit(r.importText, u)} />}
                        {...(r.importReason ? { caption: r.importShort ?? r.importReason, tip: [r.importReason], label: `${withUnit(r.importText, u)}. ${r.importReason}` } : {})}
                      />
                    </td>
                    <td class="num"><NumText text={withUnit(r.surplus, u)} /></td>
                    <td class="res-mode">
                      {mode && r.goal && mode.onCovers && <CoversSwitch t={t} name={r.name} on={mode.covers?.has(r.resource) === true} off={mode.coversDlc?.get(r.resource)} onChange={(on) => mode.onCovers!(r.resource, on)} />}
                      {mode && !r.goal && <ModeButton t={t} actions={mode} resource={r.resource} name={r.name} icon={r.icon} unit={r.unit} labeled branchOff={r.branchOff} />}
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </TableWrap>
      {rows.some((r) => r.rawInput) && <p class="table-legend">{t.rawPowerNote}</p>}
    </div>
  );
}
