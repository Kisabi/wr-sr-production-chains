import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { GameData } from "../core";
import { dicts, fill, type Lang } from "../i18n";
import { createChainWriter, type LibraryEdit } from "./chainWrites";
import type { ChainsDialogProps, DialogMessage } from "./components/Chains";
import type { StoredMod } from "./mods/store";
import { neededModsNotice } from "./mods/view";
import { pickName } from "./names";
import { factoryModelsOf } from "./targets";
import { findModel, reasonText } from "./vehicleRows";
import type { VehiclesFile } from "./vehiclesData";
import { chainRows, chainSlot } from "./chainsView";
import { downloadText } from "./download";
import {
  bundleFileName,
  chainFileName,
  defaultChainName,
  exportBundleText,
  exportChainText,
  emptyChainState,
  importChains,
  isChainModified,
  newChainId,
  overwriteChain,
  parseErrorText,
  parseImportText,
  readSavedChains,
  removeChain,
  renameChain,
  resolveSnapshot,
  resolveSnapshotVehicles,
  saveAsNew,
  groupedWarningItems,
  warningText,
  type ChainSnapshot,
  type ChainSnapshotState,
  type ChainWarning,
} from "./savedChains";

type DialogAction = "list" | "saveAs" | "saveAndNew";

interface LibraryOptions {
  data: GameData | null;
  lang: Lang;
  mods: StoredMod[];
  onToggleMod: (itemId: string, enabled: boolean) => void;
  vehicleCatalog: VehiclesFile | null;
  ensureVehicles: () => Promise<VehiclesFile | null>;
  initialId?: string;
  chainState: ChainSnapshotState;
  pruneRecipe?: (recipe: Record<string, string>) => Record<string, string>;
  applySnapshot: (state: ChainSnapshotState) => void;
}

export function useChainLibrary({
  data, lang, mods, onToggleMod, vehicleCatalog, ensureVehicles, initialId, chainState, pruneRecipe, applySnapshot,
}: LibraryOptions) {
  const t = dicts[lang];
  // Сохранённые цепочки (v2, этап 2): список (wrsr-chains:saved.v1) пишется только по действию пользователя.
  const [savedChains, setSavedChains] = useState(() => readSavedChains());
  const [writeLibrary] = useState(() => createChainWriter(savedChains.chains));
  const [libraryConflict, setLibraryConflict] = useState(false);
  const [currentChainId, setCurrentChainId] = useState<string | undefined>(initialId);
  const [chainsDialog, setChainsDialog] = useState<{ action: DialogAction; opener: { current: HTMLElement | null } } | null>(null);
  const [chainMessages, setChainMessages] = useState<DialogMessage[]>([]);
  const [chainStatus, setChainStatus] = useState("");
  const [chainError, setChainError] = useState(false);
  const [pendingSaveId, setPendingSaveId] = useState<string>();
  const chainsBtnRef = useRef<HTMLButtonElement>(null);
  const chainSaveRef = useRef<HTMLButtonElement>(null);
  const railChainsRef = useRef<HTMLButtonElement>(null);
  // Каталог нужен и списку «Цепочки», если в сохранённых цепочках есть техника (названия и иконки моделей).
  const listNeedsVehicles = chainsDialog !== null && savedChains.chains.some((c) => c.state.vehicleTargets.length > 0);
  const currentChain = currentChainId !== undefined ? savedChains.chains.find((c) => c.id === currentChainId) : undefined;
  // Без текущей цепочки состояние сравнивается с пустым («Новая цепочка»): точка «изменено» горит, только если есть что терять.
  const chainModified = (pendingSaveId !== undefined && pendingSaveId === currentChain?.id)
    || isChainModified(chainState, currentChain ? currentChain.state : emptyChainState(), pruneRecipe);
  const chainSlotNow = chainSlot(currentChain, chainModified);
  /** Название модели на языке интерфейса; каталог не загружен или модели нет — id. */
  const vehNameIn = (catalog: VehiclesFile | null) => (id: string) => pickName(findModel(catalog, id), id, lang);
  const chainDefaultName = defaultChainName(data, chainState.targets, lang, chainState.vehicleTargets.flatMap((v) => factoryModelsOf(v).map((m) => vehNameIn(vehicleCatalog)(m.model))));
  // «Сохранено: …» для скринридера — до следующей правки.
  useEffect(() => {
    if (chainModified) setChainStatus("");
  }, [chainModified]);
  const saveCtx = () => ({ now: new Date(), newId: newChainId, ...(data?.gameBuild ? { dataBuild: data.gameBuild } : {}) });

  /** Запись списка по действию пользователя; ошибка — сообщение, список в памяти остаётся. */
  const persistChains = async (edit: LibraryEdit, savingId?: string) => {
    const { chains, ok, conflict } = await writeLibrary(edit, t.chainUntitled);
    setSavedChains({ chains, unreadable: false });
    setLibraryConflict(conflict);
    setChainError(!ok);
    if (ok || savingId) setPendingSaveId(ok ? undefined : savingId);
    return ok ? chains : null;
  };
  /** Строки предупреждений с заголовками: «отброшено» и (отдельно) «остаётся, но не считается» (vehicleNotComputed). */
  const warnItems = (ws: ChainWarning[], catalog: VehiclesFile | null = vehicleCatalog) =>
    groupedWarningItems(ws, t, (w) => warningText(w, data, lang, { name: vehNameIn(catalog), reason: (codes) => reasonText(t, codes) }));
  const writeFailedMsg = (): DialogMessage => ({ tone: "error", text: t.chainsWriteFailed });
  /** Цепочке нужны моды, которых нет или они выключены: «нужны моды: …» и «Включить» у сохранённых. */
  const neededMods = (st: ChainSnapshotState): DialogMessage | undefined => {
    const n = neededModsNotice(st, mods, lang);
    if (!n) return undefined;
    return {
      tone: "warn",
      text: n.text,
      actions: n.enable.map(({ itemId, label }) => ({
        label,
        onClick: () => {
          void onToggleMod(itemId, true);
          // Мод включён — его кнопка больше не нужна.
          setChainMessages((ms) => ms.map((x) => (x.actions ? { ...x, actions: x.actions.filter((a) => a.label !== label) } : x)));
        },
      })),
    };
  };

  const applyChainState = (state: ChainSnapshotState, id?: string) => {
    applySnapshot(state);
    setCurrentChainId(id);
  };
  const openChains = (opener: { current: HTMLElement | null }, action: DialogAction = "list") => {
    setChainMessages([]);
    setChainsDialog({ opener, action });
  };
  /** «Новая цепочка»: состояние как при первом запуске; настройки, моды и сохранённые цепочки не трогаются. */
  const resetChain = () => {
    applyChainState(emptyChainState());
    setChainStatus("");
  };
  const onSaveAsChain = async (name: string) => {
    const id = newChainId();
    const ok = await persistChains(list => saveAsNew(list, chainState, name, { ...saveCtx(), newId: () => id }, t.chainUntitled).chains, id);
    if (ok && chainsDialog?.action === "saveAndNew") {
      // «Сохранить и продолжить» у «Новой цепочки» без текущей: после сохранения — пустой лист.
      resetChain();
      setChainsDialog(null);
    } else {
      setCurrentChainId(id);
      setChainMessages([ok ? { tone: "ok", text: fill(t.chainSaved, { name: ok.find(c => c.id === id)?.name || t.chainUntitled }) } : writeFailedMsg()]);
    }
  };
  /** Перезапись текущей цепочки без вопроса: снимок меняется только явным действием («Обновить», «Сохранить и продолжить»). Возвращает, записано ли. */
  const overwriteCurrent = async () => {
    if (!currentChain) return false;
    const ok = await persistChains(list => overwriteChain(list, currentChain.id, chainState, saveCtx()), currentChain.id);
    setChainStatus(ok ? fill(t.chainSaved, { name: currentChain.name || t.chainUntitled }) : "");
    return !!ok;
  };
  /** «Обновить»; текущей цепочки нет («Сохранить») — открыть «Сохранить как…». */
  const onBarUpdate = () => {
    if (currentChain) overwriteCurrent();
    else openChains(chainSaveRef, "saveAs");
  };
  /** «Сохранить и продолжить» у «Новой цепочки»: перезапись текущей и сброс; текущей нет — «Сохранить как…», сброс после сохранения. */
  const onSaveAndNew = async () => {
    if (!currentChain) {
      openChains(chainSaveRef, "saveAndNew");
    } else if (await overwriteCurrent()) {
      setChainStatus("");
      resetChain();
    }
  };
  const onLoadChain = async (id: string, { saveFirst }: { saveFirst: boolean }) => {
    if (!data) return;
    let chains = savedChains.chains;
    const msgs: DialogMessage[] = [];
    if (saveFirst) {
      // «Сохранить и продолжить» — перезаписывает текущую (подтверждение бывает только при текущей цепочке).
      const saved = await persistChains(list => currentChain
        ? overwriteChain(list, currentChain.id, chainState, saveCtx())
        : saveAsNew(list, chainState, chainDefaultName, saveCtx(), t.chainUntitled).chains, currentChain?.id);
      if (!saved) {
        setChainMessages([writeFailedMsg()]);
        return;
      }
      chains = saved;
    }
    const snap = chains.find((c) => c.id === id);
    if (!snap) return;
    const resolved = resolveSnapshot(data, snap);
    // Каталог техники уже есть — цели-техника сверяются сразу (предупреждения — в этом же сообщении).
    const veh = vehicleCatalog ? resolveSnapshotVehicles(vehicleCatalog, resolved.snapshot) : { snapshot: resolved.snapshot, warnings: [] };
    const snapshot = veh.snapshot;
    const warnings = [...resolved.warnings, ...veh.warnings];
    applyChainState(snapshot.state, snapshot.id);
    msgs.push({ tone: warnings.length > 0 ? "warn" : "ok", text: fill(t.chainsLoaded, { name: snapshot.name || t.chainUntitled }), ...(warnings.length > 0 ? { items: warnItems(warnings) } : {}) });
    const need = neededMods(snapshot.state);
    if (need) msgs.push(need);
    setChainMessages(msgs);
  };
  const onRenameChain = async (id: string, name: string) => {
    if (!await persistChains(list => renameChain(list, id, name))) setChainMessages([writeFailedMsg()]);
  };
  const onDeleteChain = async (id: string) => {
    if (!await persistChains(list => removeChain(list, id))) setChainMessages([writeFailedMsg()]);
    if (id === currentChainId) setCurrentChainId(undefined);
  };
  const onExportChain = (id: string) => {
    const c = savedChains.chains.find((x) => x.id === id);
    if (c) downloadText(chainFileName(c.name || t.chainUntitled), exportChainText(c));
  };
  const onExportAll = () => downloadText(bundleFileName(new Date()), exportBundleText(savedChains.chains));
  const onImportChains = async (files: File[]) => {
    if (!data) return;
    const msgs: DialogMessage[] = [];
    const batches: ChainSnapshot[][] = [];
    for (const f of files) {
      let text: string;
      try {
        text = await f.text();
      } catch {
        msgs.push({ tone: "error", text: fill(t.chainsFileError, { file: f.name, reason: t.chainsErrNotJson }) });
        continue;
      }
      const r = parseImportText(text, data, { newId: newChainId, now: new Date() });
      if (!r.ok) {
        msgs.push({ tone: "error", text: fill(t.chainsFileError, { file: f.name, reason: parseErrorText(r.error, lang) }) });
        continue;
      }
      // Цели-техника сверяются с каталогом (он грузится, если ещё не загружен); не загрузился — записи «в ожидании»,
      // сверка — при загрузке цепочки.
      let incoming = r.value;
      const warnings = [...r.warnings];
      const catalog = incoming.some((c) => c.state.vehicleTargets.length > 0) ? await ensureVehicles() : null;
      if (catalog) {
        incoming = incoming.map((c) => {
          const v = resolveSnapshotVehicles(catalog, c);
          warnings.push(...v.warnings);
          return v.snapshot;
        });
      }
      if (incoming.length) batches.push(incoming);
      if (warnings.length > 0) msgs.push({ tone: "warn", text: `${f.name}:`, items: warnItems(warnings, catalog ?? vehicleCatalog) });
    }
    const added = batches.reduce((n, batch) => n + batch.length, 0);
    if (added > 0) {
      msgs.unshift({ tone: "ok", text: fill(t.chainsImported, { n: added }) });
      const saved = await persistChains(list => batches.reduce(
        (all, batch) => importChains(all, batch, newChainId, t.chainUntitled).chains, list,
      ));
      if (!saved) msgs.unshift(writeFailedMsg());
    }
    setChainMessages(msgs);
  };
  const chainListRows = useMemo(
    () => chainRows(data, savedChains.chains, currentChain?.id, chainModified, lang, (id) => {
      const m = findModel(vehicleCatalog, id);
      return { name: pickName(m, id, lang), ...(m?.icon ? { icon: m.icon } : {}) };
    }),
    [data, savedChains, currentChain, chainModified, lang, vehicleCatalog],
  );

  const dialog: ChainsDialogProps | null = chainsDialog && {
    t, rows: chainListRows, currentId: currentChain?.id, modified: chainModified,
    unreadable: savedChains.unreadable,
    messages: libraryConflict ? [{ tone: "warn", text: t.chainsConflict }, ...chainMessages] : chainMessages,
    defaultName: chainDefaultName, initialFocus: chainsDialog.action === "list" ? undefined : "saveAs", returnFocusTo: chainsDialog.opener,
    onClose: () => setChainsDialog(null),
    onLoad: onLoadChain, onRename: onRenameChain, onDelete: onDeleteChain,
    onExport: onExportChain, onExportAll, onSaveAs: onSaveAsChain, onImport: onImportChains,
  };
  return {
    currentChainId, listNeedsVehicles, dialog,
    rail: { slot: chainSlotNow, onOpen: () => openChains(railChainsRef), openRef: railChainsRef },
    bar: {
      slot: chainSlotNow, status: chainStatus, error: chainError ? t.chainsWriteFailed : libraryConflict ? t.chainsConflict : "",
      onSaveAs: () => openChains(chainSaveRef, "saveAs"), onUpdate: onBarUpdate, onNew: resetChain, onSaveAndNew,
      onOpen: () => openChains(chainsBtnRef), openRef: chainsBtnRef, saveRef: chainSaveRef,
    },
  };
}
