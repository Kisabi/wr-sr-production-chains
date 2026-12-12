// Режим ресурса в цепочке: «Производить» / «Уже есть» / «Импорт». Кнопка рядом с «Без излишков» (строка таблицы «Здания»,
// колонка «Режим» вкладки «Ресурсы») и всплывающее окно с выбором режима. Слой в <body> (портал), position: fixed, как у
// выбора ресурса цели (ResourcePopover): прокрутка таблицы его не обрезает. Esc закрывает и возвращает фокус на кнопку,
// щелчок мимо закрывает, Tab за край окна закрывает с возвратом фокуса.
// Режимы к цели не применяются: у целей кнопки нет (решает вызывающий).
import { createPortal } from "preact/compat";
import { useId, useLayoutEffect, useRef, useState } from "preact/hooks";
import { fill, type Dict } from "../../i18n";
import { anchorOutOfView, POP_EDGE, POP_GAP } from "../popover";
import { modeOf, type ModeEntry, type ResourceMode, type ResourceModes } from "../targets";
import { BoxIcon, FactoryIcon, ImportIcon, Icon } from "./Icon";

/** Действия над режимами ресурсов: передаются таблице, блокам под ней и схеме одним набором. */
export interface ModeActions {
  /** Ручные записи. */
  modes: ResourceModes;
  /** «Уже есть» из статистики (автозаполнение вкл.): ресурс → остаток в день; выкл. — пусто. */
  stats: Readonly<Record<string, number>>;
  /** Число для показа по языку интерфейса («5,81»). */
  format: (v: number) => string;
  /** Ресурсы целей: у них режима нет. */
  goals: ReadonlySet<string>;
  /** Ресурсы без производителя в данных: режим по умолчанию «Импорт» (noProducerResources); нет — у всех «Производить». */
  noProducer?: ReadonlySet<string>;
  /** Цели с «покрывает нужды цепочки» (ресурсы). */
  covers?: ReadonlySet<string>;
  /** Цели, которые ввозятся из-за выключенного DLC: ресурс → подсказка; флажок «покрывает нужды» у них неактивен (S-111). */
  coversDlc?: ReadonlyMap<string, string>;
  /** Переключить «покрывает нужды цепочки» у цели с этим ресурсом. */
  onCovers?: (resource: string, on: boolean) => void;
  /** «Сбросить режимы вне цепочки» (S-60): убрать записи режима у этих ресурсов (группа «Не в цепочке»); остальные записи не трогаются. */
  onResetOutside?: (resources: string[]) => void;
  /** null — записи нет (действует статистика или режим по умолчанию). */
  onMode: (resource: string, entry: ModeEntry | null) => void;
}

/** Режим по умолчанию (без записи и без статистики): «Импорт» у ресурса без производителя, иначе «Производить». */
export const defaultMode = (a: Pick<ModeActions, "noProducer">, resource: string): ResourceMode => (a.noProducer?.has(resource) ? "import" : "build");

/** Действующий режим: ручная запись → «Уже есть» из статистики → режим по умолчанию. */
export const effectiveMode = (a: Pick<ModeActions, "modes" | "stats" | "noProducer">, resource: string): ResourceMode =>
  a.modes[resource] ? modeOf(a.modes, resource) : a.stats[resource] !== undefined ? "existing" : defaultMode(a, resource);

const MODE_ICON: Record<ResourceMode, () => preact.JSX.Element> = { build: FactoryIcon, existing: BoxIcon, import: ImportIcon };

export const modeName = (t: Dict, m: ResourceMode): string => (m === "build" ? t.modeBuild : m === "existing" ? t.modeExisting : t.modeImport);

const MODE_HINT = { build: "modeBuildHint", existing: "modeExistingHint", import: "modeImportHint" } as const;

const POP_WIDTH = 320;
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface ButtonProps {
  t: Dict;
  actions: ModeActions;
  resource: string;
  /** Название ресурса (для подписей) и его иконка. */
  name: string;
  icon?: string;
  /** Единица в поле «Сколько есть»: «т/день» или «м³/сут.». */
  unit: string;
  /** Кнопка с подписью режима (колонка «Режим»); нет — только значок. */
  labeled?: boolean;
  /** Весь спрос покрыт запасом: подпись «Своё, ветка не строится». */
  branchOff?: boolean;
}

/** Кнопка режима ресурса; нет у целей. Подсвечена, когда режим не «Производить». */
export function ModeButton({ t, actions, resource, name, icon, unit, labeled, branchOff }: ButtonProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const id = useId();
  if (actions.goals.has(resource)) return null;
  const mode = effectiveMode(actions, resource);
  const I = MODE_ICON[mode];
  const off = mode === "existing" && branchOff === true;
  // Полная подпись — в aria-label и title; на кнопке «Своё, всё»: кнопка одной ширины во всех строках (2.2c, итерация 3).
  const label = off ? t.modeBranchOff : modeName(t, mode);
  const shown = off ? t.modeBranchOffShort : label;
  return (
    <>
      <button
        ref={ref}
        type="button"
        class={`${labeled ? "mode-btn mode-btn-text" : "exact-btn mode-btn"}${mode === "build" ? "" : " on"}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={fill(t.modeOpen, { resource: name, mode: label })}
        title={`${label}. ${t[MODE_HINT[mode]]}`}
        onClick={() => setOpen((o) => !o)}
      >
        <I />
        {labeled && <span class="mode-btn-label" aria-hidden="true">{shown}</span>}
      </button>
      {open && (
        <ModePopover
          t={t}
          id={id}
          anchor={ref}
          resource={resource}
          name={name}
          icon={icon}
          unit={unit}
          entry={actions.modes[resource]}
          defaultMode={defaultMode(actions, resource)}
          statsAmount={actions.stats[resource]}
          format={actions.format}
          onChange={(e) => actions.onMode(resource, e)}
          onClose={(focus) => {
            setOpen(false);
            if (focus) ref.current?.focus();
          }}
        />
      )}
    </>
  );
}

interface PopProps {
  t: Dict;
  id: string;
  anchor: { current: HTMLElement | null };
  resource: string;
  name: string;
  icon?: string;
  unit: string;
  entry: ModeEntry | undefined;
  /** Режим без записи и без статистики: «Импорт» у ресурса без производителя, иначе «Производить». */
  defaultMode?: ResourceMode;
  /** Остаток из статистики для ресурса; нет — статистики нет или автозаполнение выкл. */
  statsAmount?: number;
  format: (v: number) => string;
  onChange: (entry: ModeEntry | null) => void;
  onClose: (focusAnchor: boolean) => void;
}

export function ModePopover({ t, id, anchor, name, icon, unit, entry, defaultMode: byDefault = "build", statsAmount, format, onChange, onClose }: PopProps) {
  const pop = useRef<HTMLDivElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const uid = useId();
  const statsValue = statsAmount !== undefined ? format(statsAmount) : undefined;
  const fromStats = entry === undefined && statsAmount !== undefined;
  const mode: ResourceMode = entry?.mode ?? (fromStats ? "existing" : byDefault);
  // Число из статистики показывается в поле «Часть»; правка делает запись ручной.
  const existing = entry?.mode === "existing" ? entry : fromStats ? { mode: "existing" as const, amount: String(statsAmount), all: false } : undefined;

  const place = () => {
    const a = anchor.current;
    const el = pop.current;
    if (!a || !el) return;
    const view = { width: window.innerWidth, height: window.innerHeight };
    const box = a.getBoundingClientRect();
    if (anchorOutOfView(box, view)) return onClose(false);
    const width = Math.min(POP_WIDTH, view.width - 2 * POP_EDGE);
    el.style.width = `${width}px`;
    el.style.left = `${Math.max(POP_EDGE, Math.min(box.left, view.width - width - POP_EDGE))}px`;
    const h = el.offsetHeight;
    if (box.bottom + POP_GAP + h + POP_EDGE <= view.height || box.top - POP_GAP - h - POP_EDGE < 0) {
      el.style.top = `${Math.max(POP_EDGE, Math.min(box.bottom + POP_GAP, view.height - h - POP_EDGE))}px`;
      el.style.bottom = "auto";
    } else {
      el.style.top = "auto";
      el.style.bottom = `${view.height - box.top + POP_GAP}px`;
    }
    el.style.visibility = "visible";
  };

  // До отрисовки: положение и показ — раньше, чем элемент возьмёт фокус.
  useLayoutEffect(() => {
    place();
    (pop.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? pop.current)?.focus();
  }, []);
  // Смена режима меняет высоту окна (поле числа): положение пересчитывается.
  useLayoutEffect(place, [mode]);

  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose(true);
    };
    const onDown = (e: PointerEvent) => {
      const el = e.target as Node;
      if (pop.current?.contains(el) || anchor.current?.contains(el)) return;
      onClose(false);
    };
    const onScroll = (e: Event) => {
      if (!pop.current?.contains(e.target as Node)) place();
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", place);
    };
  }, []);

  const onTab = (e: KeyboardEvent) => {
    if (e.key !== "Tab" || !pop.current) return;
    const items = [...pop.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (items.length === 0 || (e.shiftKey ? i <= 0 : i === items.length - 1)) {
      e.preventDefault();
      onClose(true);
    }
  };

  // Число и «Всё» запоминаются, пока окно открыто: смена режима туда и обратно их не стирает.
  const [last, setLast] = useState<{ amount: string; all: boolean }>({ amount: existing?.amount ?? "", all: existing?.all ?? false });
  const pick = (m: ResourceMode) => {
    if (m === mode) return;
    // Режим, совпавший с действующим без записи, записи не требует; «Производить» поверх статистики или умолчания «Импорт» —
    // ручная запись, иначе статистика вернёт число, а умолчание — импорт.
    if (m === "build") onChange(statsValue !== undefined || byDefault !== "build" ? { mode: "build" } : null);
    else if (m === "import") onChange(statsValue === undefined && byDefault === "import" ? null : { mode: "import" });
    else if (statsValue !== undefined && last.amount === "" && !last.all) onChange(null);
    else onChange({ mode: "existing", ...last });
    if (m === "existing") setTimeout(() => amountRef.current?.focus(), 0);
  };
  // Правка числа или выбор «Часть» / «Всё» — ручная запись.
  const patch = (p: Partial<{ amount: string; all: boolean }>) => {
    if (!existing) return;
    const next = { amount: existing.amount, all: existing.all, ...p };
    setLast(next);
    onChange({ mode: "existing", ...next });
  };
  // «↺ из статистики»: ручная запись убирается, действует остаток из статистики.
  const toStats = () => {
    setLast({ amount: "", all: false });
    onChange(null);
  };

  const modes: ResourceMode[] = ["build", "existing", "import"];
  const node = (
    <div ref={pop} id={id} class="mode-pop" role="dialog" aria-label={fill(t.modeDialog, { resource: name })} tabIndex={-1} onKeyDown={onTab}>
      <div class="mode-head named">
        <Icon icon={icon} alt="" size={24} />
        <strong>{name}</strong>
      </div>
      <div class="mode-seg" role="radiogroup" aria-label={t.modeGroup}>
        {modes.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={m === mode}
            class={m === mode ? "mode-opt on" : "mode-opt"}
            onClick={() => pick(m)}
            onKeyDown={(e) => {
              // Стрелки — как у радиогруппы.
              const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
              if (d === 0) return;
              e.preventDefault();
              const next = modes[(modes.indexOf(m) + d + modes.length) % modes.length]!;
              pick(next);
              setTimeout(() => pop.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus(), 0);
            }}
          >
            {modeName(t, m)}
          </button>
        ))}
      </div>
      <p class="mode-hint">{t[MODE_HINT[mode]]}</p>
      {existing && (
        <div class="mode-existing" role="radiogroup" aria-label={t.modeExisting}>
          <div class="mode-part">
            <label class="mode-radio">
              <input type="radio" name={`${uid}-amount-kind`} checked={!existing.all} onChange={() => patch({ all: false })} />
              <span>{t.modePart}</span>
            </label>
            <input
              ref={amountRef}
              id={`${uid}-amount`}
              type="text"
              inputMode="decimal"
              autocomplete="off"
              aria-label={fill(t.modeAmount, { unit })}
              value={existing.amount}
              disabled={existing.all}
              title={t.modePartHint}
              onInput={(e) => patch({ amount: (e.currentTarget as HTMLInputElement).value })}
            />
            <span class="mode-unit">{unit}</span>
          </div>
          <label class="mode-radio" title={t.modeAllHint}>
            <input type="radio" name={`${uid}-amount-kind`} checked={existing.all} aria-describedby={`${uid}-all`} onChange={() => patch({ all: true })} />
            <span>{t.modeAllBranch}</span>
            <span id={`${uid}-all`} class="sr-only">{t.modeAllHint}</span>
          </label>
        </div>
      )}
      {statsValue !== undefined && (
        <p class="mode-hint mode-stats">
          {fromStats ? fill(t.modeSrcStats, { value: statsValue }) : fill(mode === "build" ? t.modeBuildManual : t.modeSrcManual, { value: statsValue })}
          {!fromStats && (
            <button type="button" class="link-btn" title={fill(t.resFromStatsHint, { value: statsValue })} onClick={toStats}>{t.resFromStats}</button>
          )}
        </p>
      )}
    </div>
  );
  return typeof document === "undefined" ? node : createPortal(node, document.body);
}
