// Страница «Настройки» (2.2c, итерация 6): меню разделов, «Производители» (поиск, фильтр, «изменено», только просмотр), «Добыча».
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import type { GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { Producer, Settings, SETTINGS_ANCHORS } from "../src/ui/components/Settings";
import { AUTO_PRODUCER, emptySettings, filterProducerChoices, machineSettingsRows, producerChoices, setRecipe } from "../src/ui/settings";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const ru = dicts.ru;
const noop = () => {};
const opts = { year: 1960, quality: 1 };
const DLC5 = ["lox", "n2o4", "udmh", "kerosene"];

describe("producerChoices: все ресурсы и метка «изменено»", () => {
  const s = emptySettings();
  const all = producerChoices(data, s, opts, "ru", undefined, true);

  it("по умолчанию — только ресурсы с выбором; all — и с одним производителем (Space Program — только просмотр)", () => {
    const choice = producerChoices(data, s, opts, "ru");
    expect(choice.every((c) => !c.single)).toBe(true);
    for (const r of DLC5) {
      expect(choice.some((c) => c.resource === r), r).toBe(false);
      const row = all.find((c) => c.resource === r);
      expect(row, r).toMatchObject({ single: true });
      expect(row!.options).toHaveLength(1);
      expect(row!.options[0]!.id.startsWith("dlc5:")).toBe(true);
    }
    // Ресурсов без производителя в списке нет.
    expect(all.every((c) => c.options.length > 0)).toBe(true);
    expect(all.length).toBeGreaterThan(choice.length);
  });

  it("у каждого здания — общая карточка здания (как в выборе шахты) и работники справа", () => {
    const chem = all.find((c) => c.resource === "chemicals")!;
    for (const o of chem.options) {
      expect(o.card?.id).toBe(o.id);
      expect(o.side?.workers).toBeTruthy();
    }
  });

  it("«изменено»: только при записи не по умолчанию", () => {
    expect(all.some((c) => c.changed)).toBe(false);
    const fixed = { ...s, producerMode: "fixed" as const };
    const picked = setRecipe(data, fixed, "chemicals", "dlc3:chemical_plant", opts);
    const row = producerChoices(data, picked, opts, "ru").find((c) => c.resource === "chemicals")!;
    expect(row.changed).toBe(true);
    // Выбор умолчания в «фиксированном» снимает запись — метки нет.
    const back = setRecipe(data, picked, "chemicals", "vanilla:chemical_plant", opts);
    expect(producerChoices(data, back, opts, "ru").find((c) => c.resource === "chemicals")!.changed).toBe(false);
    // «Меньше всего работников»: «Авто» — не изменено, закреплённое здание — изменено.
    const auto = setRecipe(data, s, "chemicals", "vanilla:chemical_plant", opts);
    expect(producerChoices(data, auto, opts, "ru").find((c) => c.resource === "chemicals")!.changed).toBe(true);
    const unpinned = setRecipe(data, auto, "chemicals", AUTO_PRODUCER, opts);
    expect(producerChoices(data, unpinned, opts, "ru").find((c) => c.resource === "chemicals")!.changed).toBe(false);
  });
});

describe("filterProducerChoices: поиск и фильтр", () => {
  const all = producerChoices(data, emptySettings(), opts, "ru", undefined, true);

  it("«Есть выбор» скрывает ресурсы с одним производителем, «Все ресурсы» — нет", () => {
    expect(filterProducerChoices(all, "", "choice").every((c) => !c.single)).toBe(true);
    expect(filterProducerChoices(all, "", "all")).toHaveLength(all.length);
  });

  it("поиск по названию и id ресурса, по названию и id здания, без учёта регистра", () => {
    const chemName = all.find((c) => c.resource === "chemicals")!.name;
    expect(filterProducerChoices(all, chemName.toUpperCase(), "choice").map((c) => c.resource)).toContain("chemicals");
    expect(filterProducerChoices(all, "LOX", "all").map((c) => c.resource)).toEqual(["lox"]);
    expect(filterProducerChoices(all, "LOX", "choice")).toEqual([]);
    // По id здания: химзавод DLC Early Start есть только у химикатов.
    expect(filterProducerChoices(all, "dlc3:chemical_plant", "choice").map((c) => c.resource)).toEqual(["chemicals"]);
    expect(filterProducerChoices(all, "нет такого", "all")).toEqual([]);
  });
});

describe("строка ресурса", () => {
  const all = producerChoices(data, { ...emptySettings(), producerMode: "fixed", recipe: { chemicals: "dlc3:chemical_plant" } }, opts, "ru", undefined, true);

  it("выбор — список с иконкой здания и работниками значком; метка «изменено»; карточки — по раскрытию", () => {
    const chem = all.find((c) => c.resource === "chemicals")!;
    const closed = render(<Producer t={ru} choice={chem} onProducer={noop} onClearProducer={noop} />);
    expect(closed).toContain('aria-expanded="false"');
    expect(closed).toContain(`>${ru.producerChanged}<`);
    expect(closed).toContain('class="sel-workers"');
    expect(closed).not.toContain("hcard-body");
    const open = render(<Producer t={ru} choice={chem} onProducer={noop} onClearProducer={noop} initialOpen />);
    expect(open.match(/class="hcard-body"/g)).toHaveLength(chem.options.length);
    expect(open).toContain('class="prod-card is-selected"');
  });

  it("один производитель — без списка, только здание", () => {
    const lox = all.find((c) => c.resource === "lox")!;
    const html = render(<Producer t={ru} choice={lox} onProducer={noop} onClearProducer={noop} />);
    expect(html).toContain('class="prod-static"');
    expect(html).not.toContain("sel-trigger");
    expect(html).not.toContain(ru.producerChanged);
  });
});

describe("страница целиком", () => {
  const s = emptySettings();
  const html = render(
    <Settings
      t={ru} year={1960} water={s.water} onWater={noop} table={s.table} onTable={noop}
      machineRows={machineSettingsRows(data, {}, "ru")} producers={producerChoices(data, s, opts, "ru", undefined, true)}
      producerMode={s.producerMode} onProducerMode={noop} modsInAuto={false} onModsInAuto={noop} horseInAuto={false} onHorseInAuto={noop}
      changed={false} onMachine={noop} onProducer={noop} onClearProducer={noop} onReset={noop}
      mods={{ mods: [], notPersistent: false, loading: false, onEntries: noop, onFiles: noop, onToggle: noop, onRemove: noop }}
      stats={{ view: null, loading: false, exportFree: false, onExportFree: noop, autofill: true, onAutofill: noop, onFile: noop, onForget: noop }}
    />,
  );

  it("меню: сначала «Общие», затем «Цепочки» (Добыча, Вид таблицы, Производители), разделы по порядку; у каждого раздела свой якорь; старые якоря на месте", () => {
    const order = [ru.settingsGroupGeneral, ru.statsTitle, ru.modsTitle, ru.settingsGroupChains, ru.settingsMiningTitle, ru.settingsTableTitle, ru.settingsProducersTitle];
    const nav = html.slice(html.indexOf('class="settings-nav"'), html.indexOf("</nav>"));
    const at = order.map((x) => nav.indexOf(`>${x}<`));
    expect(at.every((x) => x >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    for (const id of SETTINGS_ANCHORS) expect(html, id).toContain(`id="${id}"`);
    expect(html).toContain('aria-current="true"');
    // Узкий экран: тот же список разделов выпадающим списком.
    expect(html).toMatch(/<optgroup label="Цепочки">/);
  });

  it("«Сбросить настройки» — внизу меню (и внизу страницы на узком экране)", () => {
    expect(html.match(new RegExp(`>${ru.settingsReset}<`, "g"))).toHaveLength(2);
    expect(html.indexOf(ru.settingsReset)).toBeLessThan(html.indexOf('class="settings-content"'));
  });

  it("«Здания модов / Гужевые здания в автовыборе» — в «Производителях»", () => {
    const producers = html.slice(html.indexOf('id="settings-producers"'), html.length);
    expect(producers).toContain(ru.modsInAuto);
    expect(producers).toContain(ru.horseInAuto);
  });

  it("«Добыча»: работники значком и числом, без « · N раб.»; качество воды — поле с «%»", () => {
    const mining = html.slice(html.indexOf('id="settings-mining"'), html.indexOf('id="settings-table"'));
    expect(mining).toContain('class="machine-workers"');
    expect(mining).not.toMatch(/ · \d+ раб\./);
    expect(mining).toMatch(/class="input-suffix input-narrow"><input[^>]*class="water-quality"[^>]*\/><span[^>]*class="suffix">%<\/span>/);
    expect(mining.match(/role="switch"/g)?.length).toBe(machineSettingsRows(data, {}, "ru").length);
  });

  it("пояснения — одним стилем .hint; длинные — в «i»", () => {
    expect(html).not.toContain('<p class="muted">');
    expect(html).toContain('class="hc-trigger tip info-tip"');
  });
});
