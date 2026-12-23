// Поповер выбора ресурса цели. Слой в <body> (портал), position: fixed, z-index как у списка производителей (.sel-pop): панель с
// прокруткой (overflow-y: auto) его не обрезает, а размер сетки иконок не раздувает панель. Привязан к кнопке-иконке строки цели:
// положение пересчитывается при прокрутке (в том числе внутри панели) и resize. Размер и сторона — ui/popover.ts (чистые функции).
// Поведение: фокус в поле поиска, выбор закрывает, Esc закрывает и возвращает фокус на кнопку, щелчок мимо закрывает,
// Tab за край поповера закрывает с возвратом фокуса на кнопку (поповер в конце <body>, дальше по Tab идти некуда).
import { createPortal } from "preact/compat";
import { useLayoutEffect, useRef } from "preact/hooks";
import type { Dict } from "../../i18n";
import { passWheel } from "../wheel";
import { anchorOutOfView, placePopover, popSize, type PopPlace } from "../popover";
import { layoutResourceColumns, ResourcePicker, type ResourceGroupView } from "./ResourcePicker";

interface Props {
  t: Dict;
  /** id поповера (aria-controls кнопки). */
  id: string;
  /** Кнопка-иконка строки цели, которая его открыла. */
  anchor: { current: HTMLElement | null };
  groups: ResourceGroupView[];
  value: string;
  onPick: (resource: string) => void;
  /** focusAnchor: вернуть фокус на кнопку (выбор, Esc, Tab); щелчок мимо и уход кнопки из окна — нет. */
  onClose: (focusAnchor: boolean) => void;
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Положение — прямо в стиль элемента (без перерисовки): иначе каждое событие прокрутки перерисовывало бы сетку иконок. */
function apply(el: HTMLElement, at: PopPlace): void {
  el.style.left = `${at.left}px`;
  el.style.width = `${at.width}px`;
  el.style.maxHeight = `${at.maxHeight}px`;
  el.style.top = at.top !== undefined ? `${at.top}px` : "auto";
  el.style.bottom = at.bottom !== undefined ? `${at.bottom}px` : "auto";
}

export function ResourcePopover({ t, id, anchor, groups, value, onPick, onClose }: Props) {
  const pop = useRef<HTMLDivElement>(null);
  /** Полная высота содержимого, замер при открытии и resize: по ней выбирается сторона, при поиске она не прыгает. */
  const full = useRef(0);

  const place = (measure: boolean) => {
    const a = anchor.current;
    const el = pop.current;
    if (!a || !el) return;
    const view = { width: window.innerWidth, height: window.innerHeight };
    const box = a.getBoundingClientRect();
    if (anchorOutOfView(box, view)) return onClose(false);
    if (measure) {
      const size = popSize(view);
      el.style.width = `${size.width}px`;
      el.style.maxHeight = `${size.maxHeight}px`;
      // Сначала убираем лишние отступы, затем оставляем иконки с полными названиями при наведении.
      const grid = el.querySelector<HTMLElement>(".rpick-groups");
      delete el.dataset.density;
      if (grid) layoutResourceColumns(grid);
      for (const density of ["compact", "icons"]) {
        if (el.scrollHeight <= el.clientHeight) break;
        el.dataset.density = density;
        if (grid) layoutResourceColumns(grid);
      }
      full.current = el.scrollHeight + 2; // + рамка
    }
    const panel = a.closest(".panel")?.getBoundingClientRect();
    apply(el, placePopover(box, panel?.left ?? box.left, view, full.current));
    el.style.visibility = "visible";
  };

  // До отрисовки: замер, положение и показ — раньше, чем поле поиска возьмёт фокус (скрытый элемент фокус не берёт).
  const count = groups.reduce((sum, group) => sum + group.options.length, 0);
  useLayoutEffect(() => place(true), [count, value]);

  // Слушатели — сразу вместе с показом (а не после отрисовки): поповер, который уже виден, сразу закрывается по Esc и щелчку мимо.
  useLayoutEffect(() => {
    // Esc — в фазе перехвата: закрывает сначала поповер, а не панель поверх схемы (её Esc слушает document на всплытии), и работает, даже если фокус ушёл с поповера.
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
    // Прокрутка страницы или панели — поповер идёт за кнопкой; прокрутка внутри самого поповера его не двигает.
    const onScroll = (e: Event) => {
      if (!pop.current?.contains(e.target as Node)) place(false);
    };
    const onResize = () => place(true);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  // Колесо: сетка иконок крутится сама, а если некуда — панель под поповером.
  useLayoutEffect(() => (pop.current ? passWheel(pop.current, () => anchor.current) : undefined), []);

  const onTab = (e: KeyboardEvent) => {
    if (e.key !== "Tab" || !pop.current) return;
    const items = [...pop.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (items.length === 0 || (e.shiftKey ? i <= 0 : i === items.length - 1)) {
      e.preventDefault();
      onClose(true);
    }
  };

  const node = (
    <div ref={pop} id={id} class="target-pop" role="dialog" aria-label={t.inputResource} onKeyDown={onTab}>
      <ResourcePicker t={t} label={t.inputResource} groups={groups} value={value} autoFocus onChange={onPick} />
    </div>
  );
  return typeof document === "undefined" ? node : createPortal(node, document.body);
}
