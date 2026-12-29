// M6.2: подписи узлов схемы — перенос на две строки, значок «×N», загрузка, «только иконка».
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, type ChainInput, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { fitLabel, nodeLines, pillBox, PILL_HEIGHT } from "../src/ui/components/Scheme";
import { Scheme } from "../src/ui/components/Scheme";
import { buildingLabels } from "../src/ui/names";
import { sankeyModel } from "../src/ui/sankey";
import type { LabelNode } from "../src/ui/sankeyLayout";
import { defaultWater, DEFAULT_PRODUCER_MODE, waterOptions } from "../src/ui/settings";
import { DEFAULT_EXCLUDE_RAW, DEFAULT_EXCLUDE_TREATMENT_CHEMICALS } from "../src/ui/storage";
import { textWidth, wrapText } from "../src/ui/textWidth";

const real = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const ru = dicts.ru;

describe("wrapText: перенос по словам и после дефиса", () => {
  it("помещается — одна строка", () => {
    expect(wrapText("Ликеро-водочный завод", 300, 12)).toEqual({ lines: ["Ликеро-водочный завод"], truncated: false });
  });

  it("«Ликеро-водочный завод»: по словам, а если составное слово не помещается — после дефиса", () => {
    const w = textWidth("Ликеро-водочный", 12);
    expect(wrapText("Ликеро-водочный завод", w + 1, 12)).toEqual({ lines: ["Ликеро-водочный", "завод"], truncated: false });
    const narrow = Math.max(textWidth("водочный завод", 12), textWidth("Ликеро-", 12)) + 1;
    expect(narrow).toBeLessThan(w);
    expect(wrapText("Ликеро-водочный завод", narrow, 12)).toEqual({ lines: ["Ликеро-", "водочный завод"], truncated: false });
  });

  it("«Железорудный комбинат», «Малая станция водоподготовки» — по словам", () => {
    expect(wrapText("Железорудный комбинат", textWidth("Железорудный", 12) + 1, 12)).toEqual({ lines: ["Железорудный", "комбинат"], truncated: false });
    expect(wrapText("Малая станция водоподготовки", textWidth("водоподготовки", 12) + 1, 12)).toEqual({
      lines: ["Малая станция", "водоподготовки"],
      truncated: false,
    });
  });

  it("не помещается и в две строки — вторая с многоточием", () => {
    const max = textWidth("Малая станция", 12) + 1;
    const r = wrapText("Малая станция водоподготовки", max, 12);
    expect(r.truncated).toBe(true);
    expect(r.lines).toHaveLength(2);
    expect(r.lines[0]).toBe("Малая станция");
    expect(r.lines[1]!.endsWith("…")).toBe(true);
    for (const l of r.lines) expect(textWidth(l, 12)).toBeLessThanOrEqual(max);
  });

  it("слишком длинное слово — многоточие, по символам не переносится", () => {
    const max = 60;
    const r = wrapText("Железорудный комбинат", max, 12);
    expect(r.truncated).toBe(true);
    expect(r.lines[0]).toMatch(/^Железо.*…$/);
    expect(r.lines[1]).toBe("комбинат");
    for (const l of r.lines) expect(textWidth(l, 12)).toBeLessThanOrEqual(max);
  });

  it("строк не больше двух, каждая не шире max", () => {
    for (const s of ["Ликеро-водочный завод", "Железорудный комбинат", "Малая станция водоподготовки", "Brewery and distillery complex"]) {
      for (const max of [20, 40, 70, 100, 130]) {
        const r = wrapText(s, max, 12);
        expect(r.lines.length).toBeLessThanOrEqual(2);
        for (const l of r.lines) expect(textWidth(l, 12)).toBeLessThanOrEqual(max);
      }
    }
  });
});

describe("fitLabel: метки и строки", () => {
  it("метки после названия, если помещаются; иначе — только в карточке", () => {
    const src = { name: "Завод", badges: { recycling: true, dlc: "DLC" } };
    const wide = fitLabel(src, 200);
    expect(wide.lines).toHaveLength(1);
    expect(wide.lines[0]!.badges).toEqual(src.badges);
    expect(wide.truncated).toBe(false);
    const narrow = fitLabel(src, textWidth("Завод", 13) + 2);
    expect(narrow.lines[0]!.text).toBe("Завод");
    expect(narrow.lines[0]!.badges).toBeUndefined();
    expect(narrow.truncated).toBe(true);
  });

  it("мелкая строка «вид · значение» не помещается — только значение", () => {
    const src = { name: "Нефть", sub: "сырьё · 34,20 т/день", subShort: "34,20 т/день" };
    expect(fitLabel(src, 200).lines.map((l) => l.text)).toEqual(["Нефть", "сырьё · 34,20 т/день"]);
    const l = fitLabel(src, textWidth("34,20 т/день", 12) + 1);
    expect(l.lines.map((x) => x.text)).toEqual(["Нефть", "34,20 т/день"]);
    expect(l.truncated).toBe(true);
    expect(l.nameTruncated).toBe(false);
  });

  it("цель: значение полужирным, название переносится, ширина не больше max", () => {
    const l = fitLabel({ head: "10,0 т/день", name: "Малая станция водоподготовки" }, 100);
    expect(l.lines.map((x) => x.kind)).toEqual(["strong", "main", "main"]);
    for (const x of l.lines) expect(x.width).toBeLessThanOrEqual(100);
  });
});

describe("значок «×N»", () => {
  it("перекрывает не больше трети иконки и не заходит на подпись", () => {
    for (const icon of [32, 24]) {
      for (const n of ["×1", "×12", "×123", "×1234"]) {
        const ix = 104;
        const iy = 50;
        const blockRight = ix + icon + (40 - icon) / 2;
        const p = pillBox(ix, iy, icon, textWidth(n, 11), blockRight);
        expect(p.h).toBe(PILL_HEIGHT);
        expect(p.w).toBeGreaterThanOrEqual(textWidth(n, 11));
        const ow = Math.max(0, Math.min(p.x + p.w, ix + icon) - Math.max(p.x, ix));
        const oh = Math.max(0, Math.min(p.y + p.h, iy + icon) - Math.max(p.y, iy));
        if (n.length <= 3) expect(ow * oh).toBeLessThanOrEqual((icon * icon) / 3 + 1e-9);
        expect(p.x + p.w).toBeLessThanOrEqual(blockRight + 4);
        // Правый нижний угол иконки.
        expect(p.x + p.w).toBeGreaterThan(ix + icon);
        expect(p.y + p.h).toBeGreaterThan(iy + icon);
      }
    }
  });
});

const input = (p: Partial<ChainInput> = {}): ChainInput => ({
  targets: [{ resource: "eletronics", perDay: 10 }], year: 1960, quality: 0.6, recipe: {}, imports: [], machines: {},
  water: waterOptions(defaultWater(), DEFAULT_EXCLUDE_TREATMENT_CHEMICALS), excludeRaw: DEFAULT_EXCLUDE_RAW, exactLoad: true,
  producerMode: DEFAULT_PRODUCER_MODE, ...p,
});

describe("загрузка: в компактном режиме только в карточке, в «Развернуть» — строкой", () => {
  const labels = buildingLabels(real, "ru");
  const node: LabelNode = { id: "b", kind: "building", buildingId: Object.keys(real.buildings)[0]!, built: 3, load: 0.42, inPerDay: 1, outPerDay: 1 } as LabelNode;
  const ctx = { t: ru, lang: "ru" as const, data: real, labels, nameMode: "iconName" as const };

  it("A2 — единица малой массы не применяется к воде и энергии", () => {
    const head = (resource: string) => nodeLines({ ...ctx, expanded: false },
      { id: "tgt:" + resource, kind: "target", resource, inPerDay: 0.001, outPerDay: 0 }).head;
    expect(head("steel")).toBe("1 кг/день");
    expect(head("water")).toBe("0,001 " + ru.colPerDayM3);
    expect(head("eletric")).toBe("0,001 " + ru.summaryPowerMWhUnit);
  });

  it("компактный — без строки загрузки", () => {
    expect(nodeLines({ ...ctx, expanded: false }, node).sub).toBeUndefined();
  });
  it("«Развернуть» — «загрузка 42 %»", () => {
    expect(nodeLines({ ...ctx, expanded: true }, node).sub).toMatch(/^загрузка 42/);
  });
  it("«только иконка» — подписи нет", () => {
    expect(nodeLines({ ...ctx, nameMode: "icon", expanded: true }, node)).toEqual({ name: "" });
  });
});

describe("отрисовка: «×N» значком, «только иконка»", () => {
  const result = calculateChain(real, input());
  // Здания на схеме: при скрытой воде водоочистные (они теперь всегда в цепочке, S-35) не рисуются.
  const n = sankeyModel(result, real, { showWater: false }).nodes.filter((x) => x.kind === "building").length;
  const draw = (nameMode: "iconName" | "icon") =>
    render(<Scheme t={ru} lang="ru" data={real} result={result} cards={{}} nameMode={nameMode} showWater={false} onShowWater={() => {}} initialSize={{ width: 880, height: 760 }} />);

  it("у каждого здания значок «×N» (и N = 1), в тексте подписи «×» нет", () => {
    const html = draw("iconName");
    const pills = [...html.matchAll(/class="scheme-pill"[^>]*>.*?<text[^>]*>×(\d+)<\/text>/g)];
    expect(pills.length).toBe(n);
    const labelsText = [...html.matchAll(/<text[^>]*class="scheme-label"[^>]*>(.*?)<\/text>/g)].map((m) => m[1]).join("");
    expect(labelsText).not.toContain("×");
    // Подложка не перехватывает наведение — в CSS; здесь — что она есть у каждой подписи.
    expect([...html.matchAll(/class="scheme-label-bg"/g)].length).toBe([...html.matchAll(/class="scheme-label"/g)].length);
  });

  it("«только иконка»: подписей зданий нет, значки есть, название в aria-label", () => {
    const html = draw("icon");
    const buildingNodes = [...html.matchAll(/<g[^>]*aria-label="([^"]*)"[^>]*class="scheme-node node-building[^"]*">(.*?)<\/g>(?=<g[^>]*class="scheme-node|<\/g>)/g)];
    expect(buildingNodes.length).toBe(n);
    for (const m of buildingNodes) {
      expect(m[1]).toMatch(/\S.*, ×\d+$/);
      expect(m[2]).not.toContain("scheme-label");
      expect(m[2]).toContain("scheme-pill");
    }
    // Сырьё, цели и излишки подписаны.
    expect(html).toMatch(/class="scheme-node node-target[^"]*">.*?class="scheme-label"/);
  });
});
