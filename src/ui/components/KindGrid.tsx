// «Вид» окна выбора техники (итерация 7, п. 1): кнопка и поповер с сеткой кнопок-групп в 2 колонки, как «Filtruj wg rodzaju» в игре.
// «Все» — своя строка на всю ширину, затем группы (порядок задаёт вызывающий: алфавит языка), у каждой справа приглушённо число моделей.
// Клавиатура: стрелки по сетке (moveGrid), Enter / пробел — выбрать и закрыть, Esc — закрыть (фокус на кнопку «Вид»), Tab — закрыть.
// На узком экране колонка одна (CSS); число колонок для стрелок читается по раскладке (offsetTop двух первых групп).
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { HintButton } from "./HoverCard";
import { moveGrid } from "../vehiclePicker";
import { ChevronIcon } from "./Icon";

export interface KindOption {
  id: string;
  name: string;
  count: number;
}

export interface KindGridProps {
  /** Подпись кнопки и группы кнопок: «Вид». */
  label: string;
  /** «Все» первой, затем непустые группы. */
  options: KindOption[];
  value: string;
  onPick: (id: string) => void;
}

export function KindGrid({ label, options, value, onPick }: KindGridProps) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.id === value) ?? options[0];

  const buttons = () => [...(pop.current?.querySelectorAll<HTMLButtonElement>("button.kg-btn") ?? [])];
  const close = (focus: boolean) => {
    setOpen(false);
    if (focus) trigger.current?.focus();
  };

  // При открытии фокус — на выбранной кнопке (иначе на первой).
  useEffect(() => {
    if (!open) return;
    const b = buttons();
    (b[Math.max(0, options.findIndex((o) => o.id === value))] ?? b[0])?.focus();
  }, [open]);

  // Клик вне поповера и кнопки «Вид» закрывает его.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const el = e.target as Node;
      if (pop.current?.contains(el) || trigger.current?.contains(el)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation(); // Esc закрывает только поповер, не окно выбора.
      close(true);
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      close(true);
      return;
    }
    const b = buttons();
    const at = b.indexOf(document.activeElement as HTMLButtonElement);
    const cols = b.length > 2 && b[1]!.offsetTop === b[2]!.offsetTop ? 2 : 1;
    const next = moveGrid(e.key, at, b.length, cols);
    if (next === null) return;
    e.preventDefault();
    b[next]?.focus();
  };

  return (
    <span class="kg">
      <button
        ref={trigger}
        type="button"
        class="sel-trigger vp-kind-sel"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? `${uid}-pop` : undefined}
        aria-label={`${label}: ${current?.name ?? ""}`}
        title={`${label}: ${current?.name ?? ""}`}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span class="sel-face">{current?.name}</span>
        <span class="sel-chevron"><ChevronIcon /></span>
      </button>
      {open && (
        <div ref={pop} id={`${uid}-pop`} class="kg-pop" role="group" aria-label={label} onKeyDown={onKey}>
          <div class="kg-grid">
            {options.map((o, i) => (
              <HintButton
                key={o.id}
                hint={o.name}
                clippedLabel=".kg-name"
                type="button"
                class={i === 0 ? "kg-btn kg-all" : "kg-btn"}
                aria-pressed={o.id === value}
                tabIndex={o.id === value ? 0 : -1}
                onClick={() => {
                  close(true);
                  if (o.id !== value) onPick(o.id);
                }}
              >
                <span class="kg-name">{o.name}</span>
                <span class="kg-count num">{o.count}</span>
              </HintButton>
            ))}
          </div>
        </div>
      )}
    </span>
  );
}
