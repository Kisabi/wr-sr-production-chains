// Блок «Залежи по шахтам» на панели «Параметры» (обычный режим и панель поверх схемы).
// Свёрнут, если ничего не задано; строка на тип шахты раскрывается: залежи «шахт × %», «+ залежь», «Остальные шахты».
// «Добавить шахту…» — Select с поиском; список рисуется в body и панель не закрывает.
import { useId, useState } from "preact/hooks";
import { fill, type Dict } from "../../i18n";
import { addGroup, addType, removeGroup, setGroup, setGroupMachine, setRest, setRestMachine, type DepositRowView, type DepositsInput, type DepositsView } from "../deposits";
import type { BuildingCard, PickSide } from "../viewModel";
import { NeedsDlcBadge, SourceBadges } from "./Badges";
import { BuildingCardView, MachineCardView } from "./Cards";
import { PickSideView } from "./ProducerSelect";
import { Tip } from "./HoverCard";
import { ChevronIcon, Icon, WorkerIcon } from "./Icon";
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

/** Выбор машины залежи: первый пункт «Как в настройках» (по умолчанию), затем машины здания с навыком. */
function MachineSelect({ t, row, value, label, onPick }: { t: Dict; row: DepositRowView; value: string; label: string; onPick: (id: string) => void }) {
  const options: SelectOption[] = [
    { id: "", name: t.depositsMachineDefault },
    ...row.machines!.map((o) => ({ id: o.id, icon: o.icon, name: o.name, sub: o.years ? `${o.skill} · ${o.years}` : o.skill, title: o.label, detail: <MachineCardView t={t} c={o.card} /> })),
  ];
  const cur = row.machines!.find((o) => o.id === value);
  return (
    <Select class="dep-machine" options={options} value={value} label={`${label}: ${cur?.label ?? t.depositsMachineDefault}`} onPick={onPick}>
      {cur ? (
        <>
          <Icon icon={cur.icon} alt="" size={24} />
          <span class="slot-name" title={cur.name}>{cur.name}</span>
          <span class="sel-sub">{cur.skill}</span>
        </>
      ) : (
        <span class="dep-machine-default muted">{t.depositsMachineDefault}</span>
      )}
    </Select>
  );
}

export function DepositRow({ t, row, general, expanded, onToggle, onChange }: {
  t: Dict;
  row: DepositRowView;
  general: string;
  expanded: boolean;
  onToggle: () => void;
  onChange: DepositsBlockProps["onChange"];
}) {
  const id = useId();
  const groups = row.input.groups;
  return (
    <li class={(row.inChain ? "dep-type" : "dep-type dep-outside") + (row.needsDlc ? " dep-needs-dlc" : "")}>
      {/* Вторая строка: значок работников и число (2.2c, итерация 3: не « · N раб.» в названии), затем залежи. */}
      <div class="dep-row">
        <button type="button" class="dep-head" aria-expanded={expanded} aria-controls={`${id}-body`} title={row.title} onClick={onToggle}>
          <Icon icon={row.icon} alt="" size={28} />
          <span class="dep-text">
            <span class="dep-name">
              {row.name}
              <SourceBadges t={t} dlc={row.dlc} horse={row.horse} compact />
              {row.needsDlc && <NeedsDlcBadge t={t} dlc={row.needsDlc} />}
              {!row.inChain && <span class="badge badge-muted">{t.depositsOutside}</span>}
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
          <span class="dep-chevron"><ChevronIcon /></span>
        </button>
        {/* Заметка про лесовозы — в подсказке значка «i» (была длинной строкой под шахтой). */}
        {row.forestry && (
          <Tip class="dep-info" text={row.forestry} label={row.forestry}>
            <span aria-hidden="true">i</span>
          </Tip>
        )}
      </div>
      {row.unused && <small class="dep-note">{row.unused}</small>}
      {expanded && (
        <div id={`${id}-body`} class="dep-body" role="group" aria-label={fill(t.depositsEdit, { name: row.name })}>
          {groups.length > 0 && (
            <ul class="dep-groups">
              {groups.map((g, i) => {
                const err = row.errors?.groups[i];
                const n = i + 1;
                return (
                  <li key={i} class="dep-group">
                    <input type="number" class="dep-count" min="1" step="1" inputMode="numeric" value={g.count}
                      aria-label={fill(t.depositsMinesLabel, { name: row.name, n })} aria-invalid={err?.count ? "true" : "false"}
                      onInput={(e) => onChange((d) => setGroup(d, row.id, i, { count: (e.currentTarget as HTMLInputElement).value }))} />
                    <span class="dep-unit" aria-hidden="true">{t.depositsMines} ×</span>
                    <input type="number" class="dep-pct" min="0" max="100" step="any" inputMode="decimal" value={g.quality}
                      aria-label={fill(t.depositsQualityLabel, { name: row.name, n })} aria-invalid={err?.quality ? "true" : "false"}
                      onInput={(e) => onChange((d) => setGroup(d, row.id, i, { quality: (e.currentTarget as HTMLInputElement).value }))} />
                    <span class="dep-unit" aria-hidden="true">%</span>
                    <button type="button" class="target-remove dep-remove" aria-label={fill(t.depositsRemove, { n })} title={fill(t.depositsRemove, { n })}
                      onClick={() => onChange((d) => removeGroup(d, row.id, i))}>
                      <span aria-hidden="true">✕</span>
                    </button>
                    {row.machines && (
                      <MachineSelect t={t} row={row} value={g.machine ?? ""} label={fill(t.depositsMachineLabel, { name: row.name, n })} onPick={(m) => onChange((d) => setGroupMachine(d, row.id, i, m))} />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <button type="button" class="btn dep-add" onClick={() => onChange((d) => addGroup(d, row.id, general))}>+ {t.depositsAdd}</button>
          <label class="dep-rest">
            <span>{t.depositsRest}</span>
            <span class="input-suffix">
              <input type="number" min="0" max="100" step="any" inputMode="decimal" value={row.input.rest} placeholder={general}
                aria-invalid={row.errors?.rest ? "true" : "false"} aria-describedby={`${id}-rest`}
                onInput={(e) => onChange((d) => setRest(d, row.id, (e.currentTarget as HTMLInputElement).value))} />
              <span class="suffix" aria-hidden="true">%</span>
            </span>
          </label>
          <small id={`${id}-rest`} class="dep-hint">{fill(t.depositsRestHint, { value: general })}</small>
          {row.machines && (
            <MachineSelect t={t} row={row} value={row.input.restMachine ?? ""} label={fill(t.depositsRestMachineLabel, { name: row.name })} onPick={(m) => onChange((d) => setRestMachine(d, row.id, m))} />
          )}
        </div>
      )}
    </li>
  );
}

export function DepositsBlock({ t, view, general, rawExcluded, onChange, pick }: DepositsBlockProps) {
  // Свёрнут, если ничего не задано (решается один раз — при появлении блока).
  const [open, setOpen] = useState(view.setCount > 0);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setExpanded((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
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
    <details class="deposits" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>
        <span class="field-label">{t.depositsTitle}</span>
        {view.setCount > 0 && <span class="badge dep-count-badge">{fill(t.depositsCount, { n: view.setCount })}</span>}
        <span class="dep-chevron"><ChevronIcon /></span>
      </summary>
      <div class="dep-content">
        <small class="dep-hint">{t.depositsHint}</small>
        {rawExcluded && <small class="dep-note">{t.depositsRawExcluded}</small>}
        {view.rows.length > 0 && (
          <ul class="dep-list">
            {view.rows.map((row) => (
              <DepositRow key={row.id} t={t} row={row} general={general} expanded={expanded.has(row.id)} onToggle={() => toggle(row.id)} onChange={onChange} />
            ))}
          </ul>
        )}
        {addOptions.length > 0 && (
          <div class="dep-add-mine">
            <Select
              options={addOptions}
              value=""
              label={t.depositsAddMine}
              search={{ label: t.selectSearch, empty: t.selectNothing }}
              onPick={(id) => {
                onChange((d) => addType(d, id, general));
                setExpanded((s) => new Set(s).add(id));
              }}
            >
              <span class="dep-add-face">{t.depositsAddMine}</span>
            </Select>
          </div>
        )}
      </div>
    </details>
  );
}
