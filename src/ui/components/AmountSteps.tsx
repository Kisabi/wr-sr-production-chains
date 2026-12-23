import { useLayoutEffect, useRef } from "preact/hooks";
import { ChevronIcon } from "./Icon";

interface Props {
  label: string;
  value: string;
  onChange: (value: string) => void;
  max?: number;
  integer?: boolean;
  allowZero?: boolean;
}

export function AmountSteps({ label, value, onChange, max, integer, allowZero }: Props) {
  const current = Math.max(0, Number(value) || 0);
  const decimals = String(current).split(".")[1]?.length ?? 0;
  function step(delta: number) {
    const next = current + delta;
    const precise = current < 1e-6 ? next : Number(next.toFixed(decimals));
    onChange(String(integer ? Math.max(1, Math.floor(precise)) : precise));
  }
  // При каждом повторе используем значение последнего пересчёта.
  const latestStep = useRef(step);
  latestStep.current = step;
  const repeated = useRef(false);
  const stop = useRef<() => void>(() => {});
  useLayoutEffect(() => () => stop.current(), []);

  function start(button: HTMLButtonElement, delta: number) {
    stop.current();
    repeated.current = false;
    const started = performance.now();
    function repeat() {
      if (button.disabled || !button.isConnected) {
        cancel();
        return;
      }
      repeated.current = true;
      timer = window.setTimeout(repeat, performance.now() - started < 1500 ? 140 : 65);
      latestStep.current(delta);
    }
    let timer = window.setTimeout(repeat, 400);
    function cancel() {
      window.clearTimeout(timer);
      window.removeEventListener("pointerup", cancel, true);
      window.removeEventListener("pointercancel", cancel, true);
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", cancel);
      button.removeEventListener("pointerleave", cancel);
    }
    stop.current = cancel;
    window.addEventListener("pointerup", cancel, true);
    window.addEventListener("pointercancel", cancel, true);
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", cancel);
    button.addEventListener("pointerleave", cancel);
  }

  return (
    <span class="amount-steps">
      {([1, -1] as const).map((delta) => (
        <button
          key={delta}
          type="button"
          aria-label={label + (delta === 1 ? " +1" : " −1")}
          disabled={delta < 0 ? (allowZero ? current < 1 : current <= 1) : max !== undefined && current + 1 > max}
          onPointerDown={(e) => {
            if (e.isPrimary && e.button === 0) start(e.currentTarget, delta);
          }}
          onClick={(e) => {
            if (!repeated.current || e.detail === 0) step(delta);
            repeated.current = false;
          }}
        >
          <ChevronIcon />
        </button>
      ))}
    </span>
  );
}
