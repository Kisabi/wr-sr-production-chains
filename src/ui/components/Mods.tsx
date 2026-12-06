// Настройки → «Моды»: загрузка папки (перетаскивание или выбор), переключатель автовыбора, список модов, отчёт загрузки.
import { useId, useRef, useState } from "preact/hooks";
import { fill, type Dict } from "../../i18n";
import { markDirectoryPicker, takePickedFiles, type AnyEntry } from "../mods/files";
import type { ModView, ReportView } from "../mods/view";
import { Icon } from "./Icon";

export const MODS_ANCHOR = "settings-mods";

export interface ModsProps {
  t: Dict;
  mods: ModView[];
  /** IndexedDB недоступна: моды до перезагрузки. */
  notPersistent: boolean;
  loading: boolean;
  report?: ReportView;
  modsInAuto: boolean;
  onModsInAuto: (on: boolean) => void;
  /** «Гужевые здания в автовыборе» — рядом с «Здания модов в автовыборе». */
  horseInAuto: boolean;
  onHorseInAuto: (on: boolean) => void;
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

/** Один мод; initialConfirm — открыть сразу с «Удалить? Да / Нет» (тесты разметки без DOM). */
export function ModItem({ t, m, onToggle, onRemove, initialConfirm = false }: { t: Dict; m: ModView; onToggle: ModsProps["onToggle"]; onRemove: ModsProps["onRemove"]; initialConfirm?: boolean }) {
  const [confirm, setConfirm] = useState(initialConfirm);
  return (
    <li class={m.enabled ? "mod" : "mod mod-off"}>
      <div class="mod-head">
        <Icon icon={m.icon} alt="" size={40} />
        <span class="mod-name">
          <strong>{m.name}</strong>
          <span class="muted num">{m.itemId}</span>
        </span>
        <label class="switch">
          <input type="checkbox" role="switch" checked={m.enabled} onChange={(e) => onToggle(m.itemId, (e.currentTarget as HTMLInputElement).checked)} />
          <span class="switch-track" aria-hidden="true" />
          <span>{t.modsEnabled}</span>
        </label>
        {confirm ? (
          <span class="mod-confirm" role="group" aria-label={`${t.modsRemoveConfirm} ${m.name}`}>
            <span>{t.modsRemoveConfirm}</span>
            <button type="button" class="btn btn-danger" onClick={() => onRemove(m.itemId)}>{t.modsYes}</button>
            <button type="button" class="btn" onClick={() => setConfirm(false)}>{t.modsNo}</button>
          </span>
        ) : (
          <button type="button" class="btn" onClick={() => setConfirm(true)}>{t.modsRemove}</button>
        )}
      </div>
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
    </li>
  );
}

export function Mods({ t, mods, notPersistent, loading, report, modsInAuto, onModsInAuto, horseInAuto, onHorseInAuto, onEntries, onFiles, onToggle, onRemove }: ModsProps) {
  const id = useId();
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  return (
    <section class="box" id={MODS_ANCHOR} aria-labelledby={`${MODS_ANCHOR}-h`}>
      <h2 id={`${MODS_ANCHOR}-h`}>{t.modsTitle}</h2>
      <p class="muted">{t.modsIntro}</p>
      {notPersistent && <p class="mods-warn" role="status">{t.modsNotPersistent}</p>}
      <div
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
        <p>{t.modsDrop}</p>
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
        <small class="muted">{t.modsHint}</small>
        <small class="muted">{t.modsPickHint}</small>
      </div>
      <p class="sr-only" role="status">{loading ? t.modsLoading : ""}</p>
      {loading && <p class="muted" aria-hidden="true">{t.modsLoading}</p>}

      {report && (
        <div class="mods-report" aria-labelledby={`${id}-r`}>
          <h3 id={`${id}-r`}>{t.modsReportTitle}</h3>
          <p>{report.summary}</p>
          {report.replaced && <p class="muted">{report.replaced}</p>}
          <Collapsed title={report.skippedTitle} items={report.skipped} />
          <Collapsed title={report.brokenTitle} items={report.broken} />
          <Collapsed title={report.tokensTitle} items={report.tokens} />
          <Collapsed title={report.resourcesTitle} items={report.resources} />
        </div>
      )}

      <div class="field">
        <label class="switch">
          <input type="checkbox" role="switch" checked={modsInAuto} aria-describedby={`${id}-auto`} onChange={(e) => onModsInAuto((e.currentTarget as HTMLInputElement).checked)} />
          <span class="switch-track" aria-hidden="true" />
          <span>{t.modsInAuto}</span>
        </label>
        <small id={`${id}-auto`} class="muted">{t.modsInAutoHint}</small>
      </div>
      <div class="field">
        <label class="switch">
          <input type="checkbox" role="switch" checked={horseInAuto} aria-describedby={`${id}-horse`} onChange={(e) => onHorseInAuto((e.currentTarget as HTMLInputElement).checked)} />
          <span class="switch-track" aria-hidden="true" />
          <span>{t.horseInAuto}</span>
        </label>
        <small id={`${id}-horse`} class="muted">{t.horseInAutoHint}</small>
      </div>

      {mods.length === 0 ? (
        <p class="muted">{t.modsEmpty}</p>
      ) : (
        <ul class="mods" aria-label={t.modsListLabel}>
          {mods.map((m) => (
            <ModItem key={m.itemId} t={t} m={m} onToggle={onToggle} onRemove={onRemove} />
          ))}
        </ul>
      )}
    </section>
  );
}
