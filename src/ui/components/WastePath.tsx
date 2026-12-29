import { UtilityMetrics } from "./UtilityMetrics";
import { SkipMark } from "./Results";
// Вкладка «Утилизация» (этап 2.4.0, шаг 3б): выбор печи и свалки, схема пути мусора, «Нужды переработки». Только показ.
// Схема — общий SankeyView (components/Scheme.tsx) с моделью ui/wasteScheme.ts; выбор зданий — общий Select, как в таблице.
import { Fragment } from "preact";
import { useMemo, useState } from "preact/hooks";
import { WASTE_KIND_RESOURCE, WASTE_KINDS, type GameData, type WasteComposition } from "../../core";
import { fill, type Dict, type Lang } from "../../i18n";
import { formatPercent, formatWasteTons, smallMass } from "../format";
import { badgeTexts, resourceName } from "../names";
import { resourceGroups, type ResourceGroup } from "../resourceGroups";
import type { LabelNode, LaidLink, LaidNode } from "../sankeyLayout";
import type { WasteOptions } from "../wasteOptions";
import type { WasteBuildingCard, WasteOptionView, WastePathView } from "../wastePathView";
import { nodeFlows, type WasteSchemeLink, type WasteSchemeModel, type WasteSchemeNode } from "../wasteScheme";
import { SourceBadges } from "./Badges";
import { useHoverCard, HoverCard, InfoTip } from "./HoverCard";
import { ClockIcon, Icon, WorkerIcon } from "./Icon";
import { SankeyView, type NodeLines, type SchemeAdapter } from "./Scheme";
import { Select, type SelectOption } from "./Select";

/** Загрузка ниже — показывается «загрузка 23 %» (как на схеме ресурсов). */
const FULL_LOAD = 0.9995;

// --- Карточка здания пути ---------------------------------------------------------------------------------------

/** Карточка здания пути: как карточка здания в таблице; у печи — доли сжигания и зола, у свалки — вместимость и выветривание. */
export function WasteBuildingCardView({ t, c, children }: { t: Dict; c: WasteBuildingCard; children?: preact.ComponentChildren }) {
  return (
    <div class="hcard-body waste-bcard">
      <div class="hcard-head">
        <Icon icon={c.icon} alt="" size={64} />
        <span class="hcard-title">
          <strong>{c.name}</strong>
          <span class="hcard-badges"><SourceBadges t={t} dlc={c.dlc} /></span>
        </span>
      </div>
      {c.workers !== undefined && (
        <p class="hcard-row">
          <span class="hcard-svg"><WorkerIcon /></span>
          {t.cardWorkers}: <span class="num">{c.workers}</span>
        </p>
      )}
      {children}
      <dl class="hcard-dl">
        {c.throughput && (
          <>
            <dt>{c.throughputLabel ?? t.wasteCardThroughput}</dt>
            <dd class="num">{c.throughput}</dd>
          </>
        )}
        {c.extra?.map((x) => (
          <Fragment key={x.label}>
            <dt>{x.label}</dt>
            <dd class="num">{x.value}</dd>
          </Fragment>
        ))}
        {c.power && (
          <>
            <dt>{t.wasteCardPower}</dt>
            <dd class="num">{c.power}</dd>
          </>
        )}
        {c.capacity && (
          <>
            <dt>{t.wasteCardCapacity}</dt>
            <dd class="num">{c.capacity}</dd>
          </>
        )}
        {c.loss && (
          <>
            <dt>{t.wasteDumpLoss}</dt>
            <dd class="num">{c.loss}</dd>
          </>
        )}
      </dl>
      {c.rates.map((r) => (
        <div key={r.title}>
          <p class="hcard-label">{r.title}</p>
          <ul class="hcard-flows">
            {r.rows.map((x) => (
              <li key={x.name}>
                <Icon icon={x.icon} alt="" size={20} />
                <span class="hcard-flow-name">{x.name}</span>
                <span class="num">{x.value}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {c.ashRest && <p class="hcard-sub">{t.wasteCardAshRest}</p>}
      {c.note && <p class="hcard-sub">{c.note}</p>}
    </div>
  );
}

// --- Выбор печи и свалки ----------------------------------------------------------------------------------------

function optionList(t: Dict, opts: WasteOptionView[]): SelectOption[] {
  return opts.map((o) => ({
    id: o.id,
    ...(o.icon ? { icon: o.icon } : {}),
    name: o.name,
    title: o.hint,
    detail: <WasteBuildingCardView t={t} c={o.card} />,
    badges: <SourceBadges t={t} dlc={o.dlc} compact />,
    side: (
      <span class="pick-side">
        {o.workers !== undefined && (
          <span class="sel-workers">
            <WorkerIcon />
            <span class="sr-only">{t.colWorkers}:</span>
            <span class="pick-num">{o.workers}</span>
          </span>
        )}
        <span class="pick-out">
          <span class="sr-only">{o.hint}:</span> {o.side}
        </span>
      </span>
    ),
  }));
}

/**
 * Выбор здания: кнопка «иконка + название + шеврон» и список Select (как выбор производителя в таблице). Печь и свалка на вкладке
 * «Утилизация»; compact — в карточках сводки «Что подключить» (электростанция, очистные, скважина): без видимой подписи и подсказки.
 */
export function BuildingPick({ t, label, opts, value, onPick, compact, bare }: { t: Dict; label: string; opts: WasteOptionView[]; value: string; onPick: (id: string) => void; compact?: boolean; bare?: boolean }) {
  const [listOpen, setListOpen] = useState(false);
  const cur = opts.find((o) => o.id === value);
  const { trigger, card, hide } = useHoverCard(() => (cur ? <WasteBuildingCardView t={t} c={cur.card} /> : null), false);
  const pick = (
    <span class="sel-wrap" ref={trigger.ref as preact.Ref<HTMLSpanElement>} onPointerEnter={trigger.onPointerEnter} onPointerLeave={trigger.onPointerLeave}>
      <Select
        options={optionList(t, opts)}
        value={value}
        label={cur ? `${label}: ${cur.name}` : label}
        noTitle
        onPick={onPick}
        onOpenChange={(v) => {
          setListOpen(v);
          if (v) hide();
        }}
      >
        <span class="nc-icon"><Icon icon={cur?.icon} alt="" size={compact ? 20 : 32} /></span>
        <span class="nc-labels">
          <span class="nc-name">{cur?.name ?? value}</span>
          <SourceBadges t={t} dlc={cur?.dlc} compact />
        </span>
      </Select>
      {!listOpen && card}
    </span>
  );
  if (compact) return <span class="connect-pick">{pick}</span>;
  // bare — выбор прямо в ячейке названия таблицы (как выбор производителя в «Зданиях»): без подписи и подсказки под ним.
  if (bare) return pick;
  return (
    <div class="field waste-pick">
      <span class="waste-pick-label">{label}</span>
      {pick}
      <small class="muted">{cur?.hint ?? ""}</small>
    </div>
  );
}

/** Сортировка и резервный выбор зданий, когда соответствующего потока нет. */
export function WastePathOptions({ t, path, options, onOptions }: { t: Dict; path: WastePathView; options: WasteOptions; onOptions: (o: WasteOptions) => void }) {
  const set = (patch: Partial<WasteOptions>) => onOptions({ ...options, ...patch });
  return (
    <div class="waste-options" role="group" aria-label={t.wastePathOptions}>
      {!path.needs.rows.some(r => r.id === options.incinerator) && (
        <BuildingPick t={t} label={t.wasteIncineratorLabel} opts={path.options.incinerators} value={options.incinerator} onPick={(id) => set({ incinerator: id })} />
      )}
      {!path.dump && (
        <BuildingPick t={t} label={t.wasteDumpLabel} opts={path.options.dumps} value={options.dump} onPick={(id) => set({ dump: id })} />
      )}
      <div class="waste-options-sort">
        <div class="field field-inline">
          <label class="switch">
            <input type="checkbox" role="switch" checked={options.primarySorting} onChange={(e) => set({ primarySorting: (e.currentTarget as HTMLInputElement).checked })} />
            <span class="switch-track" aria-hidden="true" />
            <span>{t.wastePrimarySorting}</span>
          </label>
          <InfoTip text={t.wastePrimarySortingHint} label={t.wastePrimarySorting} />
        </div>
        <div class="field field-inline">
          <label class={options.primarySorting ? "switch" : "switch switch-off"}>
            <input type="checkbox" role="switch" checked={options.primarySortingBio} disabled={!options.primarySorting} onChange={(e) => set({ primarySortingBio: (e.currentTarget as HTMLInputElement).checked })} />
            <span class="switch-track" aria-hidden="true" />
            <span>{t.wastePrimaryBio}</span>
          </label>
          <InfoTip text={t.wastePrimaryBioHint} label={t.wastePrimaryBio} />
        </div>
      </div>
    </div>
  );
}

// --- Схема пути -------------------------------------------------------------------------------------------------

/** Состав по видам: строки «иконка — вид — т/день», нулевые виды скрыты. */
function Composition({ data, lang, unit, c, other }: { data: GameData; lang: Lang; unit: string; c: WasteComposition; other?: { name: string; icon?: string; value: string }[] }) {
  const rows = [
    ...WASTE_KINDS.filter((k) => (c[k] ?? 0) > 0).map((k) => ({ name: resourceName(data, WASTE_KIND_RESOURCE[k], lang), icon: data.resources[WASTE_KIND_RESOURCE[k]]?.icon, value: smallMass(c[k]!, lang, true) ?? `${formatWasteTons(c[k]!, lang)} ${unit}` })),
    ...(other ?? []),
  ];
  if (rows.length === 0) return null;
  return (
    <ul class="hcard-flows">
      {rows.map((r) => (
        <li key={r.name}>
          <Icon icon={r.icon} alt="" size={20} />
          <span class="hcard-flow-name">{r.name}</span>
          <span class="num">{r.value}</span>
        </li>
      ))}
    </ul>
  );
}

/** Мелкие строки узла свалки: три числа (или «Одной достаточно», если приток не больше выветривания). */
export function dumpNodeLines(d: { days?: string; perYear?: string; toNotFill?: string }, t: Dict): { sub: string; more?: string[] } {
  if (!d.days) return { sub: t.wasteDumpEnoughShort };
  const more = [d.perYear, d.toNotFill].filter((x): x is string => !!x);
  return { sub: d.days, ...(more.length > 0 ? { more } : {}) };
}

export interface WasteSchemeProps {
  t: Dict;
  lang: Lang;
  data: GameData;
  path: WastePathView;
  model: WasteSchemeModel;
  /** «по зданиям →» у источников: переход на вкладку «Мусор». */
  onByBuildings?: () => void;
  initialSize?: { width: number; height: number; narrow?: boolean };
}

/** Схема пути мусора: тот же компонент, что схема ресурсов (ленты, узлы, «×N», загрузка, выделение, Esc, «Развернуть»). */
export function WasteScheme({ t, lang, data, path, model, onByBuildings, initialSize }: WasteSchemeProps) {
  const u = path.unit;
  const tons = (v: number) => smallMass(v, lang, true) ?? `${formatWasteTons(v, lang)} ${u}`;
  const groupOf = useMemo(() => {
    const m = new Map<string, ResourceGroup>();
    for (const [g, ids] of Object.entries(resourceGroups(data)) as [ResourceGroup, string[]][]) for (const id of ids) m.set(id, g);
    return m;
  }, [data]);
  const byId = new Map(model.nodes.map((n) => [n.id, n]));
  const w = (n: LaidNode | LabelNode) => n as unknown as WasteSchemeNode & { inPerDay: number; outPerDay: number };
  const wl = (l: LaidLink) => l as unknown as WasteSchemeLink & LaidLink;
  const res = (r: string | undefined) => (r ? resourceName(data, r, lang) : "");

  const name = (n: WasteSchemeNode): string => {
    switch (n.role) {
      case "mixed":
      case "hazardous":
      case "chemicals":
      case "sorted":
        return res(n.resource);
      case "workers":
        return t.wasteIncFromWorkers;
      case "site":
        return t.wasteNodeSite;
      case "sorting":
      case "hazardousPlant":
      case "incinerator":
      case "dump":
        return path.names[n.infraId!] ?? n.infraId!;
      case "burned":
        return t.wasteIncBurned;
      case "destroyed":
        return t.wasteNodeDestroyed;
      case "residue":
        return t.wasteIncResidue;
    }
  };
  const icon = (n: WasteSchemeNode): string | undefined => {
    if (n.infraId) return path.cards[n.infraId]?.icon;
    if (n.role === "site") return data.uiIcons?.wasteSite;
    if (n.role === "workers") return data.uiIcons?.workers;
    if (n.role === "burned") return data.resources[WASTE_KIND_RESOURCE.burnable]?.icon;
    if (n.role === "residue") return data.resources[WASTE_KIND_RESOURCE.other]?.icon;
    return n.resource ? data.resources[n.resource]?.icon : undefined;
  };
  const isSource = (n: WasteSchemeNode) => n.role === "mixed" || n.role === "hazardous" || n.role === "chemicals" || n.role === "workers";
  const loadText = (n: WasteSchemeNode) => ((n.load ?? 1) < FULL_LOAD ? fill(t.outputLoad, { value: formatPercent(n.load ?? 0, lang) }) : undefined);
  const lines = (ln: LabelNode, expanded: boolean): NodeLines => {
    const n = w(ln);
    const value = tons(isSource(n) ? n.outPerDay : n.inPerDay);
    if (n.role === "dump") {
      const d = path.dump;
      // На узле все три числа: «Одна заполнится за N дн.», «В год ≈ N», «Чтобы не заполнялись: N» (или «Одной достаточно»).
      return { name: name(n), ...(d ? dumpNodeLines(d, t) : {}) };
    }
    if (n.infraId) {
      const c = path.cards[n.infraId];
      return { name: name(n), sub: expanded ? loadText(n) : undefined, ...(c?.dlc ? { badges: { recycling: false, dlc: badgeTexts(t, { dlc: c.dlc }).join(" · ") } } : {}) };
    }
    if (n.role === "site") return { name: name(n), sub: value };
    return { name: name(n), sub: value };
  };

  const card = (ln: LaidNode) => {
    const n = w(ln);
    const f = nodeFlows(model, n.id);
    const otherRows = (ls: WasteSchemeLink[], end: "source" | "target") =>
      ls.map((l) => {
        const other = byId.get(end === "source" ? l.source : l.target);
        return { name: other ? name(other) : l.resource, icon: other ? icon(other) : undefined, value: tons(l.perDay) };
      });
    const flows = (
      <>
        {f.in.total > 0 || f.in.other.length > 0 ? (
          <>
            <p class="hcard-label">{t.wasteCardIn} · <span class="num">{tons(f.in.total)}</span></p>
            <Composition data={data} lang={lang} unit={u} c={f.in.composition} other={otherRows(f.in.other, "source")} />
          </>
        ) : null}
        {f.out.total > 0 ? (
          <>
            <p class="hcard-label">{t.wasteCardOut} · <span class="num">{tons(f.out.total)}</span></p>
            <Composition data={data} lang={lang} unit={u} c={f.out.composition} other={otherRows(f.out.other, "target")} />
          </>
        ) : null}
      </>
    );
    if (n.role === "dump" && n.infraId && path.cards[n.infraId]) {
      const d = path.dump;
      return (
        <WasteBuildingCardView t={t} c={path.cards[n.infraId]!}>
          {d && (
            <dl class="hcard-dl">
              <dt>{t.wasteDumpInflow}</dt>
              <dd class="num">{d.inflow}</dd>
            </dl>
          )}
          {d?.days && <p class="hcard-row waste-dump-num">{d.days}</p>}
          {d?.perYear && <p class="hcard-row waste-dump-num">{d.perYear}</p>}
          {d?.toNotFill && <p class="hcard-row waste-dump-num">{d.toNotFill}</p>}
          {d?.enough && <p class="hcard-row waste-dump-num">{d.enough}</p>}
        </WasteBuildingCardView>
      );
    }
    if (n.infraId && path.cards[n.infraId]) {
      const lt = loadText(n);
      return (
        <WasteBuildingCardView t={t} c={path.cards[n.infraId]!}>
          <p class="hcard-row">×{n.built ?? 0}{lt ? ` · ${lt}` : ""}</p>
          {flows}
        </WasteBuildingCardView>
      );
    }
    const href = icon(n);
    return (
      <div class="hcard-body">
        <div class="hcard-head">
          {href ? <img class="icon" src={import.meta.env.BASE_URL + href} width={48} height={48} alt="" /> : null}
          <strong>{name(n)}</strong>
        </div>
        {n.role === "site" && <p class="hcard-sub">{t.wasteNodeSiteHint}</p>}
        {flows}
      </div>
    );
  };

  const linkName = (l: LaidLink) => {
    const to = byId.get(l.target);
    if (to?.role === "burned") return t.wasteIncBurned;
    if (to?.role === "destroyed") return t.wasteNodeDestroyed;
    if (to?.role === "residue") return t.wasteIncResidue;
    return res(l.resource);
  };

  const adapter: SchemeAdapter = {
    name: (n) => name(w(n)),
    icon: (n) => icon(w(n)),
    lines,
    card,
    pill: (n) => (w(n).infraId && w(n).role !== "dump" ? `×${n.built ?? 0}` : undefined),
    linkClass: (l) => {
      const s = wl(l).stream;
      return s === "chemicals" ? `flow-${groupOf.get(l.resource) ?? "intermediate"}` : `flow-waste-${s}`;
    },
    linkName,
    linkValue: (l) => tons(l.perDay),
    linkIcon: (l) => {
      const to = byId.get(l.target);
      return to && (to.role === "burned" || to.role === "destroyed" || to.role === "residue") ? icon(to) : data.resources[l.resource]?.icon;
    },
    linkExtra: (l) => {
      const c = wl(l).composition;
      return c && Object.keys(c).length > 1 ? <Composition data={data} lang={lang} unit={u} c={c} /> : null;
    },
    ...(onByBuildings ? { nodeAction: (n: LaidNode) => (w(n).role === "mixed" || w(n).role === "hazardous" ? { text: t.wasteByBuildings, onClick: onByBuildings } : undefined) } : {}),
  };

  const mixedIcon = data.resources.waste_mixed?.icon;
  const hazIcon = data.resources.waste_toxic?.icon;
  const ashIcon = data.resources.waste_ash?.icon;
  return (
    <SankeyView
      t={t}
      class="waste-scheme"
      model={model}
      adapter={adapter}
      labelDeps={[t, lang, data, path]}
      ariaLabel={(layout) => fill(t.wasteSchemeLabel, { flows: layout.links.length })}
      dialogLabel={t.utilSectionWaste}
      {...(initialSize ? { initialSize } : {})}
      options={
        <p class="bal-legend waste-scheme-legend" aria-hidden="true">
          <span class="bal-legend-item"><span class="bal-swatch wbar-mixed" /><Icon icon={mixedIcon} alt="" size={16} />{res("waste_mixed")}</span>
          <span class="bal-legend-item"><span class="bal-swatch wbar-hazardous" /><Icon icon={hazIcon} alt="" size={16} />{res("waste_toxic")}</span>
          <span class="bal-legend-item"><span class="bal-swatch wbar-ash" /><Icon icon={ashIcon} alt="" size={16} />{res("waste_ash")}</span>
        </p>
      }
      footer={<p class="table-legend">{t.wasteSchemeHelp}</p>}
    />
  );
}

// --- Нужды переработки ------------------------------------------------------------------------------------------

export function WasteNeedsBlock({ t, path, powerIcon, options, onOptions }: Pick<DisposalTabProps, "options" | "onOptions"> & { t: Dict; path: WastePathView; powerIcon?: string }) {
  const n = path.needs;
  if (!n.rows.length) return null;
  const u = path.unit;
  const workersWaste = n.extra.find(x => x.id === "workersWaste");
  const chemicals = n.extra.find(x => x.id === "chemicals");
  return (
    <section class="waste-needs" aria-label={t.wasteNeedsTitle}>
      <h3>{t.wasteNeedsTitle} <span class="muted waste-needs-note">{t.wasteNeedsNote}</span></h3>
      <div class="processing-grid">
        {n.rows.map(r => {
          const furnace = path.options.incinerators.some(o => o.id === r.id);
          const card = path.cards[r.id];
          const name = <>
            <Icon icon={r.icon} alt="" size={32} />
            <strong>{r.name}</strong>
            <SourceBadges t={t} dlc={r.dlc} compact />
          </>;
          return (
            <article key={r.id} class="card processing-card" aria-label={r.name}>
              <div class="processing-heading">
                {furnace && options && onOptions ? (
                  <div class="util-pick">
                    <BuildingPick bare t={t} label={t.wasteIncineratorLabel} opts={path.options.incinerators}
                      value={options.incinerator} onPick={incinerator => onOptions({ ...options, incinerator })} />
                  </div>
                ) : card ? (
                  <HoverCard class="processing-name" label={r.name} content={() => <WasteBuildingCardView t={t} c={card} />}>
                    {name}
                  </HoverCard>
                ) : <span class="processing-name">{name}</span>}
                {chemicals && r.chemicals && (
                  <SkipMark info={{
                    text: chemicals.note,
                    label: [chemicals.note, r.chemicals, u].join(" "),
                    flows: [{ resource: chemicals.id, name: chemicals.name, icon: chemicals.icon, text: r.chemicals + " " + u }],
                  }} />
                )}
                <strong class="processing-count">×{r.count}</strong>
              </div>
              <div class="processing-flow">
                {r.flowIcon && <Icon icon={r.flowIcon} alt="" size={20} />}
                <strong aria-label={t.wasteNeedsColFlowHint + " · " + r.flow + " " + u}>{r.flow}</strong> {u}
                <span class="muted">{t.wasteNeedsColFlow}</span>
                {furnace && workersWaste && (
                  <InfoTip label={t.wasteNeedsColFlow} text={[
                    t.wasteIncluded + " · " + workersWaste.name,
                    workersWaste.value + " " + u + " · " + workersWaste.note,
                  ]} />
                )}
              </div>
              {r.capacity && (
                <dl class="processing-capacity">
                  <div><dt>{t.wastePathColLoadHint}</dt><dd>{r.load}</dd></div>
                  <div><dt>{t.wasteCardThroughput}</dt><dd>{r.capacity} {u}</dd></div>
                  <div><dt>{t.wasteSpare}</dt><dd>{r.spare} {u}</dd></div>
                </dl>
              )}
              <UtilityMetrics t={t} values={r} powerIcon={powerIcon} />
            </article>
          );
        })}
      </div>
      {n.rows.length > 1 && (
        <div class="processing-total">
          <strong>{t.wasteNeedsTotal}</strong>
          <UtilityMetrics t={t} values={n} powerIcon={powerIcon} />
        </div>
      )}
      {n.extra.filter(x => x !== chemicals && x.id !== "workersWaste").map(x => (
        <div key={x.id} class="processing-extra">
          <Icon icon={x.icon} alt="" size={18} />
          <span>{x.name}</span>
          <span>{x.value} {u}</span>
          <span class="muted">{x.note}</span>
        </div>
      ))}
    </section>
  );
}

function DumpCard({ t, path, options, onOptions }: Pick<DisposalTabProps, "t" | "options" | "onOptions"> & { path: WastePathView }) {
  const d = path.dump;
  if (!d) return null;
  const forecast = d.toNotFill || d.enough || d.perYear || d.days;
  const dumpIcon = path.cards[d.id]?.icon;
  return (
    <section class="waste-needs" aria-label={t.wasteStorage}>
      <h3>{t.wasteStorage}</h3>
      <div class="dump-layout">
        <article class="card processing-card dump-card">
          <div class="processing-heading">
            {options && onOptions ? (
              <div class="util-pick">
                <BuildingPick bare t={t} label={t.wasteDumpLabel} opts={path.options.dumps} value={options.dump}
                  onPick={dump => onOptions({ ...options, dump })} />
              </div>
            ) : <strong>{d.name}</strong>}
          </div>
          <dl class="processing-capacity">
            <div><dt>{t.wasteDumpInflow}</dt><dd>{d.inflow}</dd></div>
            <div><dt>{t.wasteCardCapacity}</dt><dd>{d.capacity}</dd></div>
            <div><dt>{t.wasteDumpLoss}</dt><dd>{d.loss}</dd></div>
          </dl>
        </article>
        <article class="card processing-card dump-forecast">
          <h4><ClockIcon />{t.wasteDumpForecast}</h4>
          {forecast && (
            <div class="dump-forecast-main">
              {dumpIcon && <Icon icon={dumpIcon} alt="" size={24} />}
              <strong>{forecast}</strong>
            </div>
          )}
          {!d.enough && (
            <div class="dump-forecast-details">
              {d.perYear && d.toNotFill && <span>{d.perYear}</span>}
              {d.days && <span>{d.days}</span>}
            </div>
          )}
        </article>
      </div>
    </section>
  );
}

// --- Вкладка ----------------------------------------------------------------------------------------------------

export interface DisposalTabProps {
  t: Dict;
  lang: Lang;
  data: GameData;
  path?: WastePathView;
  scheme?: WasteSchemeModel;
  options?: WasteOptions;
  onOptions?: (o: WasteOptions) => void;
  /** «по зданиям →»: вкладка «Мусор». */
  onByBuildings?: () => void;
  /** Иконки заголовков таблицы нужд (как в таблице «Здания»). */
  icons?: { power?: string; workers?: string };
  initialSize?: { width: number; height: number; narrow?: boolean };
}

/** Вкладка «Утилизация»: настройки пути, схема, «Нужды переработки». Нет мусора — «Мусора нет». */
export function DisposalTab({ t, lang, data, path, scheme, options, onOptions, onByBuildings, icons, initialSize }: DisposalTabProps) {
  if (!path || !scheme) return <p class="muted">{t.wasteNone}</p>;
  return (
    <div class="waste-body disposal">
      {options && onOptions && <WastePathOptions t={t} path={path} options={options} onOptions={onOptions} />}
      <WasteNeedsBlock t={t} path={path} powerIcon={icons?.power} options={options} onOptions={onOptions} />
      <DumpCard t={t} path={path} options={options} onOptions={onOptions} />
      <h3 class="util-block-title">{t.wastePathTitle}</h3>
      <WasteScheme t={t} lang={lang} data={data} path={path} model={scheme} {...(onByBuildings ? { onByBuildings } : {})} {...(initialSize ? { initialSize } : {})} />
    </div>
  );
}
