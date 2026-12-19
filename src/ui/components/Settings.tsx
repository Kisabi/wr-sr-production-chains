// Раздел «Настройки» (2.2c, итерация 6): слева меню разделов (якоря, активный подсвечивается при прокрутке; на узком экране —
// выпадающий список сверху), справа содержимое. Группы: «Общие» — Статистика сохранения, Моды; «Цепочки» — Добыча, Вид таблицы,
// Производители. «Сбросить настройки» — внизу меню.
import type { ComponentChildren } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { DLC_IDS, type DlcId, type MachineChoice, type ProducerMode } from "../../core";
import { fill, type Dict } from "../../i18n";
import {
  AUTO_PRODUCER,
  BUILDING_NAME_MODES,
  filterProducerChoices,
  isWaterQuality,
  PRODUCER_FILTERS,
  PRODUCER_MODES,
  type BuildingNameMode,
  type ProducerChoice,
  type ProducerFilter,
  type TableSettings,
  type WaterSettings,
} from "../settings";
import type { MachineRow } from "../viewModel";
import { ChevronIcon, Icon, WorkerIcon } from "./Icon";
import { Select, type SelectOption } from "./Select";
import { BuildingCardView, MachineCardView } from "./Cards";
import { NeedsDlcBadge, RecycleBadge, SourceBadges } from "./Badges";
import { InfoTip } from "./HoverCard";
import { SettingSwitch } from "./SettingSwitch";
import { Mods, MODS_ANCHOR, type ModsProps } from "./Mods";
import { producerOptions } from "./ProducerSelect";
import { SaveStats, STATS_ANCHOR, type SaveStatsProps } from "./SaveStats";

/** Подраздел «Техника карьеров» внутри «Добычи»: старые ссылки #settings-machines ведут сюда. */
export const MACHINES_ANCHOR = "settings-machines";
export const PRODUCERS_ANCHOR = "settings-producers";
export const MINING_ANCHOR = "settings-mining";
export const TABLE_ANCHOR = "settings-table";
export const WATER_ANCHOR = "settings-water";
export const DLC_ANCHOR = "settings-dlc";
/** Якоря разделов в порядке страницы (меню и прокрутка к разделу по адресу). */
export const SETTINGS_ANCHORS = [STATS_ANCHOR, MODS_ANCHOR, DLC_ANCHOR, MINING_ANCHOR, MACHINES_ANCHOR, WATER_ANCHOR, TABLE_ANCHOR, PRODUCERS_ANCHOR] as const;

interface Props {
  t: Dict;
  year: number;
  water: WaterSettings;
  onWater: (w: WaterSettings) => void;
  table: TableSettings;
  onTable: (t: TableSettings) => void;
  machineRows: MachineRow[];
  /** Все ресурсы с производителями (producerChoices(…, all = true)); фильтр «Есть выбор / Все» — здесь. */
  producers: ProducerChoice[];
  producerMode: ProducerMode;
  onProducerMode: (m: ProducerMode) => void;
  /** «Здания модов в автовыборе» и «Гужевые здания в автовыборе» — правило автовыбора, раздел «Производители». */
  modsInAuto: boolean;
  onModsInAuto: (on: boolean) => void;
  horseInAuto: boolean;
  onHorseInAuto: (on: boolean) => void;
  /** «Какие DLC есть»: включённые DLC (Settings.dlcs) и переключатель. */
  dlcs: readonly DlcId[];
  onDlc: (dlc: DlcId, on: boolean) => void;
  /** Есть ли что сбрасывать. */
  changed: boolean;
  onMachine: (buildingId: string, choice: MachineChoice) => void;
  onProducer: (resource: string, buildingId: string) => void;
  /** «Снять выбор»: убрать запись «в ожидании» у ресурса. */
  onClearProducer: (resource: string) => void;
  onReset: () => void;
  mods: Omit<ModsProps, "t">;
  stats: Omit<SaveStatsProps, "t">;
}


// ---------------------------------------------------------------------------
// Добыча: техника карьеров и качество воды скважин
// ---------------------------------------------------------------------------

/**
 * Слот техники: по слоту на каждое место ($WORKING_VEHICLES_NEEDED), в каждый можно поставить свою модель или оставить пустым.
 * Название машины — всегда в две строки (лишнее — многоточие, полное — в подсказке), слоты одной высоты.
 */
function MachineSlot({ t, row, index, onSlots }: { t: Dict; row: MachineRow; index: number; onSlots: (slots: string[]) => void }) {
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
      label={`${n}: ${cur?.label ?? t.machineSlotEmpty}`}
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
          <span class="slot-name muted">{t.machineSlotEmpty}</span>
        </>
      )}
    </Select>
  );
}

/** Одно здание с техникой: шапка (иконка, название, работники значком и числом), слоты, «Без работников» — строки общей сетки. */
function Machine({ t, row, onMachine }: { t: Dict; row: MachineRow; onMachine: Props["onMachine"] }) {
  const id = useId();
  const set = (slots: string[], noWorkers = row.noWorkers) => {
    const filled = slots.filter((x) => x !== "");
    onMachine(row.buildingId, { vehicleId: filled[0] ?? "", count: filled.length, noWorkers, slots });
  };
  const first = row.slots.find((x) => x !== "");
  return (
    <div class="machine">
      <div class="machine-head has-tip" title={row.title}>
        <Icon icon={row.icon} alt={row.buildingName} size={32} />
        <span class="machine-title">
          <span class="machine-name">
            {row.buildingName}
            <SourceBadges t={t} dlc={row.dlc} horse={row.horse} compact />
          </span>
          <span class="machine-workers">
            <WorkerIcon />
            <span class="sr-only">{t.colWorkers}:</span> {row.workers}
          </span>
        </span>
      </div>
      <div class="field">
        <span class="field-label" id={`${id}-slots`}>{t.machineSlots}</span>
        <div class="slots" role="group" aria-labelledby={`${id}-slots`} style={{ "--slots": row.max }}>
          {row.slots.map((_, i) => (
            <MachineSlot key={i} t={t} row={row} index={i} onSlots={set} />
          ))}
        </div>
        {row.max > 1 && first !== undefined && row.slots.some((x) => x !== first) && (
          <button type="button" class="btn btn-sm slots-fill" onClick={() => set(row.slots.map(() => first))}>{t.machineFillAll}</button>
        )}
      </div>
      <SettingSwitch label={t.machineNoWorkers} hint={t.machineNoWorkersHint} checked={row.noWorkers} onChange={(on) => set(row.slots, on)} />
      {row.warning && <p class="producer-pending">{row.warning}</p>}
    </div>
  );
}

/** Качество воды скважин: узкое поле с «%» (как «Богатство залежей»). Текст хранится локально, в расчёт уходит только верное значение. */
function WaterQuality({ t, water, onWater }: { t: Dict; water: WaterSettings; onWater: Props["onWater"] }) {
  const id = useId();
  const [quality, setQuality] = useState(String(water.quality));
  useEffect(() => setQuality(String(water.quality)), [water.quality]);
  const valid = quality.trim() !== "" && isWaterQuality(Number(quality));
  return (
    <div class="field">
      <span class="field-inline">
        <label class="field-label" for={`${id}-q`}>{t.settingsWaterQuality}</label>
        <InfoTip text={t.settingsWaterQualityHint} label={t.settingsWaterQuality} />
      </span>
      <span class="input-suffix input-narrow">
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
          onInput={(e) => {
            const v = (e.currentTarget as HTMLInputElement).value;
            setQuality(v);
            if (v.trim() !== "" && isWaterQuality(Number(v))) onWater({ ...water, quality: Number(v) });
          }}
        />
        <span class="suffix" aria-hidden="true">%</span>
      </span>
    </div>
  );
}

function Mining({ t, water, onWater, machineRows, onMachine }: Pick<Props, "t" | "water" | "onWater" | "machineRows" | "onMachine">) {
  return (
    <section class="box settings-section" id={MINING_ANCHOR} aria-labelledby={`${MINING_ANCHOR}-h`} tabIndex={-1}>
      <h2 id={`${MINING_ANCHOR}-h`}>{t.settingsMiningTitle}</h2>
      <div id={MACHINES_ANCHOR} class="settings-sub" aria-labelledby={`${MACHINES_ANCHOR}-h`} role="group" tabIndex={-1}>
        <h3 id={`${MACHINES_ANCHOR}-h`}>{t.machinesTitle}</h3>
        <p class="hint">{t.machinesHintShort}</p>
        <div class="machines">
          {machineRows.map((r) => (
            <Machine key={r.buildingId} t={t} row={r} onMachine={onMachine} />
          ))}
        </div>
      </div>
      <div id={WATER_ANCHOR} class="settings-sub" aria-labelledby={`${WATER_ANCHOR}-h`} role="group" tabIndex={-1}>
        <h3 id={`${WATER_ANCHOR}-h`}>{t.settingsWaterTitle}</h3>
        <WaterQuality t={t} water={water} onWater={onWater} />
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Производители
// ---------------------------------------------------------------------------

/** Пункты списка: «Авто» (режим «меньше всего работников»), затем здания; у здания по умолчанию — метка. */
function choiceOptions(t: Dict, choice: ProducerChoice): SelectOption[] {
  const opts = producerOptions(t, choice.options).map((o, i) =>
    choice.options[i]!.isDefault ? { ...o, badges: <>{o.badges}<span class="badge badge-muted">{t.producerDefault}</span></> } : o,
  );
  return choice.auto ? [{ id: AUTO_PRODUCER, name: t.producerAutoOption, sub: t.producerAutoOptionHint }, ...opts] : opts;
}

/** Здание на кнопке списка и в строке «только просмотр»: иконка, название, метки, работники значком и числом. */
function OptionFace({ t, o }: { t: Dict; o: ProducerChoice["options"][number] }) {
  return (
    <>
      <Icon icon={o.icon} alt="" size={24} />
      <span class="prod-face-name">{o.name}</span>
      {o.recycling && <RecycleBadge t={t} />}
      <SourceBadges t={t} dlc={o.dlc} horse={o.horse} compact />
      {o.needsDlc && <NeedsDlcBadge t={t} dlc={o.needsDlc} />}
      <span class="sel-workers">
        <WorkerIcon />
        <span class="sr-only">{t.colWorkers}:</span> {o.side?.workers ?? o.workers}
      </span>
    </>
  );
}

/**
 * Строка ресурса: иконка и название (кнопка раскрытия карточек зданий), метка «изменено», текущий выбор — выпадающий список
 * (у ресурса с одним производителем — только здание). Карточки зданий — по раскрытию, только просмотр; выбор — в списке.
 */
export function Producer({ t, choice, onProducer, onClearProducer, initialOpen = false }: {
  t: Dict;
  choice: ProducerChoice;
  onProducer: Props["onProducer"];
  onClearProducer: Props["onClearProducer"];
  /** Открыть карточки сразу (тесты разметки без DOM). */
  initialOpen?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(initialOpen);
  const cur = choice.options.find((o) => o.id === choice.selected);
  const curName = cur?.name ?? t.producerAutoOption;
  const cards = choice.options.filter((o) => o.card);
  return (
    <li class={choice.single ? "prod-row prod-single" : "prod-row"}>
      <div class="prod-line">
        <button type="button" class="prod-toggle" aria-expanded={open} aria-controls={`${id}-cards`} aria-label={fill(t.producerShowCards, { name: choice.name })} onClick={() => setOpen(!open)}>
          <span class="prod-chevron"><ChevronIcon /></span>
          <Icon icon={choice.icon} alt="" size={24} />
          <span class="prod-name">{choice.name}</span>
        </button>
        {choice.changed && <span class="badge badge-changed" title={t.producerChangedHint}>{t.producerChanged}</span>}
        <span class="prod-pick">
          {choice.single && cur ? (
            <span class="prod-static" title={cur.title}><OptionFace t={t} o={cur} /></span>
          ) : (
            <Select class="prod-select" options={choiceOptions(t, choice)} value={choice.selected} label={fill(t.producerOf, { resource: choice.name, building: curName })} onPick={(v) => onProducer(choice.resource, v)}>
              {cur ? <OptionFace t={t} o={cur} /> : <span class="prod-face-name">{t.producerAutoOption}</span>}
            </Select>
          )}
        </span>
      </div>
      {choice.pending && (
        <p class="producer-pending">
          <span>{choice.pending}</span>
          <button type="button" class="btn btn-sm" onClick={() => onClearProducer(choice.resource)}>{t.pendingClear}</button>
        </p>
      )}
      {open && (
        <ul id={`${id}-cards`} class="prod-cards" aria-label={fill(t.producerShowCards, { name: choice.name })}>
          {cards.map((o) => (
            <li key={o.id} class={o.id === choice.selected ? "prod-card is-selected" : "prod-card"}>
              {o.id === choice.selected && <span class="badge prod-card-mark">✓ {t.producerSelected}</span>}
              {o.isDefault && <span class="badge badge-muted prod-card-def">{t.producerDefault}</span>}
              <BuildingCardView t={t} c={o.card!} />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** Раздел «Какие DLC есть» (S-79, группа «Общие»): два переключателя; cwc — бесплатные обновления, не DLC. Названия DLC не переводятся. */
function Dlcs({ t, dlcs, onDlc }: Pick<Props, "t" | "dlcs" | "onDlc">) {
  const hint: Record<DlcId, string> = { dlc3: t.dlcEarlyStartHint, dlc5: t.dlcSpaceProgramHint };
  const label: Record<DlcId, string> = { dlc3: t.dlcEarlyStart, dlc5: t.dlcSpaceProgram };
  return (
    <section class="box settings-section" id={DLC_ANCHOR} aria-labelledby={`${DLC_ANCHOR}-h`} tabIndex={-1}>
      <h2 id={`${DLC_ANCHOR}-h`}>{t.settingsDlcTitle}</h2>
      <p class="hint">{t.settingsDlcIntro}</p>
      {DLC_IDS.map((d) => (
        <SettingSwitch key={d} label={label[d]} hint={hint[d]} checked={dlcs.includes(d)} onChange={(on) => onDlc(d, on)} />
      ))}
    </section>
  );
}

function Producers(p: Pick<Props, "t" | "year" | "producers" | "producerMode" | "onProducerMode" | "modsInAuto" | "onModsInAuto" | "horseInAuto" | "onHorseInAuto" | "onProducer" | "onClearProducer">) {
  const { t } = p;
  const id = useId();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ProducerFilter>("choice");
  const list = filterProducerChoices(p.producers, query, filter);
  const modeLabel: Record<ProducerMode, string> = { fixed: t.producerModeFixed, minWorkers: t.producerModeMinWorkers };
  const filterLabel: Record<ProducerFilter, string> = { choice: t.producerFilterChoice, all: t.producerFilterAll };
  return (
    <section class="box settings-section" id={PRODUCERS_ANCHOR} aria-labelledby={`${PRODUCERS_ANCHOR}-h`} tabIndex={-1}>
      <h2 id={`${PRODUCERS_ANCHOR}-h`}>{t.settingsProducersTitle}</h2>
      <p class="hint">{fill(t.settingsProducersHint, { year: p.year })}</p>
      <fieldset class="field">
        <legend class="field-label field-inline">
          {t.producerModeLabel}
          <InfoTip text={t.producerModeHint} label={t.producerModeLabel} />
        </legend>
        <div class="seg">
          {PRODUCER_MODES.map((m) => (
            <label key={m} class="seg-item">
              <input type="radio" name={`${id}-mode`} value={m} checked={p.producerMode === m} aria-describedby={`${id}-mode-hint`} onChange={() => p.onProducerMode(m)} />
              <span>{modeLabel[m]}</span>
            </label>
          ))}
        </div>
        <small id={`${id}-mode-hint`} class="hint">{p.producerMode === "fixed" ? t.producerModeFixedShort : t.producerModeMinWorkersShort}</small>
      </fieldset>
      <SettingSwitch label={t.modsInAuto} hint={t.modsInAutoHint} checked={p.modsInAuto} onChange={p.onModsInAuto} />
      <SettingSwitch label={t.horseInAuto} hint={t.horseInAutoHint} checked={p.horseInAuto} onChange={p.onHorseInAuto} />

      <div class="prod-tools">
        <input type="search" class="prod-search" placeholder={t.producerSearch} aria-label={t.producerSearch} value={query}
          onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)} />
        <fieldset class="prod-filter">
          <legend class="sr-only">{t.producerFilterLabel}</legend>
          <div class="seg">
            {PRODUCER_FILTERS.map((f) => (
              <label key={f} class="seg-item">
                <input type="radio" name={`${id}-filter`} value={f} checked={filter === f} onChange={() => setFilter(f)} />
                <span>{filterLabel[f]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {filter === "all" && <small class="hint">{t.producerFilterAllHint}</small>}
      </div>
      <p class="sr-only" role="status">{list.length === 0 ? t.producerNotFound : ""}</p>
      {list.length === 0 ? (
        <p class="hint" aria-hidden="true">{t.producerNotFound}</p>
      ) : (
        <ul class="prod-list" aria-label={t.producerListLabel}>
          {list.map((c) => (
            <Producer key={c.resource} t={t} choice={c} onProducer={p.onProducer} onClearProducer={p.onClearProducer} />
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Вид таблицы
// ---------------------------------------------------------------------------

/** Название здания в таблице: иконка и название или только иконка. */
function Table({ t, table, onTable }: { t: Dict; table: TableSettings; onTable: Props["onTable"] }) {
  const id = useId();
  const label: Record<BuildingNameMode, string> = { iconName: t.nameModeIconName, icon: t.nameModeIcon };
  return (
    <section class="box settings-section" id={TABLE_ANCHOR} aria-labelledby={`${TABLE_ANCHOR}-h`} tabIndex={-1}>
      <h2 id={`${TABLE_ANCHOR}-h`}>{t.settingsTableTitle}</h2>
      <fieldset class="field">
        <legend class="field-label field-inline">
          {t.settingsBuildingName}
          <InfoTip text={t.nameModeAutoHint} label={t.settingsBuildingName} />
        </legend>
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

// ---------------------------------------------------------------------------
// Меню разделов
// ---------------------------------------------------------------------------

interface NavItem {
  id: string;
  title: string;
  /** Подразделы: пункты второго уровня под разделом. */
  sub?: NavItem[];
}

/** Раздел, у которого заголовок уже прошёл верх окна (с запасом); внизу страницы — последний. */
function activeSection(ids: string[]): string {
  let cur = ids[0]!;
  for (const id of ids) {
    const el = document.getElementById(id);
    if (el && el.getBoundingClientRect().top <= 96) cur = id;
  }
  const doc = document.documentElement;
  if (window.innerHeight + window.scrollY >= doc.scrollHeight - 2) cur = ids[ids.length - 1]!;
  return cur;
}

function goTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ block: "start" });
  el.focus({ preventScroll: true });
  history.replaceState(null, "", `#${id}`);
}

function useActiveSection(ids: string[]): [string, (id: string) => void] {
  const [active, setActive] = useState(() => {
    const h = typeof location === "undefined" ? "" : location.hash.slice(1);
    return ids.includes(h) ? h : h === MACHINES_ANCHOR ? MINING_ANCHOR : ids[0]!;
  });
  // После перехода из меню подсветка — у выбранного раздела, даже если он короче окна (внизу страницы).
  const pinned = useRef(0);
  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (Date.now() < pinned.current) return;
        setActive(activeSection(ids));
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [ids.join(" ")]);
  const jump = (id: string) => {
    pinned.current = Date.now() + 400;
    setActive(id);
    goTo(id);
  };
  return [active, jump];
}

/** Заголовок группы на странице («Общие», «Цепочки»): крупная подпись и линия во всю ширину. */
function GroupHead({ title }: { title: string }) {
  return (
    <div class="settings-group-head" role="presentation">
      <span>{title}</span>
    </div>
  );
}

function NavLink({ x, active, onJump }: { x: NavItem; active: string; onJump: (id: string) => void }) {
  return (
    <a
      href={`#${x.id}`}
      aria-current={active === x.id ? "true" : undefined}
      onClick={(e) => {
        e.preventDefault();
        onJump(x.id);
      }}
    >
      {x.title}
    </a>
  );
}

function Nav({ t, groups, active, onJump, reset }: { t: Dict; groups: { title: string; items: NavItem[] }[]; active: string; onJump: (id: string) => void; reset: () => ComponentChildren }) {
  const id = useId();
  return (
    <aside class="settings-aside">
      <nav class="settings-nav" aria-label={t.settingsNavLabel}>
        {groups.map((g, i) => (
          <div key={g.title} class="settings-nav-group">
            <p class="settings-nav-title" id={`${id}-g${i}`}>{g.title}</p>
            <ul aria-labelledby={`${id}-g${i}`}>
              {g.items.map((x) => (
                <li key={x.id}>
                  <NavLink x={x} active={active} onJump={onJump} />
                  {x.sub && (
                    <ul class="settings-nav-sub">
                      {x.sub.map((y) => (
                        <li key={y.id}>
                          <NavLink x={y} active={active} onJump={onJump} />
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <label class="settings-jump">
        <span class="sr-only">{t.settingsNavSelect}</span>
        <select value={active} onChange={(e) => onJump((e.currentTarget as HTMLSelectElement).value)}>
          {groups.map((g) => (
            <optgroup key={g.title} label={g.title}>
              {g.items.flatMap((x) => [x, ...(x.sub ?? []).map((y) => ({ ...y, title: `— ${y.title}` }))]).map((x) => (
                <option key={x.id} value={x.id}>{x.title}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <div class="settings-reset settings-reset-side">{reset()}</div>
    </aside>
  );
}

export function Settings(p: Props) {
  const { t, changed, onReset } = p;
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (changed) setDone(false);
  }, [changed]);
  const groups = [
    { title: t.settingsGroupGeneral, items: [{ id: STATS_ANCHOR, title: t.statsTitle }, { id: MODS_ANCHOR, title: t.modsTitle }, { id: DLC_ANCHOR, title: t.settingsDlcTitle }] },
    { title: t.settingsGroupChains, items: [{ id: MINING_ANCHOR, title: t.settingsMiningTitle, sub: [{ id: MACHINES_ANCHOR, title: t.machinesTitle }, { id: WATER_ANCHOR, title: t.settingsWaterTitle }] }, { id: TABLE_ANCHOR, title: t.settingsTableTitle }, { id: PRODUCERS_ANCHOR, title: t.settingsProducersTitle }] },
  ];
  const [active, jump] = useActiveSection(groups.flatMap((g) => g.items.flatMap((x) => [x.id, ...(x.sub ?? []).map((y) => y.id)])));
  const reset = () => (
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
  );
  return (
    <div class="settings">
      <div class="settings-head">
        <h2>{t.settingsTitle}</h2>
        <p class="hint">{t.settingsIntro}</p>
      </div>
      <div class="settings-grid">
        <Nav t={t} groups={groups} active={active} onJump={jump} reset={reset} />
        <div class="settings-content">
          <GroupHead title={t.settingsGroupGeneral} />
          <SaveStats t={t} {...p.stats} />
          <Mods t={t} {...p.mods} />
          <Dlcs t={t} dlcs={p.dlcs} onDlc={p.onDlc} />
          <GroupHead title={t.settingsGroupChains} />
          <Mining t={t} water={p.water} onWater={p.onWater} machineRows={p.machineRows} onMachine={p.onMachine} />
          <Table t={t} table={p.table} onTable={p.onTable} />
          <Producers {...p} />
          <div class="settings-reset settings-reset-bottom">{reset()}</div>
        </div>
      </div>
      <p class="sr-only" role="status">{done ? t.settingsResetDone : ""}</p>
    </div>
  );
}
