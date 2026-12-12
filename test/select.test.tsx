// Единый выпадающий список (Select), стабильная раскладка таблицы и плитки сводки — на уровне разметки и CSS.
// Измерения в реальном браузере (getBoundingClientRect до/после переключения) описаны в notes/SPEC.md, «Отображение».
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, type ChainInput, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { ProducerSelect } from "../src/ui/components/ProducerSelect";
import { BuildingsTable, Summary } from "../src/ui/components/Results";
import { Select } from "../src/ui/components/Select";
import { toViewModel, type ViewModel } from "../src/ui/viewModel";

const real = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const css = readFileSync("src/styles/app.css", "utf8");
const ru = dicts.ru;
const noop = () => {};

const vmOf = (p: Partial<ChainInput>): ViewModel =>
  toViewModel(
    calculateChain(real, { targets: [{ resource: "steel", perDay: 10 }], year: 1960, quality: 0.6, recipe: {}, imports: [], water: { treat: true, quality: 0.7 }, excludeRaw: true, exactLoad: false, producerMode: "minWorkers", ...p }),
    real, "ru", { overrides: {}, flow: { year: 1960, quality: 0.6, wellQuality: 0.7 } },
  );
const table = (vm: ViewModel) => render(<BuildingsTable t={ru} vm={vm} nameMode="iconName" onProducer={noop} onResetProducer={noop} onExactRow={noop} />);

describe("Select", () => {
  const html = render(
    <Select options={[{ id: "a", name: "A", sub: "sub" }, { id: "b", name: "B" }]} value="a" label="Выбор" onPick={noop}>
      <span class="face">A</span>
    </Select>,
  );
  it("одна кнопка: содержимое и шеврон, aria-haspopup=listbox, список закрыт", () => {
    expect(html).toMatch(/<button[^>]*aria-haspopup="listbox"[^>]*aria-expanded="false"[^>]*class="sel-trigger"/);
    expect(html).toContain('<span class="sel-face"><span class="face">A</span></span><span class="sel-chevron">');
    expect(html).not.toContain("<ul");
  });
});

describe("ProducerSelect", () => {
  const vm = vmOf({});
  const r = vm.buildings.find((b) => b.producers && b.resource)!;
  const html = render(<ProducerSelect t={ru} r={r} resourceName="Сталь" iconSize={24} onPick={noop} />);
  it("кнопка «иконка + название + шеврон» с подписью «Производитель ресурса …»", () => {
    expect(html).toMatch(/aria-haspopup="listbox"/);
    expect(html).toContain(`aria-label="Производитель ресурса «Сталь»: ${r.name}"`);
    expect(html).toMatch(/<span class="nc-icon"><img[^>]*width="24"/);
    expect(html).toContain(`<span class="nc-name">${r.name}</span>`);
  });
});

describe("карточка характеристик в списке производителей", () => {
  it("у каждого варианта есть карточка здания (выпуск, входы, рабочие); у карьера — техника по слотам", () => {
    const vm = vmOf({});
    const r = vm.buildings.find((b) => b.producers && b.producers.length > 1)!;
    for (const p of r.producers!) {
      expect(p.card, p.id).toBeDefined();
      expect(p.card!.id).toBe(p.id);
      expect(p.card!.outputs.length).toBeGreaterThan(0);
    }
    const mine = vmOf({ targets: [{ resource: "rawgravel", perDay: 100 }] }).buildings.flatMap((b) => b.producers ?? []).find((p) => p.card?.machines);
    expect(mine?.card?.machines?.groups.length).toBeGreaterThan(0);
  });
});

describe("таблица не прыгает при переключении режима (разметка)", () => {
  const full = table(vmOf({ exactLoad: false }));
  const demand = table(vmOf({ exactLoad: true }));
  it("у каждой строки с переключателем слот загрузки есть в обоих режимах (место закреплено)", () => {
    for (const html of [full, demand]) {
      const mains = html.match(/<span class="out-main">.*?<\/span><\/td>/g)!;
      const toggled = mains.filter((m) => m.includes('class="exact-btn'));
      expect(toggled.length).toBeGreaterThan(0);
      expect(toggled.every((m) => m.includes('class="out-load"'))).toBe(true);
    }
  });
  it("загрузка — значение в слоте, а не вторая строка", () => {
    expect(demand).toMatch(/class="out-load"><span[^>]*class="hc-trigger tip"><span aria-hidden="true">\d[^<]*%/);
    expect(demand).not.toContain("out-side\"><span class=\"out-load");
  });
  it("колонки заданы явно: colgroup и table-layout: fixed", () => {
    expect(full).toContain("<colgroup>");
    expect(full.match(/<col /g)!.length).toBe(6); // «Кратко»; «Подробно» — 10 (render.test)
    expect(css).toMatch(/table\.buildings \{[^}]*table-layout: fixed/);
  });
  it("название и метки не переносятся, длинное название обрезается многоточием", () => {
    expect(css).toMatch(/\.nc-labels \{[^}]*flex-wrap: nowrap/);
    expect(css).toMatch(/\.nc-name \{[^}]*text-overflow: ellipsis/);
  });
});

describe("плитки сводки", () => {
  const html = render(<Summary t={ru} vm={vmOf({})} />);
  it("у каждой плитки есть мелкая строка (пустая — неразрывный пробел): значения на одном уровне", () => {
    expect(html.match(/class="card-note"/g)!.length).toBe(6); // 4 + смешанные и опасные отходы; карточки «Зданий» нет (2.2c, итерация 4)
  });
  it("содержимое по центру", () => {
    expect(css).toMatch(/\.card \{[^}]*text-align: center/);
    expect(css).toMatch(/\.card-main \{[^}]*align-items: center/);
  });
});
