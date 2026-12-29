// @vitest-environment happy-dom
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import { NumText } from "../../src/ui/components/NumText";

afterEach(() => {
  render(null, document.body);
  vi.useRealTimers();
});

it.each([
  ["≥ 0,0046375", "≥ 0,0046"],
  ["≥ 0.0000999", "≥ 0.000099"],
  ["0,001 т", "< 0,01 т"],
  ["-0.0007 t", "> −0.01 t"],
  ["5,000.40 t", "5,000 t"],
])("A2 — точная запись %s при фокусе и наведении", (text, short) => {
  vi.useFakeTimers();
  act(() => render(<NumText text={text} />, document.body));
  const trigger = document.querySelector<HTMLElement>(".hc-trigger")!;
  expect(trigger.textContent).toBe(short);
  expect(trigger.tabIndex).toBe(0);
  const tip = () => document.querySelector('[role="tooltip"]')?.textContent;
  act(() => trigger.focus());
  expect(tip()).toBe(text);
  act(() => trigger.blur());
  expect(tip()).toBeUndefined();
  act(() => {
    trigger.dispatchEvent(new PointerEvent("pointerenter", { pointerType: "mouse" }));
    vi.advanceTimersByTime(200);
  });
  expect(tip()).toBe(text);
});
