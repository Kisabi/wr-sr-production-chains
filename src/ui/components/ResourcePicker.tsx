// Выбор ресурса по тематическим группам.
// Клавиатура: стрелки — по сетке (вверх/вниз — по положению на экране, сетка переносится),
// Home/End — края, Enter/пробел — выбор. Из поля поиска: ↓ — в сетку, Enter — первый найденный.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { fill, type Dict } from "../../i18n";
import { searchKey } from "../names";
import { Icon } from "./Icon";
import { useHoverCard } from "./HoverCard";
import type { JSX } from "preact";

export interface ResourceOption {
  id: string;
  name: string;
  otherName?: string;
  icon?: string;
}

export interface ResourceGroupView {
  key: string;
  title: string;
  options: ResourceOption[];
}

interface Props {
  t: Dict;
  label: string;
  groups: ResourceGroupView[];
  value: string;
  onChange: (id: string) => void;
  /** Фокус в поле поиска при появлении (в поповере). */
  autoFocus?: boolean;
}

/** Ближайшая кнопка в соседнем ряду или столбце по положению на экране. */
function neighbourRow(els: HTMLElement[], from: HTMLElement, dir: 1 | -1, horizontal: boolean): HTMLElement | undefined {
  const bounds = (el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    return horizontal ? { axis: rect.left, cross: rect.top, size: rect.width } : { axis: rect.top, cross: rect.left, size: rect.height };
  };
  const cur = bounds(from);
  const candidates = els.map((el) => ({ el, ...bounds(el) }))
    .filter(({ axis }) => (axis - cur.axis) * dir > cur.size / 2);
  candidates.sort((a, b) => (a.axis - b.axis) * dir || Math.abs(a.cross - cur.cross) - Math.abs(b.cross - cur.cross));
  return candidates[0]?.el;
}

export function layoutResourceColumns(grid: HTMLElement): void {
  grid.style.removeProperty("grid-auto-flow");
  grid.style.removeProperty("grid-template-rows");
  const count = grid.querySelectorAll(".rpick-item").length;
  const tracks = getComputedStyle(grid).gridTemplateColumns.match(/\d+(?:\.\d+)?px/g);
  if (!count || !tracks?.length) return;
  grid.style.gridTemplateRows = `repeat(${Math.ceil(count / tracks.length)}, auto)`;
  grid.style.gridAutoFlow = "column";
}

export function ResourcePicker({ t, label, groups, value, onChange, autoFocus }: Props) {
  const uid = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string | null>(null);
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) searchRef.current?.focus();
  }, []);

  const shown = useMemo(() => {
    const q = searchKey(query.trim());
    if (!q) return groups;
    return groups
      .map((g) => ({ ...g, options: g.options.filter((o) => [o.name, o.otherName, o.id].some((value) => value && searchKey(value).includes(q))) }))
      .filter((g) => g.options.length > 0);
  }, [groups, query]);
  const flat = shown.flatMap((g) => g.options);
  const grid = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (grid.current) layoutResourceColumns(grid.current); }, [flat.length]);

  const selected = groups.flatMap((group) => group.options).find((option) => option.id === value);

  // Roving tabindex: в сетку попадает один Tab — на активную, выбранную или первую видимую иконку.
  const tabbable = flat.some((o) => o.id === active) ? active : flat.some((o) => o.id === value) ? value : flat[0]?.id;

  const focus = (id: string | undefined) => {
    if (id === undefined) return;
    setActive(id);
    refs.current.get(id)?.focus();
  };

  const onGridKey = (e: KeyboardEvent) => {
    const cur = (e.target as HTMLElement).closest<HTMLElement>("[data-id]");
    const i = flat.findIndex((o) => o.id === cur?.dataset.id);
    if (!cur || i < 0) return;
    let next: string | undefined;
    switch (e.key) {
      case "ArrowRight":
      case "ArrowLeft":
      case "ArrowDown":
      case "ArrowUp": {
        const els = flat.map((o) => refs.current.get(o.id)).filter((el): el is HTMLButtonElement => !!el);
        next = neighbourRow(els, cur, e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1, e.key === "ArrowLeft" || e.key === "ArrowRight")?.dataset.id;
        break;
      }
      case "Home":
        next = flat[0]?.id;
        break;
      case "End":
        next = flat[flat.length - 1]?.id;
        break;
      default:
        return;
    }
    e.preventDefault();
    focus(next);
  };

  const onSearchKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      focus(tabbable ?? undefined);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (flat[0]) onChange(flat[0].id);
    }
  };

  return (
    <div class="field rpick">
      <div class="field rpick-head">
        <input
          ref={searchRef}
          aria-label={label}
          type="search"
          autocomplete="off"
          spellcheck={false}
          placeholder={t.resourceSearch}
          aria-controls={`${uid}-grid`}
          value={query}
          onInput={(e) => {
            setQuery(e.currentTarget.value);
            const pop = e.currentTarget.closest(".target-pop");
            if (pop) pop.scrollTop = 0;
          }}
          onKeyDown={onSearchKey}
        />
      </div>
      <div ref={grid} id={`${uid}-grid`} role="listbox" aria-label={t.resourceListLabel} class="rpick-groups" onKeyDown={onGridKey}>
        {shown.length === 0 && <p class="muted rpick-empty">{t.resourceNoMatch}</p>}
        {shown.map((g) => (
          <div key={g.key} role="group" aria-labelledby={`${uid}-g-${g.key}`} class="rpick-group">
            <div id={`${uid}-g-${g.key}`} class="sr-only">{g.title}</div>
            <div class="rpick-items">
              {g.options.map((o) => (
                <ResourceButton
                  key={o.id}
                  name={o.name}
                  buttonRef={(el) => void (el ? refs.current.set(o.id, el) : refs.current.delete(o.id))}
                  type="button"
                  role="option"
                  data-id={o.id}
                  class="rpick-item"
                  aria-selected={o.id === value}
                  aria-label={o.name}
                  tabIndex={o.id === tabbable ? 0 : -1}
                  onFocus={() => setActive(o.id)}
                  onClick={() => onChange(o.id)}
                >
                  {o.icon && <Icon icon={o.icon} alt="" size={32} />}
                  <span>{o.name}</span>
                </ResourceButton>
              ))}
            </div>
          </div>
        ))}
      </div>
      {selected && <p class="sr-only rpick-selected" aria-live="polite">{fill(t.resourceSelected, { name: selected.name })}</p>}
    </div>
  );
}

function ResourceButton({ name, buttonRef, ...props }: JSX.IntrinsicElements["button"] & { name: string; buttonRef: (el: HTMLButtonElement | null) => void }) {
  const { trigger, card } = useHoverCard(() => <p class="hcard-line">{name}</p>, false);
  const needsTip = (el: HTMLElement) => el.closest(".target-pop")?.getAttribute("data-density") === "icons";
  return <>
    <button {...props}
      ref={(el) => { trigger.ref.current = el; buttonRef(el); }}
      aria-describedby={trigger["aria-describedby"]}
      onPointerEnter={(e) => { if (needsTip(e.currentTarget)) trigger.onPointerEnter(e); }}
      onPointerLeave={trigger.onPointerLeave}
      onFocus={(e) => { props.onFocus?.(e); if (needsTip(e.currentTarget)) trigger.onFocus(); }}
      onBlur={trigger.onBlur}
    />
    {card}
  </>;
}
