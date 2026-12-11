// Замер S-65 (2.3.0): стоимость второго расчёта «Не учтено × N» (baselineInput) против основного.
// Использование: npm run measure-baseline  (читает public/data/data.json и test/fixtures/stats/4231.ini)
// Печатает медианы по 15 прогонам на трёх цепочках; порог решения — 50 мс на изменение (план 2.3.0, A2).
import { readFileSync } from "node:fs";
import { calculateChain, parseStatsRecords, summarizeStats, type GameData } from "../src/core";
import { baselineInput, buildChainInput } from "../src/ui/chainInput";
import { emptySettings } from "../src/ui/settings";
import { statsLayer } from "../src/ui/stats/fill";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const summary = summarizeStats(parseStatsRecords(readFileSync("test/fixtures/stats/4231.ini", "latin1")), new Set(Object.keys(data.resources)))!;
const stats = statsLayer(summary, true);
const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!;

const chains: Record<string, { resource: string; perDay: number }[]> = {
  "электроника 10 т": [{ resource: "eletronics", perDay: 10 }],
  "сталь 20 + электродетали 5 + электроника 10": [{ resource: "steel", perDay: 20 }, { resource: "ecomponents", perDay: 5 }, { resource: "eletronics", perDay: 10 }],
  "большая: 8 целей": ["eletronics", "ecomponents", "steel", "plastics", "chemicals", "mcomponents", "concrete", "prefabpanels"].map((resource) => ({ resource, perDay: 10 })),
};

for (const [name, targets] of Object.entries(chains)) {
  const state = { targets: targets.filter((t) => data.resources[t.resource]), year: 2053, quality: 0.6, settings: emptySettings() };
  const input = buildChainInput({ ...state, modes: {}, stats });
  const main: number[] = [];
  const base: number[] = [];
  for (let i = 0; i < 15; i++) {
    let t0 = performance.now();
    const result = calculateChain(data, input);
    main.push(performance.now() - t0);
    t0 = performance.now();
    calculateChain(data, baselineInput(state, result));
    base.push(performance.now() - t0);
  }
  console.log(`${name}: основной ${median(main).toFixed(1)} мс, «не учтено» ${median(base).toFixed(1)} мс`);
}
