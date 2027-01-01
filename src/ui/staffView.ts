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

  const breakdown = (s: StaffTotals) => {
    const pair = (kind: keyof StaffTotals["places"]) => ({
      required: n(s.required[kind]), places: n(s.places[kind]),
    });
    return {
      workers: pair("workers"),
      engineers: s.places.professors ? pair("professors") : undefined,
      total: pair("total"),
    };
  };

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
    chainBreakdown: breakdown(chain),
    buildingBreakdown(id: string) {
      const list = groups.get(id);
      return list && breakdown(staffSubtotal(list));
    },
    buildingTip(id: string, reserve: boolean) {
      const list = groups.get(id);
      if (!list) return;
      const lines: string[] = [];
      let firstNote = "";
      for (const [i, g] of list.entries()) {
        const parts = [];
        if (g.deposit) {
          parts.push(fill(t.staffDeposit, { n: i + 1, quality: formatPercent(g.deposit.quality, lang) }));
          if (g.deposit.skill) parts.push(fill(t.machineSkill, { skill: g.deposit.skill }));
        }
        if (list.length === 1) firstNote = parts.join(" · ");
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
      const machinesOnly = list.every(g => g.deposit?.noWorkers);
      if (machinesOnly) lines.push(t.machineNoWorkersHint);
      else if (list.some(g => g.deposit?.skill)) lines.push(t.staffMachine);
      // Единственная группа уже представлена таблицей. Сохраняем условия залежи.
      const notes = list.length === 1 ? lines.slice(1) : [...lines];
      if (firstNote) notes.unshift(firstNote);
      return { lines, notes, machinesOnly };
    },
  };
}

function needed({ required, places }: StaffTotals, lang: Lang) {
  const t = dicts[lang];
  const n = (value: number) => formatInt(value, lang);
  const text = fill(t.staffNeeded, { need: n(required.total), places: n(places.total) });
  return places.professors ? text + " · " + fill(t.staffProfessors, { workers: n(required.workers), professors: n(required.professors) }) : text;
}
