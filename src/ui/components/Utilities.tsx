// Вкладка «Коммуникации» (этап 2.4.0, шаг 6б; en — Utilities): переключатель разделов «Электричество | Вода и стоки | Мусор».
// «Электричество» и «Вода и стоки» — выбор станции / очистной (тот же BuildingPick, что у печи и свалки), число зданий, нужды;
// «Мусор» — прежняя вкладка «Утилизация» (схема пути, выбор печи и свалки, нужды переработки). Только показ и выбор типа.
import type { ComponentChildren } from "preact";
import { useId } from "preact/hooks";
import type { GameData } from "../../core";
import type { Dict, Lang } from "../../i18n";
import type { Dlc } from "../names";
import type { UtilitiesSection } from "../storage";
import type { WasteView } from "../viewModel";
import type { UtilityOptions } from "../utilityOptions";
import type { WasteOptionView } from "../wastePathView";
import type { UtilitiesView, UtilityNeedsView } from "../utilityView";
import type { WasteOptions } from "../wasteOptions";
import type { WastePathView } from "../wastePathView";
import type { WasteSchemeModel } from "../wasteScheme";
import { SourceBadges } from "./Badges";
import { BoltIcon, DropIcon, Icon, WorkerIcon } from "./Icon";
import { CountCell, Head } from "./TableHead";
import { TableWrap } from "./TableWrap";
import { BuildingPick, DisposalTab, WasteBuildingCardView } from "./WastePath";
import { HoverCard, useHoverCard } from "./HoverCard";
import { WasteCompositionView } from "./Results";

export interface UtilitiesTabProps {
  t: Dict;
  lang: Lang;
  data: GameData;
  section: UtilitiesSection;
  onSection: (s: UtilitiesSection) => void;
  view?: UtilitiesView;
  utilityOptions: UtilityOptions;
  onUtilityOptions: (o: UtilityOptions) => void;
  path?: WastePathView;
  scheme?: WasteSchemeModel;
  wasteOptions?: WasteOptions;
  onWasteOptions?: (o: WasteOptions) => void;
  onByBuildings?: () => void;
  icons?: { power?: string; workers?: string; drinking?: string; sewage?: string };
  /** Таблица скважин цепочки (BuildingsTable only="wells", с выбором типа); нет — «скважин нет». */
  wells?: ComponentChildren;
  /** Мусор цепочки (плитки раздела «Мусор»); нет модели — плиток нет. */
  waste?: WasteView;
  /** Таблица водоочистных станций цепочки (BuildingsTable only="treatment", с выбором станции). */
  treatment?: ComponentChildren;
  initialSize?: { width: number; height: number; narrow?: boolean };
}

/** Переключатель разделов в стиле сайта (как «Кратко / Подробно»). */
export function SectionSwitch({ t, section, onSection }: { t: Dict; section: UtilitiesSection; onSection: (s: UtilitiesSection) => void }) {
  const items: [UtilitiesSection, string][] = [["power", t.utilSectionPower], ["water", t.utilSectionWater], ["waste", t.utilSectionWaste]];
  return (
    <div class="seg utilities-switch" role="radiogroup" aria-label={t.utilSectionsLabel}>
      {items.map(([id, label]) => (
        <button key={id} type="button" role="radio" aria-checked={section === id} class={section === id ? "seg-opt on" : "seg-opt"} onClick={() => onSection(id)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function NeedsName({ t, n }: { t: Dict; n: { name: string; icon?: string; dlc?: Dlc; card?: UtilityNeedsView["card"] } }) {
  const { trigger, card } = useHoverCard(() => (n.card ? <WasteBuildingCardView t={t} c={n.card} /> : null), false);
  return (
    <span class="name-cell">
      <span class="sel-wrap" ref={trigger.ref as preact.Ref<HTMLSpanElement>} onPointerEnter={trigger.onPointerEnter} onPointerLeave={trigger.onPointerLeave}>
        <span class="nc-icon"><Icon icon={n.icon} alt="" size={32} /></span>
        <span class="nc-labels">
          <span class="nc-name">{n.name}</span>
          <SourceBadges t={t} dlc={n.dlc} compact />
        </span>
        {card}
      </span>
    </span>
  );
}

/** Таблица нужд в стиле «Здания»: здание ×N, работники, электричество. Входы (топливо, химикаты) — списком под ней. */
interface PickProps {
  label: string;
  opts: WasteOptionView[];
  value: string;
  onPick: (id: string) => void;
}

/** Таблица здания раздела: выбор типа — в ячейке названия (как выбор производителя в «Зданиях»); нет расчёта (число 0) — строка с прочерками. */
function NeedsTable({ t, n, icons, title, note, pick }: { t: Dict; n: UtilityNeedsView | null; icons?: { power?: string; workers?: string }; title: string; note: string; pick: PickProps }) {
  return (
    <section class="waste-needs" aria-label={title}>
      <h3>{title} <span class="muted waste-needs-note">· {note}</span></h3>
      <TableWrap>
        <table class="dt buildings brief waste-needs-table">
          <caption class="sr-only">{title}</caption>
          <colgroup>
            <col class="col-name" />
            <col class="col-count" />
            <col class="col-num col-workers" />
            <col class="col-num col-mw" />
            <col class="col-num col-mwh" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" class="th-name">{t.colBuilding}</th>
              <Head label={t.colCountShort} hint={t.colCountHint} />
              <Head hint={t.colWorkersHint} icon={icons?.workers} svg={WorkerIcon} grp />
              <Head hint={t.colTotalMWHint} icon={icons?.power} svg={BoltIcon} text={t.colTotalMWShort} stack />
              <Head label={t.colTotalMWhShort} hint={t.colTotalMWhHint} />
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row" class="name"><BuildingPick t={t} bare label={pick.label} opts={pick.opts} value={pick.value} onPick={pick.onPick} /></th>
              <CountCell c={n?.count ?? "—"} />
              <td class="num grp-end">{n?.workers ?? "—"}</td>
              <td class="num">{n?.mw ?? "—"}</td>
              <td class="num">{n?.mwh ?? "—"}</td>
            </tr>
          </tbody>
        </table>
      </TableWrap>
      {n && n.inputs.length > 0 && (
        <ul class="util-inputs">
          {n.inputs.map((x) => (
            <li key={x.name}>
              <Icon icon={x.icon} alt="" size={20} />
              <span>{x.name}</span>
              <span class="num">{x.text}</span>
              {x.status && <span class="muted">· {x.status}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Плитка итога в стиле карточек сводки: крупное значение, единица, подпись приглушённо (с иконкой), примечание мелко; tip — подсказка. */
function Tile({ value, unit, label, note, icon, svg, tip, tipLabel }: { value: string; unit?: string; label: string; note?: string; icon?: string; svg?: () => preact.JSX.Element; tip?: () => ComponentChildren; tipLabel?: string }) {
  const S = svg;
  const body = (
    <>
      <span class="card-line">
        <span class="card-value">{value}</span>
        {unit && <span class="card-unit">{unit}</span>}
      </span>
      <span class="card-label">
        {icon ? <Icon icon={icon} alt="" size={16} /> : S ? <span class="card-icon"><S /></span> : null}
        <span class="card-label-text">{label}</span>
      </span>
      {note ? <span class="card-note">{note}</span> : <span class="card-note" aria-hidden="true">{" "}</span>}
    </>
  );
  return (
    <div class="card util-tile">
      {tip ? <HoverCard class="card-main" label={tipLabel ?? label} content={tip}>{body}</HoverCard> : <span class="card-main">{body}</span>}
    </div>
  );
}

/** Заголовок подблока: название и линия (как «Стоки»). */
function BlockTitle({ children }: { children: ComponentChildren }) {
  return <h3 class="util-block-title">{children}</h3>;
}

/** Порядок каждого раздела: название и линия → плитки → выбор зданий → таблицы → примечания. */
function PowerSection({ t, v, value, onPick, icons }: { t: Dict; v: UtilitiesView["power"]; value: string; onPick: (id: string) => void; icons?: { power?: string; workers?: string } }) {
  return (
    <div class="waste-body utilities-section" data-section="power">
      <section class="util-block" data-block="power" aria-label={t.utilSectionPower}>
        <BlockTitle>{t.utilSectionPower}</BlockTitle>
        <div class="util-tiles">
          <Tile value={v.demand} unit={t.summaryPowerMWhUnit} label={t.utilTileNeed} icon={icons?.power} svg={BoltIcon} />
          <Tile value={v.perPlant} unit={t.summaryPowerMWhUnit} label={t.utilTilePerPlant} note={v.perPlantMW} icon={icons?.power} svg={BoltIcon} />
          <Tile value={`×${v.count}`} label={t.utilTileCount} icon={icons?.power} svg={BoltIcon} />
        </div>
        <NeedsTable t={t} n={v.needs} icons={icons} title={t.utilNeedsTitle} note={t.connectNeedsNotInTotals} pick={{ label: t.utilPlantLabel, opts: v.options, value, onPick }} />
        <p class="muted util-note">{t.utilPowerWindNote}</p>
        {v.wastePower && (
          <section class="card util-wastepower" aria-label={t.utilWastePowerTitle}>
            <h3><span class="card-icon"><BoltIcon /></span>{t.utilWastePowerTitle}</h3>
            <p class="util-line">{v.wastePower.text}</p>
            <p class="muted util-note">{v.wastePower.note}</p>
          </section>
        )}
      </section>
    </div>
  );
}

function TreatmentTable({ t, v, icons }: { t: Dict; v: UtilitiesView["water"]; icons?: { power?: string; workers?: string } }) {
  return (
    <section class="waste-needs" aria-label={t.utilTreatmentTitle}>
      <h4>{t.utilTreatmentTitle} <span class="muted waste-needs-note">· {t.utilTreatmentNote}</span></h4>
      {v.treatment.length === 0 ? (
        <p class="muted">{t.utilTreatmentNone}</p>
      ) : (
        <TableWrap>
          <table class="dt buildings brief waste-needs-table">
            <caption class="sr-only">{t.utilTreatmentTitle}</caption>
            <colgroup>
              <col class="col-name" />
              <col class="col-count" />
              <col class="col-num col-workers" />
              <col class="col-num col-mw" />
              <col class="col-num col-mwh" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" class="th-name">{t.colBuilding}</th>
                <Head label={t.colCountShort} hint={t.colCountHint} />
                <Head hint={t.colWorkersHint} icon={icons?.workers} svg={WorkerIcon} grp />
                <Head hint={t.colTotalMWHint} icon={icons?.power} svg={BoltIcon} text={t.colTotalMWShort} stack />
                <Head label={t.colTotalMWhShort} hint={t.colTotalMWhHint} />
              </tr>
            </thead>
            <tbody>
              {v.treatment.map((r) => (
                <tr key={r.id}>
                  <th scope="row" class="name"><NeedsName t={t} n={r} /></th>
                  <CountCell c={r.count} />
                  <td class="num grp-end">{r.workers}</td>
                  <td class="num">{r.mw}</td>
                  <td class="num">{r.mwh}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
    </section>
  );
}

/** «Вода и стоки»: два подблока — «Вода» (скважины и водоочистные станции цепочки) и «Стоки» (очистные станции). */
function WaterSection({ t, v, value, onPick, icons, wells, treatment }: { t: Dict; v: UtilitiesView["water"]; value: string; onPick: (id: string) => void; icons?: { power?: string; workers?: string; drinking?: string; sewage?: string }; wells?: ComponentChildren; treatment?: ComponentChildren }) {
  return (
    <div class="waste-body utilities-section" data-section="water">
      <section class="util-block" data-block="water" aria-label={t.utilBlockWater}>
        <BlockTitle>{t.utilBlockWater}</BlockTitle>
        {v.need && (
          <div class="util-tiles">
            <Tile value={v.need.total} unit={t.colPerDayM3} label={t.utilTileWaterNeed} note={t.utilTileWaterNeedNote} icon={icons?.drinking} svg={DropIcon} />
            {v.need.treated && <Tile value={v.need.purify} unit={t.colPerDayM3} label={t.utilTilePurify} {...(v.need.noteWorkersProduction ? { note: v.need.noteWorkersProduction } : {})} icon={icons?.drinking} svg={DropIcon} />}
            <Tile value={v.need.dirty} unit={t.colPerDayM3} label={t.utilTileDirty} note={t.utilTileDirtyNote} icon={icons?.drinking} svg={DropIcon} />
          </div>
        )}
        <section class="waste-needs util-wells" aria-label={t.utilWellsTitle}>
          <h4>{t.utilWellsTitle} <span class="muted waste-needs-note">· {t.utilTreatmentNote}</span></h4>
          {wells ?? <p class="muted">{t.utilWellsNone}</p>}
        </section>
        {treatment ? (
          <section class="waste-needs" aria-label={t.utilTreatmentTitle}>
            <h4>{t.utilTreatmentTitle} <span class="muted waste-needs-note">· {t.utilTreatmentNote}</span></h4>
            {treatment}
          </section>
        ) : (
          <TreatmentTable t={t} v={v} icons={icons} />
        )}
        <p class="muted util-note">{t.utilWaterNote}</p>
      </section>
      <section class="util-block" data-block="sewage" aria-label={t.utilBlockSewage}>
        <BlockTitle>{t.utilBlockSewage}</BlockTitle>
        <div class="util-tiles">
          <Tile value={v.flow} unit={t.colPerDayM3} label={t.utilTileFlow} icon={icons?.sewage} />
          <Tile value={v.pollution ?? "—"} label={t.utilTilePollution} icon={icons?.sewage} {...(v.pollution ? { note: t.connectSewageGuide } : {})} />
          <Tile value={`×${v.count}`} label={t.utilTileSewageCount} note={v.limit} icon={icons?.sewage} />
        </div>
        <NeedsTable t={t} n={v.needs} icons={icons} title={t.utilNeedsTitle} note={t.connectNeedsNotInTotals} pick={{ label: t.utilSewageLabel, opts: v.options, value, onPick }} />
      </section>
    </div>
  );
}

/** Вкладка «Коммуникации»: переключатель разделов и выбранный раздел. */
export function UtilitiesTab(p: UtilitiesTabProps) {
  const { t } = p;
  const uid = useId();
  const set = (patch: Partial<UtilityOptions>) => p.onUtilityOptions({ ...p.utilityOptions, ...patch });
  return (
    <div class="utilities" id={uid}>
      <SectionSwitch t={t} section={p.section} onSection={p.onSection} />
      {p.section === "power" && (p.view ? <PowerSection t={t} v={p.view.power} value={p.utilityOptions.power} onPick={(id) => set({ power: id })} icons={p.icons} /> : <p class="muted">{t.utilNone}</p>)}
      {p.section === "water" && (p.view ? <WaterSection t={t} v={p.view.water} wells={p.wells} treatment={p.treatment} value={p.utilityOptions.sewage} onPick={(id) => set({ sewage: id })} icons={p.icons} /> : <p class="muted">{t.utilNone}</p>)}
      {p.section === "waste" && p.waste && (
        <div class="waste-body utilities-section util-block" data-block="waste">
          <BlockTitle>{t.utilSectionWaste}</BlockTitle>
          <div class="util-tiles">
            {([["mixed", p.waste.mixed, p.waste.mixedName, p.waste.mixedIcon], ["hazardous", p.waste.hazardous, p.waste.hazardousName, p.waste.hazardousIcon]] as const).map(([k, a, name, icon]) => (
              <Tile
                key={k}
                value={a.value > 0 ? a.text : "0"}
                unit={p.waste!.unit}
                label={name}
                {...(icon ? { icon } : {})}
                {...(a.composition.length > 0 ? { tip: () => <WasteCompositionView t={t} title={name} a={a} unit={p.waste!.unit} />, tipLabel: `${name}: ${a.text} ${p.waste!.unit}. ${t.wasteCompositionTitle}` } : {})}
              />
            ))}
          </div>
        </div>
      )}
      {p.section === "waste" && (
        <DisposalTab
          t={t}
          lang={p.lang}
          data={p.data}
          path={p.path}
          scheme={p.scheme}
          options={p.wasteOptions}
          onOptions={p.onWasteOptions}
          onByBuildings={p.onByBuildings}
          icons={p.icons}
          initialSize={p.initialSize}
        />
      )}
    </div>
  );
}
