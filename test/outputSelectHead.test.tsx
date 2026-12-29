import { compactTableText, NumText } from "../src/ui/components/NumText";
// M6.3-UI-2: значение «Выпуска» не обрезается, карточка списка — независимый слой, нет ссылки «изменить», иконки электричества.
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, type ChainInput, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { BuildingsTable } from "../src/ui/components/Results";
import { placeDetail } from "../src/ui/components/Select";
import { formatTonsCompact, formatTons, formatWaterOrDash, smallMass } from "../src/ui/format";
import { OUTPUT_FULL_CHARS, toViewModel } from "../src/ui/viewModel";

const real = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const css = readFileSync("src/styles/app.css", "utf8");
const app = readFileSync("src/ui/components/App.tsx", "utf8");
const ru = dicts.ru;
const noop = () => {};

const vmOf = (p: Partial<ChainInput>) =>
  toViewModel(
    calculateChain(real, { targets: [{ resource: "steel", perDay: 10 }], year: 1960, quality: 0.6, recipe: {}, imports: [], water: { treat: true, quality: 0.7 }, excludeRaw: true, exactLoad: true, producerMode: "minWorkers", ...p }),
    real, "ru", { overrides: {}, flow: { year: 1960, quality: 0.6, wellQuality: 0.7 } },
  );

describe("«Выпуск»: значение не обрезается", () => {
  it("в CSS у значения нет многоточия, колонка закреплена", () => {
    expect(css).toMatch(/\.out-text \{[^}]*white-space: nowrap/);
    expect(css).not.toMatch(/\.out-text \{[^}]*text-overflow/);
    expect(css).toMatch(/--w-output: 2\d\dpx/);
  });
  it("полная запись «N из M т» — пока обе части укладываются в «9 999,99»", () => {
    const vm = vmOf({ targets: [{ resource: "steel", perDay: 10 }] });
    const texts = vm.buildings.flatMap((b) => b.output?.main.map((m) => m.text) ?? []);
    expect(texts.length).toBeGreaterThan(0);
    for (const x of texts) expect(x).toMatch(/ из | т$/);
  });
  it("очень большие значения — компактная запись «N / M т» без хвостовых нулей", () => {
    const vm = vmOf({ targets: [{ resource: "steel", perDay: 90000 }] });
    const main = vm.buildings.flatMap((b) => b.output?.main ?? []);
    const compact = main.filter((m) => m.text.includes(" / "));
    expect(compact.length).toBeGreaterThan(0);
    for (const m of compact) expect(m.text).not.toMatch(/,00/);
    expect(compact.every(m => m.fullText?.includes(" из "))).toBe(true);
    const large = vm.resources.filter(r => r.producedFull);
    expect(large.length).toBeGreaterThan(0);
    for (const r of large) {
      expect(r.produced).not.toContain(",");
      expect(r.producedFull).toMatch(/,\d{2}$/);
    }
    expect(OUTPUT_FULL_CHARS).toBe(16);
  });
  it("formatTonsCompact: без хвостовых нулей", () => {
    expect(formatTonsCompact(375, "ru")).toBe("375");
    expect(formatTonsCompact(12.5, "en")).toBe("12.5");
  });
});

describe("карточка списка — независимый слой", () => {
  const view = { width: 1280, height: 800 };
  const list = { left: 345, top: 400, right: 665, bottom: 520 };
  const card = { width: 260, height: 200 };
  it("справа от списка, по высоте — верхний край списка (не пункт: при смене пункта не прыгает)", () => {
    const at = placeDetail(list, card, view);
    expect(at.left).toBe(list.right + 4);
    expect(at.top).toBe(list.top);
  });
  it("прижимается внутрь окна по вертикали", () => {
    const low = { left: 345, top: 700, right: 665, bottom: 790 };
    expect(placeDetail(low, card, view).top + card.height).toBeLessThanOrEqual(view.height - 8);
    expect(placeDetail({ ...list, top: -20 }, card, view).top).toBe(8);
  });
  it("справа нет места — слева от списка, не перекрывая его", () => {
    const l = { left: 900, top: 400, right: 1230, bottom: 520 };
    const at = placeDetail(l, card, view);
    expect(at.left + card.width).toBeLessThanOrEqual(l.left);
  });
  it("узкое окно — под списком или над ним", () => {
    const narrow = { width: 375, height: 700 };
    const l = { left: 8, top: 100, right: 367, bottom: 300 };
    expect(placeDetail(l, card, narrow).top).toBeGreaterThanOrEqual(l.bottom);
    const lowList = { left: 8, top: 400, right: 367, bottom: 640 };
    const above = placeDetail(lowList, card, narrow);
    expect(above.top + card.height).toBeLessThanOrEqual(lowList.top);
  });
  it("список не содержит карточку: в CSS она свой fixed-слой, у списка нет has-detail", () => {
    expect(css).toMatch(/\.sel-detail \{[^}]*position: fixed/);
    expect(css).not.toContain("has-detail");
  });
});

describe("строка техники под сводкой", () => {
  it("ссылки «изменить» нет: ни в словарях, ни в разметке", () => {
    expect("machinesChange" in ru).toBe(false);
    expect("machinesChange" in dicts.en).toBe(false);
    expect(app).not.toContain("machinesChange");
    expect(app).not.toMatch(/<a href=\{`#\$\{MACHINES_ANCHOR\}`\}/);
  });
});

describe("заголовки электричества", () => {
  const html = render(<BuildingsTable t={ru} vm={vmOf({})} nameMode="iconName" detail onProducer={noop} onResetProducer={noop} onExactRow={noop} />);
  const brief = render(<BuildingsTable t={ru} vm={vmOf({})} nameMode="iconName" onProducer={noop} onResetProducer={noop} onExactRow={noop} />);
  it("«Подробно» (2.2c, итерация 3): группа «Электричество» — иконка игры и название, под ней подписи «проц.», «МВт», «МВт·ч»", () => {
    const heads = html.match(/<th scope="col" aria-label="[^"]*[Ээ]лектричество[^"]*"[^>]*>.*?<\/th>/g)!;
    expect(heads.length).toBe(3);
    expect(heads[0]).toContain(`<span class="th-text">${ru.colProcessMWShort}</span>`);
    expect(heads[1]).toContain(`<span class="th-text">${ru.colTotalMWShort}</span>`);
    expect(heads[2]).toContain(`<span class="th-text">${ru.colTotalMWhShort}</span>`);
    for (const h of heads) {
      expect(h).toContain("hc-trigger tip th-head");
      expect(h).not.toContain("<img");
    }
    expect(html).toMatch(/<th scope="colgroup" aria-label="Электричество[^"]*" colspan="3" class="th-num th-group">.*?eletric.*?<span class="th-text">Электричество<\/span>/s);
    expect([ru.colProcessMWShort, ru.colTotalMWShort, ru.colTotalMWhShort]).toEqual(["проц.", "МВт", "МВт·ч"]);
  });
  it("«Кратко»: иконка и подпись «МВт» под ней", () => {
    const heads = brief.match(/<th scope="col" aria-label="[^"]*[Ээ]лектричество[^"]*"[^>]*>.*?<\/th>/g)!;
    expect(heads.length).toBe(1);
    expect(heads[0]).toContain("eletric");
    expect(heads[0]).toContain("th-stack");
    expect(heads[0]).toContain(`<span class="th-text">${ru.colTotalMWShort}</span>`);
    expect(brief).toContain(`<span class="th-text">${ru.colWaterTotalShort}</span>`);
  });
  it("иконка не меняет ширину колонок: colgroup «Подробно» — 10, «Кратко» — 6", () => {
    expect(html.match(/<col /g)!.length).toBe(10);
    expect(brief.match(/<col /g)!.length).toBe(6);
  });
});

describe("A2 — малые количества", () => {
  it.each(["ru", "en"] as const)("округление на границе и единицы, %s", lang => {
    const ru = lang === "ru";
    const short = (v: number) => compactTableText(formatTons(v, lang));
    expect(short(0)).toBe(ru ? "0,00" : "0.00");
    for (const n of [0.001, 0.004999]) expect(short(n)).toBe(ru ? "< 0,01" : "< 0.01");
    for (const n of [0.005, 0.005001, 0.01]) expect(short(n)).toBe(ru ? "0,01" : "0.01");
    expect(short(-0.001)).toBe(ru ? "> −0,01" : "> −0.01");
    expect(formatWaterOrDash(0.001, lang)).toBe(ru ? "0,001" : "0.001");
    expect(smallMass(0.001, lang, true)).toBe(ru ? "1 кг/день" : "1 kg/day");
    expect(smallMass(0.000025, lang, false)).toBe(ru ? "25 г" : "25 g");
    expect(smallMass(0.005, lang, true)).toBeUndefined();
  });
  it("не смешивает масштабы и знаки сравнения", () => {
    expect(compactTableText("0,001 из 5 000,40 т")).toBe("< 0,01 из 5 000 т");
    expect(compactTableText("0.04", 1)).toBe("< 0.1");
    expect(compactTableText("≥ 0,001")).toBe("≥ 0,001");
    expect(compactTableText("10,001")).toBe("10,001");
  });
});

describe("Крупные значения в числовых ячейках", () => {
  it("сохраняет единицы и исходную точность в подсказке", () => {
    expect(compactTableText("4 999,99")).toBe("4 999,99");
    expect(compactTableText("5 000,00")).toBe("5 000");
    expect(compactTableText("5 000,01")).toBe("5 000");
    expect(compactTableText("4,999.99")).toBe("4,999.99");
    expect(compactTableText("5,000.00")).toBe("5,000");
    expect(compactTableText("8,260.50")).toBe("8,261");
    expect(compactTableText("10 000,00")).toBe("10 000");
    expect(compactTableText("≥ 171 175,54 МВт")).toBe("≥ 171 176 МВт");
    expect(compactTableText("10,999.50 t")).toBe("11,000 t");
    expect(compactTableText("12,345,678")).toBe("12,345,678");
    expect(render(<NumText text="10 000,43" />)).toContain('aria-label="10 000,43"');
  });
});
