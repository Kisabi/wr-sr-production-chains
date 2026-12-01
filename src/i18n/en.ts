import type { ru } from "./ru";

export const en: Record<keyof typeof ru, string> = {
  title: "WR:SR — Production Chains Calculator",
  footer: "All images and data belong to the developers of Workers & Resources: Soviet Republic. Unofficial fan project, not affiliated with the developers.",
  steam: "Game on Steam",
  takedown: "If you are a rights holder and want the materials removed, please get in touch via the repository's GitHub Issues.",
  langButton: "RU",
  langLabel: "Language",

  loading: "Loading data…",
  loadFailed: "Could not load game data ({detail}). Please reload the page later.",
  badSchema: "Unsupported data version: {got}, expected {expected}. Please reload the page (Ctrl+F5).",

  inputResource: "Resource",
  inputPerDay: "Tons per day",
  inputYear: "Year",
  inputQuality: "Deposit quality, %",
  inputQualityHint: "affects mines only",

  status: "Game data: build {build}, updated {date}",

  buildingsTitle: "Buildings",
  colBuilding: "Building",
  colCount: "Count",
  colWorkers: "Workers",
  colWater: "Water, m³/day",
  colProcessMW: "Process, MW",
  colTotalMW: "Total, MW",
  colTotalMWh: "Total, MWh/day",
  totalRow: "Total",
  estimateHint: "without loading/unloading electricity, formula unknown",
  noBuildings: "No buildings.",

  importsTitle: "Import",
  surplusTitle: "Surplus",
  colResource: "Resource",
  colPerDay: "t/day",
  none: "none",

  warnCycle: "{resource}: cycle — consumed further down its own chain; the closing part is imported.",
  warnNoProducer: "{resource}: no producer, imported.",
  warnZeroOutput: "{resource}: producer output is ≤ 0 in this year, imported.",
  warnUnknownRecipe: "{resource}: the selected building does not produce it, the default one is used.",

  howTitle: "How it is calculated",
  how1: "Building output = ini value × workers × year factor × deposit quality (mines only). Consumption = ini value × workers × consumption year factor.",
  how2: "Buildings are assumed fully staffed at 100% efficiency.",
  how3: "The number of buildings at each step is rounded up; inputs are computed from the buildings actually built, hence the surplus.",
  how4: "Electricity: process value from ini + workers × 0.0005 MW; MWh/day = MW × 60. Loading/unloading electricity is not included (formula unknown); such values are marked “≥”.",
  how5: "Water: 0.02 m³ per worker per day.",
};
