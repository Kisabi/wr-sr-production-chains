import type { ComponentChildren } from "preact";
import { useId, useRef } from "preact/hooks";
import { fill, type Dict } from "../../i18n";
import type { BuildingNameMode } from "../settings";
import type { Tab } from "../storage";
import type { BuildingRow, Cell, FlowRow, SkipInfo, ViewModel, WarningItem } from "../viewModel";
import { BuildingCardView, SkipCardView } from "./Cards";
import { HoverCard } from "./HoverCard";
import { RecycleBadge, SourceBadges } from "./Badges";
import { ProducerSelect } from "./ProducerSelect";
import { BoltIcon, DropIcon, FactoryIcon, GaugeDemandIcon, GaugeFullIcon, Icon, WarnIcon, WorkerIcon } from "./Icon";

export { RecycleBadge };

// --- Сводка ----------------------------------------------------------------

/**
 * Карточка сводки: значение крупно, единица мельче на той же строке, под ними подпись и вторая строка — всё по центру.
 * Вторая строка занимает место и у карточек без неё: значения стоят на одном уровне. Пояснение (hint) — в title и по фокусу/нажатию, не в тексте карточки.
 */
function Card({ icon, value, unit, label, note, hint }: { icon: () => preact.JSX.Element; value: string; unit?: string; label: string; note?: string; hint?: string }) {
  const I = icon;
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
      {hint ? <HoverCard class="card-main" label={`${label}: ${hint}`} content={() => <p>{hint}</p>}>{body}</HoverCard> : <span class="card-main">{body}</span>}
    </div>
  );
}

/** Порядок карточек: рабочие → электричество → очищенная вода → стоки → зданий. */
export function Summary({ t, vm }: { t: Dict; vm: ViewModel }) {
  const total = vm.total;
  const m3 = t.colPerDayM3;
  return (
    <section aria-label={t.summaryTitle}>
      <div class="summary">
        <Card icon={WorkerIcon} value={total.workers} label={t.summaryWorkers} note={total.professors?.title} />
        <Card icon={BoltIcon} value={total.totalMW.text} unit={t.summaryPowerUnit} note={`${total.totalMWh.text} ${t.summaryPowerMWhUnit}`} label={t.summaryPower} hint={t.summaryPowerHint} />
        <Card icon={DropIcon} value={vm.purified.total} unit={m3} label={t.summaryPurified} note={vm.purified.production} hint={vm.purified.hint} />
        <Card icon={DropIcon} value={total.sewage} unit={m3} label={t.summarySewage} note={fill(t.summarySewagePollution, { value: total.sewagePollution })} hint={t.summarySewageHint} />
        <Card icon={FactoryIcon} value={total.count} label={t.summaryBuildings} />
      </div>
    </section>
  );
}

// --- Вкладки ---------------------------------------------------------------

const TABS: Tab[] = ["scheme", "table"];

export function Tabs({ t, tab, onTab, children }: { t: Dict; tab: Tab; onTab: (t: Tab) => void; children: Record<Tab, ComponentChildren> }) {
  const uid = useId();
  const refs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const title: Record<Tab, string> = { scheme: t.tabScheme, table: t.tabTable };
  // Стрелки, Home, End: переход и активация (вкладок две, ручная активация не нужна).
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
          </button>
        ))}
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
const Num = ({ c, grp }: { c: string | Cell; grp?: boolean }) => {
  const cls = grp ? "num grp-end" : "num";
  return typeof c === "string" ? <td class={cls}>{c}</td> : <td class={cls} title={c.title}>{c.text}</td>;
};

/** Количество зданий: «×5» — знак умножения перед числом (для скринридера скрыт), чтобы читалось «×5 → выпуск …». «Итого» — сумма, без «×». */
const CountCell = ({ c }: { c: string }) => (
  <td class="num">
    <span class="mul" aria-hidden="true">×</span>
    {c}
  </td>
);

/**
 * Работники: число и, если есть люди с высшим образованием, мелкая вторая строка «+ 250» (у «Итого» — «в т. ч. 250»);
 * полная фраза — в title и для скринридера (колонка узкая, фраза в неё не помещается).
 */
function WorkersCell({ r }: { r: BuildingRow }) {
  const p = r.professors;
  if (!p) return <Num c={r.workers} />;
  return (
    <td class="num" title={p.title}>
      <span aria-hidden="true">{r.workers}<span class="num-sub">{p.text}</span></span>
      <span class="sr-only">{r.id === null ? `${r.workers}, ${p.title}` : p.title}</span>
    </td>
  );
}

/**
 * Заголовок колонки: иконка (если есть) или короткое сокращение; полная подпись — в title и для скринридера.
 * num — колонка с числами: ширина по содержимому.
 */
function Head({ label, hint, icon, svg, above, stack, grp, num = true }: { label: string; hint: string; icon?: string; svg?: () => preact.JSX.Element; above?: string; stack?: boolean; grp?: boolean; num?: boolean }) {
  const S = svg;
  const pic = icon ? <Icon icon={icon} alt="" size={20} /> : S ? <span class="th-svg"><S /></span> : null;
  // above: иконка над короткой подписью (электричество); stack: иконка (icon или svg) над подписью label (вода) — подпись
  // различает колонки, иконка называет группу; ширина колонки не меняется.
  const stacked = above !== undefined || stack === true;
  const cls = [num ? "th-num" : "", grp ? "grp-end" : ""].filter(Boolean).join(" ") || undefined;
  return (
    <th scope="col" title={hint} class={cls}>
      <span class={stacked ? "th-head th-stack" : "th-head"} aria-hidden="true">
        {above && <Icon icon={above} alt="" size={18} />}
        {stack ? <>{pic}{label}</> : (pic ?? label)}
      </span>
      <span class="sr-only">{hint}</span>
    </th>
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

function OutputCell({ t, r, resourceName, onExactRow }: { t: Dict; r: BuildingRow; resourceName: string; onExactRow: TableActions["onExactRow"] }) {
  const o = r.output;
  if (!o) return <td class="grp-end" />;
  const toggle = r.exactLoad !== undefined && r.resource !== undefined;
  return (
    <td class="output grp-end">
      {o.main.map((m, i) => (
        <span key={m.resource} class="out-main">
          <Icon icon={m.icon} alt={m.name} size={20} />
          {/* Переключатель — сразу за иконкой ресурса: текст «N из M» не сдвигает его при смене режима. */}
          {i === 0 && toggle && <ExactToggle t={t} r={r} resourceName={resourceName} onExactRow={onExactRow} />}
          <span class="num out-text" title={m.text}>{m.text}</span>
          {/* Загрузка — в той же строке, слот закреплён у всех строк с переключателем: режим не меняет размеры. */}
          {i === 0 && toggle && (
            <span class="out-load" title={o.load ? fill(t.outputLoad, { value: o.load }) : undefined}>
              {o.load}
              {o.load && <span class="sr-only">{fill(t.outputLoad, { value: o.load })}</span>}
            </span>
          )}
        </span>
      ))}
      {o.side.length > 0 && (
        <span class="out-side">
          <span class="sr-only">{t.outputSide}</span>
          {o.side.map((m) => (
            <span key={m.resource} class="named">
              <Icon icon={m.icon} alt={m.name} size={16} />
              <span class="num">{m.text}</span>
            </span>
          ))}
        </span>
      )}
    </td>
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
        <span class="sel-wrap">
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
            <SourceBadges t={t} dlc={r.dlc} horse={r.horse} />
            {auto && (
              <span class="badge badge-muted has-tip" title={auto.hint}>
                {auto.badge}
                <span class="sr-only">: {auto.hint}</span>
              </span>
            )}
          </span>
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

export function BuildingsTable({ t, vm, nameMode, onProducer, onResetProducer, onExactRow }: { t: Dict; vm: ViewModel; nameMode: BuildingNameMode } & TableActions) {
  const iconOnly = nameMode === "icon";
  if (vm.buildings.length === 0) return <p class="muted">{t.noBuildings}</p>;
  const ic = vm.icons;
  const cells = (r: BuildingRow) => (
    <>
      <WorkersCell r={r} />
      <Num c={r.water} />
      <Num c={r.techWater} />
      <Num c={r.sewage} grp />
      <Num c={r.processMW} />
      <Num c={r.totalMW} />
      <Num c={r.totalMWh} />
    </>
  );
  const resName = (r: BuildingRow) => r.output?.main.find((m) => m.resource === r.resource)?.name ?? r.resource ?? "";
  return (
    <div class="table-wrap">
      <table class={iconOnly ? "buildings compact" : "buildings"}>
        <caption class="sr-only">{t.buildingsTitle}</caption>
        {/* table-layout: fixed — ширины заданы явно (app.css), переключение режима их не меняет. */}
        <colgroup>
          <col class="col-name" />
          <col class="col-count" />
          <col class="col-output" />
          {Array.from({ length: 7 }, (_, i) => <col key={i} class="col-num" />)}
        </colgroup>
        <thead>
          <tr>
            <th scope="col" class={iconOnly ? "th-name th-name-icon" : "th-name"}>{t.colBuilding}</th>
            <Head label={t.colCountShort} hint={t.colCountHint} />
            <th scope="col" class="th-output grp-end" title={t.colOutput}>
              <span aria-hidden="true">{t.colOutputShort}</span>
              <span class="sr-only">{t.colOutput}</span>
            </th>
            <Head label={t.colWorkers} hint={t.colWorkersHint} icon={ic.workers} svg={WorkerIcon} />
            {/* Вода — тот же формат, что у электричества: иконка сверху, короткая подпись под ней. */}
            <Head label={t.colDrinkingShort} hint={t.colDrinkingHint} icon={ic.drinking} svg={DropIcon} stack />
            <Head label={t.colTechnicalShort} hint={t.colTechnicalHint} icon={ic.technical} svg={DropIcon} stack />
            <Head label={t.colSewageShort} hint={t.colSewageHint} icon={ic.sewage} svg={DropIcon} stack grp />
            {/* Три колонки электричества: иконка электричества из игры над короткой подписью единицы. */}
            <Head label={t.colProcessMWShort} hint={t.colProcessMWHint} above={ic.power} />
            <Head label={t.colTotalMWShort} hint={t.colTotalMWHint} above={ic.power} />
            <Head label={t.colTotalMWhShort} hint={t.colTotalMWhHint} above={ic.power} />
          </tr>
        </thead>
        <tbody>
          {vm.buildings.map((r, i) => (
            // Тонкий разделитель — при смене уровня и перед водоочистными зданиями (они после всех уровней).
            <tr key={r.id} class={i > 0 && (vm.buildings[i - 1]!.level !== r.level || vm.buildings[i - 1]!.treatment !== r.treatment) ? "lvl-start" : undefined}>
              <th scope="row" class={iconOnly ? "name name-icon" : "name"}>
                <BuildingName t={t} r={r} resourceName={resName(r)} iconOnly={iconOnly} onProducer={onProducer} onResetProducer={onResetProducer} />
                {r.deposits && (
                  <small class="dep-breakdown" title={`${t.cardDeposits}: ${r.deposits}`}>
                    <span class="sr-only">{t.cardDeposits}: </span>
                    {r.deposits}
                  </small>
                )}
              </th>
              <CountCell c={r.count} />
              <OutputCell t={t} r={r} resourceName={resName(r)} onExactRow={onExactRow} />
              {cells(r)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" class={iconOnly ? "name name-icon" : "name"}>{vm.total.name}</th>
            <Num c={vm.total.count} />
            <td class="grp-end" />
            {cells(vm.total)}
          </tr>
        </tfoot>
      </table>
      {vm.total.rawPowerExcluded && <p class="table-legend">{t.rawPowerLegend}</p>}
    </div>
  );
}

/**
 * Переключатели над таблицей: «Исключить сырьё», «Без излишков», «Исключить потребление ресурсов очистки».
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
    <label class="switch" title={hint}>
      <input type="checkbox" role="switch" checked={checked} aria-describedby={`${uid}-${id}`} onChange={(e) => on((e.currentTarget as HTMLInputElement).checked)} />
      <span class="switch-track" aria-hidden="true" />
      <span>{label}</span>
      <span id={`${uid}-${id}`} class="sr-only">{hint}</span>
    </label>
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

/** «Сырьё на входе»: под таблицей, как самый нижний уровень (вода — последней строкой), когда сырьё исключено. */
export function RawInputs({ t, vm }: { t: Dict; vm: ViewModel }) {
  return (
    <div class="raw-inputs">
      <FlowBox t={t} title={t.rawInputsTitle} rows={vm.rawInputs} />
      {vm.rawInputs.length > 0 && <p class="table-legend">{t.rawPowerNote}</p>}
    </div>
  );
}

// --- Импорт, излишки, предупреждения ---------------------------------------

function FlowBox({ t, title, rows }: { t: Dict; title: string; rows: FlowRow[] }) {
  return (
    <section class="box">
      <h2>{title}</h2>
      {rows.length === 0 ? (
        <p class="muted">{t.none}</p>
      ) : (
        <ul class="flow-list">
          {rows.map((r) => (
            <li key={r.resource}>
              <span class="named"><Icon icon={r.icon} alt={r.name} />{r.name}</span>
              <span class="num">{r.perDay} {r.unit}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Warnings({ t, items }: { t: Dict; items: WarningItem[] }) {
  return (
    <section class="box warnings">
      <h2 class="named"><span class="h-icon"><WarnIcon /></span>{t.warningsTitle}</h2>
      <ul class="warn-list">
        {items.map((w, i) => (
          <li key={i}><Icon icon={w.icon} alt={w.name} /><span>{w.text}</span></li>
        ))}
      </ul>
    </section>
  );
}

function WaterBox({ t, items }: { t: Dict; items: ViewModel["water"]["items"] }) {
  return (
    <section class="box">
      <h2 class="named"><span class="h-icon"><DropIcon /></span>{t.waterTitle}</h2>
      <ul class="water-list">
        {items.map((w, i) => (
          <li key={i}><Icon icon={w.icon} alt={w.name} /><span>{w.text}</span></li>
        ))}
      </ul>
    </section>
  );
}

export function Extras({ t, vm }: { t: Dict; vm: ViewModel }) {
  return (
    <div class="extras">
      {vm.warningItems.length > 0 && <Warnings t={t} items={vm.warningItems} />}
      {vm.water.items.length > 0 && <WaterBox t={t} items={vm.water.items} />}
      <FlowBox t={t} title={t.importsTitle} rows={vm.imports} />
      <FlowBox t={t} title={t.surplusTitle} rows={vm.surplus} />
    </div>
  );
}
