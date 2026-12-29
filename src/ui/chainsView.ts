// Диалог «Цепочки»: строки списка, состояние строк (переименование, подтверждения), клавиатура и фокус.
// Чистые функции, без DOM: компонент (components/Chains.tsx) только вызывает их.
import type { GameData } from "../core";
import type { Lang } from "../i18n";
import { formatDateTime } from "./format";
import { resourceName } from "./names";
import { factoryModelsOf } from "./targets";
import { overwriteChain, sortChains, type ChainSnapshot, type ChainSnapshotState, type SaveContext } from "./savedChains";

/**
 * Слот текущей цепочки (панель, полоса, «Цепочки»): name — имя цепочки из списка (нет текущей — undefined);
 * modified — состояние ≠ снимку текущей цепочки, а без текущей — ≠ пустому состоянию («Новая цепочка»).
 */
export interface ChainSlot {
  savedYear?: string;
  targets?: ChainRowView["targets"];
  quantity?: string;
  name: string | undefined;
  modified: boolean;
}

/** current — снимок currentChainId из списка (нет такого — undefined); modified — состояние ≠ снимку (без текущей — ≠ пустому). */
export const chainSlot = (current: Pick<ChainSnapshot, "name" | "state"> | undefined, modified: boolean): ChainSlot => ({
  name: current?.name, modified, ...(current ? { savedYear: current.state.year } : {}),
});

/**
 * Всё, что слот решает за интерфейс (SPEC «Сохранение цепочек»): имя или «Без названия» (приглушённо, если текущей нет),
 * точка «изменено» с подсказкой, подпись главной кнопки («Обновить» / «Сохранить»), подтверждения загрузки и «Новой цепочки».
 */
export interface ChainSlotModel {
  /** Заголовок: имя цепочки (пусто — «Без названия») или «Без названия», если текущей нет. */
  title: { kind: "name"; name: string } | { kind: "untitled" };
  /** Заголовок приглушён: нет сохранённой цепочки. */
  muted: boolean;
  hasCurrent: boolean;
  /** Точка «изменено» с подсказкой рядом с именем и на иконке «Цепочки» в полосе панели. */
  modified: boolean;
  /** «Обновить» перезаписывает текущую без вопроса; текущей нет — «Сохранить» открывает «Сохранить как…». */
  updateButton: "update" | "save";
  /** Загрузка другой цепочки спрашивает подтверждение: у текущей цепочки «изменено». */
  confirmLoad: boolean;
  /** «Новая цепочка» спрашивает подтверждение при «изменено» (в том числе без текущей цепочки, если состояние не пустое). */
  confirmNew: boolean;
}

export function chainSlotModel(slot: ChainSlot): ChainSlotModel {
  const hasCurrent = slot.name !== undefined;
  return {
    title: hasCurrent ? { kind: "name", name: slot.name ?? "" } : { kind: "untitled" },
    muted: !hasCurrent,
    hasCurrent,
    modified: slot.modified,
    updateButton: hasCurrent ? "update" : "save",
    confirmLoad: slot.modified,
    confirmNew: slot.modified,
  };
}

/** Заголовок слота строкой: имя цепочки или «Без названия» (текст — из словаря). */
export function slotTitleText(m: ChainSlotModel, untitled: string): string {
  return m.title.kind === "name" ? m.title.name || untitled : untitled;
}

/** Исход подтверждения «Новой цепочки» (без «изменено» подтверждения нет — сразу «replace»). */
export type NewChainChoice = "saveContinue" | "replace" | "cancel";

/**
 * Что делает «Новая цепочка»: reset — сбросить состояние (настройки, моды и список сохранённых цепочек не затрагиваются:
 * меняется только chains, и только «Сохранить» перезаписью текущей); saveAsFirst — текущей нет, сначала открыть
 * «Сохранить как…», сброс — после сохранения.
 */
export function newChainOutcome(
  choice: NewChainChoice,
  o: { currentId: string | undefined; chains: readonly ChainSnapshot[]; state: ChainSnapshotState; ctx: SaveContext },
): { chains: readonly ChainSnapshot[]; reset: boolean; saveAsFirst: boolean } {
  if (choice === "cancel") return { chains: o.chains, reset: false, saveAsFirst: false };
  if (choice === "replace") return { chains: o.chains, reset: true, saveAsFirst: false };
  if (!o.state.targets.length && !o.state.vehicleTargets.length) return { chains: o.chains, reset: false, saveAsFirst: false };
  if (o.currentId !== undefined && o.chains.some((c) => c.id === o.currentId)) return { chains: overwriteChain(o.chains, o.currentId, o.state, o.ctx), reset: true, saveAsFirst: false };
  return { chains: o.chains, reset: false, saveAsFirst: true };
}

/** Строка списка. */
export interface ChainRowView {
  id: string;
  /** Пусто — «Без названия». */
  name: string;
  savedYear: string;
  frozen?: boolean;
  /** Дата изменения на языке интерфейса. */
  date: string;
  /** ISO — для `<time datetime>`. */
  updatedAt: string;
  /** Иконки целей: ресурсы, затем модели целей-техника (resource — `veh:<id модели>`). */
  targets: { resource: string; name: string; icon?: string }[];
  current: boolean;
  /** Текущая и изменена. */
  modified: boolean;
}

/**
 * Строки по updatedAt, новые сверху. vehicle — название и иконка модели из каталога техники (не загружен — название = id, без иконки).
 */
export function chainRows(
  data: GameData | null,
  chains: readonly ChainSnapshot[],
  currentId: string | undefined,
  modified: boolean,
  lang: Lang,
  vehicle: (model: string) => { name: string; icon?: string } = (model) => ({ name: model }),
): ChainRowView[] {
  return sortChains(chains).map((c) => ({
    id: c.id,
    name: c.name,
    savedYear: c.state.year,
    ...(c.state.fixedStock ? { frozen: true } : {}),
    date: formatDateTime(c.updatedAt, lang),
    updatedAt: c.updatedAt,
    targets: c.state.targets.map((t): ChainRowView["targets"][number] => ({
      resource: t.resource,
      name: data?.resources[t.resource] ? resourceName(data, t.resource, lang) : t.resource,
      icon: data?.resources[t.resource]?.icon,
    })).concat((c.state.vehicleTargets ?? []).flatMap((v) => factoryModelsOf(v).map((m) => ({ resource: `veh:${m.model}`, ...vehicle(m.model) })))),
    current: c.id === currentId,
    modified: c.id === currentId && modified,
  }));
}

// ---------------------------------------------------------------------------
// Состояние строк
// ---------------------------------------------------------------------------

/** Что происходит в строке: ничего, переименование (поле на месте), «Удалить? Да / Нет», «Заменить?». */
export type RowMode =
  | { kind: "idle" }
  | { kind: "rename"; id: string; draft: string }
  | { kind: "confirmDelete"; id: string }
  | { kind: "confirmLoad"; id: string };

export interface DialogUi {
  row: RowMode;
  /** Поле «Сохранить как…». */
  saveAs: string;
}

export type DialogAction =
  | { type: "rename"; id: string; name: string }
  | { type: "renameDraft"; draft: string }
  | { type: "askDelete"; id: string }
  | { type: "askLoad"; id: string }
  | { type: "cancel" }
  | { type: "saveAsDraft"; value: string };

export const initialDialogUi = (saveAs = ""): DialogUi => ({ row: { kind: "idle" }, saveAs });

/** Одно действие в строке за раз: новое заменяет прежнее. */
export function dialogReducer(ui: DialogUi, a: DialogAction): DialogUi {
  switch (a.type) {
    case "rename":
      return { ...ui, row: { kind: "rename", id: a.id, draft: a.name } };
    case "renameDraft":
      return ui.row.kind === "rename" ? { ...ui, row: { ...ui.row, draft: a.draft } } : ui;
    case "askDelete":
      return { ...ui, row: { kind: "confirmDelete", id: a.id } };
    case "askLoad":
      return { ...ui, row: { kind: "confirmLoad", id: a.id } };
    case "cancel":
      return { ...ui, row: { kind: "idle" } };
    case "saveAsDraft":
      return { ...ui, saveAs: a.value };
  }
}

/** Загрузка спрашивает подтверждение, при несохранённых изменениях, включая безымянный черновик. */
export const needsLoadConfirm = (currentId: string | undefined, modified: boolean): boolean =>
  chainSlotModel({ name: currentId === undefined ? undefined : "", modified }).confirmLoad;

// ---------------------------------------------------------------------------
// Клавиатура и фокус
// ---------------------------------------------------------------------------

/** Esc: сначала отменяет действие в строке (переименование, подтверждение), затем закрывает диалог. */
export function escapeAction(ui: DialogUi): "cancelRow" | "close" {
  return ui.row.kind === "idle" ? "close" : "cancelRow";
}

/**
 * Фокус-ловушка: Tab с последнего элемента — на первый, Shift+Tab с первого — на последний. Возвращает индекс,
 * куда перевести фокус, или null (обычный Tab браузера). current = −1 — фокус вне списка элементов диалога.
 */
export function trapTab(count: number, current: number, shift: boolean): number | null {
  if (count === 0) return null;
  if (current === -1) return shift ? count - 1 : 0;
  if (shift && current === 0) return count - 1;
  if (!shift && current === count - 1) return 0;
  return null;
}

/**
 * Возврат фокуса: запоминает кнопку, которой открыли (preferred; нет — элемент в фокусе при открытии), и возвращает
 * функцию, которая вернёт фокус на неё («Цепочки», «Сохранить как…» или иконка полосы). Элемент исчез — ничего.
 * preferred нужен потому, что Safari не переводит фокус на кнопку при щелчке.
 */
export function captureFocus(doc: { activeElement: unknown }, preferred?: { focus?: unknown } | null): () => void {
  const el = (preferred ?? doc.activeElement) as { focus?: (o?: { preventScroll?: boolean }) => void; isConnected?: boolean } | null;
  return () => {
    if (el && typeof el.focus === "function" && el.isConnected !== false) el.focus({ preventScroll: true });
  };
}
