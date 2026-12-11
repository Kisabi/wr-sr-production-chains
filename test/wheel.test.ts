import { describe, expect, it } from "vitest";
import { wheelDeltaY } from "../src/ui/wheel";

describe("колесо над слоем в body: сдвиг в пикселях", () => {
  it("пиксели — как есть, строки ×16, страницы — высота окна", () => {
    expect(wheelDeltaY({ deltaY: 120, deltaMode: 0 }, 800)).toBe(120);
    expect(wheelDeltaY({ deltaY: 3, deltaMode: 1 }, 800)).toBe(48);
    expect(wheelDeltaY({ deltaY: 1, deltaMode: 2 }, 800)).toBe(800);
    expect(wheelDeltaY({ deltaY: -2, deltaMode: 1 }, 800)).toBe(-32);
  });
});
