import { fill, type Dict } from "../../i18n";
import type { MachineRow } from "../viewModel";
import { SourceBadges } from "./Badges";
import { MachineCardView } from "./Cards";
import { Icon } from "./Icon";
import { Select } from "./Select";

/**
 * Слот техники: по слоту на каждое место ($WORKING_VEHICLES_NEEDED), в каждый можно поставить свою модель или оставить пустым.
 * Название машины — всегда в две строки (лишнее — многоточие, полное — в подсказке), слоты одной высоты.
 */
export function MachineSlot({ t, row, index, onSlots }: { t: Dict; row: Pick<MachineRow, "slots" | "options">; index: number; onSlots: (slots: string[]) => void }) {
  const id = row.slots[index] ?? "";
  const cur = row.options.find((o) => o.id === id);
  const n = fill(t.machineSlotN, { n: index + 1 });
  const options = [
    { id: "", name: t.machineSlotEmpty, title: n },
    ...row.options.map((o) => ({ id: o.id, icon: o.icon, name: o.name, ...(o.mod ? { badges: <SourceBadges t={t} dlc="mod" compact /> } : {}), sub: o.years ? `${o.skill} · ${o.years}` : o.skill, title: o.label, detail: <MachineCardView t={t} c={o.card} /> })),
  ];
  return (
    <Select
      class={cur ? "machine-slot" : "machine-slot empty"}
      options={options}
      value={id}
      label={`${n}: ${cur?.label ?? (id || t.machineSlotEmpty)}`}
      onPick={(v) => onSlots(row.slots.map((x, i) => (i === index ? v : x)))}
    >
      {cur ? (
        <>
          <Icon icon={cur.icon} alt="" size={40} />
          <span class="slot-name" title={cur.name}>{cur.name}</span>
          <span class="sel-sub">{cur.mod && <SourceBadges t={t} dlc="mod" compact />} {cur.skill}</span>
        </>
      ) : (
        <>
          <span class="slot-plus" aria-hidden="true">+</span>
          <span class="slot-name muted">{id || t.machineSlotEmpty}</span>
        </>
      )}
    </Select>
  );
}
