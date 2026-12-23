// Залежи по шахтам в интерфейсе: хранение, поля панели, сводка, разбивка в таблице и карточке, блок на панели.
import { readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { calculateChain, type ChainInput, type GameData } from "../src/core";
import { dicts } from "../src/i18n";
import { BuildingCardView } from "../src/ui/components/Cards";
import { DepositRow, DepositsBlock, DepositEditor } from "../src/ui/components/Deposits";
import { InputPanel } from "../src/ui/components/InputPanel";
import { BuildingsTable } from "../src/ui/components/Results";
import { filterOptions } from "../src/ui/components/Select";
import {
  addGroup,
  addType,
  depositBreakdown,
  depositsFromSaved,
  depositSummary,
  depositsToSaved,
  depositsView,
  removeGroup,
  resolveDeposits,
  setGroup,
  setRest,
  withoutDepositResources,
  type DepositsInput,
} from "../src/ui/deposits";
import { parseSaved, parseSavedDeposits } from "../src/ui/storage";
import { toViewModel } from "../src/ui/viewModel";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const ru = dicts.ru;
const noop = () => {};
const BAUXITE = "vanilla:bauxite_mine";
const COAL = "vanilla:coal_mine";
const COAL_DLC = "dlc3:mine_coal";

describe("хранение: deposits в wrsr-chains:v1", () => {
  it("нет поля → {}", () => {
    expect(parseSaved(JSON.stringify({ quality: "60" })).deposits).toEqual({});
    expect(parseSavedDeposits(undefined)).toEqual({});
    expect(parseSavedDeposits([1, 2])).toEqual({});
  });
  it("мусор отбрасывается: нецелые и < 1 шахты, богатство вне 0–100; тип без групп и rest удаляется", () => {
    const s = parseSaved(JSON.stringify({
      deposits: {
        [BAUXITE]: { groups: [{ count: 2, quality: 80 }, { count: 1.5, quality: 50 }, { count: 0, quality: 50 }, { count: 1, quality: 101 }, { count: 1, quality: -1 }, { count: "1", quality: 50 }, null], rest: 120 },
        [COAL]: { groups: [{ count: 0, quality: 10 }] },
        "vanilla:oil_mine": { groups: [], rest: 30 },
        bad: 5,
      },
    }));
    expect(s.deposits).toEqual({ [BAUXITE]: { groups: [{ count: 2, quality: 80 }] }, "vanilla:oil_mine": { groups: [], rest: 30 } });
  });
  it("id, которых нет в data.json, сохраняются (моды), но в расчёт и показ не идут", () => {
    const saved = parseSavedDeposits({ "mod:12345:deep_mine": { groups: [{ count: 3, quality: 70 }] }, [BAUXITE]: { groups: [], rest: 50 } });
    expect(saved["mod:12345:deep_mine"]).toEqual({ groups: [{ count: 3, quality: 70 }] });
    const input = depositsFromSaved(saved);
    expect(depositsToSaved(input)).toEqual(saved);
    const r = resolveDeposits(data, input);
    expect(r.deposits).toEqual({ [BAUXITE]: { groups: [], rest: 0.5 } });
    expect(depositsView(data, input, [], "60", r.errors, {}, "ru").rows.map((x) => x.id)).toEqual([BAUXITE]);
  });
  it("в хранилище — только верные поля", () => {
    const input: DepositsInput = { [BAUXITE]: { groups: [{ count: "2", quality: "80" }, { count: "", quality: "40" }], rest: "abc" } };
    expect(depositsToSaved(input)).toEqual({ [BAUXITE]: { groups: [{ count: 2, quality: 80 }] } });
  });
});

describe("поля панели", () => {
  it("«+ залежь» — 1 шахта с общим богатством; ✕ убирает залежь; пустой тип удаляется", () => {
    let d: DepositsInput = {};
    d = addGroup(d, BAUXITE, "60");
    expect(d[BAUXITE]).toEqual({ groups: [{ count: "1", quality: "60" }], rest: "" });
    d = setGroup(d, BAUXITE, 0, { count: "2", quality: "80" });
    d = addGroup(d, BAUXITE, "60");
    d = setGroup(d, BAUXITE, 1, { quality: "40" });
    expect(d[BAUXITE]!.groups).toEqual([{ count: "2", quality: "80" }, { count: "1", quality: "40" }]);
    d = removeGroup(d, BAUXITE, 0);
    expect(d[BAUXITE]!.groups).toEqual([{ count: "1", quality: "40" }]);
    d = removeGroup(d, BAUXITE, 0);
    expect(d).toEqual({});
  });
  it("«Остальные шахты»: пусто = общее богатство (в расчёт rest не идёт); тип только с rest остаётся", () => {
    const d = setRest({}, BAUXITE, "30");
    expect(resolveDeposits(data, d).deposits).toEqual({ [BAUXITE]: { groups: [], rest: 0.3 } });
    expect(setRest(d, BAUXITE, "")).toEqual({});
    const withGroup = setRest(addGroup({}, BAUXITE, "60"), BAUXITE, "");
    expect(resolveDeposits(data, withGroup).deposits).toEqual({ [BAUXITE]: { groups: [{ count: 1, quality: 0.6 }] } });
  });
  it("«Добавить шахту…» добавляет тип с одной залежью; уже заданный не меняет", () => {
    const d = addType({}, COAL, "55");
    expect(d[COAL]).toEqual({ groups: [{ count: "1", quality: "55" }], rest: "" });
    expect(addType(d, COAL, "70")).toBe(d);
  });
  it("неверные поля: ошибки по полям и invalid (расчёт держит прошлый результат)", () => {
    const r = resolveDeposits(data, { [BAUXITE]: { groups: [{ count: "1.5", quality: "80" }, { count: "2", quality: "120" }], rest: "-1" } });
    expect(r.invalid).toBe(true);
    expect(r.errors[BAUXITE]).toEqual({ groups: [{ count: true, quality: false }, { count: false, quality: true }], rest: true });
    expect(r.deposits).toEqual({});
  });
  it("водозабор в расчёт не идёт", () => {
    expect(resolveDeposits(data, addGroup({}, "vanilla:water_well_big", "60")).deposits).toEqual({});
  });
});

describe("сводка строки", () => {
  it("«2 × 80 %, 1 × 40 %, остальные 60 %»; остальные — rest или общее", () => {
    const d = { groups: [{ count: "2", quality: "80" }, { count: "1", quality: "40" }], rest: "" };
    expect(depositSummary(d, "60", "ru")).toBe("2 × 80 %, 1 × 40 %, остальные 60 %");
    expect(depositSummary({ ...d, rest: "35" }, "60", "ru")).toBe("2 × 80 %, 1 × 40 %, остальные 35 %");
    expect(depositSummary(d, "60", "en")).toBe("2 × 80%, 1 × 40%, others 60%");
    expect(depositSummary(undefined, "60", "ru")).toBe("остальные 60 %");
    expect(depositSummary({ groups: [{ count: "", quality: "80" }], rest: "" }, "60", "ru")).toBe("остальные 60 %");
  });
});

describe("выбор производителя: залежи важнее умолчания из настроек", () => {
  it("ресурс типа с залежами убирается из рецепта настроек", () => {
    const deposits = resolveDeposits(data, addGroup({}, COAL_DLC, "60")).deposits;
    expect(withoutDepositResources(data, { rawcoal: COAL, steel: "x" }, deposits)).toEqual({ steel: "x" });
    const same = { steel: "x" };
    expect(withoutDepositResources(data, same, deposits)).toBe(same);
  });
});

describe("блок на панели", () => {
  const input: DepositsInput = {
    [BAUXITE]: { groups: [{ count: "2", quality: "80" }], rest: "" },
    [COAL_DLC]: { groups: [{ count: "1", quality: "90" }], rest: "" },
  };
  const { errors } = resolveDeposits(data, input);
  const view = depositsView(data, input, [BAUXITE, "vanilla:steel_mill"], "60", errors, { [COAL_DLC]: "rawcoal" }, "ru");

  it("строки: шахты цепочки, затем заданные вне цепочки (с пометкой «не используются»)", () => {
    expect(view.rows.map((r) => [r.id, r.inChain])).toEqual([[BAUXITE, true], [COAL_DLC, false]]);
    expect(view.rows[0]!.summary).toBe("2 × 80 %, остальные 60 %");
    expect(view.rows[1]!.unused).toContain("Уголь");
    expect(view.setCount).toBe(2);
  });
  it("«Добавить шахту…»: все шахты кроме водозаборов, без уже показанных", () => {
    const ids = view.addOptions.map((o) => o.id);
    expect(ids).toContain(COAL);
    expect(ids).toContain("vanilla:oil_mine");
    expect(ids).not.toContain(BAUXITE);
    expect(ids.some((id) => id.includes("water"))).toBe(false);
  });
  it("разметка: кнопка открывает окно; заголовок с числом; строки и «Добавить шахту…»", () => {
    const html = render(<DepositsBlock t={ru} view={view} general="60" rawExcluded={false} onChange={noop} />);
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain("Залежи по шахтам");
    expect(html).toContain("задано: 2");
    const editor = render(<DepositEditor t={ru} view={view} general="60" rawExcluded={false} onChange={noop} />);
    expect(editor).toContain("2 × 80 %, остальные 60 %");
    expect(editor).toContain("Не в цепочке");
    expect(editor.match(/class="dep-body"/g)).toHaveLength(view.rows.length);
    expect(editor).not.toContain('class="dep-chevron"');
    expect(editor.indexOf('class="dep-section"')).toBeLessThan(editor.indexOf('class="dep-type dep-outside'));
    expect(editor).toContain('class="dep-add-mine"');
    expect(editor).toContain("Добавить шахту…");
    expect(editor).toMatch(/aria-haspopup="listbox"/);
    const empty = depositsView(data, {}, [BAUXITE], "60", {}, {}, "ru");
    expect(render(<DepositsBlock t={ru} view={empty} general="60" rawExcluded={false} onChange={noop} />)).not.toContain("dep-count-badge");
  });
  it("в панели — под полем «Богатство залежей», и в панели поверх схемы тоже", () => {
    for (const dock of [undefined, { overlay: true, onPin: noop, onCollapse: noop }]) {
      const html = render(
        <InputPanel t={ru} inputs={{ year: "1960", quality: "60" }} invalid={{}} rows={[]} groups={[]} targetsShort=""
          onInputs={noop} onTargetValue={noop} onTargetMode={noop} onTargetResource={noop} onRemoveTarget={noop} onAddTarget={() => null} onProducer={noop} onResetProducer={noop}
          dock={dock} deposits={{ view, general: "60", rawExcluded: true, onChange: noop }} />,
      );
      expect(html.indexOf("Залежи по шахтам")).toBeGreaterThan(html.indexOf("Богатство залежей"));
      // «%» — суффикс внутри поля, а не в подписи (на узкой панели подпись не влезала).
      expect(html).not.toContain("Богатство залежей, %");
      expect(html).toMatch(/class="input-suffix"[^]*?class="suffix"[^>]*>%</);
      expect(html).toContain("Залежи входят в расчёт при выключенном «Исключить сырьё»");
    }
  });
  it("поиск в списке «Добавить шахту…»: по названию и id, без учёта регистра", () => {
    const opts = [{ id: "vanilla:coal_mine", name: "Угольная шахта" }, { id: "vanilla:oil_mine", name: "Нефтяная вышка" }];
    expect(filterOptions(opts, "вышк").map((o) => o.id)).toEqual(["vanilla:oil_mine"]);
    expect(filterOptions(opts, "УГОЛЬН").map((o) => o.id)).toEqual(["vanilla:coal_mine"]);
    expect(filterOptions(opts, "oil").map((o) => o.id)).toEqual(["vanilla:oil_mine"]);
    expect(filterOptions(opts, "  ")).toBe(opts);
  });
});

describe("S-51: выбор машины залежи", () => {
  const CAT = "vanilla:service_caterpilar_big";
  const input: DepositsInput = { [BAUXITE]: { groups: [{ count: "2", quality: "80", machine: CAT }, { count: "1", quality: "40" }], rest: "", restMachine: "vanilla:service_exvacator_e10011" }, [COAL]: { groups: [{ count: "1", quality: "50" }], rest: "" } };
  const view = depositsView(data, input, [BAUXITE, COAL], "60", {}, {}, "ru");
  const row = (id: string) => view.rows.find((r) => r.id === id)!;

  it("машины есть только у шахт с техникой; в сводке — название только у своей машины", () => {
    expect(row(BAUXITE).machines!.length).toBeGreaterThan(3);
    expect(row(COAL).machines).toBeUndefined();
    expect(row(BAUXITE).summary).toMatch(/^2 × 80 % · .+, 1 × 40 %, остальные 60 % · .+$/);
    expect(row(COAL).summary).toBe("1 × 50 %, остальные 60 %");
  });
  it("разметка: отдельные слоты и «Как в настройках» у каждой залежи и у «остальных»; у угля выбора нет", () => {
    const html = render(<DepositRow t={ru} row={row(BAUXITE)} general="60" onChange={noop} />);
    // Три выбора у бокситов: две залежи и «остальные»; в закрытом списке пункты не рисуются, виден выбранный.
    expect(html.match(/class="dep-staff"/g)).toHaveLength(3);
    expect(html.match(/class="dep-machine"/g)).toHaveLength(3);
    expect(html.match(/sel-trigger machine-slot/g)).toHaveLength(9);
    expect(render(<DepositRow t={ru} row={row(COAL)} general="60" onChange={noop} />)).not.toContain("dep-machine");
    expect(html).toContain("Как в настройках");
    expect(html).toContain(`${row(BAUXITE).name}, залежь 1: машина`);
    expect(html).toContain(`${row(BAUXITE).name}, остальные шахты: машина`);
  });
  it("карточка здания: название машины только у группы со своей машиной", () => {
    const r = calculateChain(data, {
      targets: [{ resource: "rawbauxite", perDay: 500 }], year: 1960, quality: 0.6, recipe: {}, imports: [],
      machines: { [BAUXITE]: { vehicleId: "vanilla:service_exvacator_e10011", count: 3, noWorkers: true } },
      deposits: { [BAUXITE]: { groups: [{ count: 2, quality: 0.8, machine: CAT }, { count: 1, quality: 0.4 }] } },
    });
    const vm = toViewModel(r, data, "ru", { flow: { year: 1960, quality: 0.6 } });
    const lines = vm.buildings.find((x) => x.id === BAUXITE)!.card!.deposits!;
    expect(lines[0]!.machine).toBeTruthy();
    expect(lines[1]!.machine).toBeUndefined();
    expect(render(<BuildingCardView t={ru} c={vm.buildings.find((x) => x.id === BAUXITE)!.card!} />)).toContain(lines[0]!.machine!);
  });
});

describe("таблица и карточки: разбивка", () => {
  const input: Partial<ChainInput> = { deposits: { [BAUXITE]: { groups: [{ count: 2, quality: 0.8 }, { count: 1, quality: 0.4 }] } } };
  const r = calculateChain(data, { targets: [{ resource: "rawbauxite", perDay: 200 }], year: 1960, quality: 0.6, recipe: {}, imports: [], ...input });
  const vm = toViewModel(r, data, "ru", { flow: { year: 1960, quality: 0.6, deposits: input.deposits } });
  const row = vm.buildings.find((b) => b.id === BAUXITE)!;

  it("строка одна, число зданий = заданные + дополнительные, разбивка под названием", () => {
    expect(vm.buildings.filter((b) => b.id === BAUXITE)).toHaveLength(1);
    const n = r.nodes.rawbauxite!;
    expect(row.count).toBe(String(3 + n.deposits!.extra.count));
    expect(row.deposits).toBe(depositBreakdown(n.deposits!, "ru"));
    expect(row.deposits).toMatch(/^2 × 80 % · 1 × 40 % · \+\d+ × 60 %$/);
    const html = render(<BuildingsTable t={ru} vm={vm} nameMode="iconName" onProducer={noop} onResetProducer={noop} onExactRow={noop} />);
    expect(html).toContain(`class="dep-breakdown"`);
    expect(html).toContain(row.deposits!);
  });
  it("карточка здания (таблица и схема): группы с выпуском", () => {
    const lines = row.card!.deposits!;
    expect(lines.map((l) => l.text)).toEqual(["2 × 80 %", "1 × 40 %", `+${r.nodes.rawbauxite!.deposits!.extra.count} × 60 %`]);
    const g = r.nodes.rawbauxite!.deposits!.groups[0]!;
    expect(lines[0]!.output).toBe(`${(2 * g.outPerBuilding).toFixed(2).replace(".", ",")} т`);
    const html = render(<BuildingCardView t={ru} c={row.card!} />);
    expect(html).toContain("Залежи");
    expect(html).toContain("1 × 40 %");
  });
  it("без залежей — ни разбивки, ни строки в карточке", () => {
    const plain = toViewModel(calculateChain(data, { targets: [{ resource: "rawbauxite", perDay: 200 }], year: 1960, quality: 0.6, recipe: {}, imports: [] }), data, "ru", { flow: { year: 1960, quality: 0.6 } });
    const b = plain.buildings.find((x) => x.id === BAUXITE)!;
    expect(b.deposits).toBeUndefined();
    expect(b.card!.deposits).toBeUndefined();
  });
});

describe("лесозаготовка: подсказка про вывоз древесины (часть В)", () => {
  const WOOD = "vanilla:woodcutting_post";
  const WOOD_HORSE = "dlc3:h_woodcutting_post";
  const view = (id: string, lang: "ru" | "en" = "ru") => depositsView(data, { [id]: { groups: [{ count: "1", quality: "60" }], rest: "" } }, [id], "100", {}, {}, lang);
  it("все лесозаготовительные базы (TYPE_MINE_WOOD), включая гужевую и cwc, получают подсказку; другие шахты — нет", () => {
    const woods = Object.values(data.buildings).filter((b) => b.typeToken === "TYPE_MINE_WOOD");
    expect(woods.length).toBeGreaterThanOrEqual(3);
    for (const b of woods) expect(view(b.id).rows[0]!.forestry).toBe(ru.depositsForestry);
    expect(view(WOOD_HORSE).rows[0]!.forestry).toBeTruthy();
    expect(view(COAL).rows[0]!.forestry).toBeUndefined();
  });
  it("тексты ru / en", () => {
    expect(view(WOOD).rows[0]!.forestry).toBe("Фактический выпуск в игре ниже расчётного: вывоз древесины лесовозами не учитывается. Производство древесины за прошлый год указано в статистике игры.");
    expect(view(WOOD, "en").rows[0]!.forestry).toBe("Actual in-game output is lower than calculated: hauling the wood by logging trucks is not counted. Last year's wood production is listed in the in-game statistics.");
  });
  it("в блоке: значок «i» у шахты, заметка — в подсказке, не строкой под шахтой (2.2c, итерация 3)", () => {
    const html = render(<DepositEditor t={ru} view={view(WOOD)} general="100" rawExcluded={false} onChange={noop} />);
    expect(html).toContain(`aria-label="${ru.depositsForestry}"`);
    expect(html).toMatch(/class="hc-trigger tip dep-info"><span aria-hidden="true">i<\/span>/);
    expect(html).not.toContain("dep-forestry");
    expect(html.split(ru.depositsForestry).length - 1).toBe(1);
    expect(render(<DepositEditor t={ru} view={view(COAL)} general="100" rawExcluded={false} onChange={noop} />)).not.toContain("dep-info");
  });
});
