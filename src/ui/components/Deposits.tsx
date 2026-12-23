import { AmountSteps } from "./AmountSteps";
// Блок «Залежи по шахтам» на панели «Параметры» (обычный режим и панель поверх схемы).
// «Добавить шахту…» — Select с поиском; список рисуется в body и панель не закрывает.
import { createPortal } from "preact/compat";
import { trapTab } from "../chainsView";
import { useId, useState, useRef, useEffect } from "preact/hooks";
import { fill, type Dict } from "../../i18n";
import { addGroup, addType, removeGroup, setGroup, setDepositStaff, setGroupMachine, setRest, setRestMachine, type DepositRowView, type DepositsInput, type DepositsView } from "../deposits";
import type { BuildingCard, PickSide } from "../viewModel";
import { NeedsDlcBadge, SourceBadges } from "./Badges";
import { MachineSlot } from "./MachineSlot";
import type { DepositMachine } from "../../core";
import { BuildingCardView } from "./Cards";
import { PickSideView } from "./ProducerSelect";
import { Tip } from "./HoverCard";
import { Icon, WorkerIcon } from "./Icon";
import { Select, type SelectOption } from "./Select";

export interface DepositsBlockProps {
  t: Dict;
  view: DepositsView;
  /** Общее богатство (поле «Богатство залежей»), как введено: placeholder «Остальных шахт» и богатство новой залежи. */
  general: string;
  /** «Исключить сырьё» включено: шахты не строятся — пояснение в блоке. */
  rawExcluded: boolean;
  onChange: (f: (d: DepositsInput) => DepositsInput) => void;
  /** Пункт «Добавить шахту…»: работники и выпуск справа, карточка здания рядом со списком (как у списка производителей). */
  pick?: (id: string) => { side?: PickSide; card?: BuildingCard };
}

function DepositSlots({ t, row, value, label, noWorkers, onStaff, onPick }: {
  noWorkers?: boolean; onStaff: (mode: boolean | undefined) => void;
  t: Dict; row: DepositRowView; value: DepositMachine; label: string; onPick: (choice: DepositMachine) => void;
}) {
  if (!row.slots?.length || !row.machines) return null;
  // Старый выбор модели заменял лишь занятые места.
  const slots = row.slots.map((base, i) => Array.isArray(value) ? value[i] ?? "" : base && value ? value : base);
  const modes = [
    { id: "inherit", name: t.depositsMachineDefault, sub: row.defaultNoWorkers ? t.machineNoWorkers : t.depositWithWorkers },
    { id: "staff", name: t.depositWithWorkers },
    { id: "machines", name: t.machineNoWorkers },
  ];
  const mode = modes[noWorkers === undefined ? 0 : noWorkers ? 2 : 1]!;
  const first = slots.find(x => x !== "");
  return (
    <div class="dep-machine" role="group" aria-label={label}>
      <div class="dep-staff">
        <span>{t.depositStaff}</span>
        <Select label={label + " · " + t.depositStaff} options={modes} value={mode.id}
          onPick={id => onStaff(id === "inherit" ? undefined : id === "machines")}>
          <span>{mode.name}{mode.sub && <small class="muted"> · {mode.sub}</small>}</span>
        </Select>
      </div>
      <div class="slots" style={{ "--slots": slots.length }}>
        {slots.map((_, i) => <MachineSlot key={i} t={t} row={{ slots, options: row.machines! }} index={i} onSlots={onPick} />)}
      </div>
      {(value || (first && slots.some(x => x !== first))) && <div class="dep-slot-actions">
        {value ? <button type="button" class="btn btn-sm" onClick={() => onPick("")}>{t.depositsMachineDefault}</button>
          : null}
        {first && slots.some(x => x !== first) && (
          <button type="button" class="btn btn-sm" onClick={() => onPick(slots.map(() => first))}>{t.machineFillAll}</button>
        )}
      </div>}
    </div>
  );
}

export function DepositRow({ t, row, general, onChange }: {
  t: Dict;
  row: DepositRowView;
  general: string;
  onChange: DepositsBlockProps["onChange"];
}) {
  const id = useId();
  const groups = row.input.groups;
  return (
    <li data-mine={row.id} class={(row.inChain ? "dep-type" : "dep-type dep-outside") + (row.needsDlc ? " dep-needs-dlc" : "")}>
      {/* Вторая строка: значок работников и число (2.2c, итерация 3: не « · N раб.» в названии), затем залежи. */}
      <div class="dep-row">
        <div class="dep-head" title={row.title}>
          <Icon icon={row.icon} alt="" size={36} />
          <span class="dep-text">
            <span class="dep-name">
              {row.name}
              <SourceBadges t={t} dlc={row.dlc} horse={row.horse} compact />
              {row.needsDlc && <NeedsDlcBadge t={t} dlc={row.needsDlc} />}
            </span>
            <span class="dep-summary">
              <span class="dep-workers">
                <WorkerIcon />
                <span class="sr-only">{t.colWorkersHint}: </span>
                {row.workers}
                {row.professors && <span class="dep-prof">+{" "}{row.professors}</span>}
              </span>
              {row.summary && <span class="dep-deposits">{row.summary}</span>}
            </span>
          </span>
        </div>
        {/* Заметка про лесовозы — в подсказке значка «i» (была длинной строкой под шахтой). */}
        {row.forestry && (
          <Tip class="dep-info" text={row.forestry} label={row.forestry}>
            <span aria-hidden="true">i</span>
          </Tip>
        )}
      </div>
      {row.unused && <small class="dep-note">{row.unused}</small>}
      <div class="dep-body" role="group" aria-label={fill(t.depositsEdit, { name: row.name })}>
        {groups.length > 0 && (
          <ul class="dep-groups">
            {groups.map((g, i) => {
              const err = row.errors?.groups[i];
              const n = i + 1;
              return (
                <li key={i} class="dep-group">
                  <span class="step-field">
                    <input type="number" class="dep-count" min="1" step="1" inputMode="numeric" value={g.count}
                      aria-label={fill(t.depositsMinesLabel, { name: row.name, n })} aria-invalid={err?.count ? "true" : "false"}
                      onInput={(e) => onChange((d) => setGroup(d, row.id, i, { count: (e.currentTarget as HTMLInputElement).value }))} />
                    <AmountSteps label={fill(t.depositsMinesLabel, { name: row.name, n })} value={g.count} integer
                      onChange={(value) => onChange((d) => setGroup(d, row.id, i, { count: value }))} />
                  </span>
                  <span class="dep-unit" aria-hidden="true">{t.depositsMines} ×</span>
                  <span class="step-field">
                    <input type="number" class="dep-pct" min="0" max="100" step="any" inputMode="decimal" value={g.quality}
                      aria-label={fill(t.depositsQualityLabel, { name: row.name, n })} aria-invalid={err?.quality ? "true" : "false"}
                      onInput={(e) => onChange((d) => setGroup(d, row.id, i, { quality: (e.currentTarget as HTMLInputElement).value }))} />
                    <AmountSteps label={fill(t.depositsQualityLabel, { name: row.name, n })} value={g.quality} allowZero max={100}
                      onChange={(value) => onChange((d) => setGroup(d, row.id, i, { quality: value }))} />
                  </span>
                  <span class="dep-unit" aria-hidden="true">%</span>
                  <button type="button" class="target-remove dep-remove" aria-label={fill(t.depositsRemove, { n })} title={fill(t.depositsRemove, { n })}
                    onClick={() => onChange((d) => removeGroup(d, row.id, i))}>
                    <span aria-hidden="true">✕</span>
                  </button>
                  {row.machines && (
                    <DepositSlots t={t} row={row} noWorkers={g.noWorkers} onStaff={v => onChange(d => setDepositStaff(d, row.id, i, v))} value={g.machine ?? ""} label={fill(t.depositsMachineLabel, { name: row.name, n })} onPick={(m) => onChange((d) => setGroupMachine(d, row.id, i, m))} />
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <button type="button" class="btn dep-add" onClick={() => onChange((d) => addGroup(d, row.id, general))}>+ {t.depositsAdd}</button>
        <div class="dep-rest">
          <label for={`${id}-rest-input`}>{t.depositsRest}</label>
          <span class="input-suffix">
            <input id={`${id}-rest-input`} type="number" min="0" max="100" step="any" inputMode="decimal" value={row.input.rest} placeholder={general}
              aria-invalid={row.errors?.rest ? "true" : "false"} aria-describedby={`${id}-rest`}
              onInput={(e) => onChange((d) => setRest(d, row.id, (e.currentTarget as HTMLInputElement).value))} />
            <AmountSteps label={t.depositsRest} value={row.input.rest || general} allowZero max={100} onChange={(value) => onChange((d) => setRest(d, row.id, value))} />
            <span class="suffix" aria-hidden="true">%</span>
          </span>
        </div>
        <small id={`${id}-rest`} class="dep-hint">{fill(t.depositsRestHint, { value: general })}</small>
        {row.machines && (
          <DepositSlots t={t} row={row} noWorkers={row.input.restNoWorkers} onStaff={v => onChange(d => setDepositStaff(d, row.id, null, v))} value={row.input.restMachine ?? ""} label={fill(t.depositsRestMachineLabel, { name: row.name })} onPick={(m) => onChange((d) => setRestMachine(d, row.id, m))} />
        )}
      </div>
    </li>
  );
}

function hasErrors(row: DepositRowView) {
  return row.errors?.rest || row.errors?.groups.some((group) => group?.count || group?.quality);
}

export function DepositsBlock(props: DepositsBlockProps) {
  const { t, view } = props;
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  const invalid = view.rows.some(hasErrors);
  useEffect(() => {
    if (open) done.current?.focus();
  }, [open]);
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  function onKey(e: KeyboardEvent) {
    if (e.defaultPrevented) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
    if (e.key !== "Tab") return;
    const root = e.currentTarget as HTMLElement;
    const fields = [...root.querySelectorAll<HTMLElement>('button:enabled, input:enabled, [tabindex="0"]')];
    const next = trapTab(fields.length, fields.indexOf(document.activeElement as HTMLElement), e.shiftKey);
    if (next !== null) {
      e.preventDefault();
      fields[next]?.focus();
    }
  }
  return (
    <div class="deposits">
      <button ref={trigger} type="button" class="btn dep-open" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {t.depositsTitle}
        {view.setCount > 0 && <span class="badge dep-count-badge">{fill(t.depositsCount, { n: view.setCount })}</span>}
      </button>
      {invalid && <small class="error" role="alert">{t.depositsInvalid}</small>}
      {props.rawExcluded && <small class="dep-note">{t.depositsRawExcluded}</small>}
      {open && createPortal(
        <div class="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
          <div class="modal dep-dialog" role="dialog" aria-modal="true" aria-label={t.depositsTitle} onKeyDown={onKey}>
            <div class="modal-head">
              <h2>{t.depositsTitle}</h2>
              <button ref={done} type="button" class="btn" onClick={close}>{t.depositsDone}</button>
            </div>
            <DepositEditor {...props} />
          </div>
        </div>, document.body)}
    </div>
  );
}

export function DepositEditor({ t, view, general, rawExcluded, onChange, pick }: DepositsBlockProps) {
  const grid = useRef<HTMLUListElement>(null);
  const added = useRef<string | null>(null);
  useEffect(() => {
    if (!added.current) return;
    const card = Array.from(grid.current?.querySelectorAll<HTMLElement>("[data-mine]") ?? [])
      .find(el => el.dataset.mine === added.current);
    added.current = null;
    const count = card?.querySelector<HTMLInputElement>(".dep-count");
    count?.focus();
    count?.select();
  }, [view.rows]);
  const cards = (inChain: boolean) => view.rows.filter(row => row.inChain === inChain).map(row => (
    <DepositRow key={row.id} t={t} row={row} general={general} onChange={onChange} />
  ));
  const outside = cards(false);
  const addOptions: SelectOption[] = view.addOptions.map((o) => {
    const x = pick?.(o.id);
    return {
      id: o.id,
      icon: o.icon,
      name: o.name,
      title: o.title,
      badges: o.dlc || o.horse ? <SourceBadges t={t} dlc={o.dlc} horse={o.horse} compact /> : undefined,
      ...(x?.side ? { side: <PickSideView t={t} s={x.side} /> } : {}),
      ...(x?.card ? { detail: <BuildingCardView t={t} c={x.card} /> } : {}),
    };
  });
  return (
    <div class="dep-content">
      <small class="dep-hint">{t.depositsHint}</small>
      {rawExcluded && <small class="dep-note">{t.depositsRawExcluded}</small>}
      <ul class="dep-list" ref={grid}>
        {cards(true)}
        {outside.length > 0 && <li class="dep-section"><h3>{t.depositsOutside}</h3></li>}
        {outside}
        {addOptions.length > 0 && (
          <li class="dep-add-mine">
            <Select
              options={addOptions}
              value=""
              label={t.depositsAddMine}
              search={{ label: t.selectSearch, empty: t.selectNothing }}
              onPick={(id) => {
                added.current = id;
                onChange((d) => addType(d, id, general));
              }}
            >
              <span class="dep-add-face"><span aria-hidden="true">+</span> {t.depositsAddMine}</span>
            </Select>
          </li>
        )}
      </ul>
    </div>
  );
}
