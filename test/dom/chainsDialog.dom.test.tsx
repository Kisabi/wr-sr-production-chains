// @vitest-environment happy-dom
// Диалог «Цепочки» в настоящем DOM (happy-dom): Esc закрывает, фокус возвращается на кнопку-открывашку.
import { readFileSync } from "node:fs";
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameData } from "../../src/core";
import { dicts } from "../../src/i18n";
import { chainRows } from "../../src/ui/chainsView";
import { ChainsDialog } from "../../src/ui/components/Chains";
import { emptyChainState, makeSnapshot } from "../../src/ui/savedChains";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const noop = () => {};
const snap = makeSnapshot({ ...emptyChainState(), targets: [{ resource: "steel", targetMode: "perDay", perDay: "10", buildings: "1" }] } as never, "Старая", { now: new Date("2026-12-01T10:00:00Z"), newId: () => "a" });
const rows = chainRows(data, [snap], "a", false, "ru");

let host: HTMLElement | null = null;
afterEach(() => {
  if (host) render(null, host);
  host?.remove();
  host = null;
  document.body.innerHTML = "";
});

async function mount(onClose: () => void, onRename = noop, onSaveAs = noop) {
  host = document.createElement("div");
  document.body.append(host);
  const opener = document.createElement("button");
  opener.textContent = "Цепочки";
  host.append(opener);
  opener.focus();
  const mountPoint = document.createElement("div");
  host.append(mountPoint);
  await act(() => {
    render(
      <ChainsDialog t={dicts.ru} rows={rows} currentId="a" modified={false} unreadable={false} messages={[]} defaultName="Сталь"
        returnFocusTo={{ current: opener }} onClose={onClose} onLoad={noop} onRename={onRename} onDelete={noop} onExport={noop} onExportAll={noop} onSaveAs={onSaveAs} onImport={noop} />,
      mountPoint,
    );
  });
  await act(() => new Promise<void>((r) => requestAnimationFrame(() => r())));
  return { opener, mountPoint };
}

const press = (el: Element, key: string) => el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

describe("ChainsDialog в DOM", () => {
  it("диалог в <body>, фокус внутри диалога", async () => {
    await mount(noop);
    const dlg = document.body.querySelector('[role="dialog"]');
    expect(dlg).not.toBeNull();
    expect(document.body.querySelector(".modal-backdrop")?.parentElement).toBe(document.body);
    expect(dlg!.contains(document.activeElement)).toBe(true);
  });

  it("Esc закрывает диалог", async () => {
    const onClose = vi.fn();
    await mount(onClose);
    await act(() => { press(document.activeElement!, "Escape"); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("фокус возвращается на кнопку, которой открыт диалог", async () => {
    const onClose = vi.fn();
    const { opener, mountPoint } = await mount(onClose);
    await act(() => { render(null, mountPoint); });
    expect(document.activeElement).toBe(opener);
  });

  it("Enter при смене имени подтверждает только переименование и возвращает фокус", async () => {
    const rename = vi.fn(), save = vi.fn();
    await mount(noop, rename, save);
    await act(() => { document.querySelector<HTMLElement>('[data-act="rename"]')!.click(); });
    const field = document.querySelector<HTMLInputElement>(".chain-rename input")!;
    expect(document.activeElement).toBe(field);
    expect(document.querySelector(".chain-rename .btn-confirm")?.textContent).toBe(dicts.ru.chainRenameOk);
    await act(() => {
      field.value = "Сталь";
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(() => { expect(press(field, "Enter")).toBe(false); });
    expect(rename).toHaveBeenCalledWith("a", "Сталь");
    expect(save).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(document.querySelector('[data-act="rename"]'));
  });

  it("Esc во время подтверждения удаления отменяет подтверждение, диалог остаётся", async () => {
    const onClose = vi.fn();
    await mount(onClose);
    const del = document.body.querySelector<HTMLElement>('[data-act="delete"]')!;
    await act(() => { del.click(); });
    expect(document.body.querySelector('[data-act="confirmDelete"], [data-autofocus]')).not.toBeNull();
    expect(document.activeElement?.textContent).toBe(dicts.ru.chainNo);
    expect(document.querySelector(".chain-confirm .btn-confirm")).toBeNull();
    expect(document.querySelector(".chain-confirm .btn-danger")?.textContent).toBe(dicts.ru.chainYes);
    await act(() => { press(document.activeElement!, "Escape"); });
    expect(onClose).not.toHaveBeenCalled();
    expect(document.body.querySelector('[data-act="delete"]')).not.toBeNull();
    expect(document.activeElement).toBe(document.querySelector('[data-act="delete"]'));
  });

  it("Tab с последнего элемента переходит на первый (фокус-ловушка)", async () => {
    await mount(noop);
    const dlg = document.body.querySelector<HTMLElement>('[role="dialog"]')!;
    const items = [...dlg.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')];
    items[items.length - 1]!.focus();
    await act(() => { press(items[items.length - 1]!, "Tab"); });
    expect(document.activeElement).toBe(items[0]);
  });
});
