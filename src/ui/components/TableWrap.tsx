// Обёртка таблиц «Здания», «Ресурсы», «Мусор» (2.2c, итерация 3). Своей вертикальной прокрутки нет: колесо над таблицей
// прокручивает страницу, шапка (position: sticky) липнет к верху окна. Горизонтальная прокрутка включается, только когда
// таблица шире обёртки (узкое окно, «Подробно» при 1280 px). Прокручиваемая обёртка — контейнер прокрутки, и sticky-шапка
// липла бы к ней, а не к странице; поэтому в этом случае шапка сдвигается по прокрутке страницы (--sticky-y, transform).
import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";

/** Ширины обёртки и таблицы после каждой проверки: по ним «Здания» переходят на «Только иконка» (2.2c, итерация 5). */
export type FitInfo = { wrapW: number; tableW: number };

/**
 * Автоматическая «Только иконка»: таблица с названиями шире обёртки — включить и запомнить её ширину (need; min-width
 * при table-layout: fixed от данных не зависит); включена — выключить, когда обёртка снова не уже need (или need неизвестна:
 * другой вид таблицы — сначала померить с названиями). Возврат по запомненной ширине не зацикливается.
 */
export function nextAutoIcon(auto: boolean, need: number | undefined, f: FitInfo): { auto: boolean; need: number | undefined } {
  if (!auto) return f.tableW > f.wrapW + 1 ? { auto: true, need: f.tableW } : { auto: false, need };
  return need === undefined || f.wrapW >= need ? { auto: false, need } : { auto: true, need };
}

export function TableWrap({ children, class: cls, onFit }: { children: ComponentChildren; class?: string; onFit?: (f: FitInfo) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const fit = useRef(onFit);
  fit.current = onFit;
  const ro = useRef<ResizeObserver | null>(null);
  const [scroll, setScroll] = useState(false);
  // Ширина таблицы — max(100 %, min-width), от прокрутки обёртки не зависит: переключение не зацикливается.
  const check = () => {
    const el = ref.current;
    const table = el?.querySelector("table");
    setScroll(el != null && table != null && table.offsetWidth > el.clientWidth + 1);
    if (el && table) fit.current?.({ wrapW: el.clientWidth, tableW: table.offsetWidth });
  };
  useLayoutEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    ro.current = new ResizeObserver(check);
    if (ref.current) ro.current.observe(ref.current);
    return () => ro.current?.disconnect();
  }, []);
  // После каждой отрисовки: таблица могла смениться («Кратко / Подробно», пустое состояние) — наблюдать текущую.
  useLayoutEffect(() => {
    const table = ref.current?.querySelector("table");
    if (table) ro.current?.observe(table);
    check();
  });
  // Шапка при горизонтальной прокрутке: сдвиг на величину, на которую верх таблицы ушёл за верх окна, но не ниже
  // последней строки тела (подвал «Итого» остаётся под шапкой).
  useLayoutEffect(() => {
    const table = ref.current?.querySelector("table");
    if (!table) return;
    if (!scroll) {
      table.style.removeProperty("--sticky-y");
      return;
    }
    // Таблица ищется заново: «Кратко / Подробно» и пустое состояние могут её заменить.
    const sync = () => {
      const t = ref.current?.querySelector("table");
      const head = t?.tHead;
      if (!t || !head) return;
      const r = t.getBoundingClientRect();
      const max = r.height - head.offsetHeight - (t.tFoot?.offsetHeight ?? 0);
      const y = Math.max(0, Math.min(-r.top, max));
      t.style.setProperty("--sticky-y", `${Math.round(y)}px`);
    };
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    return () => {
      window.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
      ref.current?.querySelector("table")?.style.removeProperty("--sticky-y");
    };
  }, [scroll]);
  return <div ref={ref} class={["table-wrap", scroll ? "scroll-x" : "", cls ?? ""].filter(Boolean).join(" ")}>{children}</div>;
}
