// Разбор позиционных аргументов `npm run chain`. Чистая функция: без fs и process.
//   новый формат: <res>:<значение>[b] [<res>:<значение>[b] ...] [год] [качество%]   (b — зданий, без суффикса — т/день)
//   старый формат: <res> <т/день> [год] [качество%]
//   залежи (в любом месте): dep:<buildingId>=<N>x<%>[@<vehicleId>][,<N>x<%>[@<vehicleId>]...]  rest:<buildingId>=<%>[@<vehicleId>]
//   режим ресурса (в любом месте): have:<ресурс>=<N|all> — «Уже есть» (т/день, м³/сут.; all — весь спрос), import:<ресурс> — «Импорт»
//   цель-техника (в любом месте): veh:<id модели>=<N>[m|y] — N штук в месяц (m, по умолчанию) или в год (y)
import type { VehiclePeriod } from "../../src/core/vehicleTarget";
import { DEFAULT_QUALITY, DEFAULT_YEAR, type SavedDeposits, type TargetMode } from "../../src/ui/storage";

export interface CliTarget {
  resource: string;
  mode: TargetMode;
  /** Зданий (целое ≥ 1) или т/день (> 0). */
  value: number;
}

export interface ChainArgs {
  targets: CliTarget[];
  year: number;
  /** Качество месторождения, % (0–100). */
  quality: number;
  /** Залежи по шахтам, богатство в % (как в хранилище сайта); нет аргументов dep:/rest: — {}. */
  deposits: SavedDeposits;
  /** «Уже есть»: ресурс → число (> 0) или "all". */
  existing: Record<string, number | "all">;
  /** «Импорт»: ресурсы, которые ввозятся целиком. */
  imports: string[];
  /** Цели-техника (veh:); нет аргументов — нет поля. */
  vehicles?: CliVehicle[];
}

/** Цель-техника из строки: модель, штук за период (> 0). Модель с каталогом не сверяется (это делает scripts/chain.ts). */
export interface CliVehicle {
  model: string;
  amount: number;
  period: VehiclePeriod;
}

export type ChainArgsResult = { ok: true; args: ChainArgs } | { ok: false; error: string };

/** Умолчания — как на сайте (одно место: ui/storage.ts). */
export const DEFAULT_CLI_YEAR = Number(DEFAULT_YEAR);
export const DEFAULT_CLI_QUALITY = Number(DEFAULT_QUALITY);
/** Как в интерфейсе: не больше 10 целей. */
export const MAX_CLI_TARGETS = 10;

/** «steel:2b», «steel:43.2»; id ресурса может содержать «:», поэтому делим по последнему. */
export function parseTargetArg(arg: string): CliTarget | string {
  const at = arg.lastIndexOf(":");
  const resource = arg.slice(0, at);
  let raw = arg.slice(at + 1);
  if (at <= 0 || raw === "") return `цель «${arg}»: ожидается <ресурс>:<значение>[b]`;
  const byBuildings = /b$/i.test(raw);
  if (byBuildings) raw = raw.slice(0, -1);
  const value = raw.trim() === "" ? NaN : Number(raw);
  if (byBuildings) {
    if (!Number.isInteger(value) || value < 1) return `цель «${arg}»: зданий должно быть целым ≥ 1`;
    return { resource, mode: "buildings", value };
  }
  if (!Number.isFinite(value) || value <= 0) return `цель «${arg}»: тонн в день должно быть > 0`;
  return { resource, mode: "perDay", value };
}

const isDepositArg = (a: string) => a.startsWith("dep:") || a.startsWith("rest:");
const isModeArg = (a: string) => a.startsWith("have:") || a.startsWith("import:");
const isVehicleArg = (a: string) => a.startsWith("veh:");

/** Как в интерфейсе: не больше 10 целей-техники (отдельно от целей-ресурсов). */
export const MAX_CLI_VEHICLES = 10;

/**
 * «veh:vanilla:personal_f125=30» — 30 шт в месяц, «=12y» — 12 шт в год, «=0.5m» — полштуки в месяц. id модели содержит «:»,
 * поэтому делим по последнему «=». Одна модель дважды — строки складываются в шт/сут на стороне расчёта (resolveVehicleTargets).
 */
export function parseVehicleArg(arg: string): CliVehicle | string {
  const body = arg.slice(4);
  const eq = body.lastIndexOf("=");
  const model = body.slice(0, eq);
  let raw = body.slice(eq + 1).trim();
  if (eq <= 0 || raw === "") return `«${arg}»: ожидается veh:<модель>=<N>[m|y]`;
  let period: VehiclePeriod = "month";
  if (/[my]$/i.test(raw)) {
    period = /y$/i.test(raw) ? "year" : "month";
    raw = raw.slice(0, -1);
  }
  const amount = raw.trim() === "" ? NaN : Number(raw);
  if (!Number.isFinite(amount) || amount <= 0) return `«${arg}»: штук за период должно быть > 0`;
  return { model, amount, period };
}

/**
 * Режимы ресурсов: «have:bauxite=50», «have:bauxite=all» («Уже есть»), «import:chemicals» («Импорт»). По одному режиму на ресурс:
 * повтор «have:» для того же ресурса заменяет значение, «have:» и «import:» для одного ресурса — ошибка. Ресурс не сверяется
 * с data.json (это делает scripts/chain.ts).
 */
export function parseModeArgs(args: readonly string[]): { existing: Record<string, number | "all">; imports: string[] } | string {
  const existing: Record<string, number | "all"> = {};
  const imports: string[] = [];
  for (const arg of args) {
    const isHave = arg.startsWith("have:");
    const body = arg.slice(isHave ? 5 : 7);
    if (!isHave) {
      if (body === "") return `«${arg}»: ожидается import:<ресурс>`;
      if (!imports.includes(body)) imports.push(body);
      continue;
    }
    const eq = body.indexOf("=");
    const resource = body.slice(0, eq);
    const value = body.slice(eq + 1);
    if (eq <= 0 || value === "") return `«${arg}»: ожидается have:<ресурс>=<число|all>`;
    if (value === "all") existing[resource] = "all";
    else {
      const n = Number(value);
      if (!Number.isFinite(n) || n <= 0) return `«${arg}»: «уже есть» — число > 0 или all, получено «${value}»`;
      existing[resource] = n;
    }
  }
  for (const r of imports) if (r in existing) return `ресурс «${r}»: нельзя одновременно have: и import: (один режим на ресурс)`;
  return { existing, imports };
}

/**
 * Аргументы залежей: «dep:vanilla:bauxite_mine=2x80@vanilla:truck,1x40» — группы (после «@» — модель машины группы, S-51; нет — как в Настройках) (шахт — целое ≥ 1, богатство 0–100 %),
 * «rest:vanilla:bauxite_mine=60@vanilla:truck» — богатство остальных шахт (после «@» — модель машины «остальных», как у dep:; нет — как в Настройках). Повтор dep: для одного здания добавляет группы, rest: — заменяет.
 * Существование здания не проверяется (это делает scripts/chain.ts по data.json).
 */
export function parseDepositArgs(args: readonly string[]): SavedDeposits | string {
  const out: SavedDeposits = {};
  for (const arg of args) {
    const isDep = arg.startsWith("dep:");
    const body = arg.slice(isDep ? 4 : 5);
    const eq = body.indexOf("=");
    const id = body.slice(0, eq);
    const value = body.slice(eq + 1);
    if (eq <= 0 || value === "") return `«${arg}»: ожидается ${isDep ? "dep:<здание>=<N>x<%>[@<машина>][,<N>x<%>...]" : "rest:<здание>=<%>[@<машина>]"}`;
    const entry = (out[id] ??= { groups: [] });
    if (!isDep) {
      const [pct, machine, ...extra] = value.split("@");
      if (extra.length > 0 || machine === "") return `«${arg}»: ожидается rest:<здание>=<%>[@<машина>]`;
      const rest = Number(pct);
      if (pct === "" || !(rest >= 0 && rest <= 100)) return `«${arg}»: богатство 0–100 %, получено «${pct}»`;
      entry.rest = rest;
      if (machine !== undefined) entry.restMachine = machine;
      continue;
    }
    for (const part of value.split(",")) {
      const [shape, machine, ...extra] = part.trim().split("@");
      if (extra.length > 0 || machine === "") return `«${arg}»: залежь «${part}» — ожидается <шахт>x<%>[@<машина>]`;
      const m = /^(\d+)x(\d+(?:\.\d+)?)%?$/i.exec(shape!);
      const count = m ? Number(m[1]) : NaN;
      const quality = m ? Number(m[2]) : NaN;
      if (!m || !Number.isInteger(count) || count < 1) return `«${arg}»: залежь «${part}» — ожидается <шахт>x<%>[@<машина>], шахт — целое ≥ 1`;
      if (!(quality <= 100)) return `«${arg}»: залежь «${part}» — богатство 0–100 %`;
      entry.groups.push({ count, quality, ...(machine !== undefined ? { machine } : {}) });
    }
  }
  return out;
}

export function parseChainArgs(all: readonly string[]): ChainArgsResult {
  const fail = (error: string): ChainArgsResult => ({ ok: false, error });
  const deposits = parseDepositArgs(all.filter(isDepositArg));
  if (typeof deposits === "string") return fail(deposits);
  const modeArgs = parseModeArgs(all.filter(isModeArg));
  if (typeof modeArgs === "string") return fail(modeArgs);
  const vehicles: CliVehicle[] = [];
  for (const a of all.filter(isVehicleArg)) {
    const v = parseVehicleArg(a);
    if (typeof v === "string") return fail(v);
    vehicles.push(v);
  }
  if (vehicles.length > MAX_CLI_VEHICLES) return fail(`не больше ${MAX_CLI_VEHICLES} целей-техники, получено ${vehicles.length}`);
  const withVehicles = vehicles.length > 0 ? { vehicles } : {};
  const positional = all.filter((a) => !isDepositArg(a) && !isModeArg(a) && !isVehicleArg(a));
  if (positional.length === 0 && vehicles.length === 0) return fail("не указана цель");

  let targets: CliTarget[];
  let rest: readonly string[];
  if (positional.length === 0 || positional[0]!.includes(":")) {
    targets = [];
    let i = 0;
    for (; i < positional.length && positional[i]!.includes(":"); i++) {
      const t = parseTargetArg(positional[i]!);
      if (typeof t === "string") return fail(t);
      targets.push(t);
    }
    rest = positional.slice(i);
  } else {
    // Старый формат: <res> <т/день>.
    const [resource, perDayArg] = positional;
    const perDay = perDayArg === undefined || perDayArg.trim() === "" ? NaN : Number(perDayArg);
    if (!(perDay > 0) || !Number.isFinite(perDay)) return fail(`тонн в день должно быть > 0, получено «${perDayArg ?? ""}»`);
    targets = [{ resource: resource!, mode: "perDay", value: perDay }];
    rest = positional.slice(2);
  }
  if (targets.length > MAX_CLI_TARGETS) return fail(`не больше ${MAX_CLI_TARGETS} целей, получено ${targets.length}`);

  const [yearArg, qualityArg, ...extra] = rest;
  if (extra.length > 0) return fail(`лишние аргументы: ${extra.join(" ")}`);
  const year = yearArg === undefined ? DEFAULT_CLI_YEAR : Number(yearArg);
  const quality = qualityArg === undefined ? DEFAULT_CLI_QUALITY : Number(qualityArg);
  if (!Number.isInteger(year)) return fail(`год должен быть целым, получено «${yearArg}»`);
  if (!(quality >= 0 && quality <= 100)) return fail(`качество 0–100 %, получено «${qualityArg}»`);
  return { ok: true, args: { targets, year, quality, deposits, existing: modeArgs.existing, imports: modeArgs.imports, ...withVehicles } };
}
