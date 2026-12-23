// Колесо мыши над слоем в <body> (список Select, поповер выбора ресурса). Слой — position: fixed вне панели, поэтому
// прокрутка панели под ним ему недоступна: браузер отдаёт остаток колеса странице, а у закреплённой панели (.panel с
// собственной прокруткой) страница часто не прокручивается вовсе — колесо «молчит». Правило: если слой сам может
// прокрутиться в эту сторону — крутит слой; иначе — ближайшая прокручиваемая область, в которой стоит кнопка-якорь
// (панель), а если такой нет — страница.

/** Сдвиг колеса в пикселях по вертикали (строки и страницы — в пиксели). */
export function wheelDeltaY(e: { deltaY: number; deltaMode: number }, pageHeight: number): number {
  if (e.deltaMode === 1) return e.deltaY * 16;
  if (e.deltaMode === 2) return e.deltaY * pageHeight;
  return e.deltaY;
}

/** Элемент прокручивается по вертикали (включена прокрутка и содержимое выше окна). */
export function hasOverflowY(el: Element): boolean {
  const overflowY = getComputedStyle(el).overflowY;
  return (overflowY === "auto" || overflowY === "scroll") && el.scrollHeight > el.clientHeight + 1;
}

/** Может ли элемент прокрутиться на dy (dy > 0 — вниз): есть переполнение и не упёрлись в край. */
export function canScrollY(el: Element, dy: number): boolean {
  if (dy === 0 || !hasOverflowY(el)) return false;
  return dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0;
}

/** Ближайший предок якоря (не сам слой), который может прокрутиться на dy; null — такого нет, дальше страница. */
export function scrollParentFor(anchor: Element | null, dy: number): Element | null {
  for (let el = anchor?.parentElement ?? null; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    if (canScrollY(el, dy)) return el;
  }
  return null;
}

/**
 * Обработчик колеса для слоя `layer`, привязанного к кнопке `anchor`. Возвращает функцию снятия.
 * Слой с переполнением (список длиннее своей высоты) крутит колесо сам; короткий слой отдаёт его панели под ним.
 */
export function passWheel(layer: HTMLElement, anchor: () => Element | null): () => void {
  let frame = 0;
  let active: Element | null = null;
  let goal = 0;
  const stop = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    active = null;
  };
  function move(target: Element, dy: number, smooth: boolean) {
    const start = target.scrollTop;
    const base = active === target && (goal - start) * dy > 0 ? goal : start;
    stop();
    if (!smooth) { target.scrollTop += dy; return; }
    active = target;
    goal = Math.max(0, Math.min(target.scrollHeight - target.clientHeight, base + dy));
    const time = performance.now();
    const tick = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - time) / 160));
      target.scrollTop = start + (goal - start) * (1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(tick);
      else stop();
    };
    frame = requestAnimationFrame(tick);
  }
  const onWheel = (e: WheelEvent) => {
    if (e.ctrlKey || e.defaultPrevented) return; // ctrl + колесо — масштаб страницы
    const dy = wheelDeltaY(e, window.innerHeight);
    if (dy === 0 || !e.cancelable) return;
    // Частые мелкие события тачпада оставляем браузеру.
    const smooth = (e.deltaMode !== 0 || Math.abs(dy) >= 48) &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (let el = e.target instanceof Element ? e.target : null; el; el = el.parentElement) {
      // Список длиннее своей высоты — колесо его, даже на краю (переход на панель закрыл бы слой, когда кнопка уйдёт из окна).
      if (hasOverflowY(el)) {
        if (!smooth) { stop(); return; }
        move(el, dy, true);
        e.preventDefault();
        return;
      }
      if (el === layer) break;
    }
    const outer = scrollParentFor(anchor(), dy);
    // Нет прокручиваемого предка — страница (вручную: overscroll-behavior слоя не отдаёт её сам).
    const target = outer ?? document.scrollingElement;
    if (!target) return;
    const max = target.scrollHeight - target.clientHeight;
    if (outer === null && (max <= 1 || (dy > 0 ? target.scrollTop >= max - 1 : target.scrollTop <= 0))) return;
    move(target, dy, smooth);
    e.preventDefault();
  };
  layer.addEventListener("wheel", onWheel, { passive: false });
  return () => { stop(); layer.removeEventListener("wheel", onWheel); };
}

/**
 * Прокрутка области на dy (итерация 6, п. 1): новая scrollTop в границах [0, scrollHeight − clientHeight]; null — сдвигать некуда
 * (переполнения нет или упёрлись в край в эту сторону). Чистая функция — для колеса над шапкой и кнопкой карточки окна выбора.
 */
export function nextScrollTop(scrollTop: number, clientHeight: number, scrollHeight: number, dy: number): number | null {
  const max = Math.max(0, scrollHeight - clientHeight);
  if (dy === 0 || max <= 1) return null;
  const next = Math.min(max, Math.max(0, scrollTop + dy));
  return Math.abs(next - scrollTop) < 0.5 ? null : next;
}
