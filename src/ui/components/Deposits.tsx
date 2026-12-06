// Блок «Залежи по шахтам» на панели «Параметры» (обычный режим и панель поверх схемы).
// Свёрнут, если ничего не задано; строка на тип шахты раскрывается: залежи «шахт × %», «+ залежь», «Остальные шахты».
// «Добавить шахту…» — Select с поиском; список рисуется в body и панель не закрывает.
import { useId, useState } from "preact/hooks";
import { fill, type Dict } from "../../i18n";
import { addGroup, addType, removeGroup, setGroup, setRest, type DepositRowView, type DepositsInput, type DepositsView } from "../deposits";
import { SourceBadges } from "./Badges";
import { ChevronIcon, Icon } from "./Icon";
import { Select, type SelectOption } from "./Select";

export interface DepositsBlockProps {
  t: Dict;
  view: DepositsView;
  /** Общее богатство (поле «Богатство залежей»), как введено: placeholder «Остальных шахт» и богатство новой залежи. */
  general: string;
  /** «Исключить сырьё» включено: шахты не строятся — пояснение в блоке. */
  rawExcluded: boolean;
  onChange: (f: (d: DepositsInput) => DepositsInput) => void;
}

function DepositRow({ t, row, general, expanded, onToggle, onChange }: {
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
    <li class={row.inChain ? "dep-type" : "dep-type dep-outside"}>
      <button type="button" class="dep-head" aria-expanded={expanded} aria-controls={`${id}-body`} title={row.title} onClick={onToggle}>
        <Icon icon={row.icon} alt="" size={28} />
        <span class="dep-text">
          <span class="dep-name">
            {row.name}
            <SourceBadges t={t} dlc={row.dlc} horse={row.horse} />
            {!row.inChain && <span class="badge badge-muted">{t.depositsOutside}</span>}
          </span>
          {row.summary && <span class="dep-summary">{row.summary}</span>}
        </span>
        <span class="dep-chevron"><ChevronIcon /></span>
      </button>
      {row.unused && <small class="dep-note">{row.unused}</small>}
      {row.forestry && <small class="dep-hint dep-forestry">{row.forestry}</small>}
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
                      aria-label={fill(t.depositsQualityLabel, { name: row.name, n })} aria-invalid={err?.quality ? "true" : "false"} title={row.forestry}
                      onInput={(e) => onChange((d) => setGroup(d, row.id, i, { quality: (e.currentTarget as HTMLInputElement).value }))} />
                    <span class="dep-unit" aria-hidden="true">%</span>
                    <button type="button" class="target-remove dep-remove" aria-label={fill(t.depositsRemove, { n })} title={fill(t.depositsRemove, { n })}
                      onClick={() => onChange((d) => removeGroup(d, row.id, i))}>
                      <span aria-hidden="true">✕</span>
                    </button>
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
                aria-invalid={row.errors?.rest ? "true" : "false"} aria-describedby={`${id}-rest`} title={row.forestry}
                onInput={(e) => onChange((d) => setRest(d, row.id, (e.currentTarget as HTMLInputElement).value))} />
              <span class="suffix" aria-hidden="true">%</span>
            </span>
          </label>
          <small id={`${id}-rest`} class="dep-hint">{fill(t.depositsRestHint, { value: general })}{row.forestry ? ` ${row.forestry}` : ""}</small>
        </div>
      )}
    </li>
  );
}

export function DepositsBlock({ t, view, general, rawExcluded, onChange }: DepositsBlockProps) {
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
  const addOptions: SelectOption[] = view.addOptions.map((o) => ({
    id: o.id,
    icon: o.icon,
    name: o.name,
    title: o.title,
    badges: o.dlc || o.horse ? <SourceBadges t={t} dlc={o.dlc} horse={o.horse} /> : undefined,
  }));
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
