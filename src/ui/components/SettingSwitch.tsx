// Переключатель настройки с подсказкой «i» (2.2c, итерация 6): пояснение под переключателем не пишется — подробности в подсказке.
import { InfoTip } from "./HoverCard";

export function SettingSwitch({ label, hint, ariaLabel, checked, disabled, compact, onChange }: { label: string; hint?: string; ariaLabel?: string; checked: boolean; disabled?: boolean; compact?: boolean; onChange: (on: boolean) => void }) {
  return (
    <div class={compact ? "field field-inline switch-field-sm" : "field field-inline"}>
      <label class={compact ? "switch switch-sm" : "switch"}>
        <input type="checkbox" role="switch" aria-label={ariaLabel} checked={checked} disabled={disabled} onChange={(e) => onChange((e.currentTarget as HTMLInputElement).checked)} />
        <span class="switch-track" aria-hidden="true" />
        <span>{label}</span>
      </label>
      {hint && <InfoTip text={hint} label={label} />}
    </div>
  );
}

/** Компактный переключатель для колонки «Режим» с отдельной кнопкой подсказки. */
export function MiniSwitch({ label, title, ariaLabel, checked, disabled, class: cls, onChange }: { label: string; title: string; ariaLabel: string; checked: boolean; disabled?: boolean; class?: string; onChange: (on: boolean) => void }) {
  return (
    <span class="switch-with-mark"><label class={cls ? `switch switch-sm ${cls}` : "switch switch-sm"}>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} aria-label={ariaLabel} onChange={(e) => onChange((e.currentTarget as HTMLInputElement).checked)} />
      <span class="switch-track" aria-hidden="true" />
      <span aria-hidden="true">{label}</span>
    </label><InfoTip text={title} label={label} /></span>
  );
}
