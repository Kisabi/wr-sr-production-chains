import { staffSubtotal } from "../core/staffing";
import type { StaffGroup, Staffing, StaffRun, StaffTotals } from "../core";
import { dicts, fill, type Lang } from "../i18n";
import { formatInt, formatPercent } from "./format";

export function staffView(plan: Staffing, lang: Lang, services: ReadonlySet<string>) {
  const chain = staffSubtotal(plan.chain.groups.filter(g => !services.has(g.buildingId)));
  const supply = staffSubtotal(plan.chain.groups.filter(g => services.has(g.buildingId)));
  const t = dicts[lang];
  const n = (value: number) => formatInt(value, lang);
  const row = (label: string, { required, places }: StaffTotals) => ({
    label,
    people: n(required.total) + " / " + n(places.total),
    engineers: n(required.professors) + " / " + n(places.professors),
  });
  const groups = new Map<string, StaffGroup[]>();
  for (const g of plan.chain.groups) {
    const list = groups.get(g.buildingId);
    if (list) list.push(g);
    else groups.set(g.buildingId, [g]);
  }

  return {
    summary: {
      rows: [
        row(t.staffChain, chain),
        row(t.staffWater, supply),
        row(t.staffWaste, plan.processing),
        row(t.staffPower, plan.power),
        row(t.utilSewageTitle, plan.sewage),
      ],
      total: row(t.totalRow, plan),
    },
    chainTip: [t.staffChain + " · " + needed(chain, lang)],
    buildingTip(id: string, reserve: boolean) {
      const list = groups.get(id);
      if (!list) return;
      const lines: string[] = [];
      for (const [i, g] of list.entries()) {
        const parts = [];
        if (g.deposit) {
          parts.push(fill(t.staffDeposit, { n: i + 1, quality: formatPercent(g.deposit.quality, lang) }));
          if (g.deposit.skill) parts.push(fill(t.machineSkill, { skill: g.deposit.skill }));
        }
        parts.push(needed(g, lang));
        lines.push(parts.join(" · "));
        if (g.count < 2 || !g.required.total || g.required.total === g.places.total) continue;
        const pair = g.places.professors > 0;
        if (pair) lines.push(t.staffPair);
        // Пары профессий разделены скобками. Длинные серии не разворачиваем.
        const arrangement = (runs: StaffRun[]) => runs.map(r => {
          const value = pair ? "(" + n(r.workers) + " + " + n(r.professors) + ")" : n(r.workers);
          if (r.count === 2) return value + " + " + value;
          return r.count > 1 ? n(r.count) + " × " + value : value;
        }).join(" + ");
        lines.push(t.staffEven + " · " + arrangement(g.even), t.staffSequence + " · " + arrangement(g.sequential));
      }
      if (reserve) lines.push(t.staffReserve);
      if (list.some(g => g.deposit?.skill)) lines.push(t.staffMachine);
      return lines;
    },
  };
}

function needed({ required, places }: StaffTotals, lang: Lang) {
  const t = dicts[lang];
  const n = (value: number) => formatInt(value, lang);
  const text = fill(t.staffNeeded, { need: n(required.total), places: n(places.total) });
  return places.professors ? text + " · " + fill(t.staffProfessors, { workers: n(required.workers), professors: n(required.professors) }) : text;
}
