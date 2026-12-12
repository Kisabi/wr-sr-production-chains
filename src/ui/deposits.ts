// Залежи по шахтам на панели «Параметры»: состояние полей (строки, как ввёл пользователь), перевод в хранилище и в расчёт,
// правка, сводка строки и разбивка для таблицы и карточек. Чистые функции, без DOM.
import { buildingDlc, depositProducer, dlcEnabled, outputWorkers, producersOf, professorsOf, usesDepositQuality, type Deposits, type DlcId, type GameData, type NodeDeposits } from "../core";
import { dicts, fill, type Lang } from "../i18n";
import { formatInt, formatNumber, formatPercent, formatTons } from "./format";
import { buildingLabels, type Dlc, isSelectable, resourceName, shortUnit } from "./names";
import { choiceStatus } from "./mods/pending";
import type { SavedDeposits } from "./storage";

/** Одна залежь в полях: «шахт» и «%». */
export interface DepositGroupInput {
  count: string;
  quality: string;
}

/** Залежи одного типа в полях; rest "" — общее богатство. */
export interface DepositInput {
  groups: DepositGroupInput[];
  rest: string;
}

/** id здания → поля. Хранит и id модов, которых нет в данных («в ожидании»): они не показываются и в расчёт не идут. */
export type DepositsInput = Record<string, DepositInput>;

const num = (raw: string): number => (raw.trim() === "" ? NaN : Number(raw));
/** Шахт: целое ≥ 1. */
export const parseCount = (raw: string): number | null => {
  const v = num(raw);
  return Number.isInteger(v) && v >= 1 ? v : null;
};
/** Богатство, %: 0–100. */
export const parsePct = (raw: string): number | null => {
  const v = num(raw);
  return Number.isFinite(v) && v >= 0 && v <= 100 ? v : null;
};

export function depositsFromSaved(s: SavedDeposits | undefined): DepositsInput {
  const out: DepositsInput = {};
  for (const [id, d] of Object.entries(s ?? {})) {
    out[id] = { groups: d.groups.map((g) => ({ count: String(g.count), quality: String(g.quality) })), rest: d.rest === undefined ? "" : String(d.rest) };
  }
  return out;
}

/** В хранилище — только верные группы и верное rest; тип без них не пишется. */
export function depositsToSaved(input: DepositsInput): SavedDeposits {
  const out: SavedDeposits = {};
  for (const [id, d] of Object.entries(input)) {
    const groups = d.groups.flatMap((g) => {
      const count = parseCount(g.count);
      const quality = parsePct(g.quality);
      return count !== null && quality !== null ? [{ count, quality }] : [];
    });
    const rest = parsePct(d.rest);
    if (groups.length === 0 && rest === null) continue;
    out[id] = rest === null ? { groups } : { groups, rest };
  }
  return out;
}

/** Неверные поля одного типа (подсвечиваются). */
export interface DepositErrors {
  groups: { count: boolean; quality: boolean }[];
  rest: boolean;
}

/** Типы, которые участвуют в расчёте и показе: есть в данных и зависят от богатства (usesDepositQuality). */
export const isDepositBuilding = (data: GameData, id: string): boolean => {
  const b = data.buildings[id];
  return b !== undefined && usesDepositQuality(b);
};

/**
 * Поля → вход расчёта (богатство 0–1). Только здания из данных с usesDepositQuality; неизвестные id пропускаются.
 * invalid — хоть одно поле неверно: расчёт держит прошлый результат, как при неверном годе.
 */
export function resolveDeposits(data: GameData, input: DepositsInput): { deposits: Deposits; errors: Record<string, DepositErrors>; invalid: boolean } {
  const deposits: Deposits = {};
  const errors: Record<string, DepositErrors> = {};
  let invalid = false;
  for (const [id, d] of Object.entries(input)) {
    if (!isDepositBuilding(data, id)) continue;
    const e: DepositErrors = { groups: [], rest: false };
    const groups: Deposits[string]["groups"] = [];
    for (const g of d.groups) {
      const count = parseCount(g.count);
      const quality = parsePct(g.quality);
      e.groups.push({ count: count === null, quality: quality === null });
      if (count !== null && quality !== null) groups.push({ count, quality: quality / 100 });
      else invalid = true;
    }
    const rest = d.rest.trim() === "" ? undefined : parsePct(d.rest);
    if (rest === null) {
      e.rest = true;
      invalid = true;
    }
    errors[id] = e;
    if (groups.length === 0 && (rest === undefined || rest === null)) continue;
    deposits[id] = rest === undefined || rest === null ? { groups } : { groups, rest: rest / 100 };
  }
  return { deposits, errors, invalid };
}

/**
 * Сверка с данными: залежи шахты, которой нет в данных, удаляются, если это id vanilla / dlc3 / cwc (здание пропало после патча);
 * у модов — «в ожидании», остаются (mods/pending.ts). Ничего не убрано → тот же объект.
 */
export function pruneDepositsInput(data: GameData, input: DepositsInput): DepositsInput {
  const keep = Object.entries(input).filter(([id]) => choiceStatus(data, id, (x) => x in data.buildings) !== "drop");
  return keep.length === Object.keys(input).length ? input : Object.fromEntries(keep);
}

/** Задано ли что-то у типа (хоть одна залежь или «остальные»). */
export const isDepositSet = (d: DepositInput | undefined): boolean => d !== undefined && (d.groups.length > 0 || d.rest.trim() !== "");

/**
 * Рецепт настроек для цепочки: тип шахты с заданными залежами важнее производителя по умолчанию из настроек —
 * такие ресурсы из рецепта настроек убираются. Выбор в таблице или панели (переопределение цепочки) важнее залежей.
 */
export function withoutDepositResources(data: GameData, settingsRecipe: Record<string, string>, deposits: Deposits): Record<string, string> {
  const keep = Object.entries(settingsRecipe).filter(([r]) => depositProducer(producersOf(data, r, { includeObsolete: true }), r, deposits) === undefined);
  return keep.length === Object.keys(settingsRecipe).length ? settingsRecipe : Object.fromEntries(keep);
}

// ---------------------------------------------------------------------------
// Правка
// ---------------------------------------------------------------------------

const entry = (input: DepositsInput, id: string): DepositInput => input[id] ?? { groups: [], rest: "" };

/** Без залежей и без «остальных» тип удаляется из состояния. */
const put = (input: DepositsInput, id: string, d: DepositInput): DepositsInput => {
  const next = { ...input };
  if (isDepositSet(d)) next[id] = d;
  else delete next[id];
  return next;
};

/** «+ залежь»: 1 шахта с общим богатством. */
export const addGroup = (input: DepositsInput, id: string, general: string): DepositsInput => {
  const d = entry(input, id);
  return put(input, id, { ...d, groups: [...d.groups, { count: "1", quality: general }] });
};

/** ✕: убрать залежь index. */
export const removeGroup = (input: DepositsInput, id: string, index: number): DepositsInput => {
  const d = entry(input, id);
  return put(input, id, { ...d, groups: d.groups.filter((_, i) => i !== index) });
};

export const setGroup = (input: DepositsInput, id: string, index: number, patch: Partial<DepositGroupInput>): DepositsInput => {
  const d = entry(input, id);
  return put(input, id, { ...d, groups: d.groups.map((g, i) => (i === index ? { ...g, ...patch } : g)) });
};

/** «Остальные шахты»: пусто — общее богатство. */
export const setRest = (input: DepositsInput, id: string, rest: string): DepositsInput => put(input, id, { ...entry(input, id), rest });

/** «Добавить шахту…»: тип с одной залежью (1 шахта, общее богатство). Уже есть — без изменений. */
export const addType = (input: DepositsInput, id: string, general: string): DepositsInput =>
  isDepositSet(input[id]) ? input : addGroup(input, id, general);

// ---------------------------------------------------------------------------
// Показ
// ---------------------------------------------------------------------------

/** «80 %» из процентов. */
const pctText = (pct: number, lang: Lang) => formatPercent(pct / 100, lang);

/**
 * Сводка строки: «2 × 80 %, 1 × 40 %, остальные 60 %». Неверные залежи пропускаются; «остальные» — rest,
 * а если пусто (или неверно) — общее богатство general (%; неверное общее — без «остальных»).
 */
export function depositSummary(d: DepositInput | undefined, general: string, lang: Lang): string {
  const t = dicts[lang];
  const parts: string[] = [];
  for (const g of d?.groups ?? []) {
    const count = parseCount(g.count);
    const quality = parsePct(g.quality);
    if (count !== null && quality !== null) parts.push(`${formatNumber(count, 0, lang)} × ${pctText(quality, lang)}`);
  }
  const rest = parsePct(d?.rest ?? "") ?? parsePct(general);
  if (rest !== null) parts.push(fill(t.depositsRestShort, { value: pctText(rest, lang) }));
  return parts.join(", ");
}

/**
 * Разбивка узла для таблицы: «2 × 80 % · 1 × 40 % · +1 × 60 %» (дополнительных нет — без «+»).
 * Только rest — «3 × 60 %».
 */
export function depositBreakdown(nd: NodeDeposits, lang: Lang): string {
  const parts = nd.groups.map((g) => `${formatNumber(g.count, 0, lang)} × ${formatPercent(g.quality, lang)}`);
  if (nd.extra.count > 0) parts.push(`${nd.groups.length > 0 ? "+" : ""}${formatNumber(nd.extra.count, 0, lang)} × ${formatPercent(nd.extra.quality, lang)}`);
  return parts.join(" · ");
}

/** Строка разбивки в карточке: «2 × 80 %» и выпуск этих шахт в день «240,00 т». */
export interface DepositLine {
  text: string;
  output: string;
}

export function depositLines(nd: NodeDeposits, data: GameData, resource: string, lang: Lang): DepositLine[] {
  const unit = shortUnit(data, resource, lang);
  const line = (prefix: string, g: { count: number; quality: number; outPerBuilding: number }): DepositLine => ({
    text: `${prefix}${formatNumber(g.count, 0, lang)} × ${formatPercent(g.quality, lang)}`,
    output: `${formatTons(g.count * g.outPerBuilding, lang)} ${unit}`,
  });
  const out = nd.groups.map((g) => line("", g));
  if (nd.extra.count > 0) out.push(line(nd.groups.length > 0 ? "+" : "", nd.extra));
  return out;
}

/** Строка блока «Залежи по шахтам». */
export interface DepositRowView {
  id: string;
  /** Название без « · N раб.» (2.2c, итерация 3): работники — во второй строке значком и числом. */
  name: string;
  /** Работники одного здания, «40»; с высшим образованием — professors, «+ 15» рядом. */
  workers: string;
  professors?: string;
  dlc?: Dlc;
  horse?: boolean;
  /** id здания — подсказка. */
  title: string;
  icon?: string;
  /** Шахта из текущей цепочки; false — задана вне цепочки (приглушена). */
  inChain: boolean;
  /** Здание выключенного DLC с заданными залежами или выбранное в цепочке: строка серая, метка «Нужен DLC …» (S-79). */
  needsDlc?: DlcId;
  /** Залежи заданы, но не используются: для ресурса выбрано другое здание. */
  unused?: string;
  /** Лесозаготовительная база (TYPE_MINE_WOOD): вывоз древесины лесовозами не моделируется — подсказка. */
  forestry?: string;
  /** «2 × 80 %, 1 × 40 %, остальные 60 %». */
  summary: string;
  input: DepositInput;
  errors?: DepositErrors;
}

/** Вариант «Добавить шахту…». */
export interface DepositMineOption {
  id: string;
  name: string;
  dlc?: Dlc;
  horse?: boolean;
  title: string;
  icon?: string;
}

export interface DepositsView {
  rows: DepositRowView[];
  /** Число типов с заданными залежами (заголовок блока). */
  setCount: number;
  /** Шахты, которых ещё нет в списке (для «Добавить шахту…»), по названию. */
  addOptions: DepositMineOption[];
}

/**
 * Строки блока: (а) шахты текущей цепочки — всегда, по названию; (б) типы с заданными залежами вне цепочки — ниже.
 * unused — ресурс → id производителя в цепочке для типов, чьи залежи не используются (выбрано другое здание).
 * Неизвестные id (нет в данных или не шахта) не показываются.
 */
export function depositsView(
  data: GameData,
  input: DepositsInput,
  chainIds: readonly string[],
  general: string,
  errors: Record<string, DepositErrors>,
  unused: Record<string, string>,
  lang: Lang,
  dlcs?: readonly DlcId[],
): DepositsView {
  const t = dicts[lang];
  const labels = buildingLabels(data, lang);
  const row = (id: string, inChain: boolean): DepositRowView => {
    const b = data.buildings[id]!;
    const l = labels[id] ?? { name: id, title: id };
    const r = unused[id];
    return {
      id, name: l.short, workers: formatInt(outputWorkers(b), lang), ...(professorsOf(b) > 0 ? { professors: formatInt(professorsOf(b), lang) } : {}), title: l.title, ...(l.dlc ? { dlc: l.dlc } : {}), ...(l.horse ? { horse: true } : {}), ...(b.icon ? { icon: b.icon } : {}),
      inChain,
      ...(!dlcEnabled(buildingDlc(b), dlcs) ? { needsDlc: buildingDlc(b)! } : {}),
      ...(r !== undefined ? { unused: fill(t.depositsUnused, { resource: resourceName(data, r, lang) }) } : {}),
      ...(b.typeToken === "TYPE_MINE_WOOD" ? { forestry: t.depositsForestry } : {}),
      summary: depositSummary(input[id], general, lang),
      input: input[id] ?? { groups: [], rest: "" },
      ...(errors[id] ? { errors: errors[id] } : {}),
    };
  };
  const byName = (a: DepositRowView, b: DepositRowView) => a.name.localeCompare(b.name, lang);
  const inChain = new Set(chainIds.filter((id) => isDepositBuilding(data, id)));
  const rows = [
    ...[...inChain].map((id) => row(id, true)).sort(byName),
    ...Object.keys(input).filter((id) => !inChain.has(id) && isDepositBuilding(data, id) && isDepositSet(input[id])).map((id) => row(id, false)).sort(byName),
  ];
  const listed = new Set(rows.map((r) => r.id));
  const addOptions = Object.values(data.buildings)
    // Шахты выключенных DLC в «Добавить шахту…» скрыты; уже заданные остаются строками (серыми, с меткой «Нужен DLC …»).
    .filter((b) => usesDepositQuality(b) && isSelectable(b) && !listed.has(b.id) && dlcEnabled(buildingDlc(b), dlcs))
    .map((b): DepositMineOption => {
      const l = labels[b.id]!;
      // Название без « · N раб.»: работники показаны справа в пункте списка (2.2c).
      return { id: b.id, name: l.short, title: l.title, ...(l.dlc ? { dlc: l.dlc } : {}), ...(l.horse ? { horse: true } : {}), ...(b.icon ? { icon: b.icon } : {}) };
    })
    .sort((a, b) => a.name.localeCompare(b.name, lang));
  const setCount = Object.keys(input).filter((id) => isDepositBuilding(data, id) && isDepositSet(input[id])).length;
  return { rows, setCount, addOptions };
}
