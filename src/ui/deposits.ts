// Залежи по шахтам на панели «Параметры»: состояние полей (строки, как ввёл пользователь), перевод в хранилище и в расчёт,
// правка, сводка строки и разбивка для таблицы и карточек. Чистые функции, без DOM.
import { resolveMachines, type MachineChoice, type DepositMachine, buildingDlc, depositTypes, dlcEnabled, outputWorkers, producersOf, professorsOf, usesDepositQuality, type Deposits, type DlcId, type GameData, type NodeDeposits } from "../core";
import { dicts, fill, type Lang } from "../i18n";
import { formatInt, formatNumber, formatPercent, formatTons } from "./format";
import { buildingLabels, type Dlc, isSelectable, resourceName, shortUnit, vehicleName } from "./names";
import { machineOptions, type MachineOption } from "./machineCards";
import { choiceStatus } from "./mods/pending";
import type { SavedDeposits } from "./storage";

/** Одна залежь в полях: «шахт» и «%». */
export interface DepositGroupInput {
  count: string;
  quality: string;
  /** Модель машины группы (S-51); нет или "" — «как в Настройках». */
  noWorkers?: boolean;
  machine?: DepositMachine;
}

/** Залежи одного типа в полях; rest "" — общее богатство. */
export interface DepositInput {
  groups: DepositGroupInput[];
  rest: string;
  /** Модель машины «остальных» шахт; нет или "" — «как в Настройках». */
  restNoWorkers?: boolean;
  restMachine?: DepositMachine;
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
    out[id] = {
      groups: d.groups.map((g) => ({ count: String(g.count), quality: String(g.quality), ...(g.noWorkers !== undefined ? { noWorkers: g.noWorkers } : {}), ...(g.machine ? { machine: g.machine } : {}) })),
      rest: d.rest === undefined ? "" : String(d.rest),
      ...(d.restNoWorkers !== undefined ? { restNoWorkers: d.restNoWorkers } : {}), ...(d.restMachine ? { restMachine: d.restMachine } : {}),
    };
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
      return count !== null && quality !== null ? [{ count, quality, ...(g.noWorkers !== undefined ? { noWorkers: g.noWorkers } : {}), ...(g.machine ? { machine: g.machine } : {}) }] : [];
    });
    const rest = parsePct(d.rest);
    if (groups.length === 0 && rest === null && d.restNoWorkers === undefined && !d.restMachine) continue;
    out[id] = { groups, ...(rest === null ? {} : { rest }), ...(d.restNoWorkers !== undefined ? { restNoWorkers: d.restNoWorkers } : {}), ...(d.restMachine ? { restMachine: d.restMachine } : {}) };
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
      if (count !== null && quality !== null) groups.push({ count, quality: quality / 100, ...(g.noWorkers !== undefined ? { noWorkers: g.noWorkers } : {}), ...(g.machine ? { machine: g.machine } : {}) });
      else invalid = true;
    }
    const rest = d.rest.trim() === "" ? undefined : parsePct(d.rest);
    if (rest === null) {
      e.rest = true;
      invalid = true;
    }
    errors[id] = e;
    if (groups.length === 0 && (rest === undefined || rest === null) && d.restNoWorkers === undefined && !d.restMachine) continue;
    deposits[id] = { groups, ...(rest === undefined || rest === null ? {} : { rest: rest / 100 }), ...(d.restNoWorkers !== undefined ? { restNoWorkers: d.restNoWorkers } : {}), ...(d.restMachine ? { restMachine: d.restMachine } : {}) };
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

/**
 * Ресурсы, у которых цель задана числом зданий (S-50, вариант (г)): залежи этих ресурсов не используются.
 * Две строки одного ресурса сливаются в одну (S-15): «N зданий» + «N зданий» остаётся в зданиях, а «зданий» + «т/день» становится «т/день» —
 * поэтому в зданиях только ресурсы, у которых все строки в зданиях.
 */
export function buildingTargetResources(targets: readonly { resource: string; targetMode: string }[]): Set<string> {
  const out = new Set<string>();
  for (const tg of targets) if (tg.targetMode === "buildings") out.add(tg.resource);
  for (const tg of targets) if (tg.targetMode !== "buildings") out.delete(tg.resource);
  return out;
}

/** Задано ли что-то у типа (хоть одна залежь, «остальные» или их машина). */
export const isDepositSet = (d: DepositInput | undefined): boolean => d !== undefined && (d.groups.length > 0 || d.rest.trim() !== "" || d.restNoWorkers !== undefined || !!d.restMachine);

/**
 * Рецепт настроек для цепочки: тип шахты с заданными залежами важнее производителя по умолчанию из настроек —
 * такие ресурсы из рецепта настроек убираются. Выбор в таблице или панели (переопределение цепочки) важнее залежей.
 */
export function withoutDepositResources(data: GameData, settingsRecipe: Record<string, string>, deposits: Deposits): Record<string, string> {
  const keep = Object.entries(settingsRecipe).filter(([r]) => depositTypes(producersOf(data, r, { includeObsolete: true }), r, deposits).length === 0);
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

/** «Остальные шахты»: модель машины ("" — как в Настройках). */
export const setRestMachine = (input: DepositsInput, id: string, machine: DepositMachine): DepositsInput => {
  const { restMachine: _drop, ...d } = entry(input, id);
  return put(input, id, machine === "" ? d : { ...d, restMachine: machine });
};

/** Машина залежи index ("" — как в Настройках). */
export const setGroupMachine = (input: DepositsInput, id: string, index: number, machine: DepositMachine): DepositsInput => {
  const d = entry(input, id);
  return put(input, id, {
    ...d,
    groups: d.groups.map((g, i) => {
      if (i !== index) return g;
      const { machine: _drop, ...rest } = g;
      return machine === "" ? rest : { ...rest, machine };
    }),
  });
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
export function setDepositStaff(input: DepositsInput, id: string, index: number | null, value: boolean | undefined) {
  const d = entry(input, id);
  if (index === null) {
    const { restNoWorkers, ...base } = d;
    return put(input, id, value === undefined ? base : { ...base, restNoWorkers: value });
  }
  return put(input, id, { ...d, groups: d.groups.map((g, i) => {
    if (i !== index) return g;
    const { noWorkers, ...base } = g;
    return value === undefined ? base : { ...base, noWorkers: value };
  }) });
}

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
function machineNames(choice: DepositMachine, name: (id: string) => string) {
  return typeof choice === "string" ? name(choice) : choice.map(id => id ? name(id) : "—").join(" / ");
}

export function depositSummary(d: DepositInput | undefined, general: string, lang: Lang, machineName?: (id: string) => string): string {
  const t = dicts[lang];
  const parts: string[] = [];
  // Название машины — только у залежей со своей машиной (S-51).
  const own = (id: DepositMachine | undefined) => (id && machineName ? " · " + machineNames(id, machineName) : "");
  for (const g of d?.groups ?? []) {
    const count = parseCount(g.count);
    const quality = parsePct(g.quality);
    if (count !== null && quality !== null) parts.push(`${formatNumber(count, 0, lang)} × ${pctText(quality, lang)}${own(g.machine)}`);
  }
  const rest = parsePct(d?.rest ?? "") ?? parsePct(general);
  if (rest !== null) parts.push(fill(t.depositsRestShort, { value: pctText(rest, lang) }) + own(d?.restMachine));
  return parts.join(", ");
}

/**
 * Разбивка узла для таблицы: «2 × 80 % · 1 × 40 % · +1 × 60 %» (дополнительных нет — без «+»).
 * Только rest — «3 × 60 %».
 */
export function depositBreakdown(nd: NodeDeposits, lang: Lang, buildingId?: string): string {
  // Узел с залежами нескольких типов (S-49): у строки типа — только его шахты.
  const mine = (id: string) => buildingId === undefined || id === buildingId;
  const parts = nd.groups.filter((g) => mine(g.buildingId)).map((g) => `${formatNumber(g.count, 0, lang)} × ${formatPercent(g.quality, lang)}`);
  if (nd.extra.count > 0 && mine(nd.extra.buildingId)) parts.push(`${parts.length > 0 ? "+" : ""}${formatNumber(nd.extra.count, 0, lang)} × ${formatPercent(nd.extra.quality, lang)}`);
  return parts.join(" · ");
}

/** Строка разбивки в карточке: «2 × 80 %» и выпуск этих шахт в день «240,00 т». */
export interface DepositLine {
  text: string;
  output: string;
  /** Название своей машины группы (S-51); нет — техника из Настроек. */
  machine?: string;
}

export function depositLines(nd: NodeDeposits, data: GameData, resource: string, lang: Lang, buildingId?: string): DepositLine[] {
  const mine = (id: string) => buildingId === undefined || id === buildingId;
  const unit = shortUnit(data, resource, lang);
  const line = (prefix: string, g: { count: number; quality: number; outPerBuilding: number; machine?: DepositMachine }): DepositLine => ({
    text: `${prefix}${formatNumber(g.count, 0, lang)} × ${formatPercent(g.quality, lang)}`,
    output: `${formatTons(g.count * g.outPerBuilding, lang)} ${unit}`,
    ...(g.machine !== undefined ? { machine: machineNames(g.machine, id => vehicleName(data, id, lang)) } : {}),
  });
  const out = nd.groups.filter((g) => mine(g.buildingId)).map((g) => line("", g));
  if (nd.extra.count > 0 && mine(nd.extra.buildingId)) out.push(line(out.length > 0 ? "+" : "", nd.extra));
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
  /** «2 × 80 %, 1 × 40 %, остальные 60 %»; у залежи со своей машиной — « · название». */
  summary: string;
  /** Машины для выбора (здание считает технику; навык по убыванию); нет — выбора нет. */
  machines?: MachineOption[];
  defaultNoWorkers?: boolean;
  slots?: string[];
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
  /** id типов из unused, у которых причина — цель «N зданий» (а не выбор другого здания). */
  byTarget: ReadonlySet<string> = new Set(),
  choices: Record<string, MachineChoice> = {},
): DepositsView {
  const t = dicts[lang];
  const labels = buildingLabels(data, lang);
  const row = (id: string, inChain: boolean): DepositRowView => {
    const b = data.buildings[id]!;
    const l = labels[id] ?? { name: id, title: id };
    const r = unused[id];
    const machines = machineOptions(data, b, lang);
    const base = resolveMachines(data, id, choices[id]);
    return {
      id, name: l.short, workers: formatInt(outputWorkers(b), lang), ...(professorsOf(b) > 0 ? { professors: formatInt(professorsOf(b), lang) } : {}), title: l.title, ...(l.dlc ? { dlc: l.dlc } : {}), ...(l.horse ? { horse: true } : {}), ...(b.icon ? { icon: b.icon } : {}),
      inChain,
      ...(!dlcEnabled(buildingDlc(b), dlcs) ? { needsDlc: buildingDlc(b)! } : {}),
      ...(r !== undefined ? { unused: fill(byTarget.has(id) ? t.depositsUnusedTarget : t.depositsUnused, { resource: resourceName(data, r, lang) }) } : {}),
      ...(b.typeToken === "TYPE_MINE_WOOD" ? { forestry: t.depositsForestry } : {}),
      summary: depositSummary(input[id], general, lang, (m) => vehicleName(data, m, lang)),
      ...(machines.length > 0 ? { machines, slots: base?.slots ?? [], defaultNoWorkers: base?.noWorkers ?? false } : {}),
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
