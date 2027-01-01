// Статистика сохранения в разметке: раздел в «Настройках», строка статистики на вкладке «Ресурсы», источник «стат.».
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, parseStatsRecords, summarizeStats, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { baselineInput, buildChainInput } from "../src/ui/chainInput";
import { formatTons } from "../src/ui/format";
import { emptySettings } from "../src/ui/settings";
import { statsView } from "../src/ui/stats/view";
import { toViewModel } from "../src/ui/viewModel";
import { SaveStats } from "../src/ui/components/SaveStats";
import { ResourcesTab } from "../src/ui/components/Results";
import type { ModeActions } from "../src/ui/components/ResourceMode";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const ru = dicts.ru;
const noop = () => {};
const summary = summarizeStats(parseStatsRecords(readFileSync("test/fixtures/stats/27347.ini", "latin1")), new Set(Object.keys(data.resources)))!;
const view = statsView(data, { fileName: "stats.ini", summary }, false, "ru");

describe("раздел «Статистика сохранения»", () => {
  it("сохраняет малый расход и отрицательный остаток без автозаполнения", () => {
    const resources = { steel: { produced: 0, spend: { f: 0.001, s: 0, c: 0, v: 0 }, import: 0, export: 0 } };
    const tiny = statsView(data, { fileName: "stats.ini", summary: { ...summary, resources } }, false, "ru");
    expect(tiny.rows[0]).toMatchObject({ spend: "0,001", free: "-0,001", fillable: false });
  });
  const html = render(<SaveStats t={ru} view={view} loading={false} autofill onAutofill={noop} onFile={noop} onForget={noop} />);

  it("выбор файла .ini, переключатели экспорта (выкл.) и автозаполнения (вкл.), дата, короткая история, «Забыть»", () => {
    expect(html).toContain('accept=".ini"');
    // «Свободный экспорт» переехал на вкладку «Ресурсы» (2.2.0, итерация 2): в настройках его нет.
    expect(html).not.toContain(ru.statsExportFree);
    expect(html).toContain(ru.statsAutofill);
    expect(html).toMatch(/role="switch"[^>]*checked/);
    expect(html).toContain("Статистика на 04.02.1960 (stats.ini)");
    expect(html).toContain("История 35 дн.");
    expect(html).toContain(ru.statsForget);
    expect(html).toContain(`>${ru.statsOther}<`);
    // Файл загружен: строка состояния выше переключателей, зоны загрузки нет, таблица — по раскрытию.
    expect(html).not.toContain(ru.statsDrop);
    expect(html).toMatch(/<details class="stats-details"><summary>Таблица ресурсов \(\d+\)<\/summary>/);
  });

  it("таблица: импорт и экспорт — колонки справки, свободный остаток отмечен", () => {
    expect(html).toContain(ru.statsColImport);
    expect(html).toContain(ru.statsColExport);
    expect(html).toContain('class="stats-fillable"');
    expect(html).toContain(ru.statsTableHint);
  });

  it("без статистики — «не загружена»; ошибка — alert", () => {
    const empty = render(<SaveStats t={ru} view={null} loading={false} error={ru.statsErrEmpty} autofill onAutofill={noop} onFile={noop} onForget={noop} />);
    expect(empty).toContain(ru.statsDrop);
    expect(empty).toContain(ru.statsNeedFile);
    // Переключатели видны, но неактивны, пока файла нет.
    expect(empty.match(/role="switch"[^>]*disabled/g)).toHaveLength(1);
    expect(empty).not.toContain(ru.statsForget);
    expect(empty).toMatch(new RegExp(`role="alert"[^>]*>${ru.statsErrEmpty}`));
  });
});

describe("вкладка «Ресурсы» со статистикой", () => {
  // Синтетический слой: у железа (вход сталелитейного завода) остаток 5,81 т/день; ручных записей нет.
  const stats = { iron: 5.81 };
  const state = { targets: [{ resource: "steel", perDay: 50 }], year: 1960, quality: 0.6, settings: emptySettings() };
  const result = calculateChain(data, buildChainInput({ ...state, stats }));
  const vm = toViewModel(result, data, "ru", { modes: {}, stats, baseline: calculateChain(data, baselineInput(state, result)) });
  const actions: ModeActions = { modes: {}, stats, format: (v) => formatTons(v, "ru"), goals: new Set(vm.goals), onMode: noop };
  const line = { text: "Статистика на 04.02.1960 (stats.ini), среднее за 35 дн.", short: "История 35 дн.: меньше года", autofill: true, onAutofill: noop, exportFree: false, onExportFree: noop };
  const html = render(<ResourcesTab t={ru} rows={vm.resources} mode={actions} stats={line} settingsHref="#settings-stats" />);

  it("строка статистики: дата, короткая история, переключатель автозаполнения", () => {
    expect(html).toContain(line.text);
    expect(html).toContain(line.short);
    expect(html).toContain(ru.statsAutofill);
    expect(html).not.toContain(ru.resNoStats);
  });

  it("«Свободный экспорт» рядом с автозаполнением: активен при статистике и автозаполнении, иначе disabled с причиной", () => {
    expect(html).toContain(ru.statsExportFree);
    expect(html).toContain(ru.statsExportFreeHint);
    expect(html.indexOf(ru.statsAutofill)).toBeLessThan(html.indexOf(ru.statsExportFree));
    const off = render(<ResourcesTab t={ru} rows={vm.resources} mode={actions} stats={{ ...line, autofill: false }} settingsHref="#s" />);
    expect(off).toMatch(/<input[^>]*disabled[^>]*>(?:(?!<label).)*?Свободный экспорт/s);
    expect(off).toContain(ru.statsExportFreeNeedAutofill);
    const none = render(<ResourcesTab t={ru} rows={vm.resources} mode={actions} stats={null} settingsHref="#s" />);
    expect(none).toContain(ru.statsExportFreeNeedFile);
  });

  it("«Уже есть» из статистики: источник «стат.», «свободно X, использовано Y», кнопка режима «Уже есть»", () => {
    const iron = vm.resources.find((r) => r.resource === "iron")!;
    expect(iron.existing).toMatchObject({ src: "stats", all: false, used: "5,81" });
    expect(iron.existing!.sub).toBe("свободно 5,81, использовано 5,81");
    // Подпись одна и короткая; полный текст и источник — в подсказке (aria-label ячейки). Бейдж источника при длинной подписи — в подсказке.
    expect(html).toContain("своб. 5,81 · взято 5,81");
    expect(html).toContain(`стат.: ${ru.resSrcStatsHint}`);
    expect(html).toContain("свободно 5,81, использовано 5,81");
    expect(html).toContain(`aria-label="Источник ресурса «${iron.name}»: Уже есть"`);
    expect(iron.statsValue).toBeUndefined(); // ручной записи нет — «↺» не нужен
  });

  it("ручная запись поверх статистики — источник «вручную» и «↺ из статистики»", () => {
    const modes = { iron: { mode: "existing" as const, amount: "2", all: false } };
    const r = calculateChain(data, buildChainInput({ ...state, modes, stats }));
    const row = toViewModel(r, data, "ru", { modes, stats }).resources.find((x) => x.resource === "iron")!;
    expect(row.existing).toMatchObject({ src: "manual", used: "2,00" });
    expect(row.statsValue).toBe("5,81");
    expect(render(<ResourcesTab t={ru} rows={[row]} mode={{ ...actions, modes }} stats={line} settingsHref="#s" />)).toContain(ru.resFromStats);
  });
});
