// Поповер выбора ресурса в разметке: слой уходит порталом в document.body, а не остаётся внутри панели.
// Портал подменён записью контейнера: preact-render-to-string рисует портал на месте, и по разметке «вне панели» не проверить.
import { render } from "preact-render-to-string";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dicts } from "../src/i18n";

const portals: { container: unknown }[] = [];
vi.mock("preact/compat", async (orig) => ({
  ...(await orig<typeof import("preact/compat")>()),
  createPortal: (_vnode: unknown, container: unknown) => {
    portals.push({ container });
    return null;
  },
}));

const { ResourcePopover } = await import("../src/ui/components/ResourcePopover");
const { InputPanel } = await import("../src/ui/components/InputPanel");
const { ResourcePicker } = await import("../src/ui/components/ResourcePicker");

const ru = dicts.ru;
const noop = () => {};
const groups = [{ key: "raw", title: "Сырьё", options: [{ id: "steel", name: "Сталь" }, { id: "coal", name: "Уголь" }] }];

afterEach(() => {
  portals.length = 0;
  delete (globalThis as { document?: unknown }).document;
});

describe("поповер выбора ресурса", () => {
  it("рисуется порталом в document.body — вне контейнера панели", () => {
    const body = { tag: "body" };
    (globalThis as { document?: unknown }).document = { body };
    const html = render(
      <div class="panel">
        <ResourcePopover t={ru} id="p" anchor={{ current: null }} groups={groups} value="steel" onPick={noop} onClose={noop} />
      </div>,
    );
    expect(portals).toHaveLength(1);
    expect(portals[0]!.container).toBe(body);
    expect(html).not.toContain("target-pop");
    expect(html).toBe('<div class="panel"></div>');
  });
  it("закрытый поповер в панели не рисуется", () => {
    const html = render(
      <InputPanel t={ru} inputs={{ year: "1960", quality: "60" }} invalid={{}} rows={[]} groups={groups} targetsShort=""
        onInputs={noop} onTargetValue={noop} onTargetMode={noop} onTargetResource={noop} onRemoveTarget={noop} onAddTarget={() => null} onProducer={noop} onResetProducer={noop} />,
    );
    expect(html).not.toContain("target-pop");
  });
  it("содержимое: role=dialog, aria-label, поиск, группы, «Выбрано: …»", () => {
    // Без document портал не нужен — слой рисуется на месте (SSR / тесты).
    const html = render(<ResourcePopover t={ru} id="p" anchor={{ current: null }} groups={groups} value="steel" onPick={noop} onClose={noop} />);
    expect(html).toContain('id="p"');
    expect(html).toContain('class="target-pop"');
    expect(html).toContain('role="dialog"');
    expect(html).toContain(`aria-label="${ru.inputResource}"`);
    expect(html).toContain('type="search"');
    expect(html).toContain("Сырьё");
    expect(html).toContain("<span>Уголь</span>");
    expect(html).toContain("Выбрано:");
    expect(html).toContain("Сталь");
    // тот же ResourcePicker, что и раньше
    expect(render(<ResourcePicker t={ru} label={ru.inputResource} groups={groups} value="steel" onChange={noop} />)).toContain("rpick-selected");
  });
});
