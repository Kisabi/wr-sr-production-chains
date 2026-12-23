// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { passWheel, wheelDeltaY } from "../src/ui/wheel";

describe("колесо над слоем в body: сдвиг в пикселях", () => {
  it("пиксели — как есть, строки ×16, страницы — высота окна", () => {
    expect(wheelDeltaY({ deltaY: 120, deltaMode: 0 }, 800)).toBe(120);
    expect(wheelDeltaY({ deltaY: 3, deltaMode: 1 }, 800)).toBe(48);
    expect(wheelDeltaY({ deltaY: 1, deltaMode: 2 }, 800)).toBe(800);
    expect(wheelDeltaY({ deltaY: -2, deltaMode: 1 }, 800)).toBe(-32);
  });
});

it("колесо в списке плавно накапливает шаги и останавливается после закрытия", () => {
  vi.useFakeTimers();
  const layer = document.createElement("div");
  layer.style.overflowY = "auto";
  Object.defineProperties(layer, { scrollHeight: { value: 500 }, clientHeight: { value: 100 } });
  document.body.append(layer);
  const close = passWheel(layer, () => null);
  const wheel = () => layer.dispatchEvent(new WheelEvent("wheel", { deltaY: 100, cancelable: true }));
  try {
    wheel();
    vi.advanceTimersByTime(48);
    expect(layer.scrollTop).toBeGreaterThan(0);
    expect(layer.scrollTop).toBeLessThan(100);
    wheel();
    vi.advanceTimersByTime(200);
    expect(layer.scrollTop).toBe(200);
    wheel();
    close();
    vi.advanceTimersByTime(200);
    expect(layer.scrollTop).toBe(200);
  } finally {
    close();
    layer.remove();
    vi.useRealTimers();
  }
});
