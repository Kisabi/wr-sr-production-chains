import type { Building } from "./types";
import { fCons, fProd } from "./yearFactors";

export interface FlowOptions {
  year: number;
  /** Качество месторождения; ограничивается диапазоном 0–1 и применяется только к выпуску шахт (kind = "mine"). */
  quality: number;
}

export interface BuildingFlows {
  /** Ресурс → т/день одного здания при полном штате. */
  outputs: Map<string, number>;
  inputs: Map<string, number>;
}

/** Качество вне 0–1 обрезается; нечисло считается 0. */
export function clampQuality(q: number): number {
  return Number.isNaN(q) ? 0 : Math.min(1, Math.max(0, q));
}

/**
 * Потоки одного здания в день (SPEC, «Формулы»):
 * out_r = perWorkerDay × workers × fProd(y) × q (q только для шахт),
 * in_r  = perWorkerDay × workers × fCons(y).
 * Несколько строк с одним ресурсом суммируются.
 */
export function buildingFlows(b: Building, opts: FlowOptions): BuildingFlows {
  const q = b.kind === "mine" ? clampQuality(opts.quality) : 1;
  const outK = b.workers * fProd(opts.year, b.yearFactors?.production) * q;
  const inK = b.workers * fCons(opts.year, b.yearFactors?.consumption);

  const outputs = new Map<string, number>();
  for (const f of b.production) outputs.set(f.resource, (outputs.get(f.resource) ?? 0) + f.perWorkerDay * outK);
  const inputs = new Map<string, number>();
  for (const f of b.consumption) inputs.set(f.resource, (inputs.get(f.resource) ?? 0) + f.perWorkerDay * inK);
  return { outputs, inputs };
}
