// Сохранённые цепочки в интерфейсе: строка текущей цепочки, иконка в полосе, диалог «Цепочки».
// DOM-окружения в тестах нет (зависимости — только по просьбе): разметка — render-to-string, поведение
// (Esc, фокус-ловушка, возврат фокуса, подтверждения) — чистые функции ui/chainsView.ts, которые вызывает компонент.
import { readdirSync, readFileSync } from "node:fs";
import { render } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import type { GameData } from "../src/core";
import { dicts } from "../src/i18n";
import {
  captureFocus,
  chainRows,
  chainSlot,
  chainSlotModel,
  dialogReducer,
  escapeAction,
  initialDialogUi,
  needsLoadConfirm,
  newChainOutcome,
  trapTab,
  type ChainSlot,
  type DialogUi,
} from "../src/ui/chainsView";
import { ChainBar, ChainsDialog, type ChainsDialogProps } from "../src/ui/components/Chains";
import { InputPanel, PanelRail } from "../src/ui/components/InputPanel";
import { emptyChainState, isChainModified, makeSnapshot, overwriteChain, saveAsNew, serializeSavedChains, type ChainSnapshotState } from "../src/ui/savedChains";
import { emptySettings, parseSettings, settingsChanged } from "../src/ui/settings";
import { DEFAULT_UTILITY_OPTIONS } from "../src/ui/utilityOptions";
import { DEFAULT_WASTE_OPTIONS } from "../src/ui/wasteOptions";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const ru = dicts.ru;
const noop = () => {};
const css = readFileSync("src/styles/app.css", "utf8");

const st = (year: string): ChainSnapshotState => ({
  targets: [{ resource: "steel", targetMode: "perDay", perDay: "10", buildings: "1" }, { resource: "ecomponents", targetMode: "buildings", perDay: "10", buildings: "2" }],
  recipe: {}, exactLoadByResource: {}, modeByResource: {}, excludeRaw: true, exactLoad: false, excludeTreatmentChemicals: true, year, quality: "60", deposits: {}, vehicleTargets: [], wastePath: { ...DEFAULT_WASTE_OPTIONS }, utilities: { ...DEFAULT_UTILITY_OPTIONS },
});
const a = makeSnapshot(st("1960"), "Старая", { now: new Date("2026-12-01T10:00:00Z"), newId: () => "a" });
const b = makeSnapshot(st("1980"), "Новая", { now: new Date("2026-12-05T10:00:00Z"), newId: () => "b" });
const rows = chainRows(data, [a, b], "a", true, "ru");

const dialog = (patch: Partial<ChainsDialogProps> = {}) =>
  render(
    <ChainsDialog t={ru} rows={rows} currentId="a" modified unreadable={false} messages={[]} defaultName="Сталь, Электродетали"
      onClose={noop} onLoad={noop} onRename={noop} onDelete={noop} onExport={noop} onExportAll={noop} onSaveAs={noop} onImport={noop} {...patch} />,
  );

const bar = (patch: Partial<Parameters<typeof ChainBar>[0]> = {}) =>
  render(<ChainBar t={ru} slot={{ name: "Сталь", modified: false }} onSaveAs={noop} onUpdate={noop} onNew={noop} onSaveAndNew={noop} onOpen={noop} {...patch} />);

describe("слот текущей цепочки", () => {
  it("состояние = снимок: имя без точки, кнопки «Обновить», «Сохранить как…», «Новая цепочка», «Цепочки» по порядку", () => {
    const html = bar();
    expect(html).toContain("Сталь");
    expect(html).not.toContain("chain-dot");
    expect(html).not.toContain(ru.chainModified);
    const labels = [ru.chainUpdate, ru.chainSaveAs, ru.chainNew, ru.chainsOpen].map((l) => html.indexOf(`>${l}<`));
    expect(labels.every((i) => i > 0)).toBe(true);
    expect([...labels].sort((x, y) => x - y)).toEqual(labels);
    expect(html).toContain(`title="Перезаписать цепочку «Сталь»"`);
    expect(ru.chainUpdate).toBe("Обновить");
    expect(dicts.en.chainUpdate).toBe("Update");
    expect(dicts.en.chainNew).toBe("New chain");
    expect(dicts.en.chainUpdateHint).toBe("Overwrite chain “{name}”");
  });
  it("правка → точка «изменено» с подсказкой; имя то же", () => {
    const html = bar({ slot: chainSlot({ name: "Сталь", state: st("1960") }, true) });
    expect(html).toContain("Сталь");
    expect(html).toContain("chain-dot");
    expect(html).toContain(ru.chainModified);
    expect(html).toContain(`aria-label="${ru.chainModified}. ${ru.chainModifiedHint}"`);
    expect(bar({ t: dicts.en, slot: chainSlot({ name: "Steel", state: st("1960") }, true) })).toContain("There are unsaved changes");
  });
  it("текущей цепочки нет: «Без названия», без точки; подпись «Сохранить» и она открывает «Сохранить как…»", () => {
    const html = bar({ slot: chainSlot(undefined, false) });
    expect(html).toContain(ru.chainUntitled);
    expect(html).not.toContain("chain-dot");
    expect(html).toMatch(/title="Сохранить как…"[^>]*aria-haspopup="dialog"[^>]*>Сохранить</);
    expect(html).not.toContain(`>${ru.chainUpdate}<`);
    expect(dicts.en.chainSaveNew).toBe("Save");
    expect(chainSlotModel(chainSlot(undefined, false))).toMatchObject({ title: { kind: "untitled" }, muted: true, modified: false, updateButton: "save" });
    expect(chainSlotModel(chainSlot({ name: "X", state: st("1960") }, false)).updateButton).toBe("update");
  });
  it("год берётся из сохранения, даже если изменён год черновика", () => {
    const html = dialog();
    expect(html).toContain("В сохранении — 1960 г.");
    expect(html).toContain("В сохранении — 1980 г.");
    expect(bar({ slot: chainSlot(a, true) })).toContain("В сохранении — 1960 г.");
    expect(bar({ t: dicts.en, slot: chainSlot(b, false) })).toContain("Saved year: 1980");
    expect(bar({ slot: chainSlot(undefined, true) })).not.toContain("В сохранении");
  });
  it("возврат к снимку убирает точку; без текущей — сравнение с пустым состоянием", () => {
    const snap = makeSnapshot(st("1960"), "Сталь", { now: new Date("2026-12-01T10:00:00Z"), newId: () => "a" });
    expect(chainSlot(snap, isChainModified(st("1970"), snap.state))).toEqual({ name: "Сталь", modified: true, savedYear: "1960" });
    expect(chainSlot(snap, isChainModified(st("1960"), snap.state))).toEqual({ name: "Сталь", modified: false, savedYear: "1960" });
    expect(isChainModified(emptyChainState(), emptyChainState())).toBe(false);
    expect(isChainModified(st("1960"), emptyChainState())).toBe(true);
    expect(emptyChainState()).toMatchObject({ year: "1960", quality: "60", recipe: {}, deposits: {}, targets: [] });
    const before = JSON.stringify(snap);
    isChainModified({ ...st("1970"), targets: [], quality: "90" }, snap.state);
    expect(JSON.stringify(snap)).toBe(before);
  });
  it("«Новая цепочка» без изменений — сразу сброс; с «изменено» — подтверждение трёх исходов", () => {
    expect(chainSlotModel(chainSlot({ name: "X", state: st("1960") }, false)).confirmNew).toBe(false);
    expect(chainSlotModel(chainSlot({ name: "X", state: st("1960") }, true)).confirmNew).toBe(true);
    expect(chainSlotModel(chainSlot(undefined, true)).confirmNew).toBe(true);
    expect(chainSlotModel(chainSlot(undefined, false)).confirmNew).toBe(false);
    const html = bar({ slot: chainSlot({ name: "Сталь", state: st("1960") }, true), initialConfirm: true });
    expect(html).toContain('<span class="chain-confirm-text">Цепочка «Сталь» изменена. Сохранить изменения?</span>');
    expect(html.match(/btn-confirm/g)).toHaveLength(1);
    expect(html).toMatch(/btn-confirm"[^>]*>Сохранить</);
    for (const label of [ru.chainSaveContinue, ru.chainReplace, ru.chainCancel]) expect(html).toContain(`>${label}<`);
    expect(ru.chainSaveContinue).toBe("Сохранить");
    expect(dicts.en.chainSaveContinue).toBe("Save");
    expect(ru.chainReplace).toBe("Не сохранять");
    expect(dicts.en.chainReplace).toBe("Don’t save");
    expect(bar({ slot: chainSlot(undefined, true), initialConfirm: true })).toContain("Текущая цепочка изменена. Сохранить изменения?");
    expect(html).not.toContain(`>${ru.chainNew}<`);
    // Без изменений подтверждения нет, даже если оно «открыто» снаружи.
    expect(bar({ initialConfirm: true })).toContain(`>${ru.chainNew}<`);
  });
  it("в панели «Параметры» — вне свёртываемого тела формы", () => {
    const html = render(
      <InputPanel t={ru} inputs={{ year: "1960", quality: "60" }} invalid={{}} rows={[]} groups={[]} targetsShort=""
        onInputs={noop} onTargetValue={noop} onTargetMode={noop} onTargetResource={noop} onRemoveTarget={noop} onAddTarget={() => null} onProducer={noop} onResetProducer={noop}
        chain={{ slot: { name: "Сталь", modified: false }, onSaveAs: noop, onUpdate: noop, onNew: noop, onSaveAndNew: noop, onOpen: noop }} />,
    );
    expect(html.indexOf("chain-bar")).toBeGreaterThan(0);
    expect(html.indexOf("chain-bar")).toBeLessThan(html.indexOf("<form"));
  });
  it("полоса на «Схеме»: точка при «изменено», aria-label «Цепочки: <слот>»; без текущей — «Без названия», без точки", () => {
    const rail = (slot: ChainSlot) => render(<PanelRail t={ru} rows={[]} labels={[]} open={false} controls="p" onOpen={noop} chains={{ slot, onOpen: noop }} />);
    const targets = rows[0]!.targets;
    const slot = { name: "Кузбасс", modified: true, savedYear: "1960", quantity: "4 цели", targets: [...targets, ...targets] };
    const full = bar({ slot });
    expect(full).toContain("Кузбасс");
    expect(full).toContain("4 цели");
    expect(full).toContain("+1");
    expect(full.match(/<img/g)).toHaveLength(3);
    expect(rail(slot)).toContain(targets[0]!.icon!);
    expect(rail(slot)).not.toContain(targets[1]!.icon!);
    const modified = rail({ name: "Сталь", modified: true });
    expect(modified).toContain(`aria-label="${ru.chainsOpen}: Сталь"`);
    expect(modified).toContain('aria-haspopup="dialog"');
    expect(modified).toContain("rail-dot");
    const saved = rail({ name: "Сталь", modified: false });
    expect(saved).toContain(`aria-label="${ru.chainsOpen}: Сталь"`);
    expect(saved).not.toContain("rail-dot");
    const none = rail({ name: undefined, modified: false });
    expect(none).toContain(`aria-label="${ru.chainsOpen}: ${ru.chainUntitled}"`);
    expect(none).not.toContain("rail-dot");
  });
  it("строка кнопок: две колонки одинаковой ширины (в панели 300 px — два ряда по две)", () => {
    const rule = /\.chain-buttons\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toContain("display: grid");
    expect(rule).toContain("repeat(2, minmax(0, 1fr))");
  });
});

describe("снимок меняется только явным действием", () => {
  const ctx = { now: new Date("2026-12-06T10:00:00Z"), newId: () => "new" };
  const base = makeSnapshot(st("1960"), "Сталь", { now: new Date("2026-12-01T10:00:00Z"), newId: () => "a" });
  it("правка состояния снимок в хранилище не трогает (хранилище пишут только явные действия)", () => {
    const stored = serializeSavedChains([base]);
    const edited = { ...st("1970"), targets: [], recipe: { steel: "x" }, quality: "90" };
    expect(isChainModified(edited, base.state)).toBe(true);
    // Единственные функции записи списка — явные: перезапись, «Сохранить как…», переименование, удаление, импорт.
    expect(serializeSavedChains([base])).toBe(stored);
    expect(base.state).toEqual(st("1960"));
  });
  it("«Сохранить как…» создаёт новую, основу не трогает", () => {
    const { chains, snapshot } = saveAsNew([base], st("1970"), "Новая", ctx);
    expect(chains.map((c) => c.id)).toEqual(["new", "a"]);
    expect(chains[1]).toEqual(base);
    expect(snapshot.state.year).toBe("1970");
  });
  it("«Обновить» перезаписывает без вопроса: снимок меняется: то же имя и id, новое состояние", () => {
    const next = overwriteChain([base], "a", st("1970"), ctx);
    expect(next[0]).toMatchObject({ id: "a", name: "Сталь", state: st("1970") });
    expect(chainSlot(next[0], isChainModified(st("1970"), next[0]!.state))).toEqual({ name: "Сталь", modified: false, savedYear: "1970" });
  });
});

describe("диалог: список", () => {
  it("по updatedAt, новые сверху; иконки целей; «изменено» только у текущей", () => {
    expect(rows.map((r) => r.id)).toEqual(["b", "a"]);
    expect(rows[1]).toMatchObject({ current: true, modified: true });
    expect(rows[0]).toMatchObject({ current: false, modified: false });
    expect(rows[0]!.targets.map((x) => x.name)).toEqual(["Сталь", "Электродетали"]);
  });
  it("модальный диалог с заголовком; в строке — имя, дата, иконки, действия", () => {
    const html = dialog();
    expect(html).toMatch(/role="dialog"/);
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain(ru.chainsTitle);
    expect(html.indexOf("Новая")).toBeLessThan(html.indexOf("Старая"));
    expect(html).toContain(`aria-label="${ru.chainsTargets.replace("{list}", "Сталь, Электродетали")}"`);
    for (const label of [ru.chainLoad, ru.chainRename, ru.chainExport, ru.chainDelete]) expect(html).toContain(`>${label}<`);
    expect(html.split('class="hc-trigger tip chain-mod"').length - 1).toBe(1);
    expect(html).toContain('accept=".json,application/json"');
    expect(html).toContain("multiple");
    expect(html).toContain(ru.chainsExportAll);
  });
  it("пустой список — текст, что цепочки только в этом браузере, и подсказка про экспорт", () => {
    const html = dialog({ rows: [] });
    expect(html).toContain(ru.chainsEmpty);
    expect(ru.chainsEmpty).toMatch(/только в этом браузере/);
    expect(ru.chainsEmpty).toMatch(/Экспорт/);
  });
  it("испорченное хранилище — одно предупреждение; предупреждения загрузки — списком", () => {
    const html = dialog({ unreadable: true, messages: [{ tone: "warn", text: "Загружено: A", items: [ru.chainsWarnTitle, "цель «x»"] }] });
    expect(html.split(ru.chainsUnreadable).length - 1).toBe(1);
    expect(html).toContain("<li>цель «x»</li>");
  });
});

describe("диалог: Esc и фокус", () => {
  it("Esc без действия в строке закрывает диалог; при переименовании или подтверждении — сначала отменяет его", () => {
    const idle = initialDialogUi();
    expect(escapeAction(idle)).toBe("close");
    expect(escapeAction(dialogReducer(idle, { type: "rename", id: "a", name: "A" }))).toBe("cancelRow");
    expect(escapeAction(dialogReducer(idle, { type: "askDelete", id: "a" }))).toBe("cancelRow");
    expect(dialogReducer(dialogReducer(idle, { type: "askLoad", id: "a" }), { type: "cancel" }).row).toEqual({ kind: "idle" });
  });
  it("фокус-ловушка: Tab с последнего — на первый, Shift+Tab с первого — на последний", () => {
    expect(trapTab(5, 4, false)).toBe(0);
    expect(trapTab(5, 0, true)).toBe(4);
    expect(trapTab(5, 2, false)).toBeNull();
    expect(trapTab(5, -1, false)).toBe(0);
    expect(trapTab(0, -1, false)).toBeNull();
  });
  it("при закрытии фокус возвращается на кнопку, которой открыли", () => {
    const calls: string[] = [];
    const opener = { focus: () => calls.push("opener"), isConnected: true };
    const other = { focus: () => calls.push("active"), isConnected: true };
    captureFocus({ activeElement: other }, opener)();
    captureFocus({ activeElement: other })();
    captureFocus({ activeElement: { focus: () => calls.push("gone"), isConnected: false } })();
    expect(calls).toEqual(["opener", "active"]);
  });
});

describe("диалог: подтверждения в строке", () => {
  it("удаление — «Удалить цепочку? Удалить / Отмена» в строке, фокус на «Отмена»", () => {
    const ui: DialogUi = dialogReducer(initialDialogUi(), { type: "askDelete", id: "b" });
    expect(ui.row).toEqual({ kind: "confirmDelete", id: "b" });
    const html = dialog({ initialUi: ui });
    expect(html).toContain(`>${ru.chainDeleteAsk}<`);
    expect(html).toContain(`>${ru.chainYes}<`);
    expect(html).toMatch(new RegExp(`data-autofocus[^>]*>${ru.chainNo}<`));
    // действия остальных строк на месте
    expect(html.split(`>${ru.chainDelete}<`).length - 1).toBe(1);
  });
  it("загрузка при «изменено» спрашивает: «Сохранить» / «Не сохранять» / «Отмена»; включая черновик без имени", () => {
    expect(needsLoadConfirm("a", true)).toBe(true);
    expect(needsLoadConfirm("a", false)).toBe(false);
    expect(needsLoadConfirm(undefined, false)).toBe(false);
    expect(needsLoadConfirm(undefined, true)).toBe(true);
    const html = dialog({ initialUi: dialogReducer(initialDialogUi(), { type: "askLoad", id: "b" }) });
    expect(html).toContain('<span class="chain-confirm-text">Цепочка «Старая» изменена. Сохранить изменения?</span>');
    expect(html.match(/btn-confirm/g)).toHaveLength(2); // смена цепочки и «Сохранить как»
    expect(html).toMatch(/type="submit" class="btn btn-confirm"/);
    expect(html).not.toContain("Цепочка «Новая» изменена");
    expect(dialog({ t: dicts.en, initialUi: dialogReducer(initialDialogUi(), { type: "askLoad", id: "b" }) })).toContain("The chain “Старая” has changed. Save changes?");
    for (const label of [ru.chainSaveContinue, ru.chainReplace, ru.chainCancel]) expect(html).toContain(`>${label}<`);
  });
  it("переименование — поле на месте с текущим именем", () => {
    const html = dialog({ initialUi: dialogReducer(initialDialogUi(), { type: "rename", id: "a", name: "Старая" }) });
    expect(html).toMatch(/<input[^>]*data-autofocus[^>]*value="Старая"|<input[^>]*value="Старая"[^>]*data-autofocus/);
  });
  it("«Сохранить как…»: поле с именем по умолчанию", () => {
    expect(dialog()).toContain('value="Сталь, Электродетали"');
  });
});

describe("«Новая цепочка»: исходы подтверждения", () => {
  const ctx = { now: new Date("2026-12-06T10:00:00Z"), newId: () => "x" };
  const base = makeSnapshot(st("1960"), "Сталь", { now: new Date("2026-12-01T10:00:00Z"), newId: () => "a" });
  const o = { currentId: "a" as string | undefined, chains: [base], state: st("1970"), ctx };
  it("«Сохранить»: перезаписывает текущую и сбрасывает", () => {
    const r = newChainOutcome("saveContinue", o);
    expect(r).toMatchObject({ reset: true, saveAsFirst: false });
    expect(r.chains[0]).toMatchObject({ id: "a", name: "Сталь", state: st("1970") });
  });
  it("«Сохранить» без текущей: сначала «Сохранить как…», сброс после сохранения", () => {
    const r = newChainOutcome("saveContinue", { ...o, currentId: undefined });
    expect(r).toEqual({ chains: [base], reset: false, saveAsFirst: true });
  });
  it("«Не сохранять» сбрасывает, список не трогает; «Отмена» ничего не меняет", () => {
    expect(newChainOutcome("replace", o)).toEqual({ chains: [base], reset: true, saveAsFirst: false });
    expect(newChainOutcome("cancel", o)).toEqual({ chains: [base], reset: false, saveAsFirst: false });
    expect(base.state).toEqual(st("1960"));
  });
});

describe("«Новая цепочка»: состояние и настройки", () => {
  it("A4 — пустую цепочку нельзя записать даже в обход кнопок", () => {
    const ctx = { now: new Date(), newId: () => "a" };
    const saved = makeSnapshot(st("1960"), "Alpha", ctx);
    expect(overwriteChain([saved], saved.id, emptyChainState(), ctx)).toEqual([saved]);
    expect(() => saveAsNew([], emptyChainState(), "Blank", ctx)).toThrow("empty chain");
  });

  it("новая цепочка без целей, год и богатство, без залежей, выбора производителей и техники", () => {
    expect(emptyChainState()).toEqual({
      targets: [], recipe: {}, exactLoadByResource: {}, modeByResource: {},
      excludeRaw: true, exactLoad: false, excludeTreatmentChemicals: true, year: "1960", quality: "60", deposits: {}, vehicleTargets: [],
      wastePath: { incinerator: "vanilla:incinerator_big", dump: "vanilla:waste_storage_basic_big", primarySorting: false, primarySortingBio: false },
      utilities: { power: "vanilla:powerplant_coal_v2", sewage: "vanilla:sewage_treatment_big" },
    });
  });
  it("настройки не содержат режима слота: старое значение в settings.v1 молча игнорируется", () => {
    const parsed = parseSettings(JSON.stringify({ ...emptySettings(), chainSlotMode: "detached" }));
    expect(parsed).toEqual(emptySettings());
    expect("chainSlotMode" in parsed).toBe(false);
    expect(settingsChanged(parsed)).toBe(false);
  });
});

describe("стили: место под полосу прокрутки не прыгает", () => {
  const rule = (sel: string) => css.split("\n").filter((l) => l.trimStart().startsWith(`${sel} {`)).join(" ");
  it("панель «Параметры» (обычный вид и поверх схемы) и диалог «Цепочки» резервируют полосу", () => {
    expect(rule(".panel")).toContain("overflow-y: auto");
    expect(rule(".panel")).toContain("scrollbar-gutter: stable");
    expect(rule(".modal")).toContain("scrollbar-gutter: stable");
  });
  it("без ручного отступа под полосу", () => {
    expect(css).not.toMatch(/padding-right:\s*1[5-9]px/);
  });
  it("вид полосы — одно правило в theme.css для всех областей (8 px, бегунок — цвет границ, наведение — приглушённый текст); по месту не задаётся", () => {
    expect(css).not.toMatch(/scrollbar-(width|color)|::-webkit-scrollbar/);
    const theme = readFileSync("src/styles/theme.css", "utf8");
    expect(theme).toContain("--scroll-thumb: var(--border-strong)");
    expect(theme).toContain("--scroll-thumb-hover: var(--text-muted)");
    expect(theme).toMatch(/::-webkit-scrollbar \{ width: 8px; height: 8px; background: transparent; \}/);
    expect(theme).toMatch(/::-webkit-scrollbar-button \{ display: none;/);
    expect(theme).toMatch(/scrollbar-width: thin; scrollbar-color: var\(--scroll-thumb\) transparent;/);
  });
});

describe("удалённый режим слота не оставил следов", () => {
  it("в src нет detached / chainSlotMode / «Не сохранено» / ChainSlotField", () => {
    const walk = (d: string): string[] =>
      readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
    const text = walk("src").map((f) => readFileSync(f, "utf8")).join("\n");
    expect(text).not.toMatch(/detached|chainSlotMode(?!l)|ChainSlotMode(?!l)|ChainSlotField|Не сохранено|Not saved|chainNotSaved|chainBasedOn/);
  });
});

describe("список «Цепочки»: цели-техника (2.2.0)", () => {
  it("после иконок ресурсов — модели (название и иконка из каталога; без каталога — id); цепочка только из техники — только модели", () => {
    const v = makeSnapshot({ ...st("1960"), vehicleTargets: [{ model: "vanilla:personal_f125", amount: "30", period: "month" }] }, "Т", { now: new Date("2026-12-06T10:00:00Z"), newId: () => "v" });
    const only = makeSnapshot({ ...st("1960"), targets: [], vehicleTargets: [{ model: "vanilla:an12", amount: "1", period: "year" }] }, "", { now: new Date("2026-12-07T10:00:00Z"), newId: () => "o" });
    const lookup = (m: string) => (m === "vanilla:personal_f125" ? { name: "Ф-125П", icon: "icons/models/vanilla-personal_f125.webp" } : { name: m });
    const [o, r] = chainRows(data, [v, only], undefined, false, "ru", lookup);
    expect(r!.targets.map((x) => x.resource)).toEqual(["steel", "ecomponents", "veh:vanilla:personal_f125"]);
    expect(r!.targets[2]).toEqual({ resource: "veh:vanilla:personal_f125", name: "Ф-125П", icon: "icons/models/vanilla-personal_f125.webp" });
    expect(o!.targets).toEqual([{ resource: "veh:vanilla:an12", name: "vanilla:an12" }]);
    expect(chainRows(data, [only], undefined, false, "ru")[0]!.targets).toEqual([{ resource: "veh:vanilla:an12", name: "vanilla:an12" }]);
  });
});
