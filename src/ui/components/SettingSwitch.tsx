// Переключатель настройки с подсказкой «i» (2.2c, итерация 6): пояснение под переключателем не пишется — подробности в подсказке.
import { InfoTip } from "./HoverCard";

export function SettingSwitch({ label, hint, checked, disabled, onChange }: { label: string; hint: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <div class="field field-inline">
      <label class="switch">
        <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange((e.currentTarget as HTMLInputElement).checked)} />
        <span class="switch-track" aria-hidden="true" />
        <span>{label}</span>
      </label>
      <InfoTip text={hint} label={label} />
    </div>
  );
}
