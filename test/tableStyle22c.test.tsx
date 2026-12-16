// 2.2c, правки после проверки: поле цели, метки, списки зданий, вкладка «Ресурсы», шапка из иконок, общий стиль таблиц.
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, professorsOf, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { AutoBadge, SourceBadges } from "../src/ui/components/Badges";
import { BuildingCardView } from "../src/ui/components/Cards";
import { Tip } from "../src/ui/components/HoverCard";
import { NumText } from "../src/ui/components/NumText";
import { producerOptions, PickSideView } from "../src/ui/components/ProducerSelect";
import { BuildingsTable, ResourcesTab, Tabs } from "../src/ui/components/Results";
import { depositsView } from "../src/ui/deposits";
import { buildingCard, pickSide, targetProducerView, toViewModel } from "../src/ui/viewModel";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const css = readFileSync("src/styles/app.css", "utf8");
const ru = dicts.ru;
const noop = () => {};
const flow = { year: 1960, quality: 0.6 };
const steel = calculateChain(data, { targets: [{ resource: "steel", perDay: 50 }], year: 1960, quality: 0.6, recipe: {}, imports: [] });

describe("поле цели", () => {
  it("не уже 6 символов, стрелки number скрыты; в узкой строке — «зд. / т»", () => {
    // Итерация 3, п. 3: поле сжимается (flex-basis 0, min-width 5ch + 16px), seg тоже; у цели-техники порог выше — три подписи вместо двух.
    expect(css).toContain(".target-row input[type=\"number\"] { flex: 1 1 0; min-width: calc(5ch + 16px);");
    expect(css).toMatch(/@container \(max-width: 340px\) \{[^}]*\.seg-item \.lbl-full \{ display: none; \}/);
    expect(css).toMatch(/@container \(max-width: 420px\) \{[^}]*\.veh-item \.seg-item \.lbl-full \{ display: none; \}/);
    expect(css).toContain(".seg { display: inline-flex; flex: 0 1 auto; min-width: 0;");
    expect(ru.modeBuildingsShort).toBe("зд.");
    expect(dicts.en.modeBuildingsShort).toBe("bldg");
  });
});

describe("подсказки и числа", () => {
  it("Tip — HoverCard с пунктиром: фокус с клавиатуры, aria-label; текст — несколько строк", () => {
    const html = render(<Tip text={["а", "б"]} label="подпись">x</Tip>);
    expect(html).toBe('<span tabindex="0" aria-label="подпись" class="hc-trigger tip">x</span>');
  });
  it("NumText: «—» и нули приглушены, единица — отдельным приглушённым элементом", () => {
    expect(render(<NumText text="—" />)).toBe('<span class="dim">—</span>');
    expect(render(<NumText text="0,00" />)).toBe('<span class="dim">0,00</span>');
    expect(render(<NumText text="12,50 т" />)).toBe('12,50<span class="unit"> т</span>');
    expect(render(<NumText text="10,00 из 43,00 т" />)).toBe('10,00 из 43,00<span class="unit"> т</span>');
    expect(render(<NumText text="1 245,3" />)).toBe("1 245,3");
  });
});

describe("метки", () => {
  it("короткие в таблицах и списках: «ES», «гуж.»; полный текст — в подсказке и aria-label", () => {
    const html = render(<SourceBadges t={ru} dlc="dlc3" horse compact />);
    expect(html).toContain('aria-label="Early Start"');
    expect(html).toContain('<span aria-hidden="true">ES</span>');
    expect(html).toContain(`aria-label="${ru.horseBadge}"`);
    expect(html).toContain(`>${ru.horseBadgeShort}<`);
    // Подсказка у метки — без фокуса (рядом фокусируемая иконка или кнопка с карточкой здания).
    expect(html).not.toContain("tabindex");
  });
  it("полные — в карточках; «мод» короткий и так", () => {
    expect(render(<SourceBadges t={ru} dlc="dlc3" />)).toBe('<span class="badge">Early Start</span>');
    expect(render(<SourceBadges t={ru} dlc="mod" compact />)).toBe(`<span class="badge">${ru.modBadge}</span>`);
  });
  it("«авто» — пояснение в подсказке", () => {
    const html = render(<AutoBadge auto={{ badge: ru.autoBadge, hint: "почему" }} />);
    expect(html).toContain(`aria-label="${ru.autoBadge}: почему"`);
  });
  it("мелкие и спокойные; не выходят за ячейку", () => {
    expect(css).toMatch(/\.badge \{[^}]*font-size: 10px;[^}]*/);
    expect(css).toMatch(/\.badge \{[^}]*color: var\(--text-muted\)/);
    expect(css).toMatch(/\.nc-labels \{[^}]*overflow: hidden/);
    // «Только иконка»: метки — значками поверх нижнего края иконки, высота строки не меняется.
    expect(css).toMatch(/\.name-cell\.icon-only \.nc-labels \{ position: absolute; left: 0; bottom: 0;[^}]*max-width: 48px;[^}]*overflow: hidden/);
    expect(css).toMatch(/\.name-cell\.icon-only \.nc-labels \.badge \{ max-width: 48px;[^}]*font-size: 9px/);
  });
});

describe("списки выбора здания", () => {
  const producer = targetProducerView(data, "steel", steel.nodes.steel!.producerId!, "ru", undefined, undefined, flow);
  it("пункт: название без « · N раб.», справа работники и выпуск в день, рядом — карточка здания", () => {
    const opts = producerOptions(ru, producer.producers!);
    for (const p of producer.producers!) {
      expect(p.name).not.toMatch(/ · \d/);
      expect(p.side?.output?.resource).toBe("steel");
    }
    const side = render(<>{opts[0]!.side}</>);
    expect(side).toContain('class="pick-side"');
    expect(side).toContain('class="pick-out"');
    expect(side).toMatch(/steel\.webp/);
    expect(opts[0]!.detail).toBeDefined();
  });
  it("работники с высшим образованием — «+N» справа и отдельной строкой в карточке; вода и электричество в карточке", () => {
    const id = Object.values(data.buildings).find((b) => professorsOf(b) > 0 && b.production.length > 0)!.id;
    const s = pickSide(data, id, undefined, flow, "ru")!;
    expect(s.professors).toBeDefined();
    expect(render(<PickSideView t={ru} s={s} />)).toContain('class="pick-prof"');
    const card = buildingCard(data, id, undefined, flow, "ru")!;
    const html = render(<BuildingCardView t={ru} c={card} />);
    expect(html).toContain(`${ru.cardProfessors}: <span class="num">${card.professors}</span>`);
    expect(html).toContain(ru.cardTotalMW);
    expect(html).toContain(ru.cardWorkersWater);
  });
  it("«Добавить шахту…»: название без « · N раб.»", () => {
    const v = depositsView(data, {}, [], "60", {}, {}, "ru");
    expect(v.addOptions.length).toBeGreaterThan(0);
    for (const o of v.addOptions) expect(o.name).not.toMatch(/ · \d+ раб\./);
    expect(pickSide(data, v.addOptions[0]!.id, undefined, flow, "ru")?.output).toBeDefined();
  });
});

describe("вкладка «Ресурсы»", () => {
  const vm = toViewModel(steel, data, "ru", { flow });
  const html = render(<ResourcesTab t={ru} rows={vm.resources} stats={null} settingsHref="#s" />);
  it("полоса баланса в каждой строке с «нужно»; легенда; отметка «нужно»", () => {
    expect(html).toContain('class="bal-legend"');
    const withNeed = vm.resources.filter((r) => r.bar.need > 0).length;
    expect(html.split('class="bal-track"').length - 1).toBeGreaterThanOrEqual(withNeed);
    expect(html).toContain('class="bal-seg bal-produced"');
    expect(html).toContain('class="bal-need"');
  });
  it("излишек — выступ за отметкой «нужно»", () => {
    const r = vm.resources.find((x) => x.bar.surplus > 0);
    if (r) expect(html).toContain('class="bal-seg bal-surplus"');
  });
  it("колонки есть всегда, пустое — «—» (2.2c, итерация 3); единица — в шапке группы, не под названием", () => {
    // В этой цепочке нет «Уже есть», а колонка есть: ширины не меняются от данных.
    expect(vm.resources.some((r) => r.existing)).toBe(false);
    expect(html).toContain(`>${ru.resColExisting}<`);
    expect(html).toContain(`>${ru.resColImport}<`);
    expect(html).toContain(`>${ru.resColSurplus}<`);
    expect(html.match(/<col /g)!.length).toBe(8);
    expect(css).toMatch(/table\.res-table \{[^}]*table-layout: fixed/);
    expect(html).not.toContain("res-unit");
    expect(html).toContain(`${ru.resGroupChain}<span class="unit"> · т/день</span>`);
  });
  it("общий стиль таблиц", () => {
    expect(html).toContain('class="dt res-table"');
  });
});

describe("метка статистики у вкладки «Ресурсы»", () => {
  it("текст вместо ●/○, полная фраза — в title и для скринридера", () => {
    const html = render(<Tabs t={ru} tab="resources" onTab={noop} statsMark={{ kind: "off", text: "Статистика на 01.01.1960 не используется" }}>{{ scheme: null, buildings: null, resources: null, waste: null, utilities: null }}</Tabs>);
    expect(html).toContain(`<span aria-hidden="true">${ru.statsChipOff}</span>`);
    expect(html).toContain('<span class="sr-only">: Статистика на 01.01.1960 не используется</span>');
    expect(html).not.toMatch(/[●○◐]/);
  });
});

describe("общий стиль таблиц (.dt)", () => {
  const vm = toViewModel(steel, data, "ru", { flow });
  it("«Здания»: класс dt, во всю ширину и в «Только иконка»", () => {
    const html = render(<BuildingsTable t={ru} vm={vm} nameMode="icon" detail onProducer={noop} onResetProducer={noop} onExactRow={noop} />);
    expect(html).toContain('class="dt buildings detail compact"');
    // Прежде: «table.buildings.compact { width: calc(…) }» — таблица по ширине содержимого, прижата влево.
    expect(css).not.toMatch(/table\.buildings\.compact \{\s*width:/);
  });
  it("без вертикальных линий, тонкие разделители, подсветка строки, закреплённая шапка, «Итого» с акцентной линией", () => {
    expect(css).toMatch(/table\.dt th, table\.dt td \{[^}]*border: 0; border-bottom: 1px solid var\(--dt-line\)/);
    expect(css).toMatch(/table\.dt tbody tr:hover > th, table\.dt tbody tr:hover > td \{ background: var\(--dt-hover\); \}/);
    expect(css).toMatch(/table\.dt thead th \{ position: sticky; top: 0;/);
    expect(css).toMatch(/table\.dt tfoot th, table\.dt tfoot td, table\.dt tr\.dt-total > th, table\.dt tr\.dt-total > td \{[^}]*border-top: 1px solid var\(--accent\)/);
    expect(css).not.toMatch(/tr\.lvl-start > \* \{[^}]*border-top/);
  });
  it("своей вертикальной прокрутки у таблиц нет: колесо прокручивает страницу, горизонтальная — только .scroll-x (2.2c, итерация 3)", () => {
    expect(css).not.toMatch(/\.table-wrap[^{]*\{[^}]*(max-height|overflow-y|overflow: auto)/);
    expect(css).toContain(".table-wrap.scroll-x { overflow-x: auto; }");
    expect(css).toMatch(/\.table-wrap \{ position: relative; \}/);
  });
  it("ширина панели — clamp(300px, 21vw, 400px)", () => {
    expect(css).toContain("--panel-w: clamp(300px, 21vw, 400px)");
    expect(css).toMatch(/grid-template-columns: var\(--panel-w\) minmax\(0, 1fr\)/);
  });
  it("палитра не менялась: цвета таблиц — только переменные темы", () => {
    const block = css.slice(css.indexOf("/* --- Общий стиль таблиц (.dt"));
    expect(block).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });
});
