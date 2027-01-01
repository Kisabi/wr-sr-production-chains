// @vitest-environment happy-dom
import { render } from "preact";
import { act } from "preact/test-utils";
import { expect, it, vi } from "vitest";
import { dicts } from "../../src/i18n";
import { ModItem } from "../../src/ui/components/Mods";

it.each(["ru", "en"] as const)("мод: фокус на отмене, Esc и возврат, %s", async (lang) => {
  const section = document.createElement("section");
  section.tabIndex = -1;
  const host = document.createElement("ul");
  section.append(host);
  document.body.append(section);
  const m = { name: "Steel", itemId: "123", buildings: [], enabled: false, vehicleModels: 1, count: "1" };
  const remove = vi.fn(), toggle = vi.fn(), t = dicts[lang];
  try {
    await act(() => render(<ModItem m={m} t={t} onToggle={toggle} onRemove={remove} />, host));
    const input = host.querySelector<HTMLInputElement>('[role="switch"]')!;
    expect(input.getAttribute("aria-label")).toContain(m.name);
    await act(() => { input.click(); });
    expect(toggle).toHaveBeenCalledWith(m.itemId, true);
    for (const escape of [true, false]) {
      await act(() => { host.querySelector("button")!.click(); });
      const cancel = host.querySelector<HTMLButtonElement>(".mod-confirm button:last-child")!;
      expect(document.activeElement).toBe(cancel);
      expect(cancel.textContent).toBe(t.modsNo);
      expect(host.querySelector(".btn-danger")?.textContent).toBe(t.modsYes);
      expect(host.querySelector(".btn-confirm")).toBeNull();
      await act(() => {
        if (escape) cancel.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        else cancel.click();
      });
      expect(document.activeElement).toBe(host.querySelector("button"));
      expect(remove).not.toHaveBeenCalled();
    }
    await act(() => { host.querySelector("button")!.click(); });
    await act(() => { host.querySelector<HTMLButtonElement>(".btn-danger")!.click(); });
    expect(remove).toHaveBeenCalledWith(m.itemId);
    expect(document.activeElement).toBe(section);
  } finally {
    render(null, host);
    section.remove();
  }
});
