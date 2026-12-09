import { useEffect, useId, useRef, useState } from "preact/hooks";
import { fill, type Dict } from "../../i18n";
import type { TargetMode } from "../storage";
import { MAX_TARGETS, MIN_TARGETS, targetRaw, type TargetInput } from "../targets";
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
  onTargetResource: (key: number, resource: string) => void;
  onRemoveTarget: (key: number) => void;
  /** Ключ новой строки; null — не добавлена. */
  onAddTarget: () => number | null;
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
}

/**
 * Узкая полоса вместо панели на вкладке «Схема» (M6.3): кнопка «Параметры» и иконки целей (каждая тоже открывает панель).
 * Схема не меняет ширину при открытии: панель встаёт поверх неё.
 */
export function PanelRail({ t, rows, labels, open, controls, onOpen, openRef, chains }: {
  t: Dict;
  rows: TargetRowView[];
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
          <FolderIcon />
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
  onResource: (id: string) => void;
  onRemove: () => void;
  onProducer: (id: string) => void;
  onResetProducer: () => void;
}) {
  const { t, row } = p;
  const id = useId();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const byBuildings = row.input.targetMode === "buildings";
  const modeLabel = { buildings: t.modeBuildings, perDay: row.unitPerDay };
  // Узкая строка (панель 300 px): «зд. / т» — поле количества не урезается (container query в app.css).
  const modeShort = { buildings: t.modeBuildingsShort, perDay: row.unitShort };

  useEffect(() => {
    if (p.focusOnMount) btn.current?.focus();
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
        </button>
        <input
          id={id}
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
      <label for={id}>{p.label}</label>
      <span class={p.suffix ? "input-suffix" : undefined}>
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
      {p.suffix && <span class="suffix" aria-hidden="true">{p.suffix}</span>}
      </span>
      {p.hint && <small id={`${id}-hint`}>{p.hint}</small>}
    </div>
  );
}

export function InputPanel(p: Props) {
  const { t, inputs, invalid, rows, groups, status, dock } = p;
  const [collapsed, setCollapsed] = useState(false);
  /** Строка, которой отдать фокус при появлении (только что добавленная). */
  const [focusKey, setFocusKey] = useState<number | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  // После удаления фокус — на «Добавить цель»; после отрисовки, когда кнопка уже включена.
  const [removed, setRemoved] = useState(0);
  useEffect(() => {
    if (removed > 0) addRef.current?.focus();
  }, [removed]);
  const bodyId = useId();
  const canAdd = rows.length < MAX_TARGETS;
  const first = rows[0];
  return (
    <aside id={p.id} class={dock?.overlay ? "panel panel-overlay" : "panel"} data-collapsed={collapsed} aria-label={t.panelTitle}>
      <div class="panel-head">
        <h2>{t.panelTitle}</h2>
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
            {t.panelTitle}: {p.targetsShort || "…"}
          </span>
          <ChevronIcon />
        </button>
      </div>
      {/* Вне свёртываемого тела: на узком экране строка видна и у свёрнутой панели. */}
      {p.chain && <ChainBar t={t} {...p.chain} />}
      <form id={bodyId} class="panel-body" noValidate onSubmit={(e) => e.preventDefault()}>
        <fieldset class="field targets">
          <legend class="field-label">{t.targetsTitle}</legend>
          <ul class="target-list">
            {rows.map((row) => (
              <TargetRow
                key={row.key}
                t={t}
                row={row}
                groups={groups}
                canRemove={rows.length > MIN_TARGETS}
                focusOnMount={row.key === focusKey}
                onValue={(v) => p.onTargetValue(row.key, v)}
                onMode={(m) => p.onTargetMode(row.key, m)}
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
          <button
            ref={addRef}
            type="button"
            class="btn target-add"
            disabled={!canAdd}
            title={canAdd ? undefined : fill(t.targetsMax, { n: MAX_TARGETS })}
            onClick={() => setFocusKey(p.onAddTarget())}
          >
            + {t.targetAdd}
          </button>
          {!canAdd && <small class="muted">{fill(t.targetsMax, { n: MAX_TARGETS })}</small>}
        </fieldset>
        <div class="field-row">
          <NumberField label={t.inputYear} value={inputs.year} invalid={invalid.year}
            attrs={{ step: "1", inputMode: "numeric" }} onInput={(year) => p.onInputs({ year })} />
          <NumberField label={t.inputQuality} suffix="%" value={inputs.quality} invalid={invalid.quality} hint={t.inputQualityHint}
            attrs={{ min: "0", max: "100", step: "any", inputMode: "decimal" }} onInput={(quality) => p.onInputs({ quality })} />
        </div>
        {p.deposits && <DepositsBlock t={t} {...p.deposits} />}
        {status && <p class="status muted">{status}</p>}
      </form>
    </aside>
  );
}
