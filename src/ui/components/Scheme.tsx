import { HelpLink } from "./Help";
import { isWorkerIcon, WorkerIcon } from "./Icon";
// Вкладка «Схема»: Sankey всей цепочки. Модель — ui/sankey.ts, раскладка — ui/sankeyLayout.ts (d3-sankey), отрисовка — здесь.
import type { ComponentChildren } from "preact";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ChainResult, GameData } from "../../core";
import { fill, type Dict, type Lang } from "../../i18n";
import { formatBuildings, formatMineTypes, formatMines, formatNonzeroPercent, formatSignificant, formatWater } from "../format";
import { badgeTexts, buildingLabels, dailyFlow, resourceName, type BuildingLabel } from "../names";
import { resourceGroups, type ResourceGroup } from "../resourceGroups";
import { connected, sankeyModel, withoutSurplus, type SankeyModel } from "../sankey";
import { LABEL_GAP, labelLimits, layoutSankey, MIN_SCHEME_HEIGHT, NARROW_WIDTH, NODE_WIDTH, type LabelNode, type LaidLink, type LaidNode, type SankeyLayout } from "../sankeyLayout";
import { fitText, textWidth, wrapText } from "../textWidth";
import type { BuildingNameMode } from "../settings";
import type { VehicleCard } from "../vehicleCard";
import { massText, type VehicleOutput } from "../vehicleOutput";
import type { BuildingCard } from "../viewModel";
import { BuildingCardView, MetricTable, type Metric } from "./Cards";
import { InfoTip, useHoverCard } from "./HoverCard";
import { VehicleCardView } from "./VehicleCard";

/** Размер контейнера до первого замера (и при отрисовке в строку в тестах). */
const DEFAULT_SIZE: SchemeSize = { width: 960, height: 640, narrow: false };

/** Ширина контейнера, доступная высота и узкое ли окно (< NARROW_WIDTH). */
interface SchemeSize {
  width: number;
  height: number;
  narrow: boolean;
}
/** Шрифт подписей, px: основная строка, у цели — полужирная крупнее; вторая строка и метки. */
const FONT_MAIN = 13;
const FONT_STRONG = 14;
const FONT_SUB = 12;
/** Загрузка ниже — показывается «загрузка 23 %» (в карточке; в «Развернуть» — и строкой подписи). */
const FULL_LOAD = 0.9995;

type FlowClass = ResourceGroup | "water";

interface Ctx {
  t: Dict;
  lang: Lang;
  data: GameData;
  labels: Record<string, BuildingLabel>;
  cards: Record<string, BuildingCard | undefined>;
  nameMode: BuildingNameMode;
  /** Схема развёрнута: загрузка — строкой под названием (иначе только в карточке). */
  expanded: boolean;
  /** Ресурсы, у которых весь спрос покрыт запасом (узел isStock): подпись «своё, ветка не строится». */
  branchOff: ReadonlySet<string>;
  /** Цели-техника: модель → название, иконка, «30 шт/мес», подпись ленты. */
  vehicles?: ReadonlyMap<string, VehicleOutput>;
  /** Карточка модели (VehicleCardView); нет каталога — нет карточки. */
  vehicleCard?: (model: string) => VehicleCard | null;
}

/** Цели-техника на схеме: выпуск моделей (vehicleOutputs) и карточка модели. */
export interface SchemeVehicles {
  outputs: readonly VehicleOutput[];
  card?: (model: string) => VehicleCard | null;
}

/** Подпись узла «Уже есть»: «уже есть» или «своё, ветка не строится» (ветка входов не строится). */
const stockLabel = (c: Pick<Ctx, "t"> & Partial<Pick<Ctx, "branchOff">>, r: string | undefined) => (r !== undefined && c.branchOff?.has(r) === true ? c.t.schemeExistingAll : c.t.schemeExisting);

function valueText(c: Pick<Ctx, "t" | "lang" | "data">, resource: string | undefined, perDay: number): string {
  return resource ? dailyFlow(c.data, resource, perDay, c.lang) : `${formatWater(perDay, c.lang)} ${c.t.colPerDayM3}`;
}

/** Название узла для подписи ленты («откуда → куда») и списка для скринридера. */
function nodeName(c: Ctx, n: LaidNode): string {
  const r = n.resource ? resourceName(c.data, n.resource, c.lang) : "";
  switch (n.kind) {
    case "building":
      return c.labels[n.buildingId!]?.short ?? n.buildingId!;
    case "raw":
      return `${r} (${c.t.schemeRaw})`;
    case "import":
      return `${r} (${n.cycle ? c.t.schemeCycle : c.t.schemeImport})`;
    case "stock":
      return `${r} (${stockLabel(c, n.resource)})`;
    case "target":
      if (n.model !== undefined) return `${c.vehicles?.get(n.model)?.name ?? n.model} (${c.t.schemeTarget})`;
      return `${r} (${c.t.schemeTarget})`;
    case "surplus":
      return `${r} (${c.t.schemeSurplus})`;
    case "workersWater":
      return c.t.schemeWorkers;
  }
}

function iconOf(c: Ctx, n: LaidNode): string | undefined {
  if (n.kind === "building") return c.data.buildings[n.buildingId!]?.icon;
  if (n.kind === "workersWater") return c.data.uiIcons?.workers;
  if (n.model !== undefined) return c.vehicles?.get(n.model)?.icon;
  return n.resource ? c.data.resources[n.resource]?.icon : undefined;
}

/**
 * Подпись узла до раскладки: head — полужирная строка (значение цели), name — название (переносится на две строки),
 * badges — «♻» и метка DLC после названия, sub — мелкая строка (вид источника и значение, загрузка в «Развернуть»).
 */
export interface NodeLines {
  head?: string;
  /** Строка-ссылка под подписью (SchemeAdapter.nodeAction): «по зданиям →». */
  action?: string;
  name: string;
  sub?: string;
  /** Мелкая строка, если sub не помещается: только значение (вид источника — в карточке). */
  subShort?: string;
  /** Ещё мелкие строки под sub (узел свалки: «в год», «чтобы не заполнялись»). */
  more?: string[];
  badges?: { recycling: boolean; dlc?: string };
}

/** Опции подписи: язык и данные, «Название здания», схема развёрнута (загрузка — строкой под названием). */
type LineCtx = Pick<Ctx, "t" | "lang" | "data" | "labels" | "nameMode" | "expanded"> & Partial<Pick<Ctx, "branchOff" | "vehicles">>;

const loadText = (c: Pick<Ctx, "t" | "lang">, load: number | undefined) =>
  (load ?? 1) < FULL_LOAD ? fill(c.t.outputLoad, { value: formatNonzeroPercent(load ?? 0, c.lang) }) : undefined;

export function nodeLines(c: LineCtx, n: LabelNode): NodeLines {
  const r = n.resource ? resourceName(c.data, n.resource, c.lang) : "";
  switch (n.kind) {
    case "building": {
      // «Только иконка»: подписи нет (название — в карточке и aria-label); «×N» — значок на иконке.
      if (c.nameMode === "icon") return { name: "" };
      const id = n.buildingId!;
      const l = c.labels[id];
      // Шахты нескольких типов (S-124): «5 шахт, 2 типа».
      const minesText = n.mines ? fill(c.t.schemeMinesTypes, { mines: formatMines(n.built ?? 0, c.lang), types: formatMineTypes(n.mines.length, c.lang) }) : undefined;
      return {
        name: l?.short ?? id,
        sub: c.expanded ? (minesText ? `${minesText} · ${loadText(c, n.load)}` : loadText(c, n.load)) : minesText,
        badges: { recycling: c.data.buildings[id]?.recycling === true, dlc: l ? badgeTexts(c.t, l).join(" · ") || undefined : undefined },
      };
    }
    case "raw":
      return { name: r, sub: `${c.t.schemeRaw} · ${valueText(c, n.resource, n.outPerDay)}`, subShort: valueText(c, n.resource, n.outPerDay) };
    case "import":
      return {
        name: r,
        sub: `${n.cycle ? c.t.schemeCycle : c.t.schemeImport} · ${valueText(c, n.resource, n.outPerDay)}`,
        subShort: valueText(c, n.resource, n.outPerDay),
      };
    case "stock":
      return { name: r, sub: `${stockLabel(c, n.resource)} · ${valueText(c, n.resource, n.outPerDay)}`, subShort: valueText(c, n.resource, n.outPerDay) };
    case "target": {
      // Цель-техника: «30 шт/мес» (в периоде цели) и название модели с меткой DLC.
      if (n.model !== undefined) {
        const v = c.vehicles?.get(n.model);
        return { head: v?.amount ?? valueText(c, n.resource, n.inPerDay), name: v?.name ?? n.model, ...(v?.dlc ? { badges: { recycling: false, dlc: badgeTexts(c.t, { dlc: v.dlc }).join(" · ") } } : {}) };
      }
      if (n.surplusOnly && n.balance) return { head: valueText(c, n.resource, n.balance.surplus), name: r, sub: c.t.resColSurplus };
      return { head: valueText(c, n.resource, n.inPerDay), name: r,
        ...(n.balance?.internal ? { sub: n.inPerDay ? c.t.schemeExport : c.t.schemeUsedUp } : {}) };
    }
    case "surplus":
      return { name: r, sub: `${c.t.schemeSurplus} · ${valueText(c, n.resource, n.inPerDay)}`, subShort: valueText(c, n.resource, n.inPerDay) };
    case "workersWater":
      return { name: c.t.schemeWorkers, sub: valueText(c, undefined, n.inPerDay) };
  }
}

const badgeText = (b: NodeLines["badges"]) => `${b?.recycling ? " ♻" : ""}${b?.dlc ? ` · ${b.dlc}` : ""}`;

/** Ширина подписи без переноса и укорачивания (место справа под последнюю колонку): самая длинная строка. */
export function labelWidth(lines: NodeLines): number {
  return Math.max(
    lines.head ? textWidth(lines.head, FONT_STRONG, true) : 0,
    textWidth(lines.name, FONT_MAIN) + textWidth(badgeText(lines.badges), FONT_SUB),
    lines.sub ? textWidth(lines.sub, FONT_SUB) : 0,
    ...(lines.more ?? []).map((m) => textWidth(m, FONT_SUB)),
  );
}

/** Строка готовой подписи: текст, класс (strong — значение цели, main — название, sub — мелкая), метки, ширина. */
export interface LabelLine {
  text: string;
  kind: "strong" | "main" | "sub" | "action";
  badges?: NodeLines["badges"];
  width: number;
}
export interface FittedLabel {
  lines: LabelLine[];
  /** Ширина и высота текста, px (без подложки). */
  width: number;
  height: number;
  /** Что-то укорочено или убрано (метки, вид источника): полное — в <title> и карточке. */
  truncated: boolean;
  /** Укорочено само название (многоточие). */
  nameTruncated: boolean;
}

const LINE_SIZE = { strong: FONT_STRONG, main: FONT_MAIN, sub: FONT_SUB, action: FONT_SUB } as const;
/** Высота строки — 1,3 кегля. */
export const lineHeight = (kind: LabelLine["kind"]) => (kind === "action" ? ACTION_HEIGHT : Math.round(LINE_SIZE[kind] * 1.3 * 10) / 10);
/** Кнопка в подписи узла («по зданиям →»): высота строки, поля текста по бокам и зазор над ней, px. */
const ACTION_HEIGHT = 24;
const ACTION_PAD = 7;
const ACTION_BTN_H = 20;

/**
 * Подпись шириной не больше max px: значение цели и мелкая строка — одной строкой (многоточие), название — перенос
 * на две строки (wrapText); «♻» и метка DLC остаются после последней строки названия, если помещаются, иначе — только в карточке;
 * мелкая строка «вид · значение» не помещается — остаётся только значение (subShort).
 */
export function fitLabel(src: NodeLines, max: number): FittedLabel {
  const lines: LabelLine[] = [];
  let truncated = false;
  let nameTruncated = false;
  const one = (text: string, kind: LabelLine["kind"]) => {
    const fit = fitText(text, max, LINE_SIZE[kind], kind === "strong");
    if (fit !== text) truncated = true;
    if (fit) lines.push({ text: fit, kind, width: textWidth(fit, LINE_SIZE[kind], kind === "strong") });
  };
  if (src.head) one(src.head, "strong");
  if (src.name) {
    const w = wrapText(src.name, max, FONT_MAIN);
    if (w.truncated) truncated = nameTruncated = true;
    for (const text of w.lines) lines.push({ text, kind: "main", width: textWidth(text, FONT_MAIN) });
    const b = badgeText(src.badges);
    const last = lines[lines.length - 1];
    if (b && last?.kind === "main") {
      const bw = textWidth(b, FONT_SUB);
      if (last.width + bw <= max) {
        last.badges = src.badges;
        last.width += bw;
      } else truncated = true;
    }
  }
  if (src.sub) {
    if (src.subShort && textWidth(src.sub, FONT_SUB) > max) {
      truncated = true;
      one(src.subShort, "sub");
    } else one(src.sub, "sub");
  }
  for (const m of src.more ?? []) one(m, "sub");
  if (src.action) {
    // Кнопка: текст с полями ACTION_PAD по бокам.
    const fit = fitText(src.action, Math.max(0, max - 2 * ACTION_PAD), FONT_SUB);
    if (fit !== src.action) truncated = true;
    if (fit) lines.push({ text: fit, kind: "action", width: textWidth(fit, FONT_SUB) + 2 * ACTION_PAD });
  }
  return {
    lines,
    width: Math.max(0, ...lines.map((l) => l.width)),
    height: lines.reduce((s, l) => s + lineHeight(l.kind), 0),
    truncated,
    nameTruncated,
  };
}

/** Подложка подписи: текст + LABEL_PAD px по краям. */
export const LABEL_PAD = 4;
/** Значок «×N»: высота, кегль, внутренний отступ по горизонтали, px. */
export const PILL_HEIGHT = 14;
const PILL_FONT = 11;
const PILL_PAD_X = 4;

/**
 * Значок «×N» в правом нижнем углу иконки: выступает за иконку вправо и вниз так, чтобы перекрывать не больше трети
 * её площади. Вправо — не дальше середины отступа подписи (блок + LABEL_GAP / 2), вниз — не больше чем на 8 px.
 */
export function pillBox(iconX: number, iconY: number, icon: number, textW: number, blockRight: number) {
  const h = PILL_HEIGHT;
  const w = Math.max(h, Math.ceil(textW) + 2 * PILL_PAD_X);
  const area = (icon * icon) / 3;
  const iconR = iconX + icon;
  const iconB = iconY + icon;
  const maxDx = Math.max(2, blockRight + LABEL_GAP / 2 - iconR);
  let dx = 2;
  let dy = 3;
  const overlap = () => Math.max(0, Math.min(w, w - dx)) * Math.max(0, Math.min(h, h - dy));
  while (overlap() > area && dx < maxDx) dx = Math.min(maxDx, dx + 1);
  while (overlap() > area && dy < 8) dy++;
  return { x: iconR + dx - w, y: iconB + dy - h, w, h };
}

/** Карточка узла, кроме здания: иконка, название, значение. */
function NodeCard({ c, n }: { c: Ctx; n: LaidNode }) {
  const href = iconOf(c, n);
  const b = n.balance;
  const amounts: Metric[] = [];
  const amount = (label: string, value: number) => amounts.push([label, valueText(c, n.resource, value)]);
  if (b) {
    amount(c.t.schemePlanned, b.planned);
    amount(c.t.resColProduced, b.produced);
    if (b.imported > 0) amount(c.t.resColImport, b.imported);
    if (b.raw > 0) amount(c.t.resBarRaw, b.raw);
    if (b.existing > 0) amount(c.t.existingTitle, b.existing);
    amount(c.t.schemeInternal, b.internal);
    if (!n.surplusOnly) amount(c.t.schemeExport, n.inPerDay);
    if (b.surplus > 0) amount(n.surplusOnly ? c.t.resColSurplus : c.t.schemeIncludedSurplus, b.surplus);
  }
  return (
    <div class="hcard-body">
      <div class="hcard-head">
        {href ? <img class="icon" src={import.meta.env.BASE_URL + href} width={48} height={48} alt="" /> : null}
        <strong>{nodeName(c, n)}</strong>
      </div>
      {b ? <MetricTable rows={amounts} emphasis={n.surplusOnly ? c.t.resColSurplus : c.t.schemeExport} /> : <p class="hcard-row num">
        {n.model !== undefined ? (c.vehicles?.get(n.model)?.linkText ?? "") : n.kind === "raw" || n.kind === "import" || n.kind === "stock" ? valueText(c, n.resource, n.outPerDay) : valueText(c, n.resource, n.inPerDay)}
      </p>}
    </div>
  );
}

/** Разбивка узла по типам шахт (S-124): название и число шахт каждого типа. */
export function MineTypes({ mines, labels, lang }: { mines: { buildingId: string; count: number }[]; labels: Record<string, { short: string } | undefined>; lang: Lang }) {
  return (
    <ul class="hcard-sub mine-types">
      {mines.map((m) => (
        <li key={m.buildingId}>{labels[m.buildingId]?.short ?? m.buildingId}: {formatMines(m.count, lang)}</li>
      ))}
    </ul>
  );
}

const round1 = (v: number) => Math.round(v * 10) / 10;

// --- Общая отрисовка схемы (схема ресурсов и схема пути мусора, 2.4.0 шаг 3б) ----------------------------------

/**
 * Чем схема отличается от схемы: названия, иконки, подписи и карточки узлов, цвет и карточка лент.
 * Раскладка (ui/sankeyLayout.ts), выделение по щелчку, Esc, «Развернуть», подписи и «×N» — общие (SankeyView).
 */
export interface SchemeAdapter {
  /** Полное название узла: aria-label, <title> при укороченной подписи, маршрут ленты. */
  name: (n: LaidNode) => string;
  icon: (n: LaidNode) => string | undefined;
  /** Подпись узла; expanded — схема развёрнута. */
  lines: (n: LabelNode, expanded: boolean) => NodeLines;
  /** Карточка узла при наведении. */
  card: (n: LaidNode) => ComponentChildren;
  /** Значок «×N» на иконке; нет — без значка. */
  pill?: (n: LaidNode) => string | undefined;
  /** Класс цвета ленты: `flow-raw`, `flow-water`, `flow-waste-mixed`… */
  linkClass: (l: LaidLink) => string;
  /** Название ленты (ресурс, модель) и значение с единицей — карточка ленты и список для скринридера. */
  linkName: (l: LaidLink) => string;
  linkValue: (l: LaidLink) => string;
  linkIcon: (l: LaidLink) => string | undefined;
  /** Дополнительные строки карточки ленты (между значением и маршрутом). */
  linkExtra?: (l: LaidLink) => ComponentChildren;
  /** Действие в подписи узла (строка-ссылка под подписью): «по зданиям →». */
  nodeAction?: (n: LaidNode) => { text: string; onClick: () => void } | undefined;
}

interface ChartCtx {
  a: SchemeAdapter;
  /** Высота viewBox, px: подписи не выходят за неё. */
  height: number;
  nodeById: Map<string, LaidNode>;
}

function SvgIcon({ href, x, y, size }: { href?: string; x: number; y: number; size: number }) {
  if (isWorkerIcon(href)) return <svg x={x} y={y} width={size} height={size} style={{ color: "var(--text)" }}><WorkerIcon /></svg>;
  if (!href) return <rect class="scheme-icon-ph" x={x} y={y} width={size} height={size} rx={4} />;
  return <image href={import.meta.env.BASE_URL + href} x={x} y={y} width={size} height={size} />;
}

const BLOCK_RADIUS = 6;

// Горизонтальные касательные продолжаются под скруглениями. У коротких и обходных
// путей одинаковое начало Mx,yC… и абсолютные координаты кривых.
function joinedPath(path: string) {
  return path.replace(/^M([^,]+),([^C]+)C/, (_, x, y) => `M${Number(x) - BLOCK_RADIUS},${y}H${x}C`) + `h${BLOCK_RADIUS}`;
}

function ChartNode(props: { c: ChartCtx; n: LaidNode; lines: NodeLines; maxLabel: number; icon: number; dim: boolean; selected: boolean; onSelect: (id: string) => void }) {
  const { c, n, icon, dim, selected, onSelect } = props;
  const hc = useHoverCard(() => c.a.card(n));
  const action = c.a.nodeAction?.(n);
  const label = fitLabel(action ? { ...props.lines, action: action.text } : props.lines, props.maxLabel);
  const h = n.by1 - n.by0;
  const cx = n.x0 + NODE_WIDTH / 2;
  const cy = (n.by0 + n.by1) / 2;
  const tx = n.x1 + LABEL_GAP;
  // Подпись — по центру узла по вертикали, но с подложкой внутри viewBox.
  const top = Math.min(Math.max(cy - label.height / 2, LABEL_PAD), c.height - LABEL_PAD - label.height);
  const name = c.a.name(n);
  const cls = ["scheme-node", `node-${n.kind}`, n.cycle ? "node-cycle" : "", dim ? "dim" : "", selected ? "selected" : ""].filter(Boolean).join(" ");
  const { ref, tabIndex, ...handlers } = hc.trigger;
  const ix = cx - icon / 2;
  const iy = cy - icon / 2;
  const pillText = c.a.pill?.(n);
  const pill = pillText ? pillBox(ix, iy, icon, textWidth(pillText, PILL_FONT), n.x1) : undefined;
  let y = top;
  return (
    <>
      <g
        ref={ref as preact.Ref<SVGGElement>}
        tabindex={tabIndex}
        {...(handlers as Record<string, unknown>)}
        class={cls}
        data-node={n.id}
        role="button"
        aria-label={pillText ? `${name}, ${pillText}` : name}
        aria-pressed={selected}
        onClick={(e) => {
          e.stopPropagation();
          hc.trigger.onClick();
          onSelect(n.id);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect(n.id);
          }
        }}
      >
        {(label.truncated || label.lines.length === 0) && <title>{name}</title>}
        <rect class="scheme-block" x={n.x0} y={n.by0} width={NODE_WIDTH} height={h} rx={BLOCK_RADIUS} />
        <SvgIcon href={c.a.icon(n)} x={ix} y={iy} size={icon} />
        {pill && (
          <g class="scheme-pill" aria-hidden="true">
            <rect x={pill.x} y={pill.y} width={pill.w} height={pill.h} rx={pill.h / 2} />
            <text x={pill.x + pill.w / 2} y={pill.y + pill.h / 2} dy="0.35em" text-anchor="middle">{pillText}</text>
          </g>
        )}
        {label.lines.length > 0 && (
          <>
            <rect
              class="scheme-label-bg"
              x={tx - LABEL_PAD}
              y={round1(top - LABEL_PAD)}
              width={round1(label.width + 2 * LABEL_PAD)}
              height={round1(label.height + 2 * LABEL_PAD)}
              rx={4}
            />
            <text class="scheme-label" x={tx} y={round1(top)}>
              {label.lines.map((l, i) => {
                const lh = lineHeight(l.kind);
                const ty = round1(y + lh / 2);
                y += lh;
                if (l.kind === "action") return null;
                return (
                  <tspan key={i} x={tx} y={ty} dy="0.35em" class={l.kind === "main" ? undefined : l.kind === "sub" ? "scheme-sub" : "strong"}>
                    {l.text}
                    {l.badges?.recycling && <tspan class="scheme-badge"> ♻</tspan>}
                    {l.badges?.dlc && <tspan class="scheme-badge"> · {l.badges.dlc}</tspan>}
                  </tspan>
                );
              })}
            </text>
            {action && (() => {
              const idx = label.lines.findIndex((l) => l.kind === "action");
              if (idx < 0) return null;
              const al = label.lines[idx]!;
              const by = round1(top + label.lines.slice(0, idx).reduce((s, l) => s + lineHeight(l.kind), 0) + (ACTION_HEIGHT - ACTION_BTN_H) / 2 + 2);
              const run = (e: Event) => {
                e.preventDefault();
                e.stopPropagation();
                action.onClick();
              };
              return (
                <g
                  class="scheme-action"
                  role="button"
                  tabindex={0}
                  onClick={run}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") run(e);
                    else e.stopPropagation();
                  }}
                >
                  <rect x={tx} y={by} width={round1(al.width)} height={ACTION_BTN_H} rx={5} />
                  <text x={round1(tx + ACTION_PAD)} y={round1(by + ACTION_BTN_H / 2)} dy="0.35em">{al.text}</text>
                </g>
              );
            })()}
          </>
        )}
      </g>
      {hc.card}
    </>
  );
}

function ChartLink({ c, l, dim, on }: { c: ChartCtx; l: LaidLink; dim: boolean; on: boolean }) {
  const path = joinedPath(l.path);
  const from = c.nodeById.get(l.source);
  const to = c.nodeById.get(l.target);
  const icon = c.a.linkIcon(l);
  const route = `${from ? c.a.name(from) : l.source} → ${to ? c.a.name(to) : l.target}`;
  const hc = useHoverCard(
    () => (
      <div class="hcard-body">
        <div class="hcard-head">
          {icon && <img class="icon" src={import.meta.env.BASE_URL + icon} width={32} height={32} alt="" />}
          <strong>{c.a.linkName(l)}</strong>
        </div>
        <p class="hcard-row num">{c.a.linkValue(l)}</p>
        {c.a.linkExtra?.(l)}
        <p class="hcard-sub">{route}</p>
      </div>
    ),
  );
  const { ref, tabIndex, ...handlers } = hc.trigger;
  return (
    <>
      <path d={path} fill="none" stroke="var(--bg)" stroke-opacity={dim ? 0.1 : 0.65}
        stroke-width={l.width + 1} pointer-events="none" />
      <path
        data-link={l.index}
        role="button"
        aria-label={`${c.a.linkName(l)}, ${route}, ${c.a.linkValue(l)}`}
        ref={ref as preact.Ref<SVGPathElement>}
        tabindex={tabIndex}
        {...(handlers as Record<string, unknown>)}
        class={["scheme-link", c.a.linkClass(l), l.long ? "long" : "", dim ? "dim" : "", on ? "on" : ""].filter(Boolean).join(" ")}
        d={path}
        stroke-width={l.width}
        onClick={(e) => {
          e.stopPropagation();
          hc.trigger.onClick();
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          if (!e.repeat) (hc.open ? hc.hide : hc.show)();
        }}
      />
      {hc.card}
    </>
  );
}

export interface SankeyViewProps {
  t: Dict;
  model: SankeyModel;
  adapter: SchemeAdapter;
  /** От чего зависят подписи узлов (язык, режим названий…): при смене — новая раскладка. Адаптер может меняться чаще (карточки). */
  labelDeps: readonly unknown[];
  /** aria-label всей схемы по готовой раскладке. */
  ariaLabel: (layout: SankeyLayout) => string;
  /** Подпись окна «Развернуть». */
  dialogLabel: string;
  /** Элементы слева от «Развернуть» (переключатель воды). */
  options?: ComponentChildren;
  /** Под схемой: примечания и легенды. */
  footer?: ComponentChildren;
  /** Размер до первого замера (отрисовка в строку в тестах); narrow по умолчанию — ширина < 900 px. */
  initialSize?: { width: number; height: number; narrow?: boolean };
  class?: string;
}

/** Схема-Sankey: раскладка под окно, выделение связанных узлов по щелчку, Esc, «Развернуть», список лент для скринридера. */
export function SankeyView({ t, model, adapter, labelDeps, ariaLabel, dialogLabel, options, footer, initialSize, class: cls }: SankeyViewProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const expandBtn = useRef<HTMLButtonElement>(null);
  const [size, setSize] = useState<SchemeSize>(initialSize ? { narrow: initialSize.width < NARROW_WIDTH, ...initialSize } : DEFAULT_SIZE);
  const [hover, setHover] = useState<string | number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const adapterRef = useRef(adapter);
  adapterRef.current = adapter;

  // Ширина — контейнер; высота — окно ниже верха контейнера (в документе; развёрнуто — в окне), рамка — 2 px.
  // Узкое — окно, а не контейнер: при 1280 px контейнер рядом с панелью ввода ≈ 880 px, и прокрутки быть не должно.
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => {
      const width = el.clientWidth;
      // Обычный режим — почти вся высота окна (страница прокручивается, внутренняя полоса нужна реже); «Развернуть» — окно ниже верха.
      const height = expanded
        ? Math.max(MIN_SCHEME_HEIGHT, Math.floor(window.innerHeight - el.getBoundingClientRect().top - 2 - 12))
        : Math.max(MIN_SCHEME_HEIGHT, Math.floor(window.innerHeight - 60));
      const narrow = window.innerWidth < NARROW_WIDTH;
      setSize((s) => (s.width === width && s.height === height && s.narrow === narrow ? s : { width, height, narrow }));
    };
    measure();
    window.addEventListener("resize", measure);
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    ro?.observe(el);
    return () => {
      window.removeEventListener("resize", measure);
      ro?.disconnect();
    };
  }, [expanded]);

  // Развёрнуто: страница под оверлеем не прокручивается.
  useEffect(() => {
    if (!expanded) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [expanded]);

  const layout = useMemo(
    () => layoutSankey(model, size.width, size.height, size.narrow, (n) => labelWidth(adapterRef.current.lines(n, expanded))),
    [model, size, expanded, ...labelDeps],
  );

  // Выделение снимается при смене схемы (узла может не стать). Esc: сначала подсказка, затем выделение, затем «Развернуть».
  useEffect(() => { setSelected(null); setHover(null); }, [model]);
  useEffect(() => {
    if (selected === null && !expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector(".hcard")) return;
      setHover(null);
      if (selected !== null) setSelected(null);
      else {
        setExpanded(false);
        expandBtn.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selected, expanded]);

  const nodeById = new Map(layout.nodes.map((n) => [n.id, n]));
  const c: ChartCtx = { a: adapter, height: layout.height, nodeById };
  // Не затемнять схему, пока указатель просто пересекает ленты.
  const [preview, setPreview] = useState<string | number | null>(null);
  useEffect(() => {
    if (hover === null) { setPreview(null); return; }
    const timer = setTimeout(() => setPreview(hover), 360);
    return () => clearTimeout(timer);
  }, [hover]);
  const hi = useMemo(() => {
    if (selected !== null) return connected(layout, selected);
    if (preview === null) return null;
    const nodes = new Set<string>();
    const links = new Set<number>();
    for (const l of layout.links) {
      if (preview !== l.index && preview !== l.source && preview !== l.target) continue;
      nodes.add(l.source);
      nodes.add(l.target);
      links.add(l.index);
    }
    return links.size ? { nodes, links } : null;
  }, [layout, selected, preview]);
  const select = (id: string) => setSelected((s) => (s === id ? null : id));
  const lines = new Map(layout.nodes.map((n) => [n.id, adapter.lines(n, expanded)]));
  const limits = labelLimits(layout);
  // Ленты через несколько колонок — первыми (под остальными).
  const drawLinks = [...layout.links].sort((a, b) => Number(b.long) - Number(a.long) || a.index - b.index);
  const toggleExpanded = () => setExpanded((e) => !e);
  const base = cls ? `scheme ${cls}` : "scheme";

  return (
    <div class={expanded ? `${base} scheme-expanded` : base} {...(expanded ? { role: "dialog", "aria-modal": "true", "aria-label": dialogLabel } : {})}>
      <div class="scheme-options">
        {options}
        <button ref={expandBtn} type="button" class="btn scheme-expand" aria-expanded={expanded} onClick={toggleExpanded}>
          {expanded ? t.schemeCollapse : t.schemeExpand}
        </button>
      </div>
      <div class="scheme-wrap" ref={wrap} style={layout.height > size.height ? { maxHeight: `${size.height + 2}px` } : undefined}>
        <svg
          class={hi ? "scheme-svg has-selection" : "scheme-svg"}
          width={layout.width}
          height={layout.height}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          role="group"
          aria-label={ariaLabel(layout)}
          onPointerOver={(e) => {
            if (e.pointerType === "touch") return;
            const el = (e.target as Element).closest("[data-node],[data-link]");
            setHover(el ? el.getAttribute("data-node") ?? Number(el.getAttribute("data-link")) : null);
          }}
          onPointerLeave={() => setHover(null)}
          onClick={() => setSelected(null)}
        >
          <g class="scheme-links">
            {drawLinks.map((l) => (
              <ChartLink key={l.index} c={c} l={l} dim={hi !== null && !hi.links.has(l.index)} on={hi !== null && hi.links.has(l.index)} />
            ))}
          </g>
          <g class="scheme-nodes">
            {layout.nodes.map((n) => (
              <ChartNode
                key={n.id}
                c={c}
                n={n}
                lines={lines.get(n.id)!}
                maxLabel={limits.get(n.id) ?? 0}
                icon={layout.sizes.icon}
                dim={hi !== null && !hi.nodes.has(n.id)}
                selected={selected === n.id}
                onSelect={select}
              />
            ))}
          </g>
        </svg>
      </div>
      <ul class="sr-only" aria-label={t.schemeFlowsTitle}>
        {layout.nodes.filter(n => n.balance && !n.inPerDay).map(n =>
          <li key={n.id}>{adapter.name(n)} · {n.surplusOnly ? t.resColSurplus : t.schemeUsedUp}</li>)}
        {layout.links.map((l) => {
          const from = nodeById.get(l.source);
          const to = nodeById.get(l.target);
          return (
            <li key={l.index}>
              {adapter.linkName(l)}: {from ? adapter.name(from) : l.source} → {to ? adapter.name(to) : l.target}, {adapter.linkValue(l)}
            </li>
          );
        })}
      </ul>
      {footer}
    </div>
  );
}

// --- Схема ресурсов ----------------------------------------------------------------------------------------------

/** Значение ленты: у ленты «линия → техника» — «≈ 0,99 шт/сут (30 шт/мес)», у остальных — поток с единицей. */
function linkValue(c: Pick<Ctx, "t" | "lang" | "data" | "vehicles">, l: Pick<LaidLink, "resource" | "perDay" | "vehicle">): string {
  if (l.vehicle) return c.vehicles?.get(l.vehicle.model)?.linkText ?? valueText(c, l.resource, l.perDay);
  return valueText(c, l.resource, l.perDay);
}

export interface SchemeProps {
  t: Dict;
  lang: Lang;
  data: GameData;
  result: ChainResult;
  /** Карточки зданий (те же, что в таблице): id здания → карточка. */
  cards: Record<string, BuildingCard | undefined>;
  nameMode: BuildingNameMode;
  showWater: boolean;
  onShowWater: (v: boolean) => void;
  /** Размер до первого замера (отрисовка в строку в тестах); narrow по умолчанию — ширина < 900 px. */
  initialSize?: { width: number; height: number; narrow?: boolean };
  /** Цели-техника: подписи узлов и лент, карточка модели. */
  vehicles?: SchemeVehicles;
}

export function Scheme({ t, lang, data, result, cards, nameMode, showWater, onShowWater, initialSize, vehicles }: SchemeProps) {
  const uid = useId();
  const hasBuildings = Object.keys(result.buildings).length > 0;
  const [hideSurplus, setHideSurplus] = useState(false);
  const full: SankeyModel = useMemo(() => sankeyModel(result, data, { showWater }), [result, data, showWater]);
  const labels = useMemo(() => buildingLabels(data, lang), [data, lang]);
  const kinds = useMemo(() => new Map(full.nodes.map(n => [n.id, n.kind])), [full]);
  const surplusGoals = useMemo(() => new Set(full.nodes.filter(n => n.surplusOnly).map(n => n.id)), [full]);
  const model = useMemo(() => hideSurplus ? withoutSurplus(full) : full, [full, hideSurplus]);
  const vehMap = useMemo(() => new Map((vehicles?.outputs ?? []).map((v) => [v.model, v])), [vehicles?.outputs]);
  const branchOff = useMemo(() => new Set(Object.values(result.nodes).filter((n) => n.isStock).map((n) => n.resource)), [result]);
  const groupOf = useMemo(() => {
    const m = new Map<string, ResourceGroup>();
    for (const [g, ids] of Object.entries(resourceGroups(data)) as [ResourceGroup, string[]][]) for (const id of ids) m.set(id, g);
    return m;
  }, [data]);

  if (!hasBuildings) {
    return (
      <div class="scheme">
        <p class="muted">{t.noBuildings}</p>
      </div>
    );
  }

  const base = { t, lang, data, labels, cards, nameMode, branchOff, vehicles: vehMap, ...(vehicles?.card ? { vehicleCard: vehicles.card } : {}) };
  const ctx = (expanded: boolean): Ctx => ({ ...base, expanded });
  const flowOf = (l: LaidLink): FlowClass => (l.unit === "m3" ? "water" : (groupOf.get(l.resource) ?? "intermediate"));
  const adapter: SchemeAdapter = {
    name: (n) => nodeName(ctx(false), n),
    icon: (n) => iconOf(ctx(false), n),
    lines: (n, expanded) => nodeLines(ctx(expanded), n),
    card: (n) => {
      const c = ctx(false);
      const card = n.kind === "building" ? cards[n.buildingId!] : undefined;
      if (card && n.mines) {
        // Шахты нескольких типов: под карточкой разбивка по типам — название и число.
        return (
          <>
            <BuildingCardView t={t} c={card} load={loadText(c, n.load)} />
            <MineTypes mines={n.mines} labels={labels} lang={lang} />
          </>
        );
      }
      if (card) return <BuildingCardView t={t} c={card} load={loadText(c, n.load)} />;
      const vcard = n.model !== undefined ? vehicles?.card?.(n.model) : undefined;
      if (vcard) return <VehicleCardView t={t} c={vcard} />;
      return <NodeCard c={c} n={n} />;
    },
    pill: (n) => (n.kind === "building" ? `×${n.built ?? 0}` : undefined),
    linkClass: (l) => {
      const source = kinds.get(l.source);
      const target = kinds.get(l.target);
      if (l.unit === "m3") return "flow-water";
      if (target === "surplus" || surplusGoals.has(l.target)) return "flow-surplus";
      if (source === "stock" || source === "import") return "flow-" + source;
      return target === "target" ? "flow-product" : "flow-" + flowOf(l);
    },
    linkName: (l) => (l.vehicle ? (vehMap.get(l.vehicle.model)?.name ?? l.vehicle.model) : resourceName(data, l.resource, lang)),
    linkValue: (l) => linkValue(base, l),
    linkIcon: (l) => (l.vehicle ? vehMap.get(l.vehicle.model)?.icon : data.resources[l.resource]?.icon),
    linkExtra: (l) => (l.vehicle ? <p class="hcard-sub">{fill(t.schemeVehicleWidth, { value: massText(l.vehicle.massPerDay, lang) })}</p> : null),
  };

  const toggle = (
    <span class="switch-with-mark"><label class="switch">
      <input
        type="checkbox"
        role="switch"
        checked={model.showWater}
        disabled={model.waterForced}
        aria-describedby={`${uid}-water`}
        onChange={(e) => onShowWater((e.currentTarget as HTMLInputElement).checked)}
      />
      <span class="switch-track" aria-hidden="true" />
      <span>{t.schemeShowWater}</span>
      <span id={`${uid}-water`} class="sr-only">{model.waterForced ? t.schemeShowWaterForced : t.schemeShowWaterHint}</span>
    </label><InfoTip text={model.waterForced ? t.schemeShowWaterForced : t.schemeShowWaterHint} label={t.schemeShowWater} /></span>
  );

  return (
    <SankeyView
      t={t}
      model={model}
      adapter={adapter}
      labelDeps={[t, lang, data, labels, nameMode, vehMap]}
      ariaLabel={(layout) => {
        const buildingsShown = layout.nodes.reduce((s, n) => s + (n.kind === "building" ? (n.built ?? 0) : 0), 0);
        return fill(t.schemeLabel, { buildings: formatBuildings(buildingsShown, lang), flows: layout.links.length });
      }}
      dialogLabel={t.tabScheme}
      options={<>
        {toggle}
        {full.nodes.some(n => n.kind === "surplus") && (
          <label class="switch">
            <input type="checkbox" role="switch" checked={hideSurplus} onChange={e => setHideSurplus(e.currentTarget.checked)} />
            <span class="switch-track" aria-hidden="true" />
            <span>{t.schemeHideSurplus}</span>
          </label>
        )}
        <HelpLink t={t} topic="scheme" />
      </>}
      {...(initialSize ? { initialSize } : {})}
      footer={
        <>
          {(model.waterScale < 1 || model.hiddenBuildings > 0) && (
            <div class="scheme-notes">
              {model.waterScale < 1 && <p class="table-legend">{fill(t.schemeWaterScale, { x: formatSignificant(1 / model.waterScale, 2, lang) })}</p>}
              {model.hiddenBuildings > 0 && <p class="table-legend">{fill(t.schemeHiddenWater, { buildings: formatBuildings(model.hiddenBuildings, lang) })}</p>}
            </div>
          )}
          <p class="table-legend">{t.schemeWidthNote}</p>
          <p class="table-legend">{t.schemeHelp}</p>
        </>
      }
    />
  );
}
