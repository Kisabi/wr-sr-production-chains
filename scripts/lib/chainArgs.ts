// Разбор позиционных аргументов `npm run chain`. Чистая функция: без fs и process.
//   новый формат: <res>:<значение>[b] [<res>:<значение>[b] ...] [год] [качество%]   (b — зданий, без суффикса — т/день)
//   старый формат: <res> <т/день> [год] [качество%]
//   залежи (в любом месте): dep:<buildingId>=<N>x<%>[,<N>x<%>...]  rest:<buildingId>=<%>
import type { SavedDeposits, TargetMode } from "../../src/ui/storage";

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
}

export type ChainArgsResult = { ok: true; args: ChainArgs } | { ok: false; error: string };

export const DEFAULT_CLI_YEAR = 1960;
export const DEFAULT_CLI_QUALITY = 100;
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

/**
 * Аргументы залежей: «dep:vanilla:bauxite_mine=2x80,1x40» — группы (шахт — целое ≥ 1, богатство 0–100 %),
 * «rest:vanilla:bauxite_mine=60» — богатство остальных шахт. Повтор dep: для одного здания добавляет группы, rest: — заменяет.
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
    if (eq <= 0 || value === "") return `«${arg}»: ожидается ${isDep ? "dep:<здание>=<N>x<%>[,<N>x<%>...]" : "rest:<здание>=<%>"}`;
    const entry = (out[id] ??= { groups: [] });
    if (!isDep) {
      const rest = Number(value);
      if (!(rest >= 0 && rest <= 100)) return `«${arg}»: богатство 0–100 %, получено «${value}»`;
      entry.rest = rest;
      continue;
    }
    for (const part of value.split(",")) {
      const m = /^(\d+)x(\d+(?:\.\d+)?)%?$/i.exec(part.trim());
      const count = m ? Number(m[1]) : NaN;
      const quality = m ? Number(m[2]) : NaN;
      if (!m || !Number.isInteger(count) || count < 1) return `«${arg}»: залежь «${part}» — ожидается <шахт>x<%>, шахт — целое ≥ 1`;
      if (!(quality <= 100)) return `«${arg}»: залежь «${part}» — богатство 0–100 %`;
      entry.groups.push({ count, quality });
    }
  }
  return out;
}

export function parseChainArgs(all: readonly string[]): ChainArgsResult {
  const fail = (error: string): ChainArgsResult => ({ ok: false, error });
  const deposits = parseDepositArgs(all.filter(isDepositArg));
  if (typeof deposits === "string") return fail(deposits);
  const positional = all.filter((a) => !isDepositArg(a));
  if (positional.length === 0) return fail("не указана цель");

  let targets: CliTarget[];
  let rest: readonly string[];
  if (positional[0]!.includes(":")) {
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
  return { ok: true, args: { targets, year, quality, deposits } };
}
