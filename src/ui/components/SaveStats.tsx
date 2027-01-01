// Статистика сохранения (2.2b; раскладка — 2.2c, итерация 6). Настройки → «Статистика сохранения»: файл загружен — строка состояния
// (дата, период, «Другой файл», «Забыть»), переключатели, таблица ресурсов и отчёт по раскрытию; не загружен — зона загрузки.
// Переключатель «Уже есть» из статистики (S-62, вариант а) — здесь и над таблицей вкладки «Ресурсы».
import { HelpLink } from "./Help";
import { useRef, useState } from "preact/hooks";
import { fill, type Dict } from "../../i18n";
import type { StatsView } from "../stats/view";
import { InfoTip, Tip } from "./HoverCard";
import { Icon } from "./Icon";
import { compactTableText, NumText } from "./NumText";
import { SettingSwitch } from "./SettingSwitch";

export const STATS_ANCHOR = "settings-stats";

export interface SaveStatsProps {
  t: Dict;
  view: StatsView | null;
  yearChoice?: { current: number; saved: number; onChoose: (accept: boolean) => void } | undefined;
  loading: boolean;
  /** Ошибка последней загрузки (уже текст). */
  error?: string;
  autofill: boolean;
  onAutofill: (on: boolean) => void;
  onFile: (file: File) => void;
  onForget: () => void;
}

export function SaveStats({ t, view, yearChoice, loading, error, autofill, onAutofill, onFile, onForget }: SaveStatsProps) {
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const input = (
    <input
      ref={picker}
      type="file"
      accept=".ini"
      class="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      onChange={(e) => {
        const el = e.currentTarget as HTMLInputElement;
        const f = el.files?.[0];
        if (f) onFile(f);
        el.value = "";
      }}
    />
  );
  return (
    <section class="box settings-section" id={STATS_ANCHOR} aria-labelledby={`${STATS_ANCHOR}-h`} tabIndex={-1}>
      <h2 id={`${STATS_ANCHOR}-h`} class="field-inline">
        {t.statsTitle}
        <InfoTip text={t.statsIntro} label={t.statsTitle} />
      </h2>
      <p class="hint">{t.statsIntroShort}</p>
      {view ? (
        <div class="stats-head">
          <div>
            <strong>{view.title}</strong>
            <div class="hint">{view.period}</div>
          </div>
          <span class="stats-actions">
            <button type="button" class="btn btn-sm" disabled={loading} onClick={() => picker.current?.click()}>{t.statsOther}</button>
            <button type="button" class="btn btn-sm" disabled={loading} onClick={onForget}>{t.statsForget}</button>
          </span>
          {input}
        </div>
      ) : (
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
            const f = e.dataTransfer?.files[0];
            if (f) onFile(f);
          }}
        >
          <p class="field-inline">
            {t.statsDrop}
            <InfoTip text={t.statsHint} label={t.statsDrop} />
          </p>
          <button type="button" class="btn" disabled={loading} onClick={() => picker.current?.click()}>{t.statsPick}</button>
          {input}
        </div>
      )}
      <p class="sr-only" role="status">{loading ? t.statsLoading : ""}</p>
      {loading && <p class="hint" aria-hidden="true">{t.statsLoading}</p>}
      {error && <p class="mods-warn" role="alert">{error}</p>}
      {yearChoice && (
        <div class="stats-head stats-year" role="group" aria-label={t.statsYearTitle}>
          <div role="status">
            <strong>{t.statsYearTitle}</strong>
            <div>{fill(t.statsYearHint, { current: yearChoice.current, saved: yearChoice.saved })}</div>
          </div>
          <span class="stats-actions">
            <button type="button" class="btn btn-sm" onClick={() => yearChoice.onChoose(true)}>{fill(t.statsYearUse, { year: yearChoice.saved })}</button>
            <button type="button" class="btn btn-sm" onClick={() => yearChoice.onChoose(false)}>{fill(t.statsYearKeep, { year: yearChoice.current })}</button>
          </span>
        </div>
      )}
      {view?.shortWarning && <p class="mods-warn">{view.shortWarning}</p>}

      <SettingSwitch label={t.statsAutofill} hint={t.statsAutofillHint} checked={autofill} disabled={!view} onChange={onAutofill} />
      <HelpLink t={t} topic="stats" />
      {!view && <small class="hint">{t.statsNeedFile}</small>}

      {view && (
        <details class="stats-details">
          <summary>{fill(t.statsTableShow, { n: view.rows.length })}</summary>
          <div class="stats-scroll">
            <table class="dt stats-table">
              <caption class="sr-only">{t.statsTableCaption}</caption>
              <thead>
                <tr>
                  <th scope="col">{t.statsColResource}</th>
                  <th scope="col" class="th-num">{t.statsColProduced}</th>
                  <th scope="col" class="th-num">{t.statsColSpend}</th>
                  <th scope="col" class="th-num">{t.statsColImport}</th>
                  <th scope="col" class="th-num">{t.statsColExport}</th>
                  <th scope="col" class="th-num">{t.statsColFree}</th>
                </tr>
              </thead>
              <tbody>
                {view.rows.map((r) => (
                  <tr key={r.resource} class={r.fillable ? "stats-fillable" : undefined}>
                    <th scope="row">
                      <span class="named">
                        <Icon icon={r.icon} alt="" size={20} />
                        <span>
                          {r.name} <span class="unit">{r.unit}</span>
                          {r.note && <small class="hint stats-note">{r.note}</small>}
                        </span>
                      </span>
                    </th>
                    <td class="num"><NumText text={r.produced} /></td>
                    <td class="num">{r.spendTitle ? <Tip text={compactTableText(r.spend) === r.spend ? r.spendTitle : [r.spend, r.spendTitle]} label={`${r.spend}. ${r.spendTitle}`}><NumText hasTip text={r.spend} /></Tip> : <NumText text={r.spend} />}</td>
                    <td class="num"><NumText text={r.import} /></td>
                    <td class="num"><NumText text={r.export} /></td>
                    <td class="num"><NumText text={r.free} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p class="hint">{t.statsTableHint}</p>
        </details>
      )}
      {view && view.report.length > 0 && (
        <details class="mods-report-part">
          <summary>{t.statsReportTitle}</summary>
          <ul>
            {view.report.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
