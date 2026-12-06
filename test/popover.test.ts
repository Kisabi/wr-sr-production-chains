// Поповер выбора ресурса: положение (чистая функция) и правила CSS. Поведение в браузере (Esc, фокус, щелчок мимо) — без DOM-окружения
// в тестах (QUESTIONS S-54) проверено вручную, см. SPEC «Отображение».
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { anchorOutOfView, placePopover, popSize, POP_EDGE, POP_GAP } from "../src/ui/popover";

const css = readFileSync("src/styles/app.css", "utf8");
/** Тела всех правил с этим селектором (базовое и в @media), через пробел. */
const rule = (selector: string): string => {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [...css.matchAll(new RegExp(`(?:^|\\n)[ \\t]*${esc}[ \\t]*\\{([^}]*)\\}`, "g"))].map((m) => m[1]).join(" ");
};

/** Кнопка-иконка 36×36 в строке цели: левый край панели — 24 px. */
const btn = (top: number) => ({ left: 40, top, right: 76, bottom: top + 36 });
const WIDE = { width: 1440, height: 900 };

describe("popSize", () => {
  it("ширина min(440, окно − 16), высота min(70 % окна, 520)", () => {
    expect(popSize(WIDE)).toEqual({ width: 440, maxHeight: 520 });
    expect(popSize({ width: 1000, height: 600 })).toEqual({ width: 440, maxHeight: 420 });
    expect(popSize({ width: 400, height: 900 })).toEqual({ width: 384, maxHeight: 520 });
  });
});

describe("placePopover", () => {
  it("помещается снизу: сразу под строкой, левым краем у левого края панели", () => {
    const at = placePopover(btn(200), 24, WIDE, 500);
    expect(at).toEqual({ left: 24, width: 440, maxHeight: 520, top: 236 + POP_GAP });
    expect(at.bottom).toBeUndefined();
  });
  it("шире панели: ширина не зависит от неё, у правого края окна прижимается внутрь", () => {
    expect(placePopover(btn(200), 24, WIDE, 500).width).toBe(440);
    expect(placePopover(btn(200), 1300, WIDE, 500).left).toBe(WIDE.width - 440 - POP_EDGE);
    expect(placePopover(btn(200), -30, WIDE, 500).left).toBe(POP_EDGE);
  });
  it("снизу не помещается, сверху помещается: над строкой, якорь снизу (край у строки не уезжает при поиске)", () => {
    const at = placePopover(btn(600), 24, WIDE, 500);
    expect(at.top).toBeUndefined();
    expect(at.bottom).toBe(WIDE.height - 600 + POP_GAP);
    expect(at.maxHeight).toBe(520);
  });
  it("содержимое ниже предела — сторону выбирает по его высоте, а не по максимуму", () => {
    expect(placePopover(btn(600), 24, WIDE, 200).top).toBe(636 + POP_GAP);
  });
  it("не помещается ни снизу, ни сверху: прижат к краю окна, не выше окна", () => {
    const view = { width: 1200, height: 500 };
    const at = placePopover({ left: 40, top: 230, right: 76, bottom: 266 }, 24, view, 480);
    expect(at.bottom).toBeUndefined();
    expect(at.top).toBeGreaterThanOrEqual(POP_EDGE);
    expect(at.top! + Math.min(480, at.maxHeight)).toBeLessThanOrEqual(view.height - POP_EDGE);
    expect(at.maxHeight).toBeLessThanOrEqual(view.height - 2 * POP_EDGE);
  });
  it("узкое окно (< 900 px): на всю ширину, слева 8 px", () => {
    const at = placePopover(btn(120), 16, { width: 390, height: 800 }, 600);
    expect(at).toMatchObject({ left: 8, width: 374, top: 156 + POP_GAP });
    expect(placePopover(btn(120), 16, { width: 899, height: 800 }, 600)).toMatchObject({ left: 8, width: 440 });
    expect(placePopover(btn(120), 16, { width: 900, height: 800 }, 600).left).toBe(16);
  });
  it("кнопка вышла из окна — поповер закрывается", () => {
    expect(anchorOutOfView(btn(-60), WIDE)).toBe(true);
    expect(anchorOutOfView(btn(950), WIDE)).toBe(true);
    expect(anchorOutOfView(btn(100), WIDE)).toBe(false);
  });
});

describe("CSS поповера", () => {
  it("слой поверх страницы: position: fixed, z-index как у списка производителей (.sel-pop)", () => {
    const pop = rule(".target-pop");
    expect(pop).toMatch(/position:\s*fixed/);
    const z = (r: string) => /z-index:\s*(\d+)/.exec(r)?.[1];
    expect(z(pop)).toBe("1000");
    expect(z(rule(".sel-pop"))).toBe("1000");
    expect(pop).toMatch(/overflow:\s*auto/);
    expect(pop).toMatch(/width:\s*min\(440px,\s*calc\(100vw - 16px\)\)/);
    expect(pop).toMatch(/max-height:\s*min\(70vh,\s*520px\)/);
  });
  it("обходов «в потоке» нет, прокрутка и max-height панели остались", () => {
    expect(css).not.toMatch(/\.panel\s+\.target-pop/);
    expect(css).not.toMatch(/\.target-pop\s*\{[^}]*position:\s*(static|absolute)/);
    expect(rule(".panel")).toMatch(/max-height:\s*calc\(100vh - 96px\)/);
    expect(rule(".panel")).toMatch(/overflow-y:\s*auto/);
  });
});
