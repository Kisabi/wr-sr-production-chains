// @vitest-environment happy-dom
// Поповер выбора ресурса в настоящем DOM: портал в <body>, Esc, щелчок мимо, Tab за край, выбор.
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dicts } from "../../src/i18n";
import { ResourcePopover } from "../../src/ui/components/ResourcePopover";

const groups = [{ key: "raw", title: "Сырьё", options: [{ id: "steel", name: "Сталь" }, { id: "coal", name: "Уголь" }] }];
let host: HTMLElement | null = null;
afterEach(() => {
  if (host) render(null, host);
  host?.remove();
  host = null;
  document.body.innerHTML = "";
});

async function mount(onClose = vi.fn(), onPick = vi.fn()) {
  host = document.createElement("div");
  host.className = "panel";
  document.body.append(host);
  const anchor = document.createElement("button");
  host.append(anchor);
  anchor.focus();
  const mountPoint = document.createElement("div");
  host.append(mountPoint);
  await act(() => {
    render(<ResourcePopover t={dicts.ru} id="pop" anchor={{ current: anchor }} groups={groups} value="steel" onPick={onPick} onClose={onClose} />, mountPoint);
  });
  return { anchor, onClose, onPick, mountPoint };
}

const press = (el: EventTarget, key: string, init: KeyboardEventInit = {}) => el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));

describe("ResourcePopover в DOM", () => {
  it("слой — потомок <body>, а не панели; виден; фокус в поле поиска", async () => {
    await mount();
    const pop = document.getElementById("pop")!;
    expect(pop.querySelector("label")).toBeNull();
    expect(pop.querySelector("input")?.getAttribute("aria-label")).toBe(dicts.ru.inputResource);
    expect(pop.parentElement).toBe(document.body);
    expect(host!.contains(pop)).toBe(false);
    expect(pop.style.visibility).toBe("visible");
    expect(document.activeElement?.getAttribute("type")).toBe("search");
  });
  it("при нехватке высоты уплотняет сетку и возвращает подписи при расширении", async () => {
    await mount();
    const pop = document.getElementById("pop")!;
    let available = 400;
    Object.defineProperties(pop, {
      clientHeight: { get: () => available },
      scrollHeight: { get: () => pop.dataset.density === "icons" ? 140 : pop.dataset.density === "compact" ? 380 : 480 },
    });
    const resize = () => window.dispatchEvent(new Event("resize"));
    resize();
    expect(pop.dataset.density).toBe("compact");
    available = 300;
    resize();
    expect(pop.dataset.density).toBe("icons");
    expect(pop.querySelectorAll(".rpick-item")).toHaveLength(2);
    available = 500;
    resize();
    expect(pop.dataset.density).toBeUndefined();
  });

  it("повторяет замер после загрузки списка ресурсов", async () => {
    const { anchor, mountPoint } = await mount();
    const pop = document.getElementById("pop")!;
    Object.defineProperties(pop, {
      clientHeight: { get: () => 400 },
      scrollHeight: { get: () => pop.dataset.density ? 380 : 480 },
    });
    const many = [{ ...groups[0]!, options: Array.from({ length: 41 }, (_, i) => ({ id: String(i), name: String(i) })) }];
    await act(() => render(<ResourcePopover t={dicts.ru} id="pop" anchor={{ current: anchor }} groups={many} value="steel" onPick={vi.fn()} onClose={vi.fn()} />, mountPoint));
    expect(pop.dataset.density).toBe("compact");
    expect(pop.querySelectorAll(".rpick-item")).toHaveLength(41);
  });

  it("Esc закрывает с возвратом фокуса на кнопку (onClose(true))", async () => {
    const { onClose } = await mount();
    await act(() => { press(document.activeElement!, "Escape"); });
    expect(onClose).toHaveBeenCalledWith(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it("щелчок мимо закрывает без возврата фокуса (onClose(false)); щелчок внутри и по кнопке — нет", async () => {
    const { onClose, anchor } = await mount();
    const down = (el: Element) => el.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await act(() => { down(document.getElementById("pop")!); });
    await act(() => { down(anchor); });
    expect(onClose).not.toHaveBeenCalled();
    await act(() => { down(document.body); });
    expect(onClose).toHaveBeenCalledWith(false);
  });
  it("Tab с последнего элемента закрывает с возвратом фокуса", async () => {
    const { onClose } = await mount();
    const pop = document.getElementById("pop")!;
    const items = [...pop.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])')];
    items[items.length - 1]!.focus();
    await act(() => { press(items[items.length - 1]!, "Tab"); });
    expect(onClose).toHaveBeenCalledWith(true);
  });
  it("выбор ресурса вызывает onPick", async () => {
    const { onPick } = await mount();
    const btn = document.getElementById("pop")!.querySelector<HTMLElement>("[data-id=coal]");
    expect(btn).toBeTruthy();
    await act(() => { btn!.click(); });
    expect(onPick).toHaveBeenCalledWith("coal");
  });
  it("после размонтирования слой убран из <body>, слушатели сняты", async () => {
    const { onClose, mountPoint } = await mount();
    await act(() => { render(null, mountPoint); });
    expect(document.getElementById("pop")).toBeNull();
    press(document.body, "Escape");
    expect(onClose).not.toHaveBeenCalled();
  });
});
