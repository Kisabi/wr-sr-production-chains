// 2.2.0, итерация 2: вкладка «Ресурсы» — фиксированная высота строк и одна короткая подпись; «покрывает нужды цепочки» в панели,
// колонке «Режим» и хранилище.
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { buildChainInput } from "../src/ui/chainInput";
import { formatTons } from "../src/ui/format";
import { emptySettings } from "../src/ui/settings";
import { chainStateOf, makeSnapshot, parseSnapshot } from "../src/ui/savedChains";
import { addTarget, parseChain, parseTarget, serializeChain, serializeTargets, type ResourceModes } from "../src/ui/targets";
import { toViewModel } from "../src/ui/viewModel";
import { ResourcesTab } from "../src/ui/components/Results";
import { noProducerResources } from "../src/ui/targets";
import type { ModeActions } from "../src/ui/components/ResourceMode";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const css = readFileSync("src/styles/app.css", "utf8");
const ru = dicts.ru;
const noop = () => {};

function tab(modes: ResourceModes, stats: Record<string, number> = {}, covers: string[] = [], overrides: Partial<Parameters<typeof buildChainInput>[0]> = {}) {
  const input = buildChainInput({ targets: [{ resource: "alumina", perDay: 20 }], year: 1960, quality: 0.6, settings: emptySettings(), recipe: { alumina: "vanilla:alumina_plant" }, modes, stats, ...overrides });
  const vm = toViewModel(calculateChain(data, input), data, "ru", { modes, stats });
  const actions: ModeActions = { modes, stats, format: (v) => formatTons(v, "ru"), goals: new Set(vm.goals), noProducer: noProducerResources(data), onMode: noop, covers: new Set(covers), onCovers: noop };
  const line = { text: "Статистика", autofill: true, onAutofill: noop, exportFree: false, onExportFree: noop };
  return { vm, html: render(<ResourcesTab t={ru} rows={vm.resources} mode={actions} stats={line} settingsHref="#s" />) };
}

describe("A3 — режим и фактический источник", () => {
  it("при нулевом богатстве добыча отличается от неподдерживаемого производства", () => {
    const { vm, html } = tab({}, {}, [], { quality: 0, excludeRaw: false });
    for (const resource of ["oil", "rawcoal"]) {
      expect(vm.resources.find(r => r.resource === resource)).toMatchObject({ importShort: "Нулевая добыча", importReason: ru.importReasonZeroExtraction });
    }
    expect(vm.resources.find(r => r.resource === "plants")?.importShort).toBe("Нет в расчёте");
    expect(vm.warnings.join(" ")).toContain("при текущем богатстве залежей");
    expect(html).toContain(">Нулевая добыча<");
    expect(html).toContain("Нефть»: Производить");
  });

  it("EN — причины берутся из того же расчёта", () => {
    const input = buildChainInput({ targets: [{ resource: "alumina", perDay: 20 }], year: 1960, quality: 0, settings: emptySettings(), recipe: {}, excludeRaw: false });
    const vm = toViewModel(calculateChain(data, input), data, "en");
    expect(vm.resources.find(r => r.resource === "oil")?.importShort).toBe("Zero extraction");
    expect(vm.resources.find(r => r.resource === "plants")?.importShort).toBe("Not modelled");
    expect(vm.warnings.join(" ")).toContain("extraction is zero");
  });

  it("остаток нефти виден в самой ячейке, при полном покрытии исчезает", () => {
    const oil = (amount: string) => tab({ oil: { mode: "existing", amount, all: false } }, {}, [], {
      targets: [{ resource: "chemicals", perDay: 23.085 }], exactLoad: true, excludeRaw: true,
    });
    const partial = oil("10");
    expect(partial.vm.resources.find(r => r.resource === "oil")).toMatchObject({ need: "34,20", bar: { rawText: "24,20", imported: 0 } });
    expect(partial.html).toMatch(/>24,20[^<]*<(?:(?!<\/td>)[\s\S])*?>Сырьё извне</);
    const full = oil("34.2");
    expect(full.vm.resources.find(r => r.resource === "oil")?.bar.rawText).toBeUndefined();
    expect(full.html).not.toContain("Сырьё извне 0,00");
  });
});

// Ресурс цепочки глинозёма, не равный бокситу: для режима «всё» берём первый вход завода.
const ALL = Object.keys(calculateChain(data, buildChainInput({ targets: [{ resource: "alumina", perDay: 20 }], year: 1960, quality: 0.6, settings: emptySettings(), recipe: { alumina: "vanilla:alumina_plant" } })).nodes).find((r) => r !== "alumina" && r !== "bauxite")!;

describe("вкладка «Ресурсы»: подписи под числами", () => {
  const { vm, html } = tab({ bauxite: { mode: "import" }, [ALL]: { mode: "existing", amount: "", all: true } }, {}, ["alumina"]);

  it("высота строки фиксирована в CSS, подпись — абсолютная, в одну строку с многоточием", () => {
    expect(css).toMatch(/table\.res-table tbody tr:not\(\.res-group\) > th, table\.res-table tbody tr:not\(\.res-group\) > td \{ height: 56px;/);
    expect(css).toMatch(/\.res-cap \{ position: absolute;[^}]*text-overflow: ellipsis;\s*white-space: nowrap/);
  });

  it("импорт: короткая подпись под числом, полный текст — в подсказке и aria-label", () => {
    const b = vm.resources.find((r) => r.resource === "bauxite")!;
    expect(b.importShort).toBe(ru.importShortUser);
    expect(html).toContain(`>${ru.importShortUser}<`);
    const p = tab({}).vm.resources.find((r) => r.resource === "plants");
    if (p) {
      expect(p.importShort).toBe("Нет в расчёте");
      expect(p.importReason).toBe("Калькулятор пока не поддерживает производство этого ресурса.");
    }
  });

  it("«всё своё» вместо «своё, ветка не строится»; подпись «ветка не строится» — только в подсказке", () => {
    expect(ru.resAllLabel).toBe("всё своё");
    expect(html).toContain(">всё своё<");
    expect(html).not.toContain("своё, ветка не строится</");
    expect(html).toContain(ru.resAllHint);
  });

  it("в ячейке не больше одной подписи; старые многострочные .res-sub и .res-extra не используются", () => {
    const row = (h: string) => h.split("<tr").filter((x) => x.includes("res-existing"));
    for (const r of row(html)) expect((r.match(/class="[^"]*\bres-cap\b/g) ?? []).length).toBeLessThanOrEqual(3);
    expect(html).not.toContain("res-extra");
    expect(html).not.toMatch(/<small class="res-sub/);
  });

  it("«Уже есть» из статистики и вручную: «своб. X · взято Y» / «есть X · взято Y»; «↺ из статистики» — кнопка в подписи", () => {
    const stats = { bauxite: 50 };
    const st = tab({}, stats);
    expect(st.vm.resources.find((r) => r.resource === "bauxite")!.existing).toMatchObject({ src: "stats", subShort: expect.stringMatching(/^своб\. .* · взято /) });
    const man = tab({ bauxite: { mode: "existing", amount: "10", all: false } }, stats);
    const row = man.vm.resources.find((r) => r.resource === "bauxite")!;
    expect(row.existing!.subShort).toMatch(/^есть 10,00 · взято /);
    expect(man.html).toContain(ru.resFromStats);
  });

  it("колонка «Режим» у цели: флажок «покрывает нужды цепочки» вместо пустой ячейки", () => {
    expect(html).toContain("switch switch-sm");
    expect(html).toMatch(/<input type="checkbox" role="switch" checked aria-label="[^"]*[Пп]окрывает/);
    const off = tab({}).html;
    expect(off).toContain("switch switch-sm");
    expect(off).not.toMatch(/<input type="checkbox" role="switch" checked aria-label="[^"]*[Пп]окрывает/);
  });
});

describe("«покрывает нужды цепочки»: хранение", () => {
  it("старые записи — выкл. (поля нет); включённый флажок пишется и читается", () => {
    expect(parseTarget({ resource: "steel", targetMode: "perDay", perDay: "5", buildings: "1" })).not.toHaveProperty("coversChain");
    const on = parseTarget({ resource: "steel", targetMode: "perDay", perDay: "5", buildings: "1", coversChain: true })!;
    expect(on.coversChain).toBe(true);
    expect(parseTarget({ resource: "steel", coversChain: "yes" })).not.toHaveProperty("coversChain");
    expect(serializeTargets([{ ...on, coversChain: false }])).not.toContain("coversChain");
    const back = parseChain(serializeChain([on], {}));
    expect(back.targets[0]!.coversChain).toBe(true);
  });

  it("сохранённая цепочка: флажок в снимке; старый снимок без него — выкл.", () => {
    const st = chainStateOf({}, { targets: [{ resource: "steel", targetMode: "perDay", perDay: "5", buildings: "1", coversChain: true }], recipe: {}, exactLoad: {} });
    const ctx = { now: new Date("2026-12-10T00:00:00Z"), newId: () => "id" };
    const snap = makeSnapshot(st, "тест", ctx);
    const back = parseSnapshot(JSON.parse(JSON.stringify(snap)), ctx);
    expect(back.ok && back.value.state.targets[0]!.coversChain).toBe(true);
    const old = JSON.parse(JSON.stringify(makeSnapshot(chainStateOf({}, { targets: [{ resource: "steel", targetMode: "perDay", perDay: "5", buildings: "1" }], recipe: {}, exactLoad: {} }), "x", ctx))) as { state: { targets: Record<string, unknown>[] } };
    expect(JSON.stringify(old)).not.toContain("coversChain");
    const oldBack = parseSnapshot(old, ctx);
    expect(oldBack.ok && oldBack.value.state.targets[0]).not.toHaveProperty("coversChain");
  });

  it("слияние строк с одним ресурсом: флажок остаётся, если был у любой", () => {
    const a = { resource: "steel", targetMode: "perDay" as const, perDay: "1", buildings: "1" };
    expect(addTarget(a, { ...a, coversChain: true }, 1).coversChain).toBe(true);
    expect(addTarget({ ...a, coversChain: true }, a, 1).coversChain).toBe(true);
    expect(addTarget(a, a, 1)).not.toHaveProperty("coversChain");
  });
});
