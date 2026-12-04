// Выбор ресурса: сетка иконок 32×32 по группам (Сырьё / Полуфабрикаты / Продукция) и поиск над ней.
// Клавиатура: стрелки — по сетке (вверх/вниз — по положению на экране, сетка переносится),
// Home/End — края, Enter/пробел — выбор. Из поля поиска: ↓ — в сетку, Enter — первый найденный.
import { useEffect, useId, useMemo, useRef, useState } from "preact/hooks";
import { fill, type Dict } from "../../i18n";
import { Icon } from "./Icon";

export interface ResourceOption {
  id: string;
  name: string;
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

/** Ближайшая кнопка в соседнем ряду (dir = 1 — ниже, -1 — выше) по центру по горизонтали. */
function neighbourRow(els: HTMLElement[], from: HTMLElement, dir: 1 | -1): HTMLElement | undefined {
  const cur = from.getBoundingClientRect();
  const cx = cur.left + cur.width / 2;
  const rows = els
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ r }) => (dir === 1 ? r.top > cur.top + cur.height / 2 : r.top < cur.top - cur.height / 2));
  if (rows.length === 0) return undefined;
  const edge = dir === 1 ? Math.min(...rows.map(({ r }) => r.top)) : Math.max(...rows.map(({ r }) => r.top));
  const row = rows.filter(({ r }) => Math.abs(r.top - edge) < cur.height / 2);
  row.sort((a, b) => Math.abs(a.r.left + a.r.width / 2 - cx) - Math.abs(b.r.left + b.r.width / 2 - cx));
  return row[0]?.el;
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
    const q = query.trim().toLocaleLowerCase();
    if (!q) return groups;
    return groups
      .map((g) => ({ ...g, options: g.options.filter((o) => o.name.toLocaleLowerCase().includes(q) || o.id.includes(q)) }))
      .filter((g) => g.options.length > 0);
  }, [groups, query]);
  const flat = shown.flatMap((g) => g.options);
  const selected = groups.flatMap((g) => g.options).find((o) => o.id === value);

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
        next = flat[Math.min(flat.length - 1, i + 1)]?.id;
        break;
      case "ArrowLeft":
        next = flat[Math.max(0, i - 1)]?.id;
        break;
      case "ArrowDown":
      case "ArrowUp": {
        const els = flat.map((o) => refs.current.get(o.id)).filter((el): el is HTMLButtonElement => !!el);
        next = neighbourRow(els, cur, e.key === "ArrowDown" ? 1 : -1)?.dataset.id;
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
      <label for={`${uid}-q`}>{label}</label>
      <input
        ref={searchRef}
        id={`${uid}-q`}
        type="search"
        autocomplete="off"
        spellcheck={false}
        placeholder={t.resourceSearch}
        aria-controls={`${uid}-grid`}
        value={query}
        onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
        onKeyDown={onSearchKey}
      />
      <div id={`${uid}-grid`} role="listbox" aria-label={t.resourceListLabel} class="rpick-groups" onKeyDown={onGridKey}>
        {shown.length === 0 && <p class="muted rpick-empty">{t.resourceNoMatch}</p>}
        {shown.map((g) => (
          <div key={g.key} role="group" aria-labelledby={`${uid}-g-${g.key}`} class="rpick-group">
            <div id={`${uid}-g-${g.key}`} class="rpick-title">{g.title}</div>
            <div class="rpick-items">
              {g.options.map((o) => (
                <button
                  key={o.id}
                  ref={(el) => void (el ? refs.current.set(o.id, el) : refs.current.delete(o.id))}
                  type="button"
                  role="option"
                  data-id={o.id}
                  class="rpick-item"
                  aria-selected={o.id === value}
                  aria-label={o.name}
                  title={o.name}
                  tabIndex={o.id === tabbable ? 0 : -1}
                  onFocus={() => setActive(o.id)}
                  onClick={() => onChange(o.id)}
                >
                  <Icon icon={o.icon} alt="" size={32} />
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p class="rpick-selected" aria-live="polite">
        {selected && <Icon icon={selected.icon} alt="" size={20} />}
        <span>{fill(t.resourceSelected, { name: selected?.name ?? "—" })}</span>
      </p>
    </div>
  );
}
