// Завод в панели (итерация 3, п. 4): строка цели-техники в режиме «зданий» — здание линии, ряд слотов-иконок с долями, «+»,
// блокировка режимов при нескольких моделях; подсказка по моделям; компактный переключатель «покрывает нужды цепочки» (п. 1).
import { existsSync, readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { factoryCycle, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { InputPanel, type VehicleTargetsProps } from "../src/ui/components/InputPanel";
import { buildingLabels } from "../src/ui/names";
import { defaultTarget } from "../src/ui/targets";
import { vehicleRows, type FactoryCtx } from "../src/ui/vehicleRows";
import type { VehiclesFile } from "../src/ui/vehiclesData";

const ru = dicts.ru;
const en = dicts.en;
const noop = () => {};
const VEH = "public/data/vehicles.json";
const DATA = "public/data/data.json";

describe.skipIf(!existsSync(VEH) || !existsSync(DATA))("завод в панели", () => {
  const data = JSON.parse(readFileSync(DATA, "utf8")) as GameData;
  const catalog = JSON.parse(readFileSync(VEH, "utf8")) as VehiclesFile;
  const F125 = "vanilla:personal_f125";
  const T813 = "vanilla:open_t813_6x6tp";
  const labels = buildingLabels(data, "ru");
  const ctx: FactoryCtx = { workers: 400, lineName: "Автозавод", kind: "vehicle", lineResource: "line:vehicle", overridden: false };
  const view = (models: { model: string; weight: number }[], amount = "2", t = ru) =>
    vehicleRows([{ key: 1, model: models[0]!.model, amount, period: "buildings", models }], catalog, [], null, labels, t, t === ru ? "ru" : "en", () => ctx)[0]!;
  it("малый расход ткани за сутки показывается в кг, с точностью без длинного хвоста", () => {
    const queue = [{ model: T813, count: 1 }];
    const cycle = factoryCycle(catalog, { queue, lines: 1, workers: 400 });
    const row = vehicleRows([{ key: 1, model: T813, amount: "1", period: "buildings", queue }],
      catalog, [], null, labels, ru, "ru", () => ({ ...ctx, cycle }))[0]!;
    expect(row.factory!.cycle!.materials.find(m => m.name === "fabric")!.day).toMatch(/^1,554\s*кг$/);
  });

  it.each(["ru", "en"] as const)("A10.6 · темп меньше одной машины за сутки в обеих подсказках · %s", lang => {
    const queue = [F125, "vanilla:snow_kaz_256b", T813].map((model, i) => ({ model, count: i === 1 ? 2 : 1 }));
    const cycle = factoryCycle(catalog, { queue, lines: 1, workers: 200 });
    const row = vehicleRows([{ key: 1, model: F125, amount: "1", period: "buildings", queue }],
      catalog, [], null, labels, dicts[lang], lang, () => ({ ...ctx, workers: 200, cycle }))[0]!;
    expect(row.factory!.cycle!.models[0]!.day).toBe(lang === "ru" ? "0,069" : "0.069");
  });

  const vehProps = (rows: ReturnType<typeof view>[]): VehicleTargetsProps => ({
    rows,
    picker: { items: null, empty: "", lang: "ru", card: () => null },
    onRequest: noop, onAmount: noop, onPeriod: noop, onModel: noop, onFactoryAdd: noop, onFactoryReplace: noop, onFactoryRemove: noop, onFactoryMode: noop, onFactoryMove: noop, onFactoryShare: () => true, onRemove: noop, onAdd: () => null,
  });
  const panel = (rows: ReturnType<typeof view>[], t = ru) =>
    render(
      <InputPanel t={t} inputs={{ year: "1960", quality: "60" }} invalid={{}} groups={[]} targetsShort="" rows={[{ key: 100, input: defaultTarget(), name: "Сталь", hint: "", invalid: false, unitPerDay: "т/день", unitShort: "т" }]}
        onInputs={noop} onTargetValue={noop} onTargetMode={noop} onTargetResource={noop} onRemoveTarget={noop} onAddTarget={() => null} onProducer={noop} onResetProducer={noop} vehicles={vehProps(rows)} />,
    );

  it("одна модель: один слот 100 %, слот «+», режимы доступны, подсказка как в итерации 1", () => {
    const r = view([{ model: F125, weight: 1 }]);
    expect(r.factory!.slots).toHaveLength(1);
    expect(r.factory!.slots[0]!.share).toBe(100);
    expect(r.hint).toMatch(/^≈ [\d,]+ шт\/(сут|мес|год) · Автозавод: 2 линии, загрузка 100 %$/);
    const html = panel([r]);
    expect(html).toContain('class="fslots"');
    expect(html).toContain("fslot-pct-fixed");
    expect(html).toContain(`aria-label="${ru.vehSlotAdd}"`);
    const vehicleRow = html.slice(html.indexOf("veh-item"));
    expect(vehicleRow).toContain('class="fslots"');
    expect(vehicleRow.slice(vehicleRow.indexOf('class="fslots"'))).not.toContain("disabled");
    expect(html).not.toMatch(/<input type="radio"[^>]*disabled/);
  });

  it("три модели: доли 33,4 / 33,3 / 33,3 (сумма 100), поля %, подсказка без чисел по моделям — они в title", () => {
    const r = view([{ model: F125, weight: 1 }, { model: T813, weight: 1 }, { model: "vanilla:an12", weight: 1 }]);
    expect(r.factory!.slots.map((s) => s.share)).toEqual([33.4, 33.3, 33.3]);
    expect(r.hint).toMatch(/^Автозавод: 2 линии, загрузка \d+(,\d)? %$/);
    expect(r.hintShared!.split("\n")).toHaveLength(3);
    const html = panel([r]);
    expect((html.match(/class="fslot-pct"/g) ?? []).length).toBe(3);
    expect(html).toContain('value="33.4"');
    expect(html).toContain(">"+ru.vehFactory+"<");
    expect(html).toContain("has-tip");
  });

  it("при нескольких моделях кнопки «в месяц / в год» заблокированы с пояснением", () => {
    const html = panel([view([{ model: F125, weight: 1 }, { model: T813, weight: 1 }])]);
    const disabled = html.match(/<input type="radio"[^>]*-period[^>]*disabled[^>]*>/g) ?? [];
    expect(disabled).toHaveLength(2);
    expect(html).toContain(ru.vehModeLocked);
  });

  it("пять моделей: слота «+» нет, «в ряду не больше 5»", () => {
    const r = view([F125, T813, "vanilla:an12", "m4", "m5"].map((model) => ({ model, weight: 1 })));
    expect(r.factory!.full).toBe(true);
    const html = panel([r]);
    expect(html).not.toContain('class="fslot-add"');
    expect(html).toContain("В ряду не больше 5 моделей");
  });

  it("здание линии — «Строится на» с выбором (ProducerSelect) и значок линии в строке", () => {
    const b = data.buildings["vanilla:production_vehicle"]!;
    const producer = { id: b.id, name: "Автозавод", title: "Автозавод", recycling: false, icon: b.icon };
    const r = vehicleRows([{ key: 1, model: F125, amount: "1", period: "buildings" }], catalog, [], null, labels, ru, "ru", () => ({ ...ctx, producer }))[0]!;
    const html = panel([r]);
    expect(html).toContain(ru.targetBuiltBy);
    expect(html).toContain("veh-line-icon");
  });

  it("английский: короткие подписи режима", () => {
    const html = panel([view([{ model: F125, weight: 1 }], "1", en)], en);
    expect(html).toContain('<span class="lbl-short">bldg</span>');
    expect(html).toContain('<span class="lbl-short">mo</span>');
    expect(html).toContain('<span class="lbl-short">yr</span>');
  });

  it("«покрывает нужды цепочки» — компактный переключатель, а не флажок", () => {
    const html = render(
      <InputPanel t={ru} inputs={{ year: "1960", quality: "60" }} invalid={{}} groups={[]} targetsShort=""
        rows={[{ key: 1, input: { ...defaultTarget(), coversChain: true }, name: "Сталь", hint: "", invalid: false, unitPerDay: "т/день", unitShort: "т" }]}
        onInputs={noop} onTargetValue={noop} onTargetMode={noop} onTargetCovers={noop} onTargetResource={noop} onRemoveTarget={noop} onAddTarget={() => null} onProducer={noop} onResetProducer={noop} />,
    );
    expect(html).toContain('class="field field-inline switch-field-sm"');
    expect(html).toContain('class="switch switch-sm"');
    expect(html).toContain('role="switch" checked');
    expect(html).not.toContain("target-covers");
  });
});
