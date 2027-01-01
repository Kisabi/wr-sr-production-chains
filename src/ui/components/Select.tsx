// Общий выпадающий список с иконками: выбор производителя (таблица, панель целей) и модели техники (Настройки).
// Триггер — одна кнопка (иконка + название + шеврон), список — в body (portal), position: fixed поверх страницы.
// Клавиатура: ↑/↓/Home/End — по пунктам, Enter/пробел — выбор, Esc и Tab — закрыть с возвратом фокуса на триггер,
// клик вне списка закрывает. Список не выходит за окно: вниз, если места больше, иначе вверх; прокручивается.
// Положение и направление списка считаются один раз при открытии — только по его размеру и свободному месту — и не зависят
// от карточки. Карточка с характеристиками — отдельный слой (portal), выровненный по пункту; список она не двигает.
import type { ComponentChildren } from "preact";
import { createPortal } from "preact/compat";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "preact/hooks";
import { passWheel } from "../wheel";
import { ChevronIcon, Icon } from "./Icon";

export interface SelectOption {
  id: string;
  icon?: string;
  /** Название — основная строка пункта. */
  name: string;
  /** Рядом с названием: «♻», метка DLC. */
  badges?: ComponentChildren;
  /** Мелкая строка под названием. */
  sub?: ComponentChildren;
  /** Справа: рабочие, число машин. */
  side?: ComponentChildren;
  /** Подсказка пункта (id здания). */
  title?: string;
  /** Серый пункт: выбран, но недоступен (здание выключенного DLC); выбор остаётся, метка — в badges. */
  muted?: boolean;
  /** Карточка с характеристиками: показывается рядом со списком (на узком экране — под ним) для пункта под курсором или стрелкой. */
  detail?: ComponentChildren;
}

interface Props {
  options: SelectOption[];
  /** Выбранный пункт; пусто или нет в списке — ничего не отмечено. */
  value: string;
  /** Подпись для скринридера и подсказка кнопки; список получает её же. */
  label: string;
  onPick: (id: string) => void;
  /** Содержимое кнопки слева от шеврона: иконка и название. */
  children: ComponentChildren;
  class?: string;
  /** Открытие и закрытие списка — например, чтобы спрятать карточку при наведении. */
  onOpenChange?: (open: boolean) => void;
  /** Без браузерной подсказки на кнопке: рядом своя карточка (HoverCard). */
  noTitle?: boolean;
  /**
   * Поиск над списком (длинные списки, например «Добавить шахту…»): фокус — в поле поиска, ↑/↓/Enter/Esc/Tab работают из него;
   * фильтр — по названию и id без учёта регистра. Подпись поля и текст «ничего не найдено».
   */
  search?: { label: string; empty: string };
  /** Без слота иконки в пунктах (у вариантов нет иконок: например, список «Вид» в окне выбора техники). */
  noIcons?: boolean;
}

/** Пункты, подходящие под запрос: название или id содержат его (без учёта регистра). Пустой запрос — все. */
export function filterOptions(options: SelectOption[], query: string): SelectOption[] {
  const q = query.trim().toLocaleLowerCase();
  if (q === "") return options;
  return options.filter((o) => o.name.toLocaleLowerCase().includes(q) || o.id.toLocaleLowerCase().includes(q));
}

/** Отступ списка от краёв окна и от кнопки, px. */
const EDGE = 8;
const GAP = 4;
const LIST_MAX_HEIGHT = 400;
/** Карточка не исчезает сразу, если курсор перешёл на пункт без карточки: переход между пунктами не мерцает, мс. */
const DETAIL_CLOSE_DELAY = 150;

// Вниз — якорь top, вверх — bottom: край у кнопки остаётся на месте.
type Pos = { left: number; top?: number; bottom?: number; maxHeight: number };

type Box = { left: number; top: number; right: number; bottom: number };

/**
 * Позиция карточки пункта: справа от списка, иначе слева, иначе под списком или над ним (узкое окно).
 * По вертикали выровнена по пункту и прижата внутрь окна; список не перекрывает. maxHeight — доступная высота.
 * Чистая функция — проверяется тестом.
 */
export function placeDetail(list: Box, card: { width: number; height: number }, view: { width: number; height: number }): { left: number; top: number; maxHeight: number } {
  const full = Math.max(0, view.height - 2 * EDGE);
  const clampY = (y: number, h: number) => Math.max(EDGE, Math.min(y, view.height - h - EDGE));
  const clampX = (x: number) => Math.max(EDGE, Math.min(x, view.width - card.width - EDGE));
  const h = Math.min(card.height, full);
  if (list.right + GAP + card.width + EDGE <= view.width) return { left: list.right + GAP, top: clampY(list.top, h), maxHeight: full };
  if (list.left - GAP - card.width >= EDGE) return { left: list.left - GAP - card.width, top: clampY(list.top, h), maxHeight: full };
  const below = view.height - list.bottom - GAP - EDGE;
  const above = list.top - GAP - EDGE;
  if (card.height <= below || (below >= above && card.height > above)) return { left: clampX(list.left), top: list.bottom + GAP, maxHeight: Math.max(0, below) };
  const height = Math.min(card.height, Math.max(0, above));
  return { left: clampX(list.left), top: list.top - GAP - height, maxHeight: Math.max(0, above) };
}

export function Select({ options: all, value, label, onPick, children, class: cls, onOpenChange, noTitle, search, noIcons }: Props) {
  const uid = useId();
  const [open, setOpenState] = useState(false);
  const [query, setQuery] = useState("");
  const options = search ? filterOptions(all, query) : all;
  const searchRef = useRef<HTMLInputElement>(null);
  const hovered = useRef<string | null>(null);
  const [active, setActive] = useState(value);
  // Пункт, чья карточка показана: меняется сразу, а пропадает с задержкой (переход на пункт без карточки).
  const [shown, setShown] = useState<string | null>(null);
  const [pos, setPos] = useState<Pos | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const cardEl = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLDivElement>(null);
  /** Направление, выбранное при открытии: вверх или вниз; не меняется, пока список открыт. */
  const dir = useRef<"down" | "up">("down");
  const maxH = useRef(LIST_MAX_HEIGHT);
  /** Пункт с показанной карточкой: обработчики окна читают актуальное значение, а не замкнутое. */
  const shownRef = useRef<string | null>(null);
  shownRef.current = shown;

  const setOpen = (v: boolean) => {
    setOpenState(v);
    onOpenChange?.(v);
  };
  const close = (focus: boolean) => {
    setOpen(false);
    setPos(null);
    setShown(null);
    setQuery("");
    if (focus) btn.current?.focus();
  };
  const show = () => {
    const id = options.some((o) => o.id === value) ? value : options[0]?.id ?? "";
    hovered.current = null;
    setActive(id);
    setShown(options.find((o) => o.id === id)?.detail ? id : null);
    setOpen(true);
  };
  const detail = options.find((o) => o.id === shown)?.detail;

  /**
   * Позиция списка от кнопки. Первый вызов (при открытии) выбирает направление — вниз, если список там помещается или места снизу больше;
   * дальше (прокрутка страницы) список только следует за кнопкой в том же направлении. Не выходит за окно.
   */
  const place = (first: boolean) => {
    const b = btn.current?.getBoundingClientRect();
    const l = pop.current;
    if (!b || !l) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // Кнопка ушла из окна (прокрутка) — список закрывается.
    if (b.bottom < 0 || b.top > vh) return close(false);
    if (first) {
      const below = vh - b.bottom - GAP - EDGE;
      const above = b.top - GAP - EDGE;
      const natural = l.scrollHeight + 2;
      dir.current = natural <= below || below >= above ? "down" : "up";
      maxH.current = Math.max(0, Math.min(LIST_MAX_HEIGHT, dir.current === "down" ? below : above));
    }
    const left = Math.max(EDGE, Math.min(b.left, vw - l.offsetWidth - EDGE));
    const down = dir.current === "down";
    setPos({ left, ...(down ? { top: b.bottom + GAP } : { bottom: vh - b.top + GAP }), maxHeight: maxH.current });
  };

  /** Карточка: рядом со списком, по высоте — у верхнего края списка; зажим по окну считается по самой высокой карточке списка (probe), поэтому место не прыгает при смене пункта. Только стили элемента — список и разметка не перерисовываются. */
  const placeCard = () => {
    const c = cardEl.current;
    const l = pop.current?.getBoundingClientRect();
    if (!c || !l) return;
    const at = placeDetail(l, { width: c.offsetWidth, height: Math.max(c.scrollHeight + 2, ...[...(probe.current?.children ?? [])].map((e) => e.scrollHeight + 2)) }, { width: window.innerWidth, height: window.innerHeight });
    c.style.left = `${at.left}px`;
    c.style.top = `${at.top}px`;
    c.style.maxHeight = `${at.maxHeight}px`;
    c.style.visibility = "visible";
  };

  useLayoutEffect(() => {
    if (open) place(true);
  }, [open]);

  // Карточка следует за пунктом (смена пункта, прокрутка внутри списка), не трогая список.
  useLayoutEffect(() => {
    if (open && pos) placeCard();
  }, [open, shown, pos, detail]);

  // Переход на пункт без карточки: карточка закрывается с небольшой задержкой.
  useEffect(() => {
    if (!open) return;
    if (options.find((o) => o.id === active)?.detail) {
      setShown(active);
      return;
    }
    const timer = window.setTimeout(() => setShown(null), DETAIL_CLOSE_DELAY);
    return () => window.clearTimeout(timer);
  }, [open, active]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const el = e.target as Node;
      if (pop.current?.contains(el) || btn.current?.contains(el)) return;
      close(false);
      // Клик мимо: фокус на кнопку, если щелчок не увёл его на другой элемент.
      setTimeout(() => {
        const a = document.activeElement;
        if (!a || a === document.body) btn.current?.focus({ preventScroll: true });
      }, 0);
    };
    // Прокрутка страницы: список идёт за кнопкой (направление то же). Прокрутка самого списка его не двигает, только карточку.
    const onScroll = (e: Event) => {
      if (pop.current?.contains(e.target as Node)) placeCard();
      else place(false);
    };
    const onResize = () => place(true);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  // Колесо: список крутится сам, а если некуда — панель под ним (слой в body её не прокручивает).
  useEffect(() => {
    if (open && pop.current) return passWheel(pop.current, () => btn.current);
  }, [open]);

  // Фокус — на список, как только он виден (скрытый элемент фокус не берёт).
  const placed = pos !== null;
  useEffect(() => {
    if (open && placed) (search ? searchRef.current : list.current)?.focus({ preventScroll: true });
  }, [open, placed]);

  useEffect(() => {
    if (!open || !pos) return;
    const box = list.current;
    const row = document.getElementById(`${uid}-${active}`);
    if (!box || !row) return;
    if (hovered.current !== active) {
      row.scrollIntoView({ block: "nearest" });
      return;
    }
    const timer = window.setTimeout(() => {
      if (!row.matches(":hover")) return;
      const bounds = box.getBoundingClientRect();
      const item = row.getBoundingClientRect();
      const top = bounds.top + box.clientTop;
      const delta = Math.min(0, item.top - top) || Math.max(0, item.bottom - top - box.clientHeight);
      if (delta && item.height <= box.clientHeight) {
        box.scrollBy({ top: delta, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
      }
    }, 160);
    return () => window.clearTimeout(timer);
  }, [open, active, pos !== null]);

  const pick = (id: string) => {
    if (!options.some((o) => o.id === id)) return;
    close(true);
    if (id !== value) onPick(id);
  };

  const onListKey = (e: KeyboardEvent) => {
    // В поле поиска Home/End и пробел — для текста.
    if (e.target === searchRef.current && (e.key === "Home" || e.key === "End" || e.key === " ")) return;
    const i = options.findIndex((o) => o.id === active);
    let next: number | undefined;
    if (e.key === "ArrowDown") next = Math.min(options.length - 1, i + 1);
    else if (e.key === "ArrowUp") next = Math.max(0, i - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = options.length - 1;
    else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(active);
      return;
    } else if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      close(true);
      return;
    } else return;
    e.preventDefault();
    const o = options[Math.max(0, next)];
    hovered.current = null;
    if (o) setActive(o.id);
  };

  const onSearch = (q: string) => {
    hovered.current = null;
    setQuery(q);
    const first = filterOptions(all, q)[0];
    setActive(first?.id ?? "");
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        class={cls ? `sel-trigger ${cls}` : "sel-trigger"}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${uid}-list` : undefined}
        aria-label={label}
        title={noTitle ? undefined : label}
        onClick={() => (open ? close(false) : show())}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            show();
          } else if (open && e.key === "Escape") {
            e.preventDefault();
            close(true);
          } else if (open && e.key === "Tab") {
            // Фокус ещё на кнопке (список не успел его взять): закрыть и пойти дальше по Tab.
            close(false);
          }
        }}
      >
        <span class="sel-face">{children}</span>
        <span class="sel-chevron"><ChevronIcon /></span>
      </button>
      {open &&
        createPortal(
          // Контейнер — fixed поверх страницы; до первого замера невидим в углу окна, чтобы узнать размер.
          <div
            ref={pop}
            class="sel-pop"
            style={pos ? { left: `${pos.left}px`, ...(pos.top !== undefined ? { top: `${pos.top}px` } : { bottom: `${pos.bottom}px` }), "--sel-max": `${pos.maxHeight}px` } : { left: "0px", top: "0px", visibility: "hidden", "--sel-max": `${LIST_MAX_HEIGHT}px` }}
          >
            {search && (
              <div class="sel-search">
                <input
                  ref={searchRef}
                  type="search"
                  value={query}
                  aria-label={search.label}
                  placeholder={search.label}
                  aria-controls={`${uid}-list`}
                  aria-activedescendant={options.some((o) => o.id === active) ? `${uid}-${active}` : undefined}
                  autoComplete="off"
                  onInput={(e) => onSearch((e.currentTarget as HTMLInputElement).value)}
                  onKeyDown={onListKey}
                />
              </div>
            )}
            <ul
              ref={list}
              id={`${uid}-list`}
              role="listbox"
              tabIndex={-1}
              class="sel-list"
              aria-label={label}
              aria-activedescendant={`${uid}-${active}`}
              onKeyDown={onListKey}
            >
              {options.map((o) => (
                <li
                  key={o.id}
                  id={`${uid}-${o.id}`}
                  role="option"
                  aria-selected={o.id === value}
                  class={(o.id === active ? "sel-opt active" : "sel-opt") + (o.muted ? " sel-muted" : "")}
                  title={o.detail ? undefined : o.title}
                  aria-description={o.detail ? o.title : undefined}
                  onPointerMove={e => {
                    if (e.pointerType === "touch") return;
                    hovered.current = o.id;
                    setActive(o.id);
                  }}
                  onClick={() => pick(o.id)}
                >
                  {!noIcons && o.icon && <Icon icon={o.icon} alt="" size={32} />}
                  <span class="sel-opt-text">
                    <span class="sel-opt-name">
                      <span>{o.name}</span>
                      {o.badges}
                    </span>
                    {o.sub && <span class="sel-opt-sub">{o.sub}</span>}
                  </span>
                  {o.side && <span class="sel-opt-side">{o.side}</span>}
                  <span class="sel-check" aria-hidden="true">{o.id === value ? "✓" : ""}</span>
                </li>
              ))}
              {search && options.length === 0 && <li class="sel-empty" role="presentation">{search.empty}</li>}
            </ul>
          </div>,
          document.body,
        )}
      {/* Скрытая копия всех карточек — только чтобы знать самую высокую. */}
      {open &&
        createPortal(
          <div ref={probe} class="sel-probe" aria-hidden="true">
            {options.map((o) => o.detail && <div key={o.id} class="sel-detail">{o.detail}</div>)}
          </div>,
          document.body,
        )}
      {/* Карточка — свой слой: в расчёт положения и размеров списка не входит; позиция выставляется в placeCard. */}
      {open &&
        detail &&
        createPortal(
          <div ref={cardEl} class="sel-detail" style={{ left: "0px", top: "0px", visibility: "hidden" }}>
            {detail}
          </div>,
          document.body,
        )}
    </>
  );
}
