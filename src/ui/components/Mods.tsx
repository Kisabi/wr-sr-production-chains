// Настройки → «Моды»: список модов сверху, «Добавить моды» раскрывает зону загрузки (перетаскивание или выбор папки), отчёт загрузки.
// Переключатели «… в автовыборе» — в разделе «Производители» (2.2c, итерация 6).
import { useId, useLayoutEffect, useRef, useState } from "preact/hooks";
import { SettingSwitch } from "./SettingSwitch";
import { fill, type Dict } from "../../i18n";
import { markDirectoryPicker, takePickedFiles, type AnyEntry } from "../mods/files";
import type { ModView, ReportView } from "../mods/view";
import { InfoTip } from "./HoverCard";
import { Icon } from "./Icon";

export const MODS_ANCHOR = "settings-mods";

export interface ModsProps {
  t: Dict;
  mods: ModView[];
  /** IndexedDB недоступна: моды до перезагрузки. */
  notPersistent: boolean;
  loading: boolean;
  report?: ReportView;
  onEntries: (entries: AnyEntry[]) => void;
  onFiles: (files: File[]) => void;
  onToggle: (itemId: string, enabled: boolean) => void;
  onRemove: (itemId: string) => void;
}

function Collapsed({ title, items }: { title?: string; items: string[] }) {
  if (!title || items.length === 0) return null;
  return (
    <details class="mods-report-part">
      <summary>{title}</summary>
      <ul>
        {items.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </details>
  );
}

/** initialConfirm открывает подтверждение удаления в тестах разметки. */
export function ModItem({ t, m, onToggle, onRemove, initialConfirm = false }: { t: Dict; m: ModView; onToggle: ModsProps["onToggle"]; onRemove: ModsProps["onRemove"]; initialConfirm?: boolean }) {
  const [confirm, setConfirm] = useState(initialConfirm);
  const remove = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  useLayoutEffect(() => {
    if (confirm) cancel.current?.focus();
    else if (wasConfirming.current) remove.current?.focus();
    wasConfirming.current = confirm;
  }, [confirm]);
  return (
    <li class={m.enabled ? "mod" : "mod mod-off"}>
      <div class="mod-head">
        <Icon icon={m.icon} alt="" size={40} />
        <span class="mod-name">
          <strong>{m.name}</strong>
          <span class="muted num">{m.itemId}</span>
        </span>
        <SettingSwitch label={t.modsEnabled} ariaLabel={`${t.modsEnabled}: ${m.name}`} checked={m.enabled} onChange={(on) => onToggle(m.itemId, on)} />
        {confirm ? (
          <span class="mod-confirm" role="group" aria-label={`${t.modsRemoveConfirm} ${m.name}`}
            onKeyDown={(e) => {
              if (e.key !== "Escape") return;
              e.preventDefault();
              e.stopPropagation();
              setConfirm(false);
            }}>
            <span>{t.modsRemoveConfirm}</span>
            <button type="button" class="btn btn-danger" onClick={(e) => {
              // После удаления строка исчезнет, в том числе у последнего мода.
              e.currentTarget.closest("section")?.focus({ preventScroll: true });
              onRemove(m.itemId);
            }}>{t.modsYes}</button>
            <button ref={cancel} type="button" class="btn" onClick={() => setConfirm(false)}>{t.modsNo}</button>
          </span>
        ) : (
          <button ref={remove} type="button" class="btn" aria-label={`${t.modsRemove} ${m.name}`} onClick={() => setConfirm(true)}>{t.modsRemove}</button>
        )}
      </div>
      {m.buildings.length > 0 && (
        <details class="mod-buildings">
          <summary aria-label={fill(t.modsShowBuildings, { name: m.name })}>{m.count}</summary>
          <ul>
            {m.buildings.map((b) => (
              <li key={b.id} class="named" title={b.id}>
                <Icon icon={b.icon} alt="" size={24} />
                <span>{b.name}</span>
                <span class="badge badge-muted">{b.type}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {m.buildings.length === 0 && m.vehicleModels > 0 && <p class="mod-buildings-count">{m.count}</p>}
    </li>
  );
}

export function Mods({ t, mods, notPersistent, loading, report, onEntries, onFiles, onToggle, onRemove }: ModsProps) {
  const id = useId();
  const [over, setOver] = useState(false);
  // Без модов сворачивать зону не во что: она открыта сразу.
  const [adding, setAdding] = useState(false);
  const open = adding || mods.length === 0;
  const picker = useRef<HTMLInputElement>(null);
  return (
    <section class="box settings-section" id={MODS_ANCHOR} aria-labelledby={`${MODS_ANCHOR}-h`} tabIndex={-1}>
      <h2 id={`${MODS_ANCHOR}-h`}>{t.modsTitle}</h2>
      <p class="hint">{t.modsIntro}</p>
      {notPersistent && <p class="mods-warn" role="status">{t.modsNotPersistent}</p>}

      {mods.length === 0 ? (
        <p class="hint">{t.modsEmpty}</p>
      ) : (
        <ul class="mods" aria-label={t.modsListLabel}>
          {mods.map((m) => (
            <ModItem key={m.itemId} t={t} m={m} onToggle={onToggle} onRemove={onRemove} />
          ))}
        </ul>
      )}

      {mods.length > 0 && (
        <div class="field-inline mods-add">
          <button type="button" class="btn" aria-expanded={open} aria-controls={`${id}-drop`} onClick={() => setAdding(!adding)}>+ {t.modsAdd}</button>
          <InfoTip text={[t.modsHint, t.modsPickHint]} label={t.modsAdd} />
        </div>
      )}
      {open && (
        <div
          id={`${id}-drop`}
          class={over ? "mods-drop over" : "mods-drop"}
          onDragOver={(e) => {
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            // webkitGetAsEntry — только синхронно внутри события.
            const items = e.dataTransfer ? [...e.dataTransfer.items] : [];
            const entries = items.map((i) => i.webkitGetAsEntry() as unknown as AnyEntry | null).filter((x): x is AnyEntry => x !== null);
            if (entries.length > 0) onEntries(entries);
          }}
        >
          <p class="field-inline">
            {t.modsDrop}
            {mods.length === 0 && <InfoTip text={[t.modsHint, t.modsPickHint]} label={t.modsDrop} />}
          </p>
          <button type="button" class="btn" disabled={loading} onClick={() => picker.current?.click()}>{t.modsPick}</button>
          <input
            type="file"
            class="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            multiple
            ref={(el) => {
              picker.current = el;
              markDirectoryPicker(el);
            }}
            onChange={(e) => {
              const files = takePickedFiles(e.currentTarget as HTMLInputElement);
              if (files.length > 0) onFiles(files);
            }}
          />
        </div>
      )}
      <p class="sr-only" role="status">{loading ? t.modsLoading : ""}</p>
      {loading && <p class="hint" aria-hidden="true">{t.modsLoading}</p>}

      {report && (
        <div class="mods-report" aria-labelledby={`${id}-r`}>
          <h3 id={`${id}-r`}>{t.modsReportTitle}</h3>
          <p>{report.summary}</p>
          {report.replaced && <p class="hint">{report.replaced}</p>}
          <Collapsed title={report.skippedTitle} items={report.skipped} />
          <Collapsed title={report.brokenTitle} items={report.broken} />
          <Collapsed title={report.tokensTitle} items={report.tokens} />
          <Collapsed title={report.resourcesTitle} items={report.resources} />
        </div>
      )}
    </section>
  );
}
