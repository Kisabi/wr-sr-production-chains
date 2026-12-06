// Раздел «Настройки»: вода, техника карьеров и производитель по умолчанию.
import { useEffect, useId, useState } from "preact/hooks";
import type { MachineChoice, ProducerMode } from "../../core";
import { fill, type Dict } from "../../i18n";
import { AUTO_PRODUCER, BUILDING_NAME_MODES, isWaterQuality, PRODUCER_MODES, type BuildingNameMode, type FlowChip, type ProducerChoice, type TableSettings, type WaterSettings } from "../settings";
import type { MachineRow } from "../viewModel";
import { Icon, WorkerIcon } from "./Icon";
import { Select } from "./Select";
import { MachineCardView } from "./Cards";
import { RecycleBadge, SourceBadges } from "./Badges";
import { Mods, type ModsProps } from "./Mods";

export const MACHINES_ANCHOR = "settings-machines";

interface Props {
  t: Dict;
  year: number;
  water: WaterSettings;
  onWater: (w: WaterSettings) => void;
  table: TableSettings;
  onTable: (t: TableSettings) => void;
  machineRows: MachineRow[];
  producers: ProducerChoice[];
  producerMode: ProducerMode;
  onProducerMode: (m: ProducerMode) => void;
  /** Есть ли что сбрасывать. */
  changed: boolean;
  onMachine: (buildingId: string, choice: MachineChoice) => void;
  onProducer: (resource: string, buildingId: string) => void;
  /** «Снять выбор»: убрать запись «в ожидании» у ресурса. */
  onClearProducer: (resource: string) => void;
  onReset: () => void;
  /** Раздел «Моды» (сразу под «Техникой карьеров»). */
  mods: Omit<ModsProps, "t">;
}

/**
 * Слот техники: по слоту на каждое место ($WORKING_VEHICLES_NEEDED), в каждый можно поставить свою модель или оставить пустым.
 * Слот — тот же список с иконками (Select); карточка машины — рядом со списком. Выпуск считается по Σ навыков слотов.
 */
function MachineSlot({ t, row, index, onSlots }: { t: Dict; row: MachineRow; index: number; onSlots: (slots: string[]) => void }) {
  const id = row.slots[index] ?? "";
  const cur = row.options.find((o) => o.id === id);
  const n = fill(t.machineSlotN, { n: index + 1 });
  const options = [
    { id: "", name: t.machineSlotEmpty, title: n },
    ...row.options.map((o) => ({ id: o.id, icon: o.icon, name: o.name, sub: o.years ? `${o.skill} · ${o.years}` : o.skill, title: o.label, detail: <MachineCardView t={t} c={o.card} /> })),
  ];
  return (
    <Select
      class={cur ? "machine-slot" : "machine-slot empty"}
      options={options}
      value={id}
      label={`${n}: ${cur?.label ?? t.machineSlotEmpty}`}
      onPick={(v) => onSlots(row.slots.map((x, i) => (i === index ? v : x)))}
    >
      {cur ? (
        <>
          <Icon icon={cur.icon} alt="" size={40} />
          <span class="slot-name">{cur.name}</span>
          <span class="sel-sub">{cur.skill}</span>
        </>
      ) : (
        <>
          <span class="slot-plus" aria-hidden="true">+</span>
          <span class="slot-name muted">{t.machineSlotEmpty}</span>
        </>
      )}
    </Select>
  );
}

/** Одно здание с техникой: слоты и «Без рабочих». В выбор уходят слоты и производные vehicleId/count (совместимость со старым форматом). */
function Machine({ t, row, onMachine }: { t: Dict; row: MachineRow; onMachine: Props["onMachine"] }) {
  const id = useId();
  const set = (slots: string[], noWorkers = row.noWorkers) => {
    const filled = slots.filter((x) => x !== "");
    onMachine(row.buildingId, { vehicleId: filled[0] ?? "", count: filled.length, noWorkers, slots });
  };
  const first = row.slots.find((x) => x !== "");
  return (
    <div class="machine">
      <span class="named has-tip" title={row.title}>
        <Icon icon={row.icon} alt={row.buildingName} size={32} />
        <span>{row.buildingName}</span>
        <SourceBadges t={t} dlc={row.dlc} horse={row.horse} />
      </span>
      <div class="field">
        <span class="field-label" id={`${id}-slots`}>{t.machineSlots}</span>
        <div class="slots" role="group" aria-labelledby={`${id}-slots`} style={{ "--slots": row.max }}>
          {row.slots.map((_, i) => (
            <MachineSlot key={i} t={t} row={row} index={i} onSlots={set} />
          ))}
        </div>
        {row.max > 1 && first !== undefined && row.slots.some((x) => x !== first) && (
          <button type="button" class="btn slots-fill" onClick={() => set(row.slots.map(() => first))}>{t.machineFillAll}</button>
        )}
      </div>
      <div class="field">
        <label class="switch">
          <input type="checkbox" role="switch" checked={row.noWorkers} aria-describedby={`${id}-nw`} onChange={(e) => set(row.slots, (e.currentTarget as HTMLInputElement).checked)} />
          <span class="switch-track" aria-hidden="true" />
          <span>{t.machineNoWorkers}</span>
        </label>
        <small id={`${id}-nw`} class="muted">{t.machineNoWorkersHint}</small>
      </div>
    </div>
  );
}

/** Вода: качество скважин (очистка — переключатель над таблицей). Текст качества хранится локально, в расчёт уходит только верное значение. */
function Water({ t, water, onWater }: { t: Dict; water: WaterSettings; onWater: Props["onWater"] }) {
  const id = useId();
  const [quality, setQuality] = useState(String(water.quality));
  useEffect(() => setQuality(String(water.quality)), [water.quality]);
  const valid = quality.trim() !== "" && isWaterQuality(Number(quality));
  return (
    <section class="box" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>{t.settingsWaterTitle}</h2>
      <div class="field">
        <label for={`${id}-q`}>{t.settingsWaterQuality}</label>
        <input
          id={`${id}-q`}
          class="water-quality"
          type="number"
          min="0"
          max="100"
          step="1"
          inputMode="decimal"
          value={quality}
          aria-invalid={valid ? "false" : "true"}
          aria-describedby={`${id}-qh`}
          onInput={(e) => {
            const v = (e.currentTarget as HTMLInputElement).value;
            setQuality(v);
            if (v.trim() !== "" && isWaterQuality(Number(v))) onWater({ ...water, quality: Number(v) });
          }}
        />
        <small id={`${id}-qh`} class="muted">{t.settingsWaterQualityHint}</small>
      </div>
    </section>
  );
}

function Chips({ chips, empty }: { chips: FlowChip[]; empty?: string }) {
  if (chips.length === 0) return <span class="muted">{empty}</span>;
  return (
    <span class="chips">
      {chips.map((c) => (
        <span key={c.resource} class="chip" title={c.name}>
          <Icon icon={c.icon} alt={c.name} size={20} />
          <span class="num">{c.perDay}</span>
        </span>
      ))}
    </span>
  );
}

export function Producer({ t, choice, onProducer, onClearProducer }: { t: Dict; choice: ProducerChoice; onProducer: Props["onProducer"]; onClearProducer: Props["onClearProducer"] }) {
  const name = useId();
  return (
    <fieldset class="producer">
      <legend class="named">
        <Icon icon={choice.icon} alt="" size={24} />
        <span>{choice.name}</span>
      </legend>
      {choice.pending && (
        <p class="producer-pending">
          <span>{choice.pending}</span>
          <button type="button" class="btn btn-sm" onClick={() => onClearProducer(choice.resource)}>{t.pendingClear}</button>
        </p>
      )}
      <div class="producer-cards">
        {choice.auto && (
          <label class="pcard">
            <input type="radio" class="sr-only" name={name} value={AUTO_PRODUCER} checked={choice.selected === AUTO_PRODUCER} onChange={() => onProducer(choice.resource, AUTO_PRODUCER)} />
            <span class="pcard-head">
              <span class="pcard-name">
                <span>{t.producerAutoOption}</span>
              </span>
            </span>
            <span class="pcard-row muted">{t.producerAutoOptionHint}</span>
          </label>
        )}
        {choice.options.map((o) => (
          <label key={o.id} class="pcard">
            <input type="radio" class="sr-only" name={name} value={o.id} checked={o.id === choice.selected} onChange={() => onProducer(choice.resource, o.id)} />
            <span class="pcard-head has-tip" title={o.title}>
              <Icon icon={o.icon} alt="" size={40} />
              <span class="pcard-name">
                <span>{o.name}</span>
                {o.recycling && <RecycleBadge t={t} />}
                <SourceBadges t={t} dlc={o.dlc} horse={o.horse} />
                {o.isDefault && <span class="badge badge-muted">{t.producerDefault}</span>}
              </span>
            </span>
            {o.modLine && <span class="pcard-row muted">{o.modLine}</span>}
            <span class="pcard-row">
              <span class="pcard-workers" title={t.colWorkers}>
                <WorkerIcon />
                <span class="sr-only">{t.colWorkers}:</span> {o.workers}
              </span>
            </span>
            <span class="pcard-row">
              <span class="pcard-label">{t.producerIn}</span>
              <Chips chips={o.inputs} empty={t.producerNoInputs} />
            </span>
            <span class="pcard-row">
              <span class="pcard-label">{t.producerOut}</span>
              <Chips chips={o.outputs} />
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Вид таблицы: название здания — иконка и название или только иконка. */
function Table({ t, table, onTable }: { t: Dict; table: TableSettings; onTable: Props["onTable"] }) {
  const id = useId();
  const label: Record<BuildingNameMode, string> = { iconName: t.nameModeIconName, icon: t.nameModeIcon };
  return (
    <section class="box" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>{t.settingsTableTitle}</h2>
      <fieldset class="field">
        <legend class="field-label">{t.settingsBuildingName}</legend>
        <div class="seg">
          {BUILDING_NAME_MODES.map((m) => (
            <label key={m} class="seg-item">
              <input type="radio" name={`${id}-name`} value={m} checked={table.buildingName === m} onChange={() => onTable({ ...table, buildingName: m })} />
              <span>{label[m]}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </section>
  );
}

/** Выбор здания по умолчанию: фиксированный или «меньше всего рабочих». */
function ProducerModeField({ t, mode, onMode }: { t: Dict; mode: ProducerMode; onMode: Props["onProducerMode"] }) {
  const id = useId();
  const label: Record<ProducerMode, string> = { fixed: t.producerModeFixed, minWorkers: t.producerModeMinWorkers };
  return (
    <fieldset class="field">
      <legend class="field-label">{t.producerModeLabel}</legend>
      <div class="seg">
        {PRODUCER_MODES.map((m) => (
          <label key={m} class="seg-item">
            <input type="radio" name={`${id}-mode`} value={m} checked={mode === m} aria-describedby={`${id}-hint`} onChange={() => onMode(m)} />
            <span>{label[m]}</span>
          </label>
        ))}
      </div>
      <small id={`${id}-hint`} class="muted">{t.producerModeHint}</small>
    </fieldset>
  );
}

export function Settings({ t, year, water, onWater, table, onTable, machineRows, producers, producerMode, onProducerMode, changed, onMachine, onProducer, onClearProducer, onReset, mods }: Props) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (changed) setDone(false);
  }, [changed]);
  return (
    <div class="settings">
      <div class="settings-head">
        <div>
          <h2>{t.settingsTitle}</h2>
          <p class="muted">{t.settingsIntro}</p>
        </div>
        <button
          type="button"
          class="btn"
          disabled={!changed}
          onClick={() => {
            onReset();
            setDone(true);
          }}
        >
          {t.settingsReset}
        </button>
        <p class="sr-only" role="status">{done ? t.settingsResetDone : ""}</p>
      </div>

      <Water t={t} water={water} onWater={onWater} />

      <Table t={t} table={table} onTable={onTable} />

      <section class="box" id={MACHINES_ANCHOR} aria-labelledby={`${MACHINES_ANCHOR}-h`} tabIndex={-1}>
        <h2 id={`${MACHINES_ANCHOR}-h`}>{t.machinesTitle}</h2>
        <p class="muted">{t.machinesHint}</p>
        <div class="machines">
          {machineRows.map((r) => (
            <Machine key={r.buildingId} t={t} row={r} onMachine={onMachine} />
          ))}
        </div>
      </section>

      <Mods t={t} {...mods} />

      <section class="box" aria-labelledby="settings-producers-h">
        <h2 id="settings-producers-h">{t.settingsProducersTitle}</h2>
        <p class="muted">{fill(t.settingsProducersHint, { year })}</p>
        <ProducerModeField t={t} mode={producerMode} onMode={onProducerMode} />
        {producers.map((c) => (
          <Producer key={c.resource} t={t} choice={c} onProducer={onProducer} onClearProducer={onClearProducer} />
        ))}
      </section>
    </div>
  );
}
