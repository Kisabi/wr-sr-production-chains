import { AmountSteps } from "./AmountSteps";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { fill, type Dict, type Lang } from "../../i18n";
import type { TargetMode, VehicleCostView } from "../storage";
import { MAX_TARGETS, MAX_VEHICLE_TARGETS, MIN_TARGETS, targetRaw, type TargetInput } from "../targets";
import type { DlcId, VehicleTargetMode } from "../../core";
import { MAX_FACTORY_MODELS, MAX_FACTORY_QUEUE } from "../../core";
import type { FactorySlotView, FactoryView, VehicleRowView } from "../vehicleRows";
import { MODS_ANCHOR } from "./Mods";
import type { VehicleCard } from "../vehicleCard";
import { pickAction, type PickerItem, type PickerSort, type SortDir } from "../vehiclePicker";
import { CycleTip } from "./CycleTip";
import { HoverCard, InfoTip, useHoverCard } from "./HoverCard";
import { VehicleCardView } from "./VehicleCard";
import { VehiclePicker } from "./VehiclePicker";
import { SettingSwitch } from "./SettingSwitch";
import { ModelIcon } from "./ModelIcon";
import type { TargetProducerView } from "../viewModel";
import { ChevronIcon, CollapseLeftIcon, FolderIcon, Icon, PinIcon, SlidersIcon } from "./Icon";
import { chainSlotModel, slotTitleText, type ChainSlot } from "../chainsView";
import { ChainBar, type ChainBarProps } from "./Chains";
import type { ResourceGroupView } from "./ResourcePicker";
import { ResourcePopover } from "./ResourcePopover";
import { RecycleBadge, SourceBadges } from "./Badges";
import { ProducerSelect } from "./ProducerSelect";
import { DepositsBlock, type DepositsBlockProps } from "./Deposits";

/** Общие поля панели (цели — отдельным списком). */
export interface Inputs {
  year: string;
  quality: string;
}

/** Какие поля сейчас некорректны (подсвечиваются, расчёт держит прошлый результат). */
export type Invalid = Partial<Record<"year" | "quality", boolean>>;

/** Строка цели, готовая к показу. */
export interface TargetRowView {
  /** Стабильный ключ строки (не сохраняется). */
  key: number;
  input: TargetInput;
  name: string;
  icon?: string;
  /** Серая строка под целью: «= 43,20 т/день» или «≈ 2,30 здания». */
  hint: string;
  invalid: boolean;
  /** Подпись режима «в день»: «т/день» или «м³/день» по единице ресурса. */
  unitPerDay: string;
  /** Короткая единица для узкой строки: «т» / «м³». */
  unitShort: string;
  /** Цель «N зданий»: здание, по которому посчитано N, и выбор (S-30). */
  producer?: TargetProducerView;
  /** Здание выбрано для этой цепочки (переопределение) — есть «×». */
  overridden?: boolean;
  /** «всего 3 здания»: внутренний спрос добавил здания этого ресурса сверх N (S-14). */
  total?: string;
  /** «цепочке нужно больше цели: X»: у цели с «покрывает нужды цепочки», когда внутренний спрос больше цели. */
  needMore?: string;
  /** Цель ввозится, потому что её DLC выключен: флажок «Покрывает нужды» неактивен, текст — подсказка (S-111). */
  coversDlc?: string;
}

interface Props {
  t: Dict;
  inputs: Inputs;
  invalid: Invalid;
  rows: TargetRowView[];
  groups: ResourceGroupView[];
  /** Подпись целей в свёрнутой панели: «Сталь 43,20 т/день · Электродетали 1 здание». */
  targetsShort: string;
  status?: string;
  onInputs: (patch: Partial<Inputs>) => void;
  onTargetValue: (key: number, value: string) => void;
  onTargetMode: (key: number, mode: TargetMode) => void;
  /** «Покрывает нужды цепочки»; нет — флажка в карточке цели нет. */
  onTargetCovers?: (key: number, on: boolean) => void;
  onTargetResource: (key: number, resource: string) => void;
  onRemoveTarget: (key: number) => void;
  /** Ключ новой строки; null — не добавлена. */
  onAddTarget: (resource: string) => number | null;
  /** Выбор здания для ресурса цели — то же переопределение, что в таблице. */
  onProducer: (resource: string, id: string) => void;
  onResetProducer: (resource: string) => void;
  /**
   * Вкладка «Схема» (M6.3): кнопки в заголовке панели. overlay — панель открыта поверх схемы из полосы
   * (кнопки «Закрепить» и «Свернуть»); иначе закреплена рядом (кнопка «Свернуть»). Нет — кнопок нет («Таблица»).
   */
  dock?: { overlay: boolean; onPin: () => void; onCollapse: () => void };
  /** id панели (для aria-controls полосы). */
  id?: string;
  /** Кнопка «Свернуть»: фокус при открытии поверх схемы. */
  collapseRef?: { current: HTMLButtonElement | null };
  /** Блок «Залежи по шахтам» под полем «Богатство залежей»; нет — блока нет (данные не загружены). */
  deposits?: Omit<DepositsBlockProps, "t">;
  /** Строка текущей цепочки под заголовком (v2, этап 2); нет — строки нет. */
  chain?: Omit<ChainBarProps, "t">;
  /** Цели-техника (этап «Техника», шаг 4, этап 3); нет — блока и кнопки «+ Техника» нет. */
  vehicles?: VehicleTargetsProps;
}

/** Цели-техника в панели: строки, выбор модели и действия (key — стабильный ключ строки). */
export interface VehicleTargetsProps {
  rows: VehicleRowView[];
  /**
   * Окно выбора модели: пункты (null — каталог ещё не загружен), текст вместо списка («Загрузка…» или ошибка), язык,
   * карточка модели по id (null — модели нет).
   */
  picker: { items: PickerItem[] | null; empty: string; lang: Lang; card: (id: string) => VehicleCard | null; catName?: (id: string) => string; costView?: VehicleCostView; onCostView?: (v: VehicleCostView) => void; sort?: { field: PickerSort; dir: SortDir }; onSort?: (s: { field: PickerSort; dir: SortDir }) => void; dlcs?: readonly DlcId[] };
  /** Открыто окно выбора модели: каталог нужен — начать загрузку vehicles.json, если её ещё не было. */
  onRequest: () => void;
  onAmount: (key: number, value: string) => void;
  onPeriod: (key: number, period: VehicleTargetMode) => void;
  onModel: (key: number, model: string) => void;
  /** Завод (режим «зданий»): добавить модель в ряд, заменить в слоте, убрать из ряда; доля из поля «%» (false — ввод недопустим). */
  onFactoryAdd: (key: number, model: string) => void;
  onFactoryReplace: (key: number, index: number, model: string) => void;
  onFactoryRemove: (key: number, index: number) => void;
  onFactoryMode: (key: number, queued: boolean) => void;
  onFactoryMove: (key: number, index: number, delta: number) => void;
  onFactoryShare: (key: number, index: number, text: string) => boolean;
  onRemove: (key: number) => void;
  /** Новая строка «1 шт в месяц»; модель уже есть — строки сливаются. Ключ строки для фокуса; null — не добавлена. */
  onAdd: (model: string) => number | null;
}

/**
 * Узкая полоса вместо панели на вкладке «Схема» (M6.3): кнопка «Параметры» и иконки целей (каждая тоже открывает панель).
 * Схема не меняет ширину при открытии: панель встаёт поверх неё.
 */
export function PanelRail({ t, rows, labels, open, controls, onOpen, openRef, chains, vehicles = [] }: {
  t: Dict;
  rows: TargetRowView[];
  /** Цели-техника: иконки после иконок ресурсов; label — «F 125p 30 в месяц». */
  vehicles?: { key: number; icon?: string; label: string }[];
  /** Подписи целей по порядку rows: «Сталь 43,20 т/день». */
  labels: string[];
  open: boolean;
  /** id панели (aria-controls). */
  controls: string;
  onOpen: () => void;
  openRef?: { current: HTMLButtonElement | null };
  /** «Цепочки» — то же действие, что кнопка в строке текущей цепочки; точка — «изменено». */
  chains?: { slot: ChainSlot; onOpen: () => void; openRef?: { current: HTMLButtonElement | null } };
}) {
  const chainSlot = chains ? chainSlotModel(chains.slot) : undefined;
  const chainsLabel = chainSlot ? `${t.chainsOpen}: ${slotTitleText(chainSlot, t.chainUntitled)}` : "";
  return (
    <nav class="panel-rail" aria-label={t.panelTitle}>
      <button ref={openRef} type="button" class="rail-btn rail-open" aria-expanded={open} aria-controls={controls} title={t.panelOpen} onClick={onOpen}>
        <SlidersIcon />
        <span class="sr-only">{t.panelOpen}</span>
      </button>
      {chains && (
        <button ref={chains.openRef} type="button" class="rail-btn rail-chains" aria-haspopup="dialog" title={chainsLabel} aria-label={chainsLabel} onClick={chains.onOpen}>
          {chains.slot.targets?.[0]?.icon ? <Icon icon={chains.slot.targets[0].icon} alt="" size={28} /> : <FolderIcon />}
          {chainSlot?.modified && <span class="chain-dot rail-dot" aria-hidden="true" />}
        </button>
      )}
      <ul class="rail-targets">
        {rows.map((row, i) => (
          <li key={row.key}>
            <button type="button" class="rail-btn rail-target" title={labels[i] ?? row.name} aria-label={`${t.panelOpen}: ${labels[i] ?? row.name}`} onClick={onOpen}>
              <Icon icon={row.icon} alt="" size={28} />
            </button>
          </li>
        ))}
        {vehicles.map((v) => (
          <li key={`v${v.key}`}>
            <button type="button" class="rail-btn rail-target" title={v.label} aria-label={`${t.panelOpen}: ${v.label}`} onClick={onOpen}>
              <Icon icon={v.icon} alt="" size={28} />
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const MODES: TargetMode[] = ["buildings", "perDay"];

/**
 * Строка цели: иконка ресурса (кнопка, открывает выбор ресурса поповером), поле, переключатель «зданий | т/день»,
 * кнопка удаления; под ней — серая подсказка. Поповер — слой в <body> (ResourcePopover), закрывается выбором, Esc и щелчком мимо; фокус возвращается на кнопку.
 */
function TargetRow(p: {
  t: Dict;
  row: TargetRowView;
  groups: ResourceGroupView[];
  canRemove: boolean;
  focusOnMount: boolean;
  onValue: (v: string) => void;
  onMode: (m: TargetMode) => void;
  onCovers?: (on: boolean) => void;
  onResource: (id: string) => void;
  onRemove: () => void;
  onProducer: (id: string) => void;
  onResetProducer: () => void;
}) {
  const { t, row } = p;
  const id = useId();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const quantity = useRef<HTMLInputElement>(null);
  const byBuildings = row.input.targetMode === "buildings";
  const modeLabel = { buildings: t.modeBuildings, perDay: row.unitPerDay };
  // Узкая строка (панель 300 px): «зд. / т» — поле количества не урезается (container query в app.css).
  const modeShort = { buildings: t.modeBuildingsShort, perDay: row.unitShort };

  useEffect(() => {
    if (p.focusOnMount) quantity.current?.focus();
  }, []);
  /** Закрыть поповер (он рисуется в <body>, слушатели — в нём); focusAnchor — вернуть фокус на кнопку-иконку. */
  const close = (focusAnchor: boolean) => {
    setOpen(false);
    if (focusAnchor) btn.current?.focus();
  };

  return (
    <li class="target-item">
      <div class="target-row" role="group" aria-label={row.name}>
        <button
          ref={btn}
          type="button"
          class="target-res"
          aria-label={fill(t.targetResource, { name: row.name })}
          title={fill(t.targetResource, { name: row.name })}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? `${id}-pop` : undefined}
          onClick={() => setOpen((o) => !o)}
        >
          <Icon icon={row.icon} alt="" size={28} />
          <span class="sel-chevron" aria-hidden="true"><ChevronIcon /></span>
        </button>
        <div class="resource-amount">
          <input
            id={id}
            ref={quantity}
            type="number"
            min={byBuildings ? "1" : "0"}
            step={byBuildings ? "1" : "any"}
            inputMode={byBuildings ? "numeric" : "decimal"}
            aria-label={`${row.name}: ${byBuildings ? t.inputBuildings : t.inputPerDay}`}
            value={targetRaw(row.input)}
            aria-invalid={row.invalid ? "true" : "false"}
            aria-describedby={`${id}-hint`}
            onInput={(e) => p.onValue((e.currentTarget as HTMLInputElement).value)}
          />
          <AmountSteps label={row.name} value={targetRaw(row.input)} integer={byBuildings} onChange={p.onValue} />
        </div>
        <div class="seg" role="radiogroup" aria-label={`${row.name}: ${t.targetMode}`}>
          {MODES.map((m) => (
            <label key={m} class="seg-item">
              <input type="radio" name={`${id}-mode`} value={m} checked={row.input.targetMode === m} aria-label={modeLabel[m]} onChange={() => p.onMode(m)} />
              <span title={modeLabel[m]} aria-hidden="true">
                <span class="lbl-full">{modeLabel[m]}</span>
                <span class="lbl-short">{modeShort[m]}</span>
              </span>
            </label>
          ))}
        </div>
        <button type="button" class="target-remove" aria-label={fill(t.targetRemove, { name: row.name })} title={fill(t.targetRemove, { name: row.name })}
          disabled={!p.canRemove} onClick={p.onRemove}>
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <small id={`${id}-hint`} class="target-hint">{row.hint}</small>
      {p.onCovers && (
        <SettingSwitch compact label={t.targetCovers} hint={row.coversDlc ?? t.targetCoversHint} checked={row.input.coversChain === true} disabled={row.coversDlc !== undefined} onChange={p.onCovers} />
      )}
      {row.needMore && <small class="target-hint target-covers-more">{row.needMore}</small>}
      {row.producer && (
        <div class="target-producer">
          <span class="muted tp-label">{t.targetBuiltBy}</span>
          <div class="tp-row">
            {row.producer.producers ? (
              <ProducerSelect t={t} r={row.producer} resourceName={row.name} iconSize={24} onPick={p.onProducer} />
            ) : (
              <span class="tp-static" title={row.producer.title}>
                <Icon icon={row.producer.icon} alt="" size={24} />
                <span class="tp-name">{row.producer.name}</span>
                {row.producer.recycling && <RecycleBadge t={t} />}
                <SourceBadges t={t} dlc={row.producer.dlc} horse={row.producer.horse} />
              </span>
            )}
            {row.overridden && (
              <button type="button" class="reset-btn" title={t.producerReset} aria-label={t.producerReset} onClick={p.onResetProducer}>
                <span aria-hidden="true">×</span>
              </button>
            )}
          </div>
          {row.total && (
            <span class="tp-total has-tip" title={t.targetTotalHint}>
              {row.total}
              <span class="sr-only">: {t.targetTotalHint}</span>
            </span>
          )}
        </div>
      )}
      {open && (
        <ResourcePopover
          t={t}
          id={`${id}-pop`}
          anchor={btn}
          groups={p.groups}
          value={row.input.resource}
          onPick={(r) => {
            p.onResource(r);
            close(true);
          }}
          onClose={close}
        />
      )}
    </li>
  );
}

const PERIODS: VehicleTargetMode[] = ["buildings", "month", "year"];

/**
 * Строка цели-техники: название модели с меткой DLC; иконка (кнопка — выбор модели для замены), поле количества (дробное, > 0),
 * «в мес. / в год», удаление; под ней — «≈ N шт/сут · <линия>: K линий, загрузка X %» или «Расход не известен: <причина>».
 */
export function VehicleTargetRow(p: {
  t: Dict;
  row: VehicleRowView;
  /** Карточка модели при наведении на иконку; null — каталога нет (карточки нет). */
  card: VehicleCard | null;
  canRemove: boolean;
  focusOnMount: boolean;
  /** Иконка нажата: окно выбора для замены модели; el — кнопка (на неё вернётся фокус). */
  onOpenPicker: (el: HTMLElement | null) => void;
  onAmount: (v: string) => void;
  onPeriod: (v: VehicleTargetMode) => void;
  onRemove: () => void;
  /** Завод: слот index (число) — заменить модель, "add" — добавить; el — кнопка, на которую вернётся фокус. */
  onOpenSlot: (slot: number | "add", el: HTMLElement | null) => void;
  onRemoveSlot: (index: number) => void;
  onMode: (queued: boolean) => void;
  onMove: (index: number, delta: number) => void;
  onShare: (index: number, text: string) => boolean;
  onProducer: (resource: string, id: string) => void;
  onResetProducer: (resource: string) => void;
}) {
  const { t, row } = p;
  const id = useId();
  const ref = useRef<HTMLLIElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  // Карточка модели — по наведению мышью на иконку (как у здания); фокус и нажатие открывают окно выбора, а не карточку.
  const card = p.card;
  const hover = useHoverCard(() => (card ? <VehicleCardView t={t} c={card} /> : null), false);
  useEffect(() => {
    if (p.focusOnMount) ref.current?.querySelector<HTMLInputElement>("input[type=number]")?.focus();
  }, []);
  const label = { buildings: t.modeBuildings, month: t.vehPeriodMonth, year: t.vehPeriodYear };
  const short = { buildings: t.modeBuildingsShort, month: t.vehPeriodMonthShort, year: t.vehPeriodYearShort };
  const byBuildings = row.input.period === "buildings";
  const fac = row.factory;
  /** Несколько моделей в ряду: в периоды не перейти (период работает с одной моделью). */
  const locked = fac !== undefined && (fac.slots.length > 1 || (row.input.queue?.[0]?.count ?? 1) > 1);
  const lockReason = row.input.queue ? t.vehPlanLock : t.vehModeLocked;
  return (
    <li ref={ref} class={row.notComputed ? "target-item veh-item veh-off" : "target-item veh-item"}>
      <span class="veh-name" title={row.input.model}>
        <span>{fac && fac.slots.length > 1 ? t.vehFactory : row.name}</span>
        {!(fac && fac.slots.length > 1) && <SourceBadges t={t} dlc={row.dlc} compact />}
      </span>
      <div class="target-row" role="group" aria-label={row.name}>
        {fac ? (
          // Завод: слева значок здания линии (модели — в ряду ниже, у каждой свой слот).
          <span class="target-res veh-line-icon" title={fac.producer?.title ?? t.vehFactory}>
            <Icon icon={fac.producer?.icon} alt="" size={28} />
          </span>
        ) : (
          <span class="veh-icon-wrap" ref={hover.trigger.ref as { current: HTMLSpanElement | null }}
            onPointerEnter={card ? hover.trigger.onPointerEnter : undefined} onPointerLeave={hover.trigger.onPointerLeave}>
            <button ref={btn} type="button" class="target-res" aria-label={fill(t.vehTargetModel, { name: row.name })} aria-haspopup="dialog"
              onClick={() => {
                hover.hide();
                p.onOpenPicker(btn.current);
              }}>
              <Icon icon={row.icon} alt="" size={28} />
              <span class="sel-chevron" aria-hidden="true"><ChevronIcon /></span>
            </button>
          </span>
        )}
        {fac ? null : hover.card}
        <div class="resource-amount">
          <input
            type="number"
            min={byBuildings ? "1" : "0"}
            step={byBuildings ? "1" : "any"}
            inputMode={byBuildings ? "numeric" : "decimal"}
            aria-label={byBuildings ? `${row.name}: ${t.inputBuildings}` : fill(t.vehAmountLabel, { name: row.name })}
            value={row.input.amount}
            aria-invalid={row.invalid ? "true" : "false"}
            aria-describedby={`${id}-hint`}
            onInput={(e) => p.onAmount((e.currentTarget as HTMLInputElement).value)}
          />
          <AmountSteps label={row.name} value={row.input.amount} integer={byBuildings} onChange={p.onAmount} />
        </div>
        <div class="seg" role="radiogroup" aria-label={fill(t.vehPeriodLabel, { name: row.name })}>
          {PERIODS.map((m) => (
            <label key={m} class="seg-item">
              <input type="radio" name={`${id}-period`} value={m} checked={row.input.period === m} aria-label={locked && m !== "buildings" ? `${label[m]}. ${lockReason}` : label[m]} disabled={locked && m !== "buildings"} onChange={() => p.onPeriod(m)} />
              <span title={locked && m !== "buildings" ? lockReason : label[m]} aria-hidden="true">
                <span class="lbl-full">{label[m]}</span>
                <span class="lbl-short">{short[m]}</span>
              </span>
            </label>
          ))}
        </div>
        <button type="button" class="target-remove" aria-label={fill(t.targetRemove, { name: row.name })} title={fill(t.targetRemove, { name: row.name })}
          disabled={!p.canRemove} onClick={p.onRemove}>
          <span aria-hidden="true">×</span>
        </button>
      </div>
      {row.notes?.map((n) => <small key={n} class="target-hint veh-unknown" role="status">{n}</small>)}
      {fac && <FactoryBlock t={t} row={row} fac={fac} onMode={p.onMode} onMove={p.onMove} onOpenSlot={p.onOpenSlot} onRemoveSlot={p.onRemoveSlot} onShare={p.onShare} onProducer={p.onProducer} onResetProducer={p.onResetProducer} />}
      {row.notComputed ? (
        <small id={`${id}-hint`} class="target-hint veh-unknown">
          {row.notComputed}
          {row.pendingMod && <> <a class="help-link" href={`#${MODS_ANCHOR}`}>{t.navSettings} → {t.modsTitle}</a></>}
        </small>
      ) : fac?.cycle ? (
        <small id={`${id}-hint`} class="target-hint">
          <HoverCard class="tip" label={row.hint} content={() => <CycleTip t={t} cycle={fac.cycle!} />}>{row.hint}</HoverCard>
        </small>
      ) : row.hintShared ? (
        <small id={`${id}-hint`} class="target-hint has-tip" title={row.hintShared}>
          {row.hint}
          <span class="sr-only"> ({row.hintShared})</span>
        </small>
      ) : (
        <small id={`${id}-hint`} class="target-hint">{row.hint}</small>
      )}
    </li>
  );
}

/** Перенос партии за иконку, без перехвата ввода количества и обычного нажатия. */
function useBatchOrder(move: (index: number, delta: number) => void) {
  const active = useRef<{
    id: number; x: number; y: number; from: number; to: number;
    slots: HTMLElement[]; moving: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  const commit = (slots: HTMLElement[], from: number, to: number) => {
    if (!slots[to] || from === to) return;
    move(from, to - from);
    requestAnimationFrame(() => slots[to]?.querySelector<HTMLButtonElement>(".fslot-btn")?.focus());
  };
  const finish = (apply: boolean) => {
    const drag = active.current;
    active.current = null;
    if (!drag?.moving) return;
    const slot = drag.slots[drag.from]!;
    slot.style.removeProperty("transform");
    slot.classList.remove("moving");
    drag.slots[drag.to]?.classList.remove("drop-target");
    suppressClick.current = true;
    if (apply) commit(drag.slots, drag.from, drag.to);
  };
  const entries = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>(".fslot"));
  const handlers: preact.JSX.IntrinsicElements["div"] = {
    onDragStart: e => e.preventDefault(),
    onPointerDown(e) {
      if (!e.isPrimary || e.button !== 0) return;
      suppressClick.current = false;
      const button = (e.target as Element).closest<HTMLButtonElement>(".fslot-btn");
      if (!button) return;
      const slots = entries(e.currentTarget);
      const from = slots.indexOf(button.parentElement!);
      if (from < 0) return;
      button.setPointerCapture(e.pointerId);
      active.current = { id: e.pointerId, x: e.clientX, y: e.clientY, slots, from, to: from, moving: false };
    },
    onPointerMove(e) {
      const drag = active.current;
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moving && Math.hypot(dx, dy) < 6) return;
      drag.moving = true;
      const slot = drag.slots[drag.from]!;
      slot.classList.add("moving");
      slot.style.transform = `translate(${dx}px, ${dy}px)`;
      drag.slots[drag.to]?.classList.remove("drop-target");
      drag.to = drag.slots.findIndex((s, i) => {
        if (i === drag.from) return false;
        const r = s.getBoundingClientRect();
        return e.clientX >= r.left - 3 && e.clientX <= r.right + 3 && e.clientY >= r.top - 3 && e.clientY <= r.bottom + 3;
      });
      drag.slots[drag.to]?.classList.add("drop-target");
    },
    onPointerUp(e) { if (active.current?.id === e.pointerId) finish(true); },
    onLostPointerCapture(e) { if (active.current?.id === e.pointerId) finish(false); },
    onPointerCancel(e) { if (active.current?.id === e.pointerId) finish(false); },
    onClickCapture(e) {
      if (suppressClick.current && e.detail !== 0) {
        e.stopPropagation();
        e.preventDefault();
      }
      suppressClick.current = false;
    },
    onKeyDown(e) {
      if (e.key === "Escape" && active.current) {
        e.stopPropagation();
        finish(false);
        return;
      }
      if (!e.ctrlKey || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
      const button = e.target as HTMLElement;
      if (!button.matches(".fslot-btn")) return;
      e.preventDefault();
      const slots = entries(e.currentTarget);
      const i = slots.indexOf(button.parentElement!);
      commit(slots, i, i + (e.key === "ArrowLeft" ? -1 : 1));
    },
  };
  return handlers;
}

function FactoryBlock(p: {
  t: Dict;
  row: VehicleRowView;
  fac: FactoryView;
  onOpenSlot: (slot: number | "add", el: HTMLElement | null) => void;
  onRemoveSlot: (index: number) => void;
  onMode: (queued: boolean) => void;
  onMove: (index: number, delta: number) => void;
  onShare: (index: number, text: string) => boolean;
  onProducer: (resource: string, id: string) => void;
  onResetProducer: (resource: string) => void;
}) {
  const { t, fac, row } = p;
  const id = useId();
  /** Введённый текст долей, пока поле в фокусе (нормированное значение его не перебивает): ok — ввод допустим. */
  const [drafts, setDrafts] = useState<Record<number, { text: string; ok: boolean }>>({});
  const several = fac.slots.length > 1;
  const reorder = useBatchOrder(p.onMove);
  const queue = row.input.queue;
  const locked = several || (queue?.[0]?.count ?? 1) > 1;
  const badShare = Object.values(drafts).some((d) => !d.ok);
  const lineName = fac.producer?.name ?? "";
  return (
    <div class="factory">
      {fac.producer && fac.lineResource && (
        <div class="target-producer">
          <span class="muted tp-label">{t.targetBuiltBy}</span>
          <div class="tp-row">
            {fac.producer.producers ? (
              <ProducerSelect t={t} r={fac.producer} resourceName={lineName} iconSize={24} onPick={(b) => p.onProducer(fac.lineResource!, b)} />
            ) : (
              <span class="tp-static" title={fac.producer.title}>
                <Icon icon={fac.producer.icon} alt="" size={24} />
                <span class="tp-name">{fac.producer.name}</span>
                <SourceBadges t={t} dlc={fac.producer.dlc} horse={fac.producer.horse} />
              </span>
            )}
            {fac.overridden && (
              <button type="button" class="reset-btn" title={t.producerReset} aria-label={t.producerReset} onClick={() => p.onResetProducer(fac.lineResource!)}>
                <span aria-hidden="true">×</span>
              </button>
            )}
          </div>
        </div>
      )}
      <div class="factory-plan">
        <div class="seg" role="radiogroup" aria-label={t.vehPlan}>
          {[true, false].map(q => (
            <label class="seg-item" key={String(q)}>
              <input type="radio" name={id + "-plan"} checked={!!queue === q} disabled={locked && !!queue !== q}
                onChange={() => { setDrafts({}); p.onMode(q); }} />
              <span>{q ? t.vehQueue : t.vehShares}</span>
            </label>
          ))}
        </div>
        <InfoTip label={t.vehPlan} text={[queue ? t.vehQueueHelp : t.vehSharesHelp, locked ? t.vehPlanLock : ""].filter(Boolean).join(" ")} />
        {queue && <small class="muted">{t.vehBatchHelp}</small>}
      </div>
      <div class={queue && several ? "fslots reorder" : "fslots"} {...(queue && several ? reorder : {})} role="group" aria-label={t.vehFactoryRow}>
        {fac.slots.map((s, i) => {
          const draft = drafts[i];
          const shown = draft !== undefined ? draft.text : String(queue?.[i]?.count ?? s.share);
          return (
            <div key={queue ? i : s.model} class={s.notComputed ? "fslot fslot-off" : "fslot"}>
              <SlotIcon t={t} slot={s} count={queue?.[i]?.count} index={i} onOpen={(el) => p.onOpenSlot(i, el)} />
              {several && <button type="button" class="fslot-remove" title={t.vehSlotRemove} aria-label={`${t.vehSlotRemove} · ${s.name}`} onClick={() => p.onRemoveSlot(i)}>×</button>}
              {several || queue ? (
                <input
                  type="number"
                  class="fslot-pct"
                  min={queue ? "1" : "0"}
                  max={queue ? undefined : "100"}
                  step={queue ? "1" : "any"}
                  inputMode={queue ? "numeric" : "decimal"}
                  value={shown}
                  aria-label={queue ? fill(t.vehBatch, { n: i + 1, name: s.name }) : fill(t.vehShareLabel, { name: s.name })}
                  aria-invalid={draft !== undefined && !draft.ok ? "true" : "false"}
                  aria-describedby={badShare ? `${id}-bad` : undefined}
                  onInput={(e) => {
                    const text = (e.currentTarget as HTMLInputElement).value;
                    const ok = p.onShare(i, text);
                    setDrafts((d) => ({ ...d, [i]: { text, ok } }));
                  }}
                  onBlur={() => setDrafts((d) => {
                    const { [i]: _x, ...rest } = d;
                    return rest;
                  })}
                />
              ) : (
                <span class="fslot-pct fslot-pct-fixed" aria-label={fill(t.vehShareLabel, { name: s.name })}>100</span>
              )}
            </div>
          );
        })}
        {!fac.full && (
          <button type="button" class="fslot-add" aria-haspopup="dialog" aria-label={t.vehSlotAdd} title={t.vehSlotAdd} onClick={(e) => p.onOpenSlot("add", e.currentTarget as HTMLElement)}>
            <span aria-hidden="true">+</span>
          </button>
        )}
      </div>
      {fac.full && <small class="muted">{fill(queue ? t.vehBatchMax : t.vehSlotFull, { n: queue ? MAX_FACTORY_QUEUE : MAX_FACTORY_MODELS })}</small>}
      {badShare && <small id={`${id}-bad`} class="target-hint veh-unknown" role="alert">{queue ? t.vehBatchBad : t.vehShareInvalid}</small>}
      {row.notComputed && several && <span class="sr-only">{row.notComputed}</span>}
    </div>
  );
}

/** Слот ряда: иконка модели 36 px (наведение — карточка, нажатие — меню «заменить / убрать»). */
function SlotIcon({ t, slot, count, index, onOpen }: { t: Dict; slot: FactorySlotView; count: number | undefined; index: number; onOpen: (el: HTMLElement) => void }) {
  const label = fill(t.vehSlot, { n: index + 1, name: slot.name, share: count ? `×${count}` : `${slot.share} %` });
  return (
    <button type="button" class="fslot-btn" aria-haspopup="dialog" aria-label={label} title={slot.notComputed ? `${slot.name}: ${slot.notComputed}` : t.vehSlotReplace} onClick={(e) => onOpen(e.currentTarget)}>
      <ModelIcon t={t} model={slot.model} icon={slot.icon} size={36} />
    </button>
  );
}

function NumberField(p: {
  label: string;
  value: string;
  invalid?: boolean;
  hint?: string;
  attrs: { min?: string; max?: string; step: string; inputMode: "decimal" | "numeric" };
  /** Единица справа внутри поля («%»). */
  suffix?: string;
  onInput: (v: string) => void;
}) {
  const id = useId();
  return (
    <div class="field">
      <span class="field-inline">
        <label class="field-label" for={id}>{p.label}</label>
        {p.hint && <InfoTip text={p.hint} label={p.label} />}
      </span>
      <span class={p.suffix ? "input-suffix" : "step-field"}>
      <input
        id={id}
        type="number"
        min={p.attrs.min}
        max={p.attrs.max}
        step={p.attrs.step}
        inputMode={p.attrs.inputMode}
        value={p.value}
        aria-invalid={p.invalid ? "true" : "false"}
        aria-describedby={p.hint ? `${id}-hint` : undefined}
        onInput={(e) => p.onInput((e.currentTarget as HTMLInputElement).value)}
      />
      <AmountSteps label={p.label} value={p.value} onChange={p.onInput} allowZero={p.attrs.min === "0"} max={p.attrs.max ? Number(p.attrs.max) : undefined} />
      {p.suffix && <span class="suffix" aria-hidden="true">{p.suffix}</span>}
      </span>
      {p.hint && <small class="sr-only" id={`${id}-hint`}>{p.hint}</small>}
    </div>
  );
}

export function InputPanel(p: Props) {
  const { t, inputs, invalid, rows, groups, status, dock } = p;
  const [collapsed, setCollapsed] = useState(false);
  /** Строка, которой отдать фокус при появлении (только что добавленная). */
  const [focusKey, setFocusKey] = useState<number | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const [addingResource, setAddingResource] = useState(false);
  const resourceDialogId = useId();
  const availableGroups = addingResource ? groups
    .map((group) => ({ ...group, options: group.options.filter((option) => !rows.some((row) => row.input.resource === option.id)) }))
    .filter((group) => group.options.length > 0) : [];
  // После удаления фокус — на «Добавить цель»; после отрисовки, когда кнопка уже включена.
  const [removed, setRemoved] = useState(0);
  useEffect(() => {
    if (removed > 0) (addRef.current?.disabled ? addVehRef.current : addRef.current)?.focus();
  }, [removed]);
  const bodyId = useId();
  const canAdd = rows.length < MAX_TARGETS;
  const veh = p.vehicles;
  const vehRows = veh?.rows ?? [];
  const canAddVeh = vehRows.length < MAX_VEHICLE_TARGETS;
  const empty = !rows.length && !vehRows.length;
  useEffect(() => { if (empty) setCollapsed(false); }, [empty]);
  const canRemove = rows.length + vehRows.length > MIN_TARGETS;
  const first = rows[0] ?? vehRows[0];
  // Окно выбора модели — одно на панель: row — ключ строки, у которой меняют модель (null — новая цель «+ Техника»).
  const addVehRef = useRef<HTMLButtonElement>(null);
  // slot — только у завода (режим «зданий»): число — заменить модель в слоте, "add" — добавить в ряд.
  const [picker, setPicker] = useState<{ row: number | null; ret: HTMLElement | null; slot?: number | "add" } | null>(null);
  const openPicker = (row: number | null, ret: HTMLElement | null, slot?: number | "add") => {
    veh?.onRequest();
    setPicker({ row, ret, ...(slot !== undefined ? { slot } : {}) });
  };
  const pickerRow = picker && picker.row !== null ? vehRows.find((r) => r.key === picker.row) : undefined;
  /** Окно открыто для слота ряда завода (а не для замены модели строки периода). */
  const slotMode = pickerRow?.factory !== undefined && picker?.slot !== undefined;
  const year = /^\s*\d+\s*$/.test(inputs.year) && !invalid.year ? Number(inputs.year) : null;
  return (
    <aside id={p.id} class={dock?.overlay ? "panel panel-overlay" : "panel"} data-collapsed={collapsed} aria-label={t.panelTitle}>
      <div class="panel-head">
        <h2 class="panel-title">{t.panelTitle}</h2>
        {/* Вкладка «Схема», широкий экран (CSS): закрепить рядом / свернуть в полосу. */}
        {dock && (
          <span class="panel-dock">
            {dock.overlay && (
              <button type="button" class="rail-btn" title={t.panelPin} aria-label={t.panelPin} onClick={dock.onPin}>
                <PinIcon />
              </button>
            )}
            <button ref={p.collapseRef} type="button" class="rail-btn" title={t.panelCollapse} aria-label={t.panelCollapse} onClick={dock.onCollapse}>
              <CollapseLeftIcon />
            </button>
          </span>
        )}
        {/* Видна только на узком экране (CSS): панель сворачивается. */}
        <button type="button" class="panel-toggle" aria-expanded={!collapsed} aria-controls={bodyId} onClick={() => setCollapsed((c) => !c)}>
          <Icon icon={first?.icon} alt={first?.name ?? ""} size={22} />
          <span class="toggle-text">
            {t.panelTitle}: {p.targetsShort || t.firstTarget}
          </span>
          <ChevronIcon />
        </button>
      </div>
      {/* Вне свёртываемого тела: на узком экране строка видна и у свёрнутой панели. */}
      {p.chain && <ChainBar t={t} {...p.chain} />}
      <form id={bodyId} class="panel-body" noValidate onSubmit={(e) => e.preventDefault()}>
        <div class="field-row panel-general">
          <NumberField label={t.inputYear} value={inputs.year} invalid={invalid.year}
            attrs={{ step: "1", inputMode: "numeric" }} onInput={(year) => p.onInputs({ year })} />
          <NumberField label={t.inputQuality} suffix="%" value={inputs.quality} invalid={invalid.quality} hint={t.inputQualityHint}
            attrs={{ min: "0", max: "100", step: "any", inputMode: "decimal" }} onInput={(quality) => p.onInputs({ quality })} />
        </div>
        {p.deposits && <DepositsBlock t={t} {...p.deposits} />}
        <div class="target-adds">
          <button
            ref={addRef}
            type="button"
            class="btn target-add"
            disabled={!canAdd}
            title={canAdd ? t.addResourceTargetHint : fill(t.targetsMax, { n: MAX_TARGETS })}
            aria-haspopup="dialog"
            aria-expanded={addingResource}
            aria-controls={addingResource ? resourceDialogId : undefined}
            onClick={() => setAddingResource((open) => !open)}
          >
            + {veh ? t.addResourceTarget : t.targetAdd}
          </button>
          {addingResource && (
            <ResourcePopover
              t={t}
              id={resourceDialogId}
              anchor={addRef}
              groups={availableGroups}
              value=""
              onPick={(resource) => {
                setAddingResource(false);
                setFocusKey(p.onAddTarget(resource));
              }}
              onClose={(restore) => {
                setAddingResource(false);
                if (restore) addRef.current?.focus();
              }}
            />
          )}
          {veh && (
            <button
              ref={addVehRef}
              type="button"
              class="btn target-add veh-add"
              disabled={!canAddVeh}
              aria-haspopup="dialog"
              title={canAddVeh ? t.addVehicleTargetHint : fill(t.vehTargetsMax, { n: MAX_VEHICLE_TARGETS })}
              onClick={() => openPicker(null, addVehRef.current)}
            >
              + {t.addVehicleTarget}
            </button>
          )}
        </div>
        {!canAdd && <small class="muted">{fill(t.targetsMax, { n: MAX_TARGETS })}</small>}
        {veh && !canAddVeh && <small class="muted">{fill(t.vehTargetsMax, { n: MAX_VEHICLE_TARGETS })}</small>}
        <fieldset class="field targets">
          <legend class="panel-title">{t.targetsTitle}</legend>
          {/* Подразделы с подписями; подпись — только если в подразделе есть строки. */}
          {rows.length > 0 && <h4 class="target-sub">{t.targetsResources}</h4>}
          <ul class="target-list">
            {rows.map((row) => (
              <TargetRow
                key={row.key}
                t={t}
                row={row}
                groups={groups}
                canRemove={canRemove}
                focusOnMount={row.key === focusKey}
                onValue={(v) => p.onTargetValue(row.key, v)}
                onMode={(m) => p.onTargetMode(row.key, m)}
                {...(p.onTargetCovers ? { onCovers: (on: boolean) => p.onTargetCovers!(row.key, on) } : {})}
                onResource={(r) => p.onTargetResource(row.key, r)}
                onProducer={(id) => p.onProducer(row.input.resource, id)}
                onResetProducer={() => p.onResetProducer(row.input.resource)}
                onRemove={() => {
                  p.onRemoveTarget(row.key);
                  setRemoved((n) => n + 1);
                }}
              />
            ))}
          </ul>
          {veh && vehRows.length > 0 && (
            <>
            <h4 class="target-sub">{t.targetsVehicles}</h4>
            <ul class="target-list">
                {vehRows.map((row) => (
                  <VehicleTargetRow
                    key={`v${row.key}`}
                    t={t}
                    row={row}
                    card={veh.picker.card(row.input.model)}
                    canRemove={canRemove}
                    focusOnMount={row.key === focusKey}
                    onOpenPicker={(el) => openPicker(row.key, el)}
                    onOpenSlot={(slot, el) => openPicker(row.key, el, slot)}
                    onRemoveSlot={(i) => veh.onFactoryRemove(row.key, i)}
                    onMode={q => veh.onFactoryMode(row.key, q)}
                    onMove={(i, delta) => veh.onFactoryMove(row.key, i, delta)}
                    onShare={(i, text) => veh.onFactoryShare(row.key, i, text)}
                    onProducer={p.onProducer}
                    onResetProducer={p.onResetProducer}
                    onAmount={(v) => veh.onAmount(row.key, v)}
                    onPeriod={(v) => veh.onPeriod(row.key, v)}
                    onRemove={() => {
                      veh.onRemove(row.key);
                      setRemoved((n) => n + 1);
                    }}
                  />
                ))}
            </ul>
            </>
          )}
        </fieldset>
        {status && <p class="status muted">{status}</p>}
      </form>
      {veh && picker && (
        <VehiclePicker
          t={t}
          lang={veh.picker.lang}
          items={veh.picker.items}
          empty={veh.picker.empty}
          year={year}
          {...(slotMode ? { lockKind: pickerRow!.factory!.kind, lineName: pickerRow!.factory!.producer?.name, taken: new Set(pickerRow!.input.queue ? [] : pickerRow!.factory!.slots.map((s) => s.model)), pickLabel: t.vehAddToRow } : {})}
          {...(pickerRow && !(slotMode && picker!.slot === "add") ? { current: slotMode && typeof picker!.slot === "number" ? pickerRow.factory!.slots[picker!.slot]?.model : pickerRow.input.model } : {})}
          card={veh.picker.card}
          {...(veh.picker.catName ? { catName: veh.picker.catName } : {})}
          {...(veh.picker.costView ? { costView: veh.picker.costView } : {})}
          {...(veh.picker.onCostView ? { onCostView: veh.picker.onCostView } : {})}
          {...(veh.picker.sort ? { sort: veh.picker.sort } : {})}
          {...(veh.picker.onSort ? { onSort: veh.picker.onSort } : {})}
          {...(veh.picker.dlcs ? { dlcs: veh.picker.dlcs } : {})}
          returnFocusTo={{ current: picker.ret }}
          focusNewRow={picker.row === null}
          onPick={(m) => {
            if (slotMode && pickerRow) {
              if (picker.slot === "add") veh.onFactoryAdd(pickerRow.key, m);
              else if (typeof picker.slot === "number") veh.onFactoryReplace(pickerRow.key, picker.slot, m);
              return;
            }
            const a = pickAction(picker.row, pickerRow?.input.model, m);
            if (a.type === "add") setFocusKey(veh.onAdd(a.model));
            else if (a.type === "replace") veh.onModel(a.key, a.model);
          }}
          onClose={() => setPicker(null)}
        />
      )}
    </aside>
  );
}
