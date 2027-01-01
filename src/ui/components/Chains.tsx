// Сохранённые цепочки (v2, этап 2): строка текущей цепочки на панели «Параметры» и диалог «Цепочки».
// Логика строк, клавиатуры и фокуса — чистые функции ui/chainsView.ts; действия со списком выполняет App.
import { SettingSwitch } from "./SettingSwitch";
import { Tip } from "./HoverCard";
import { createPortal } from "preact/compat";
import { useEffect, useId, useLayoutEffect, useReducer, useRef, useState } from "preact/hooks";
import { fill, type Dict } from "../../i18n";
import {
  captureFocus,
  dialogReducer,
  escapeAction,
  initialDialogUi,
  chainSlotModel,
  needsLoadConfirm,
  slotTitleText,
  trapTab,
  type ChainRowView,
  type ChainSlot,
  type DialogUi,
} from "../chainsView";
import { Icon } from "./Icon";

const saveQuestion = (t: Dict, name: string | undefined) =>
  name ? fill(t.chainLoadAskNamed, { name }) : t.chainLoadAsk;

/** Строка текущей цепочки в заголовке панели «Параметры». */
export interface ChainBarProps {
  empty?: boolean;
  t: Dict;
  /** Слот: имя текущей цепочки (нет — «Без названия») и признак «изменено». */
  slot: ChainSlot;
  /** Сообщение для скринридера после «Обновить» («Сохранено: …»). */
  status?: string;
  /** Ошибка записи (квота, хранилище недоступно). */
  error?: string;
  /** «Сохранить как…»: диалог с полем имени. */
  onSaveAs: () => void;
  /** «Обновить»: перезаписать текущую цепочку без вопроса; текущей нет («Сохранить») — открыть «Сохранить как…». */
  onUpdate: () => void;
  /** «Новая цепочка» без изменений или «Заменить» в подтверждении: сбросить состояние. */
  onNew: () => void;
  /** «Сохранить» в подтверждении «Новой цепочки»: сохранить (перезаписью или через «Сохранить как…») и сбросить. */
  onSaveAndNew: () => void;
  onOpen: () => void;
  openRef?: { current: HTMLButtonElement | null };
  saveRef?: { current: HTMLButtonElement | null };
  /** Начальное состояние подтверждения «Новой цепочки» (тесты). */
  initialConfirm?: boolean;
}

export function ChainBar(p: ChainBarProps) {
  const { t, slot } = p;
  const [confirm, setConfirm] = useState(p.initialConfirm ?? false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const newRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (confirm) cancelRef.current?.focus();
  }, [confirm]);
  const m = chainSlotModel(slot);
  const shown = slotTitleText(m, t.chainUntitled);
  const question = saveQuestion(t, slot.name);
  const icons = slot.targets ?? [];
  const quantity = slot.quantity && !shown.replace(/ \(\d+\)$/, "").endsWith(" — " + slot.quantity) ? slot.quantity : "";
  const cancel = () => {
    setConfirm(false);
    setTimeout(() => newRef.current?.focus(), 0);
  };
  const done = (f: () => void) => () => {
    setConfirm(false);
    f();
    setTimeout(() => p.openRef?.current?.focus(), 0);
  };
  return (
    <div class="chain-bar">
      <span class="chain-label">
        <span class="sr-only">{t.chainCurrent}: </span>
        {icons.length > 0 && (
          <span class="chain-icons" role="img" aria-label={fill(t.chainsTargets, { list: icons.map(x => x.name).join(", ") })}>
            {icons.slice(0, 3).map((x, i) => <span key={i} title={x.name}><Icon icon={x.icon} alt="" size={20} /></span>)}
            {icons.length > 3 && <span class="muted">+{icons.length - 3}</span>}
          </span>
        )}
        <span class={m.muted ? "chain-title muted" : "chain-title"} title={shown}>{shown}</span>
        {m.modified && (
          <Tip class="chain-mod" text={t.chainModifiedHint} label={t.chainModified + ". " + t.chainModifiedHint}>
            <span class="chain-dot" aria-hidden="true" />
            {t.chainModified}
          </Tip>
        )}
      </span>
      {slot.savedYear && (
        <span class="chain-saved-meta">
          {quantity && <span class="muted">{quantity}</span>}
          <span class="badge">{fill(t.chainSavedYear, { year: slot.savedYear })}</span>
        </span>
      )}
      {confirm && m.confirmNew ? (
        <span class="chain-confirm" role="group" aria-label={question}
          onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancel(); } }}>
          <span class="chain-confirm-text">{question}</span>
          <button type="button" class="btn btn-sm btn-confirm" disabled={p.empty} onClick={done(p.onSaveAndNew)}>{t.chainSaveContinue}</button>
          <button type="button" class="btn btn-sm" onClick={done(p.onNew)}>{t.chainReplace}</button>
          <button ref={cancelRef} type="button" class="btn btn-sm" onClick={cancel}>{t.chainCancel}</button>
        </span>
      ) : (
        <span class="chain-buttons">
          <button type="button" class={m.hasCurrent ? "btn btn-sm" : "btn btn-sm btn-confirm"} disabled={p.empty} title={p.empty ? t.emptySaveHint : m.hasCurrent ? fill(t.chainUpdateHint, { name: shown }) : t.chainSaveAs}
            aria-haspopup={m.hasCurrent ? undefined : "dialog"} onClick={p.onUpdate}>{m.updateButton === "update" ? t.chainUpdate : t.chainSaveNew}</button>
          <button ref={p.saveRef} disabled={p.empty} type="button" class="btn btn-sm" aria-haspopup="dialog" onClick={p.onSaveAs}>{t.chainSaveAs}</button>
          <button ref={newRef} type="button" class="btn btn-sm" title={t.chainNewHint} onClick={() => (m.confirmNew ? setConfirm(true) : p.onNew())}>{t.chainNew}</button>
          <button ref={p.openRef} type="button" class="btn btn-sm" aria-haspopup="dialog" title={t.chainsOpenHint} onClick={p.onOpen}>
            {t.chainsOpen}
          </button>
        </span>
      )}
      <span class="sr-only" role="status" aria-live="polite">{p.status ?? ""}</span>
      {p.empty && <p class="muted chain-error">{t.emptySaveHint}</p>}
      {p.error && <p class="error chain-error" role="alert">{p.error}</p>}
    </div>
  );
}

/** Сообщение в диалоге: итог действия, предупреждения разбора (items), ошибки. */
export interface DialogMessage {
  tone: "ok" | "warn" | "error";
  text: string;
  items?: string[];
  /** Кнопки под сообщением (например «Включить мод»). */
  actions?: { label: string; onClick: () => void }[];
}

export interface ChainsDialogProps {
  empty?: boolean;
  t: Dict;
  rows: ChainRowView[];
  currentId?: string;
  modified: boolean;
  /** Ключ сохранённых цепочек не прочитан (предупреждение, пока пользователь сам не изменит список). */
  unreadable: boolean;
  messages: DialogMessage[];
  /** Имя по умолчанию для «Сохранить как…» (названия целей). */
  defaultName: string;
  /** Фокус при открытии: поле «Сохранить как…» (кнопка «Сохранить как…» на панели) или первый элемент. */
  initialFocus?: "saveAs";
  /** Кнопка, которой открыт диалог: на неё возвращается фокус при закрытии. */
  returnFocusTo?: { current: HTMLElement | null };
  /** Начальное состояние строк (тесты). */
  initialUi?: DialogUi;
  onClose: () => void;
  /** saveFirst — «Сохранить»: сначала перезаписать текущую цепочку. */
  onLoad: (id: string, opts: { saveFirst: boolean }) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onExport: (id: string) => void;
  onExportAll: () => void;
  frozen?: boolean;
  canFreeze?: boolean;
  onSaveAs: (name: string, freeze?: boolean) => void;
  onImport: (files: File[]) => void;
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';
const sel = (id: string, act: string) => `[data-row="${CSS.escape(id)}"][data-act="${act}"]`;

/**
 * Диалог «Цепочки»: модальный (`role="dialog"`, `aria-modal`), в `<body>`. Фокус-ловушка, Esc — отмена действия в строке,
 * затем закрытие; щелчок по фону закрывает; при закрытии фокус возвращается на кнопку, которой открыли.
 */
export function ChainsDialog(p: ChainsDialogProps) {
  const { t } = p;
  const question = saveQuestion(t, p.rows.find(row => row.id === p.currentId)?.name);
  const titleId = useId();
  const root = useRef<HTMLDivElement>(null);
  const [ui, dispatch] = useReducer(dialogReducer, p.initialUi ?? initialDialogUi(p.defaultName));
  /** Куда перевести фокус после отрисовки (селектор внутри диалога); fallback — первая «Загрузить» или поле имени. */
  const [freeze, setFreeze] = useState(!!p.frozen);
  useEffect(() => setFreeze(!!p.frozen), [p.frozen, p.currentId]);
  const [focusTo, setFocusTo] = useState<string | null>(null);

  useEffect(() => {
    const restore = captureFocus(document, p.returnFocusTo?.current);
    // Портал монтируется после эффекта: фокус — в следующем кадре.
    const raf = requestAnimationFrame(() => {
      const el = root.current;
      const first = p.initialFocus === "saveAs" ? el?.querySelector<HTMLInputElement>(".chains-saveas input") : el?.querySelector<HTMLElement>(FOCUSABLE);
      first?.focus();
      if (first instanceof HTMLInputElement) first.select();
    });
    return () => {
      cancelAnimationFrame(raf);
      restore();
    };
  }, []);
  // Сразу после изменения DOM: кнопка, на которой был фокус, могла исчезнуть (подтверждение в строке).
  useLayoutEffect(() => {
    if (focusTo === null) return;
    const el = root.current;
    const target = el?.querySelector<HTMLElement>(focusTo) ?? el?.querySelector<HTMLElement>('[data-act="load"]') ?? el?.querySelector<HTMLElement>(".chains-saveas input");
    target?.focus();
    setFocusTo(null);
  }, [focusTo]);

  /** Отмена действия в строке: фокус — на кнопку, с которой оно началось. */
  const cancelRow = () => {
    const r = ui.row;
    if (r.kind !== "idle") setFocusTo(sel(r.id, r.kind === "rename" ? "rename" : r.kind === "confirmDelete" ? "delete" : "load"));
    dispatch({ type: "cancel" });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (escapeAction(ui) === "close") p.onClose();
      else cancelRow();
      return;
    }
    if (e.key !== "Tab" || !root.current) return;
    const items = [...root.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const next = trapTab(items.length, items.indexOf(document.activeElement as HTMLElement), e.shiftKey);
    if (next !== null) {
      e.preventDefault();
      items[next]?.focus();
    }
  };

  const commitRename = () => {
    if (ui.row.kind !== "rename") return;
    p.onRename(ui.row.id, ui.row.draft);
    setFocusTo(sel(ui.row.id, "rename"));
    dispatch({ type: "cancel" });
  };
  const onLoadClick = (id: string) => {
    if (needsLoadConfirm(p.currentId, p.modified)) {
      dispatch({ type: "askLoad", id });
      setFocusTo("[data-autofocus]");
    } else p.onLoad(id, { saveFirst: false });
  };
  const load = (id: string, saveFirst: boolean) => {
    dispatch({ type: "cancel" });
    setFocusTo(sel(id, "load"));
    p.onLoad(id, { saveFirst });
  };

  const dialog = (
    <div class="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && p.onClose()}>
      <div ref={root} class="modal chains-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={onKeyDown}>
        <div class="modal-head">
          <h2 id={titleId}>{t.chainsTitle}</h2>
          <button type="button" class="rail-btn modal-close" aria-label={t.chainsClose} title={t.chainsClose} onClick={p.onClose}>
            <span aria-hidden="true">×</span>
          </button>
        </div>
        {p.unreadable && <p class="chains-note warn" role="alert">{t.chainsUnreadable}</p>}
        <div class="chains-messages" role="status" aria-live="polite">
          {p.messages.map((m, i) => (
            <div key={i} class={`chains-msg ${m.tone}`}>
              <p>{m.text}</p>
              {m.items && m.items.length > 0 && <ul>{m.items.map((x, j) => <li key={j}>{x}</li>)}</ul>}
              {m.actions && m.actions.length > 0 && (
                <p class="chains-msg-actions">
                  {m.actions.map((a) => (
                    <button key={a.label} type="button" class="btn" onClick={a.onClick}>{a.label}</button>
                  ))}
                </p>
              )}
            </div>
          ))}
        </div>
        {p.rows.length === 0 ? (
          <p class="muted chains-empty">{t.chainsEmpty}</p>
        ) : (
          <ul class="chain-list" aria-label={t.chainsListLabel}>
            {p.rows.map((row) => (
              <ChainRow question={question} empty={p.empty} key={row.id} t={t} row={row} ui={ui} dispatch={dispatch} setFocusTo={setFocusTo} onLoadClick={onLoadClick} load={load}
                commitRename={commitRename} cancelRow={cancelRow} onExport={p.onExport} onDelete={(id) => { dispatch({ type: "cancel" }); setFocusTo('[data-act="load"]'); p.onDelete(id); }} />
            ))}
          </ul>
        )}
        {p.empty && <p class="muted">{t.emptySaveHint}</p>}
        <form class="chains-saveas" onSubmit={(e) => { e.preventDefault(); if (!p.empty) p.onSaveAs(ui.saveAs.trim() || p.defaultName, freeze && !!(p.frozen || p.canFreeze)); }}>
          <label class="field-label" for={`${titleId}-name`}>{t.chainSaveAs}</label>
          <span class="chains-saveas-row">
            <input disabled={p.empty} id={`${titleId}-name`} type="text" value={ui.saveAs} placeholder={p.defaultName} aria-label={t.chainSaveAsLabel}
              onInput={(e) => dispatch({ type: "saveAsDraft", value: (e.currentTarget as HTMLInputElement).value })} />
            <button type="submit" class="btn btn-confirm" disabled={p.empty}>{t.chainSaveAsButton}</button>
          </span>
          <SettingSwitch compact label={t.stockFreeze} checked={freeze} onChange={setFreeze}
            disabled={p.empty || (!p.frozen && !p.canFreeze)}
            hint={p.frozen ? t.stockCopy : p.canFreeze ? t.stockHint : t.stockUnavailable} />
        </form>
        <div class="chains-foot">
          <button type="button" class="btn" disabled={p.rows.length === 0} onClick={p.onExportAll}>{t.chainsExportAll}</button>
          <label class="btn chains-import" title={t.chainsImportHint}>
            {t.chainsImport}
            <input class="sr-only" type="file" accept=".json,application/json" multiple
              onChange={(e) => {
                const input = e.currentTarget as HTMLInputElement;
                const files = [...(input.files ?? [])];
                input.value = "";
                if (files.length > 0) p.onImport(files);
              }} />
          </label>
        </div>
      </div>
    </div>
  );
  return typeof document === "undefined" ? dialog : createPortal(dialog, document.body);
}

function ChainRow(p: {
  question: string;
  empty?: boolean;
  t: Dict;
  row: ChainRowView;
  ui: DialogUi;
  dispatch: (a: Parameters<typeof dialogReducer>[1]) => void;
  setFocusTo: (s: string) => void;
  onLoadClick: (id: string) => void;
  load: (id: string, saveFirst: boolean) => void;
  commitRename: () => void;
  cancelRow: () => void;
  onExport: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const { t, row, ui, question } = p;
  const rowMode = ui.row.kind !== "idle" && ui.row.id === row.id ? ui.row : null;
  const shown = row.name || t.chainUntitled;
  const btn = (act: string, label: string, onClick: () => void) => (
    <button type="button" class="btn btn-sm" data-row={row.id} data-act={act} aria-label={`${label}: ${shown}`} onClick={onClick}>{label}</button>
  );
  let actions;
  if (rowMode?.kind === "confirmDelete") {
    actions = (
      <span class="chain-confirm" role="group" aria-label={`${t.chainDeleteAsk} ${shown}`}>
        <span>{t.chainDeleteAsk}</span>
        <button type="button" class="btn btn-sm btn-danger" onClick={() => p.onDelete(row.id)}>{t.chainYes}</button>
        <button type="button" class="btn btn-sm" data-autofocus onClick={p.cancelRow}>{t.chainNo}</button>
      </span>
    );
  } else if (rowMode?.kind === "confirmLoad") {
    actions = (
      <span class="chain-confirm" role="group" aria-label={question}>
        <span class="chain-confirm-text">{question}</span>
        <button type="button" class="btn btn-sm btn-confirm" disabled={p.empty} onClick={() => p.load(row.id, true)}>{t.chainSaveContinue}</button>
        <button type="button" class="btn btn-sm" onClick={() => p.load(row.id, false)}>{t.chainReplace}</button>
        <button type="button" class="btn btn-sm" data-autofocus onClick={p.cancelRow}>{t.chainCancel}</button>
      </span>
    );
  } else {
    actions = (
      <>
        {btn("load", t.chainLoad, () => p.onLoadClick(row.id))}
        {btn("rename", t.chainRename, () => { p.dispatch({ type: "rename", id: row.id, name: row.name }); p.setFocusTo("[data-autofocus]"); })}
        {btn("export", t.chainExport, () => p.onExport(row.id))}
        {btn("delete", t.chainDelete, () => { p.dispatch({ type: "askDelete", id: row.id }); p.setFocusTo("[data-autofocus]"); })}
      </>
    );
  }
  return (
    <li class={row.current ? "chain-item is-current" : "chain-item"} aria-current={row.current ? "true" : undefined}>
      <div class="chain-info">
        {rowMode?.kind === "rename" ? (
          <span class="chain-rename">
            <input type="text" data-autofocus value={rowMode.draft} aria-label={fill(t.chainRenameLabel, { name: shown })}
              onInput={(e) => p.dispatch({ type: "renameDraft", draft: (e.currentTarget as HTMLInputElement).value })}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  p.commitRename();
                }
              }} />
            <button type="button" class="btn btn-sm btn-confirm" onClick={p.commitRename}>{t.chainRenameOk}</button>
            <button type="button" class="btn btn-sm" onClick={p.cancelRow}>{t.chainCancel}</button>
          </span>
        ) : (
          <span class={row.name ? "chain-name" : "chain-name muted"} title={shown}>{shown}</span>
        )}
        <span class="badge">{fill(t.chainSavedYear, { year: row.savedYear })}</span>
        {row.frozen && <span class="badge">{t.stockFixed}</span>}
        {row.current && <span class="badge">{t.chainsCurrentMark}</span>}
        {row.modified && (
          <Tip class="chain-mod" text={t.chainModifiedHint} label={t.chainModified + ". " + t.chainModifiedHint}>
            <span class="chain-dot" aria-hidden="true" />
            {t.chainModified}
          </Tip>
        )}
        <span class="chain-meta">
          <time class="muted" dateTime={row.updatedAt}>{fill(t.chainsUpdated, { date: row.date })}</time>
          <span class="chain-icons" role="img" aria-label={fill(t.chainsTargets, { list: row.targets.map((x) => x.name).join(", ") })}>
            {row.targets.map((x) => <span key={x.resource} title={x.name}><Icon icon={x.icon} alt="" size={20} /></span>)}
          </span>
        </span>
      </div>
      <div class="chain-actions">{actions}</div>
    </li>
  );
}
