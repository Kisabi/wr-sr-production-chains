// Сверка гипотезы гайда Steam «Industrial Waste Deep-Dive» (3360799886) о мусоре производства (SPEC, «Мусор»).
// Использование: npx tsx scripts/waste-hypothesis.ts <папка игры> [год=1990]
// Только читает игру (признаки исключений — токены building.ini) и public/data/data.json; пишет reports/waste-hypothesis.md.
// Формула гипотезы, т/сут: 0.05 × (входы без воды + вода входа + процесс, МВт·ч − выходы). Мусор работников (0.60 кг/чел) отдельно.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildingFlows, buildingPower, staff, type Building, type GameData } from "../src/core";

const game = process.argv[2];
if (!game) throw new Error("Укажите папку игры первым аргументом");
const year = Number(process.argv[3] ?? 1990);
const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;

/** Карточки автора 2026-12-07 (notes/reports/archive/2.1.0/measurements-2026-12-07.md, раздел 4): мусор производства, т/сут. nii2 — мод, в data.json его нет. */
const CARDS: Record<string, number> = {
  "vanilla:uranium_processing": 3.51,
  "cwc:chemical_plant_big": 15.94,
  "vanilla:oil_rafinery_v2": 3.13,
  "dlc5:refinery": 3.49,
  "dlc5:lox_plant": 0.03,
  "vanilla:plastics_factory": 1.95,
  "vanilla:fabric_factory": 1.87,
  "vanilla:clothing_factory": 0.03,
  "vanilla:distillery": 2.39,
};
const RATE = 0.05;
const MINE_RATE = 0.0175;

const sum = (m: Map<string, number>, skip?: string): number => [...m].reduce((s, [r, v]) => (r === skip ? s : s + v), 0);

function tokens(b: Building): string[] {
  const text = readFileSync(join(game, b.source.path), "latin1");
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^[$](WASTE|POLLUTION|TOXIC)/.test(l))
    .map((l) => l.split(/\s+/)[0]!.slice(1));
}

interface Row {
  b: Building;
  flags: string[];
  inputs: number;
  water: number;
  mwh: number;
  out: number;
  prod: number;
  workers: number;
}
const rows: Row[] = [];
for (const b of Object.values(data.buildings)) {
  const f = buildingFlows(b, { year, quality: 1 });
  const p = buildingPower(b);
  const water = f.inputs.get("water") ?? 0;
  const inputs = sum(f.inputs, "water");
  const out = sum(f.outputs);
  rows.push({ b, flags: tokens(b), inputs, water, mwh: p.processMWhPerDay, out, prod: RATE * (inputs + water + p.processMWhPerDay - out), workers: 0.0006 * staff(b) });
}

const n2 = (x: number): string => x.toFixed(2);
const disabled = (r: Row): boolean => r.flags.includes("WASTE_PRODUCTION_DISABLE");
const line = (r: Row, extra = ""): string =>
  `| \`${r.b.id}\`${r.b.obsolete ? " (устар.)" : ""} | ${r.b.kind} | ${n2(r.inputs)} | ${n2(r.water)} | ${n2(r.mwh)} | ${n2(r.out)} | ${n2(r.prod)} |${extra} ${r.flags.join(" ") || "—"} |`;
const head = "| Здание | Вид | Входы без воды | Вода | МВт·ч | Выходы | Формула, т/сут | Токены |\n| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |";

const out: string[] = [];
out.push(`# Гипотеза мусора производства: расчёт по data.json (год ${year})`, "");
out.push("Сгенерировано `scripts/waste-hypothesis.ts`. Формула гайда Steam 3360799886 (гипотеза, **не принята**): `5 % × (входы без воды + вода входа + процесс, МВт·ч − выходы)`, мусор работников отдельно (0.60 кг/чел, добыча 0.43), шахты — 1.75 % выпуска, авиалинии без мусора. Входы и выходы — `buildingFlows` при полном штате; процесс — `processMW × 60`, базовая мощность и вода работникам не входят.", "");

out.push("## 1. Сверка с карточками автора", "", "| Здание | Карточка | Формула | Δ |", "| --- | ---: | ---: | ---: |");
for (const [id, card] of Object.entries(CARDS)) {
  const r = rows.find((x) => x.b.id === id)!;
  out.push(`| \`${id}\` | ${card} | ${n2(r.prod)} | ${(r.prod - card).toFixed(2)} |`);
}
out.push("| `mod3723405070:nii2` | 1.37 | — (мода нет в data.json) | — |", "");
out.push("Карточка — мусор производства без работников: формула **без** прибавки 0.6 кг × штат совпала у 7 из 9 зданий data.json: у шести точно, у  на 0.01 (энергия на карточке округлена); с прибавкой 0.6 кг × штат — не сходится. Исключения без признака в ini: `dlc5:lox_plant` (карточка 0.03, формула 1.58) и `vanilla:clothing_factory` (0.03 против 0.06). Оба раза 0.03 — как у разных зданий; в `building.ini` у lox токенов мусора нет, у одежной только `$POLLUTION_SMALL`.", "");

const fact = rows.filter((r) => r.b.kind === "factory");
const ok = fact.filter((r) => !disabled(r) && r.prod >= 0);
const neg = fact.filter((r) => !disabled(r) && r.prod < 0);
const dis = rows.filter(disabled);
out.push(`## 2. Где формула применима (фабрики без \`$WASTE_PRODUCTION_DISABLE\`, результат ≥ 0): ${ok.length}`, "", head, ...ok.map((r) => line(r)), "");
out.push(`## 3. Формула неприменима`, "", `### 3.1. Признак в ini: \`$WASTE_PRODUCTION_DISABLE\` (${dis.length} зданий data.json)`, "", head, ...dis.map((r) => line(r)), "");
out.push(`### 3.2. Фабрики без признака, но формула отрицательна (${neg.length})`, "", head, ...neg.map((r) => line(r)), "");
const sus = ok.filter((r) => ["vanilla:steel_mill", "vanilla:steel_mill_v2"].includes(r.b.id));
out.push("### 3.3. Исключения по гайду без признака в ini", "", head, ...sus.map((r) => line(r)), "", "Сталелитейные: у обоих только `$HEATING_DISABLE`, отличающего токена нет; карточки нет — проверить нельзя.", "");
const mines = rows.filter((r) => r.b.kind === "mine");
out.push(`## 4. Шахты (гипотеза гайда: 1.75 % выпуска; карточек нет, не сверено)`, "", "| Здание | Выпуск | 1.75 % | Токены |", "| --- | ---: | ---: | --- |", ...mines.map((r) => `| \`${r.b.id}\` | ${n2(r.out)} | ${n2(r.out * MINE_RATE)} | ${r.flags.join(" ") || "—"} |`), "");
writeFileSync("reports/waste-hypothesis.md", out.join("\n"));
console.log(`применима ${ok.length}, DISABLE ${dis.length}, отрицательна ${neg.length}, шахт ${mines.length}`);
