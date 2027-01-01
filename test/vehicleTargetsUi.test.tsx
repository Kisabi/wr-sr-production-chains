// Цели-техника в панели (этап «Техника», шаг 4, этап 3): строка цели (поле, период, подсказка, aria-invalid, «не считается»,
// удаление у единственной цели), «+ Ресурс / + Техника», иконки в полосе. Разметка — render-to-string; подсказка с числом линий
// и загрузкой — по настоящему расчёту на public/data (data.json + vehicles.json).
import { existsSync, readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, resolveVehicleTargets, unitsPerDay, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { buildChainInput } from "../src/ui/chainInput";
import { InputPanel, PanelRail, type VehicleTargetsProps } from "../src/ui/components/InputPanel";
import { formatLines, formatUnitsPerDay } from "../src/ui/format";
import { buildingLabels } from "../src/ui/names";
import { emptySettings } from "../src/ui/settings";
import { defaultTarget } from "../src/ui/targets";
import { reasonText, vehicleHint, vehicleRows, vehicleWarnings, yearsText, type VehicleRowView } from "../src/ui/vehicleRows";
import type { VehiclesFile } from "../src/ui/vehiclesData";

const ru = dicts.ru;
const en = dicts.en;
const noop = () => {};

const row = (over: Partial<VehicleRowView> = {}): VehicleRowView => ({
  key: 7,
  input: { model: "vanilla:personal_f125", amount: "30", period: "month" },
  name: "F 125p",
  hint: "≈ 0,99 шт/сут",
  invalid: false,
  ...over,
});

const vehProps = (rows: VehicleRowView[], over: Partial<VehicleTargetsProps> = {}): VehicleTargetsProps => ({
  rows,
  picker: { items: null, empty: ru.vehiclesLoading, lang: "ru", card: () => null },
  onRequest: noop,
  onAmount: noop,
  onPeriod: noop,
  onModel: noop,
  onFactoryAdd: noop,
  onFactoryReplace: noop,
  onFactoryRemove: noop,
  onFactoryMode: noop, onFactoryMove: noop, onFactoryShare: () => true,
  onRemove: noop,
  onAdd: () => null,
  ...over,
});

const panel = (resRows: number, vehicles?: VehicleTargetsProps, t = ru) =>
  render(
    <InputPanel t={t} inputs={{ year: "1960", quality: "60" }} invalid={{}} groups={[]} targetsShort=""
      rows={Array.from({ length: resRows }, (_, i) => ({ key: 100 + i, input: defaultTarget(), name: "Электродетали", hint: "", invalid: false, unitPerDay: "т/день", unitShort: "т" }))}
      onInputs={noop} onTargetValue={noop} onTargetMode={noop} onTargetResource={noop} onRemoveTarget={noop} onAddTarget={() => null} onProducer={noop} onResetProducer={noop}
      {...(vehicles ? { vehicles } : {})} />,
  );

describe("строка цели-техники", () => {
  it("название, метка DLC, поле (дробное), «в месяц / в год» с короткими подписями, подсказка", () => {
    const html = panel(1, vehProps([row({ dlc: "dlc3", hint: "≈ 0,99 шт/сут · Автозавод: 1 линия, загрузка 22 %" })]));
    expect(html).toContain('class="veh-name"');
    expect(html).toContain("F 125p");
    expect(html).toContain(">ES<");
    expect(html).toContain('<input type="number" min="0" step="any" inputmode="decimal" aria-label="F 125p: штук за период" value="30" aria-invalid="false"');
    expect(html).toContain(`aria-label="F 125p: период"`);
    expect(html).toContain(`value="month" checked aria-label="${ru.vehPeriodMonth}"`);
    expect(html).toContain(`aria-label="${ru.vehPeriodYear}"`);
    expect(html).toContain('<span class="lbl-short">мес</span>');
    expect(html).toContain('<span class="lbl-short">год</span>');
    expect(html).toContain("≈ 0,99 шт/сут · Автозавод: 1 линия, загрузка 22 %");
    // Иконка — кнопка окна выбора модели (этап 4: VehiclePicker, модальное окно).
    expect(html).toContain(`aria-label="Модель цели: F 125p"`);
    expect(html).toContain('<button type="button" aria-label="Модель цели: F 125p" aria-haspopup="dialog" class="target-res">');
  });

  it("несколько моделей на линии: подсказка «по всем моделям этой линии»", () => {
    const html = panel(1, vehProps([row({ hint: "≈ 1 шт/сут · Автозавод: 1 линия, загрузка 50 %", hintShared: ru.vehRowHintShared })]));
    expect(html).toContain(`title="${ru.vehRowHintShared}"`);
    expect(html).toContain("has-tip");
  });

  it("неверный ввод → aria-invalid", () => {
    expect(panel(1, vehProps([row({ invalid: true, input: { model: "m", amount: "", period: "year" } })]))).toContain('aria-invalid="true"');
  });

  it("модель «не считается»: строка остаётся с пометкой «Расход не известен: <причина>», поле доступно", () => {
    const text = `${ru.vehCostUnknown}: ${reasonText(ru, ["noFormula"])}`;
    const html = panel(1, vehProps([row({ notComputed: text, hint: "" })]));
    expect(html).toContain("veh-off");
    expect(html).toContain("Расход не известен: гужевой транспорт: формулы расхода нет");
    expect(html).not.toMatch(/type="number"[^>]*disabled/);
  });

  it("A4 — можно удалить последнюю цель обоих типов", () => {
    const removeBtns = (html: string) => [...html.matchAll(/<button [^>]*class="target-remove"[^>]*>/g)].map((m) => m[0]);
    // Только техника, одна строка.
    expect(removeBtns(panel(0, vehProps([row()])))).toEqual([expect.not.stringContaining("disabled")]);
    // Ресурс + техника — обе удаляются.
    for (const b of removeBtns(panel(1, vehProps([row()])))) expect(b).not.toContain("disabled");
    // Один ресурс без техники.
    expect(removeBtns(panel(1, vehProps([])))[0]).not.toContain("disabled");
  });

  it("«+ Ресурс» и «+ Техника»; без блока техники — прежняя «+ Добавить цель»", () => {
    const html = panel(1, vehProps([]));
    expect(html).toContain(`+ ${ru.addResourceTarget}`);
    expect(html).toContain(`+ ${ru.addVehicleTarget}`);
    // «+ Техника» — обычная кнопка, открывает окно выбора (этап 4): подсказка — title, имя — текст кнопки.
    expect(html).toContain(`<button type="button" aria-haspopup="dialog" title="${ru.addVehicleTargetHint}" class="btn target-add veh-add">+ ${ru.addVehicleTarget}</button>`);
    expect(panel(1)).toContain(`+ ${ru.targetAdd}`);
    expect(panel(1, vehProps([]), en)).toContain("+ Vehicle");
  });

  it("лимиты отдельно: 10 моделей — «+ Техника» выключена, «+ Ресурс» доступна", () => {
    const rows = Array.from({ length: 10 }, (_, i) => row({ key: i, input: { model: `m${i}`, amount: "1", period: "month" } }));
    const html = panel(1, vehProps(rows));
    expect(html).toContain('<button type="button" disabled aria-haspopup="dialog" title="Не больше 10 целей-техники" class="btn target-add veh-add">+ Техника</button>');
    expect(html).toContain('<button type="button" title="Добавить цель-ресурс" aria-haspopup="dialog" aria-expanded="false" class="btn target-add">+ Ресурс</button>');
  });

  it("полоса на «Схеме»: иконки целей-техники после иконок ресурсов", () => {
    const html = render(
      <PanelRail t={ru} open={false} controls="p" onOpen={noop} labels={["Сталь 1 здание"]}
        rows={[{ key: 1, input: defaultTarget("steel"), name: "Сталь", icon: "icons/resources/steel.webp", hint: "", invalid: false, unitPerDay: "", unitShort: "" }]}
        vehicles={[{ key: 2, icon: "icons/models/vanilla-personal_f125.webp", label: "F 125p 30 в месяц" }]} />,
    );
    expect(html.indexOf("steel.webp")).toBeLessThan(html.indexOf("vanilla-personal_f125.webp"));
    expect(html).toContain(`aria-label="${ru.panelOpen}: F 125p 30 в месяц"`);
  });
});

describe("тексты", () => {
  it("годы: «1967–1983», «с 1967», «—»", () => {
    expect(yearsText(ru, [1967, 1983])).toBe("1967–1983");
    expect(yearsText(ru, [1967, null])).toBe("с 1967");
    expect(yearsText(en, [1967, null])).toBe("from 1967");
    expect(yearsText(ru, null)).toBe("—");
  });
  it("причины: коды через «; », неизвестный — как есть", () => {
    expect(reasonText(ru, ["traction", "zzz"])).toBe("вид тяги не определён по файлам игры; zzz");
    expect(reasonText(en, ["unresolvedUnit"])).toBe("a trainset unit was not found in the game files");
  });
  it("линии и шт/сут", () => {
    expect([1, 2, 5].map((n) => formatLines(n, "ru"))).toEqual(["1 линия", "2 линии", "5 линий"]);
    expect([1, 2].map((n) => formatLines(n, "en"))).toEqual(["1 line", "2 lines"]);
    expect(formatUnitsPerDay(30 / (365 / 12), "ru")).toBe("0,99");
    expect(formatUnitsPerDay(1 / 365, "ru")).toBe("0,0027");
    expect(formatUnitsPerDay(2.5, "en")).toBe("2.50");
  });
});

// Подсказка строки по настоящему расчёту: две модели на одной линии (F 125p и T813) и самолёт.
const VEH = "public/data/vehicles.json";
const DATA = "public/data/data.json";
describe.skipIf(!existsSync(VEH) || !existsSync(DATA))("подсказка по результату расчёта", () => {
  const data = JSON.parse(readFileSync(DATA, "utf8")) as GameData;
  const catalog = JSON.parse(readFileSync(VEH, "utf8")) as VehiclesFile;
  const labels = buildingLabels(data, "ru");
  const F125 = "vanilla:personal_f125";
  const T813 = "vanilla:open_t813_6x6tp";
  const list = [
    { key: 1, model: F125, amount: "30", period: "month" as const },
    { key: 2, model: T813, amount: "12", period: "year" as const },
    { key: 3, model: "vanilla:an12", amount: "1", period: "month" as const },
    { key: 4, model: "dlc3:h_ambulance", amount: "1", period: "month" as const },
  ];
  const { demands, errors } = resolveVehicleTargets(catalog, list.map((v) => ({ model: v.model, unitsPerDay: unitsPerDay(Number(v.amount), v.period) })));
  const result = calculateChain(data, buildChainInput({ targets: [], year: 1960, quality: 0.6, settings: { ...emptySettings(), producerMode: "fixed" }, vehicles: demands, lineWaste: catalog.lineWaste }));

  it("модели одной линии: число линий и загрузка — по всему виду, подсказка «по всем моделям»", () => {
    const rows = vehicleRows(list, catalog, errors, result, labels, ru, "ru");
    const node = result.nodes["line:vehicle"]!;
    const f = rows[0]!;
    expect(f.name).toBe("Ф-125П");
    expect(f.icon).toBe("icons/models/vanilla-personal_f125.webp");
    expect(f.hint).toBe(`≈ 0,99 шт/сут · Автозавод: 1 линия, загрузка ${Math.round(node.load * 1000) / 10} %`.replace(".", ","));
    expect(f.hintShared).toBe(ru.vehRowHintShared);
    expect(rows[1]!.hint).toContain("Автозавод: 1 линия");
    // Самолёт один на авиазаводе — без подсказки «по всем».
    expect(rows[2]!.hint).toContain("Авиастроительный завод: 1 линия");
    expect(rows[2]!.hintShared).toBeUndefined();
  });

  it("гужевая модель: пометка «не считается», без подсказки; предупреждение vehicleNotComputed", () => {
    const rows = vehicleRows(list, catalog, errors, result, labels, ru, "ru");
    expect(rows[3]!.notComputed).toBe("Расход не известен: гужевой транспорт: формулы расхода нет");
    expect(rows[3]!.hint).toBe("");
    expect(rows[3]!.dlc).toBe("dlc3");
    const w = vehicleWarnings(catalog, errors, ["vanilla:gone"], ru, "ru");
    expect(w.map((x) => x.text)).toEqual([
      "Гужевой санитарный фургон: расход не известен (гужевой транспорт: формулы расхода нет), цель не учтена.",
      "Модели vanilla:gone нет в данных игры — цель удалена.",
    ]);
  });

  it("каталог не загружен: название — id, иконки нет, подсказка — только шт/сут", () => {
    const rows = vehicleRows(list.slice(0, 1), null, [], null, null, ru, "ru");
    expect(rows[0]).toMatchObject({ name: F125, hint: "≈ 0,99 шт/сут", invalid: false });
    expect(rows[0]!.icon).toBeUndefined();
    expect(vehicleHint({ model: F125, amount: "x", period: "month" }, result, labels, ru, "ru")).toEqual({ hint: "", shared: false });
  });

  it("line:* не показывается как ресурс: нет в «Ресурсах», в «Выпуске» линии — модели (этап 5), на схеме нет узла цели tgt:line:*", async () => {
    const { toViewModel } = await import("../src/ui/viewModel");
    const { sankeyModel } = await import("../src/ui/sankey");
    const vm = toViewModel(result, data, "ru");
    expect(vm.resources.some((r) => r.resource.startsWith("line:"))).toBe(false);
    const line = vm.buildings.find((b) => b.id === "vanilla:production_vehicle")!;
    expect(line.output).toMatchObject({ main: [], side: [] });
    expect(line.output?.vehicles?.map((v) => v.model)).toEqual([F125, T813]);
    for (const showWater of [false, true]) {
      const m = sankeyModel(result, data, { showWater });
      expect(m.nodes.some((n) => n.id.startsWith("tgt:line:")), String(showWater)).toBe(false);
      expect(m.links.filter((l) => l.resource.startsWith("line:")).every((l) => l.vehicle !== undefined)).toBe(true);
      // Линия остаётся на схеме (не тупик при скрытой воде) вместе со входами.
      expect(m.nodes.some((n) => n.id === "b:vanilla:production_vehicle")).toBe(true);
      expect(m.links.some((l) => l.target === "b:vanilla:production_vehicle")).toBe(true);
    }
  });

});
