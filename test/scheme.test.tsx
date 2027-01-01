// Отрисовка вкладки «Схема» (preact-render-to-string) на реальном data.json.
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, type ChainInput, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { Scheme } from "../src/ui/components/Scheme";
import { layoutSankey } from "../src/ui/sankeyLayout";
import { sankeyModel } from "../src/ui/sankey";
import { textWidth } from "../src/ui/textWidth";
import { DEFAULT_EXACT_LOAD, DEFAULT_EXCLUDE_RAW, DEFAULT_EXCLUDE_TREATMENT_CHEMICALS, DEFAULT_SHOW_WATER } from "../src/ui/storage";
import { defaultWater, DEFAULT_PRODUCER_MODE, waterOptions } from "../src/ui/settings";
import { toViewModel } from "../src/ui/viewModel";

const real = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const ru = dicts.ru;
const noop = () => {};

/** Настройки сайта по умолчанию. */
const input = (p: Partial<ChainInput> = {}): ChainInput => ({
  targets: [{ resource: "eletronics", perDay: 10 }], year: 1960, quality: 0.6, recipe: {}, imports: [], machines: {},
  water: waterOptions(defaultWater(), DEFAULT_EXCLUDE_TREATMENT_CHEMICALS), excludeRaw: DEFAULT_EXCLUDE_RAW, exactLoad: DEFAULT_EXACT_LOAD,
  producerMode: DEFAULT_PRODUCER_MODE, ...p,
});

function draw(p: Partial<ChainInput> = {}, showWater = DEFAULT_SHOW_WATER, size?: { width: number; height: number; narrow?: boolean }) {
  const result = calculateChain(real, input(p));
  const vm = toViewModel(result, real, "ru", { flow: { year: 1960, quality: 0.6, wellQuality: 0.9 } });
  const cards = Object.fromEntries(vm.buildings.map((r) => [r.id!, r.card]));
  const html = render(
    <Scheme t={ru} lang="ru" data={real} result={result} cards={cards} nameMode="iconName" showWater={showWater} onShowWater={noop} initialSize={size} />,
  );
  return { html, model: sankeyModel(result, real, { showWater }) };
}

const count = (html: string, re: RegExp) => [...html.matchAll(re)].length;

describe("схема: электроника, настройки по умолчанию", () => {
  const { html, model } = draw();

  it("есть svg с role img и подписью", () => {
    expect(html).toMatch(/<svg[^>]*role="group"/);
    expect(html).toMatch(/aria-label="Схема цепочки: \d+ здани[йяе]?, потоков: \d+"/);
  });

  it("число узлов и лент совпадает с моделью", () => {
    expect(model.nodes.length).toBeGreaterThan(3);
    expect(html.includes("Скрыть отдельные узлы излишков")).toBe(model.nodes.some(n => n.kind === "surplus"));
    expect(count(html, /class="scheme-node /g)).toBe(model.nodes.length);
    expect(count(html, /class="scheme-link /g)).toBe(model.links.length);
  });

  it("нет NaN и Infinity", () => {
    expect(html).not.toMatch(/NaN|Infinity/);
  });

  it("список потоков для скринридера", () => {
    expect(count(html, /<li>/g)).toBe(model.links.length);
  });
});

describe("схема: другие режимы", () => {
  it("вода показана, водоочистка в цепочке, сталь + электродетали, без излишков — без NaN", () => {
    const { html, model } = draw(
      { targets: [{ resource: "steel", perDay: 20 }, { resource: "ecomponents", perDay: 5 }], excludeRaw: false, exactLoad: true, water: { treat: true, quality: 0.9 } },
      true,
    );
    expect(model.nodes.some((n) => n.kind === "workersWater")).toBe(true);
    expect(html).not.toMatch(/NaN|Infinity/);
    expect(count(html, /class="scheme-node /g)).toBe(model.nodes.length);
  });

  it("пустой результат — тот же текст, что у таблицы", () => {
    const { html } = draw({ targets: [] });
    expect(html).toContain(ru.noBuildings);
    expect(html).not.toContain("<svg");
  });
});

/** Цель «N зданий»: т/день = N × выпуск одного здания производителя (как в форме целей). */
function byBuildings(resource: string, n: number, p: Partial<ChainInput> = {}) {
  const r = calculateChain(real, input({ ...p, targets: [{ resource, perDay: 1 }] }));
  return { resource, perDay: n * r.nodes[resource]!.outPerBuilding };
}

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
const unescape = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/** Блоки узлов, значки «×N» и подписи с подложкой не выходят за viewBox; строки подписи помещаются в подложку. */
function expectInsideViewBox(html: string) {
  const svg = html.match(/<svg[^>]*role="group"[^>]*>/)![0];
  const vb = attr(svg, "viewBox")!.split(" ").slice(2);
  const W = Number(vb[0]);
  const H = Number(vb[1]);
  const eps = 0.5;
  const box = (tag: string) => ["x", "y", "width", "height"].map((k) => Number(attr(tag, k))) as [number, number, number, number];
  const inside = ([x, y, w, h]: [number, number, number, number]) => {
    expect(x).toBeGreaterThanOrEqual(-eps);
    expect(y).toBeGreaterThanOrEqual(-eps);
    expect(x + w).toBeLessThanOrEqual(W + eps);
    expect(y + h).toBeLessThanOrEqual(H + eps);
  };
  // preact-render-to-string закрывает <rect> тегом </rect>.
  for (const m of html.matchAll(/<rect[^>]*class="scheme-block"[^>]*>/g)) inside(box(m[0]));
  for (const m of html.matchAll(/<g[^>]*class="scheme-pill"[^>]*><rect[^>]*>/g)) inside(box(m[0].slice(m[0].indexOf("<rect"))));
  let checked = 0;
  for (const m of html.matchAll(/<rect[^>]*class="scheme-label-bg"[^>]*>(?:<\/rect>)?<text[^>]*class="scheme-label"[^>]*>(.*?)<\/text>/g)) {
    const bg = box(m[0].slice(0, m[0].indexOf(">") + 1));
    inside(bg);
    // Строки: у названия 12 px (метки — 11 px), у значения цели 13 px полужирный, мелкая — 11 px.
    for (const line of m[1]!.matchAll(/<tspan x="[^"]*" y="[^"]*" dy="[^"]*"(?: class="([^"]*)")?>(.*?)<\/tspan>(?=<tspan x=|$)/g)) {
      const kind = line[1];
      const badges = [...line[2]!.matchAll(/<tspan class="scheme-badge">(.*?)<\/tspan>/g)].map((b) => unescape(b[1]!)).join("");
      const own = unescape(line[2]!.replace(/<tspan class="scheme-badge">.*?<\/tspan>/g, ""));
      const w = kind === "strong" ? textWidth(own, 14, true) : kind === "scheme-sub" ? textWidth(own, 12) : textWidth(own, 13) + textWidth(badges, 12);
      expect(w).toBeLessThanOrEqual(bg[2] - 8 + eps);
      checked++;
    }
  }
  expect(checked).toBeGreaterThan(0);
  return W;
}

describe("схема вписана в окно: ничего не выходит за viewBox", () => {
  const chains: [string, Partial<ChainInput>][] = [
    ["пиво 1 здание + электроника 1 здание", { targets: [byBuildings("alcohol", 1), byBuildings("eletronics", 1)] }],
    ["электроника", {}],
    ["сталь + электродетали", { targets: [{ resource: "steel", perDay: 20 }, { resource: "ecomponents", perDay: 5 }] }],
  ];
  // Окно 1280 px: контейнер рядом с панелью ввода ≈ 880 px; «Развернуть» — почти всё окно; телефон — 375 px.
  const sizes = [
    { label: "окно 1280", width: 880, height: 760, narrow: false },
    { label: "развёрнуто 1280", width: 1254, height: 900, narrow: false },
    { label: "окно 375", width: 349, height: 640, narrow: true },
  ];
  for (const [name, p] of chains) {
    for (const excludeRaw of [true, false]) {
      for (const water of [false, true]) {
        for (const size of sizes) {
          it(`${name}, сырьё ${excludeRaw ? "исключено" : "строится"}, вода ${water ? "вкл." : "выкл."}, ${size.label}`, () => {
            const { html } = draw({ ...p, excludeRaw }, water, size);
            expect(html).not.toMatch(/NaN|Infinity/);
            const w = expectInsideViewBox(html);
            if (!size.narrow) expect(w).toBe(size.width);
            else expect(w).toBeGreaterThanOrEqual(size.width);
          });
        }
      }
    }
  }
});

describe("кнопка «Развернуть»", () => {
  it("есть над схемой", () => {
    const { html } = draw();
    const btn = html.match(/<button[^>]*class="btn scheme-expand"[^>]*>([^<]*)<\/button>/)!;
    expect(btn[0]).toContain('aria-expanded="false"');
    expect(btn[1]).toBe("Развернуть");
  });
});

describe("Обход промежуточных блоков (2.6.0)", () => {
  const cases: Record<string, Partial<ChainInput>> = {
    electronics: {},
    city: {
      targets: [{ resource: "alumina", perDay: 199.8 }, { resource: "steel", perDay: 43 }],
      recipe: { alumina: "vanilla:alumina_plant", steel: "vanilla:steel_mill" },
    },
    eight: {
      targets: ["eletronics", "ecomponents", "steel", "plastics", "chemicals", "mcomponents", "concrete", "prefabpanels"]
        .map((resource) => ({ resource, perDay: 10 })),
    },
    simple: { targets: [{ resource: "steel", perDay: 10 }] },
  };
  it("A8.3 · уголь и бокситы проходят раздельно без изменения блоков и высоты", () => {
    const model = sankeyModel(calculateChain(real, input({ ...cases.city, producerMode: "fixed" })), real, { showWater: false });
    for (const height of [600, 800]) {
      const layout = layoutSankey(model, 1100, height);
      expect(layout.height).toBe(height);
      const [coal, bauxite] = ["coal", "bauxite"].map(resource => {
        const link = layout.links.find(l => l.resource === resource && l.long)!;
        const span = link.path.match(/([\d.]+),([\d.]+)H([\d.]+)/)!;
        return { y: Number(span[2]), width: link.width, length: Number(span[3]) - Number(span[1]) };
      });
      const gap = coal!.y - bauxite!.y - (coal!.width + bauxite!.width) / 2;
      if (height === 600) {
        expect(coal!.length).toBeCloseTo(67.68, 2);
        expect(gap).toBeCloseTo(2);
      } else expect(gap).toBeGreaterThan(2);
    }
  });

  for (const [name, params] of Object.entries(cases)) {
    it(name, () => {
      const model = sankeyModel(calculateChain(real, input(params)), real, { showWater: true });
      for (const width of [980, 520]) {
        const layout = layoutSankey(model, width, 600);
        const nodes = new Map(layout.nodes.map((n) => [n.id, n]));
        for (const link of layout.links.filter((l) => l.long)) {
          const start = nodes.get(link.source)!.layer;
          const end = nodes.get(link.target)!.layer;
          const spans = [...link.path.matchAll(/([\d.]+),([\d.]+)H([\d.]+)/g)];
          for (const block of layout.nodes.filter((n) => n.layer > start && n.layer < end)) {
            const radius = link.width / 2;
            const span = spans.find((m) => Number(m[1]) <= block.x0 - radius && Number(m[3]) >= block.x1 + radius);
            expect(span, link.path).toBeDefined();
            const y = Number(span![2]);
            expect(y + radius < block.by0 || y - radius > block.by1).toBe(true);
          }
        }
      }
    });
  }
});
