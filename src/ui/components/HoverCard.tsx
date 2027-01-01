// Карточка при наведении мышью, фокусе с клавиатуры или нажатии на сенсорном экране.
// Рендерится в body (portal), position: fixed рядом с элементом, но не поверх него — курсор не перекрывается.
import type { ComponentChildren, JSX, RefObject } from "preact";
import { createPortal } from "preact/compat";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "preact/hooks";

const GAP = 8;
const EDGE = 8;
/** Задержка показа при наведении мышью, мс: карточки не мелькают, когда мышь проходит по таблице. */
const HOVER_DELAY = 150;
/** Нажатие сразу после фокуса не закрывает карточку (касание = фокус + click). */
const TAP_AFTER_FOCUS = 400;
// Смена подсказки не снимает фокус и не меняет выбор на схеме.
let closeActive: (() => void) | undefined;

type Pos = { left: number; top: number };

/**
 * Позиция карточки: справа от элемента, иначе снизу, иначе сверху; не заходит на элемент и за края окна.
 * Чистая функция — проверяется тестом.
 */
export function placeCard(trigger: { left: number; top: number; right: number; bottom: number }, card: { width: number; height: number }, view: { width: number; height: number }): Pos {
  const clampX = (x: number) => Math.max(EDGE, Math.min(x, view.width - card.width - EDGE));
  const clampY = (y: number) => Math.max(EDGE, Math.min(y, view.height - card.height - EDGE));
  if (trigger.right + GAP + card.width + EDGE <= view.width) return { left: trigger.right + GAP, top: clampY(trigger.top) };
  if (trigger.bottom + GAP + card.height + EDGE <= view.height) return { left: clampX(trigger.left), top: trigger.bottom + GAP };
  if (trigger.top - GAP - card.height >= EDGE) return { left: clampX(trigger.left), top: trigger.top - GAP - card.height };
  if (trigger.left - GAP - card.width >= EDGE) return { left: trigger.left - GAP - card.width, top: clampY(trigger.top) };
  // На узком экране удерживаем карточку в окне, даже если придётся перекрыть часть элемента.
  const below = view.height - trigger.bottom;
  return { left: clampX(trigger.left), top: clampY(below >= trigger.top ? trigger.bottom + GAP : trigger.top - GAP - card.height) };
}

interface Props {
  /** Содержимое карточки; вызывается только при показе. */
  content: () => ComponentChildren;
  children: ComponentChildren;
  /** Подпись элемента для скринридера (если в нём только иконка). */
  label?: string;
  /** В порядке Tab (по умолчанию да); false — только наведение и нажатие. */
  focusable?: boolean;
  class?: string;
  /** Полный текст при обрезке многоточием. */
  title?: string;
}

/** Обработчики элемента-триггера: span в HTML или g в SVG (схема). */
export interface HoverTriggerProps {
  ref: RefObject<Element | null>;
  tabIndex?: number;
  "aria-describedby"?: string;
  onPointerEnter: (e: PointerEvent) => void;
  onPointerLeave: (e: PointerEvent) => void;
  onFocus: () => void;
  onBlur: () => void;
  onClick: () => void;
}

/**
 * Логика карточки без разметки триггера: показ по наведению мышью (150 мс), фокусу и нажатию,
 * закрытие — уход мыши, потеря фокуса, Esc, нажатие мимо, прокрутка. card — portal в body (или null).
 */
export function useHoverCard(content: () => ComponentChildren, focusable = true): { trigger: HoverTriggerProps; card: ComponentChildren; open: boolean; show: () => void; hide: () => void } {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<Pos | null>(null);
  const trigger = useRef<Element>(null);
  const card = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const focusedAt = useRef(0);
  const placedAt = useRef<DOMRect | null>(null);
  const canScroll = () => card.current?.hasAttribute("data-scrollable") === true;
  const leave = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    window.clearTimeout(timer.current);
    // Даём мыши пересечь зазор между элементом и прокручиваемой карточкой.
    if (canScroll()) timer.current = window.setTimeout(hide, HOVER_DELAY);
    else hide();
  };

  const show = () => {
    window.clearTimeout(timer.current);
    setOpen(true);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setOpen(false);
    setPos(null);
  };

  useLayoutEffect(() => {
    if (!open) return;
    closeActive?.();
    closeActive = hide;
    return () => { if (closeActive === hide) closeActive = undefined; };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const t = trigger.current?.getBoundingClientRect();
    const c = card.current;
    if (!t || !c) return;
    placedAt.current = t;
    if (c.querySelector(".line-tip, .building-tip, .line-materials, .veh-card") && (c.scrollHeight > c.clientHeight || c.scrollWidth > c.clientWidth)) {
      c.setAttribute("data-scrollable", "");
    }
    setPos(placeCard(t, { width: c.offsetWidth, height: c.offsetHeight }, { width: window.innerWidth, height: window.innerHeight }));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
      const el = card.current;
      if (!el || !canScroll() || trigger.current !== document.activeElement) return;
      const step = e.key === "PageDown" ? 1 : e.key === "PageUp" ? -1 : 0;
      if (step) {
        e.preventDefault();
        el.scrollTop += step * Math.max(1, el.clientHeight - 24);
      }
    };
    const onDown = (e: PointerEvent) => {
      if (card.current?.contains(e.target as Node)) return;
      if (!trigger.current?.contains(e.target as Node)) hide();
    };
    const onScroll = (e: Event) => {
      if (e.target === card.current) return;
      // При Tab браузер уже прокрутил к ячейке до размещения карточки,
      // но событие scroll может прийти позже. Проверяем фактическое смещение.
      if (trigger.current && trigger.current === document.activeElement) {
        const rect = trigger.current.getBoundingClientRect();
        if (rect.top === placedAt.current?.top && rect.left === placedAt.current.left) return;
      }
      hide();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", hide);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", hide);
    };
  }, [open]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return {
    open,
    show,
    hide,
    trigger: {
      ref: trigger,
      tabIndex: focusable ? 0 : undefined,
      "aria-describedby": open ? id : undefined,
      onPointerEnter: (e) => {
        if (e.pointerType !== "mouse") return;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(show, HOVER_DELAY);
      },
      onPointerLeave: leave,
      onFocus: () => {
        focusedAt.current = Date.now();
        show();
      },
      onBlur: hide,
      onClick: () => {
        // Нажатие на сенсорном экране: показать / скрыть. Мышь показывает карточку наведением.
        if (Date.now() - focusedAt.current < TAP_AFTER_FOCUS) return;
        if (open) hide();
        else show();
      },
    },
    card: open
      ? createPortal(
          <div
            ref={card}
            id={id}
            role="tooltip"
            class="hcard"
            onPointerEnter={() => window.clearTimeout(timer.current)}
            onPointerLeave={leave}
            onMouseDown={(e) => e.preventDefault()}
            style={pos ? { left: `${pos.left}px`, top: `${pos.top}px` } : { left: "0px", top: "0px", visibility: "hidden" }}
          >
            {content()}
          </div>,
          document.body,
        )
      : null,
  };
}

export function HoverCard({ content, children, label, focusable = true, class: cls, title }: Props) {
  const { trigger, card } = useHoverCard(content, focusable);
  return (
    <>
      <span {...(trigger as unknown as Record<string, unknown>)} class={cls ? `hc-trigger ${cls}` : "hc-trigger"} aria-label={label} title={title}>
        {children}
      </span>
      {card}
    </>
  );
}

/**
 * Подсказка-текст — один компонент на весь сайт (2.2c): наведение мышью, фокус с клавиатуры, нажатие на телефоне.
 * text — строка или несколько строк; label — подпись для скринридера (по умолчанию — содержимое и текст подсказки).
 * Триггер подчёркнут пунктиром (`.tip`); focusable=false — только наведение и нажатие (рядом уже есть фокусируемый элемент).
 */
export function Tip({ text, children, class: cls, focusable = true, label }: { text: string | string[]; children: ComponentChildren; class?: string; focusable?: boolean; label?: string }) {
  const lines = typeof text === "string" ? [text] : text;
  return (
    <HoverCard class={cls ? `tip ${cls}` : "tip"} focusable={focusable} label={label} content={() => <>{lines.map((l, i) => <p key={i} class="hcard-line">{l}</p>)}</>}>
      {children}
    </HoverCard>
  );
}

/**
 * Значок «i» с подробным пояснением (2.2c, итерация 6): под элементом — одна строка, подробности — здесь.
 * label — что поясняется (для скринридера: «Подробнее: <label>. <текст>»).
 */
export function InfoTip({ text, label }: { text: string | string[]; label: string }) {
  const lines = typeof text === "string" ? [text] : text;
  return (
    <Tip class="info-tip" text={lines} label={`${label}. ${lines.join(" ")}`}>
      <span aria-hidden="true">i</span>
    </Tip>
  );
}

/** Подсказка на самой кнопке без дополнительной остановки Tab. */
export function HintButton({ hint, clippedLabel, ...props }: JSX.IntrinsicElements["button"] & {
  hint: string;
  clippedLabel?: string;
}) {
  const { trigger, card } = useHoverCard(() => <p class="hcard-line">{hint}</p>, false);
  function needed(button: HTMLButtonElement) {
    if (!hint) return false;
    if (!clippedLabel) return true;
    const label = button.querySelector<HTMLElement>(clippedLabel);
    return label && label.scrollWidth > label.clientWidth;
  }
  return (
    <>
      <button
        {...props}
        ref={trigger.ref as RefObject<HTMLButtonElement>}
        aria-describedby={trigger["aria-describedby"]}
        onPointerEnter={(e) => { if (needed(e.currentTarget)) trigger.onPointerEnter(e); }}
        onPointerLeave={trigger.onPointerLeave}
        onFocus={(e) => { if (needed(e.currentTarget)) trigger.onFocus(); }}
        onBlur={trigger.onBlur}
      />
      {card}
    </>
  );
}
