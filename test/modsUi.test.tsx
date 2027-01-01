// Настройки → «Моды» и предупреждение «Нужны моды» в диалоге «Цепочки» (разметка — render-to-string, без DOM).
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { ModItem, Mods, type ModsProps } from "../src/ui/components/Mods";
import { ChainsDialog } from "../src/ui/components/Chains";
import { mergeMods } from "../src/ui/mods/merge";
import type { StoredMod } from "../src/ui/mods/store";
import { modViews, neededModsNotice, reportView } from "../src/ui/mods/view";
import { BuildingCardView } from "../src/ui/components/Cards";
import { Producer } from "../src/ui/components/Settings";
import { producerChoices, emptySettings } from "../src/ui/settings";
import { toViewModel } from "../src/ui/viewModel";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const ru = dicts.ru;
const noop = () => {};
const NII = "workshop:3723405070/nii2";

const nii: StoredMod = {
  itemId: "3723405070",
  itemName: "Advanced Chemical Factory",
  enabled: true,
  loadedAt: "2026-12-06T00:00:00.000Z",
  buildings: [{
    id: NII, source: { kind: "workshop", path: "3723405070/nii2/building.ini", workshopId: "3723405070", folder: "nii2", itemName: "Advanced Chemical Factory" },
    kind: "factory", typeToken: "TYPE_FACTORY", obsolete: false, names: {}, nameRaw: "Advanced Chemical Factory", workers: 400, professors: 250,
    production: [{ resource: "chemicals", perWorkerDay: 0.022 }],
    consumption: [{ resource: "plants", perWorkerDay: 0.026 }, { resource: "wood", perWorkerDay: 0.028 }, { resource: "oil", perWorkerDay: 0.03625 }],
    electricity: { processMW: 0, workerFactors: { living: 1 }, totalAccuracy: "exact" },
  }],
  icons: {},
  report: { skipped: [], unknownTokens: [], unknownResources: [], cp1250: [] },
};

const section = (patch: Partial<ModsProps> = {}) =>
  render(
    <Mods t={ru} mods={modViews([nii], data, "ru")} notPersistent={false} loading={false}
      onEntries={noop} onFiles={noop} onToggle={noop} onRemove={noop} {...patch} />,
  );

describe("Настройки → «Производитель по умолчанию»", () => {
  it("выбор «в ожидании»: строка с кнопкой «Снять выбор»", () => {
    const single = Object.keys(data.resources).find((r) => Object.values(data.buildings).filter((b) => b.production?.some((p) => p.resource === r)).length === 1);
    if (!single) return;
    const rows = producerChoices(data, { ...emptySettings(), recipe: { [single]: NII } }, { year: 1960, quality: 1 }, "ru");
    const row = rows.find((c) => c.resource === single);
    expect(row?.pending).toBeTruthy();
    const html = render(<Producer t={ru} choice={row!} onProducer={noop} onClearProducer={noop} />);
    expect(html).toContain(">Снять выбор<");
  });
});

describe("Настройки → «Моды»", () => {
  it("без модов — зона перетаскивания открыта: «Выбрать папку…»; путь и чтение папки — в подсказке «i»", () => {
    const html = section({ mods: [] });
    expect(html).toContain(ru.modsTitle);
    expect(html).toContain(ru.modsDrop);
    expect(html).toContain(`>${ru.modsPick}<`);
    expect(html).toContain('class="hc-trigger tip info-tip"');
    expect(html).toContain("784150");
    expect(html).not.toContain(`+ ${ru.modsAdd}`);
    expect(html).not.toContain(ru.modsNotPersistent);
    // Переключатели «… в автовыборе» — в «Производителях», не здесь.
    expect(html).not.toContain(ru.modsInAuto);
  });

  it("есть моды — список сверху, зона свёрнута в «Добавить моды»", () => {
    const html = section();
    expect(html.indexOf("Advanced Chemical Factory")).toBeLessThan(html.indexOf(ru.modsAdd));
    expect(html).toMatch(/aria-expanded="false"[^>]*>\+ Добавить моды</);
    expect(html).not.toContain(ru.modsDrop);
  });

  it("мод в списке: название, ITEM_ID, число зданий, здания с типом, «Включён» и «Удалить»", () => {
    const html = section();
    expect(html).toContain("Advanced Chemical Factory");
    expect(html).toContain("3723405070");
    expect(html).toContain("зданий: 1");
    expect(html).toContain("TYPE_FACTORY");
    expect(html).toContain(`>${ru.modsEnabled}<`);
    expect(html).toContain(`>${ru.modsRemove}<`);
    expect(html).not.toContain(ru.modsRemoveConfirm);
  });

  it("удаление — с подтверждением «Удалить мод? Удалить / Отмена»", () => {
    const [m] = modViews([nii], data, "ru");
    const html = render(<ModItem t={ru} m={m!} onToggle={noop} onRemove={noop} initialConfirm />);
    expect(html).toContain(ru.modsRemoveConfirm);
    expect(html).toContain(`>${ru.modsYes}<`);
    expect(html).toContain(`>${ru.modsNo}<`);
    expect(html).not.toContain(`>${ru.modsRemove}<`);
  });

  it("нет хранилища — одно сообщение; пустой список; отчёт загрузки со свёрнутыми пропусками", () => {
    const report = reportView({ found: 2, added: [], replaced: [], skipped: [{ root: "1", itemId: "1", itemName: "V", reason: "notSupportedType", detail: "WORKSHOP_ITEMTYPE_UNKNOWN" }], unknownTokens: [{ key: "FOO", uses: 3, mods: 1 }], unknownResources: [], ms: 1234 }, "ru");
    const html = section({ notPersistent: true, mods: [], report });
    expect(html).toContain(ru.modsNotPersistent);
    expect(html).toContain(ru.modsEmpty);
    expect(html).toContain("Добавлено модов: 0, зданий: 0, моделей техники: 0. Найдено workshopconfig.ini: 2, за 1,2 с.");
    expect(html).toContain("<details");
    expect(html).toContain("V (1): неподдерживаемый тип мода (WORKSHOP_ITEMTYPE_UNKNOWN)");
    expect(html).toContain("FOO: модов 1, вхождений 3");
  });

  it("выключение мода пересчитывает цепочку: выбор на его здании уходит в «ожидание»", () => {
    const input = { targets: [{ resource: "chemicals", perDay: 8.8 }], year: 1960, quality: 1, recipe: { chemicals: NII }, imports: [] };
    const on = mergeMods(data, [nii]);
    expect(calculateChain(on, input).nodes.chemicals!.producerId).toBe(NII);
    const off = mergeMods(data, [{ ...nii, enabled: false }]);
    expect(off.buildings[NII]).toBeUndefined();
  });

  it("A6.6 — у мода по спросу меняются штат и расходы, паспорт остаётся полным", () => {
    const d = mergeMods(data, [nii]);
    const r = calculateChain(d, { targets: [{ resource: "chemicals", perDay: 4.4 }], year: 1960,
      quality: 1, exactLoad: true, recipe: { chemicals: NII }, imports: ["plants", "wood", "oil"] });
    expect(r.staffing.chain.required).toEqual({ workers: 200, professors: 125, total: 325 });
    expect(r.staffing.chain.places.total).toBe(650);
    expect(r.buildings[NII]!.waterPerDay).toBeCloseTo(6.5);
    expect(r.buildings[NII]!.maxMW).toBeCloseTo(325 * 0.0005, 10);
    for (const lang of ["ru", "en"] as const) {
      const row = toViewModel(r, d, lang, { flow: { year: 1960, quality: 1 } }).buildings.find(b => b.id === NII)!;
      expect(row.staffTip![0]).toMatch(/325.*650/);
      expect(row.card).toMatchObject({ workersPlain: "400", professors: "250" });
    }
  });

  it("карточка здания мода: метка «мод» и строка «Мод: <ITEM_NAME> (<ITEM_ID>)», люди с высшим образованием", () => {
    const d = mergeMods(data, [nii]);
    const r = calculateChain(d, { targets: [{ resource: "chemicals", perDay: 8.8 }], year: 1960, quality: 1, recipe: { chemicals: NII }, imports: [] });
    const card = toViewModel(r, d, "ru", { flow: { year: 1960, quality: 1 } }).buildings.find((b) => b.id === NII)!.card!;
    expect(card.mod).toBe("Мод: Advanced Chemical Factory (3723405070)");
    const html = render(<BuildingCardView t={ru} c={card} />);
    expect(html).toContain(`>${ru.modBadge}<`);
    expect(html).toContain("Мод: Advanced Chemical Factory (3723405070)");
    // 2.2c: люди с высшим образованием — отдельной строкой карточки.
    expect(html).toMatch(new RegExp(`${ru.cardWorkers}: <span class="num">400</span>`));
    expect(html).toMatch(new RegExp(`${ru.cardProfessors}: <span class="num">250</span>`));
  });
});

describe("загрузка цепочки без модов", () => {
  const state = { recipe: { chemicals: NII, steel: "workshop:42/x" }, deposits: {} };

  it("«Нужны моды: …» и «Включить» у сохранённого выключенного мода", () => {
    const n = neededModsNotice(state, [{ ...nii, enabled: false }], "ru")!;
    expect(n.text).toBe("Нужны моды: Advanced Chemical Factory (3723405070), 42");
    expect(n.enable).toEqual([{ itemId: "3723405070", label: "Включить «Advanced Chemical Factory»" }]);
    expect(neededModsNotice({ recipe: { chemicals: NII }, deposits: {} }, [nii], "ru")).toBeUndefined();
  });

  it("в диалоге «Цепочки» — предупреждение с кнопкой", () => {
    const html = render(
      <ChainsDialog t={ru} rows={[]} modified={false} unreadable={false} defaultName="" onClose={noop} onLoad={noop} onRename={noop} onDelete={noop}
        onExport={noop} onExportAll={noop} onSaveAs={noop} onImport={noop}
        messages={[{ tone: "warn", text: "Нужны моды: 42", actions: [{ label: "Включить «M»", onClick: noop }] }]} />,
    );
    expect(html).toContain("Нужны моды: 42");
    expect(html).toContain(">Включить «M»</button>");
  });
});
