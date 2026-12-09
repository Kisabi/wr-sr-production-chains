# Changelog

All notable changes to this project are documented here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Русская версия — [CHANGELOG.ru.md](CHANGELOG.ru.md).

## 2.1.0 — 2026-12-09 — Resource mode, save statistics, waste

### Added
- **Resource mode: Produce / Already have / Import.** One mode per resource; the button sits in the “Buildings” row (next to “No surplus”) and in the “Mode” column of the “Resources” tab. “Already have” takes an amount per day or “All: branch not built”: buildings, inputs, raw materials, deposits and the automatic choice are calculated for the remainder; a stock above the demand is not a surplus. Import shows its reason (chosen, no producer, loop closure, not enough deposits). The Scheme has its own “already have” node. Goals have no mode. Modes are saved with the chain (`targets.v2`, saved-chain files; 2.0.0 files still load). CLI: `have:<resource>=<N|all>`, `import:<resource>`.
- **Save statistics (`stats.ini`).** Settings → “Save statistics”: choose or drop the file from a save folder (only the end of the file is read). The free surplus per resource is averaged over the last 365 days of records: produced − consumed − export, or produced − consumed with “Treat export as free” on. Import and export are shown for reference. Water and heat show consumption only, because the game does not record their production. A history shorter than a year gets a warning; a single record says “no statistics yet”. Only the summary is kept in the browser (“Statistics as of DD.MM.YYYY”, “Forget”). The surplus goes into “Already have” automatically (a switch in Settings, on by default); a manual value wins, “↺ from statistics” restores the statistics value. CLI: `--stats <stats.ini>` (and `--stats-export-free`) for `npm run chain`; `npm run stats -- <stats.ini>` prints the table.
- **Production waste (display only).** A “Waste” tab: “Mixed waste” and “Hazardous waste” cards per day, a table by building (mixed, hazardous, total, a “Share” column with a bar; buildings without waste behind “Show all”), livestock storage as its own “not in the total” group. Waste composition in a game-style popup, separately for each container. The game files hold no formula: the model is built from building cards and experiments with test mods (form A/B by a 0.25 t threshold; mines and buildings with no material inputs — 1.75 % of output; wells, water intakes and logging bases — none; workers' waste 0.60 / 0.43 / 0.20 kg per person), all numbers are in `scripts/config/waste-model.json`. Workers' waste is not shown separately: it is part of mixed waste. Amounts below 0.005 show as “< 0.01”. Waste does not change the chain.
- **“Not built (own supply or import): N”** — a row at the end of the “Buildings” table: buildings that are absent because of “Already have” and “Import”; the list opens with the row.

### Changed
- **Results are tabs “Diagram / Buildings / Resources / Waste”.** Warnings are a “⚠ N” card in the summary; the list opens under it. The lines of the “Water” block moved into the hints of the “Workers' water” and “Sewage” cards. “Raw inputs”, “Already have”, “Import” and “Surplus” moved to the “Resources” tab. The summary has two rows of cards and no “Buildings” card.
- **“Buildings”.** The “Brief / Detailed” switch is in the tab bar, on the right. Brief: workers, total water, MW, a row expander; Detailed: a two-level header (Workers | Water | Electricity). Headers are icons only, full labels are in tooltips. Column groups are split by thin lines, chain levels by a 3 px line, rows are denser and of one height. When the table with names does not fit the width, it is shown as “Icon only” (the setting itself does not change).
- **“Resources”.** Need, produced, already have (with source), import, surplus and mode per resource; a balance bar in each row; the unit in the group header; all columns always shown. A resource with no producer in the game (crops) is “Import” by default, without a warning; order: your choice → “Already have” from statistics → default. “Build” is renamed “Produce”.
- **One table style** (“Buildings”, “Resources”, “Waste”, the statistics table in Settings): thin row separators, row highlight, a header that stays at the top while the page scrolls, column widths that do not depend on the data (empty is “—”), a “Total” row with its own background and an accent line. Tooltips everywhere are one component (hover, keyboard focus, tap).
- **Settings — section menu.** A pinned menu on the left (group “General”: Save statistics, Mods; group “Chains”: Extraction, Table view, Producers); on a narrow screen it is a drop-down. “Producers” is a compact list with the building chosen in a drop-down, a “changed” label, search and a “With choice / All resources” filter; the “… in automatic choice” switches moved here from “Mods”. “Extraction”: quarry machines and well water quality. “Mods”: the list first, loading behind an “Add mods” button. Long explanations are in an “i” tooltip.
- **Building pickers** (producer, “Add mine…”): workers and output per day on the right, the building card next to the list.
- **Left panel:** width `clamp(300px, 21vw, 400px)`; targets: the amount field fits “1500” and “12.5”, in a narrow panel the switch reads “bld. / t”; mines in “Deposits by mine” show a workers icon and count instead of “· N workers”.
- Automatic building choice (“fewest workers”): a difference of up to 5 % in people counts as equal (then fewer machines, fewer buildings, base game); mines and quarries take the default building, water intakes keep the people rule.
- Interface texts rewritten to the tone rule: formal, factual, plain words; “How it is calculated” is grouped. The energy unit in the summary is “MWh/day”.
- `npm run chain` now uses the site defaults (deposit richness 60 %, “Exclude raw materials” on); new keys `--raw`, `--exclude-raw`, `--exact-load`; the “Raw materials” block is printed.

### Fixed
- A resource chosen as “Import” no longer shows the false warning “no producer, imported”; its building choice is kept and works again after switching back to “Produce”.

## 2.0.0 — 2026-12-06 — The Second Five-Year Plan

### Added
- **Source richness per mine.** For each mine type: groups “N × richness” plus “the rest”. Missing mines are added up to the demand, the excess goes to surplus. Also in the CLI (`dep:` / `rest:`).
- **Saved chains in the browser.** The “Chains” list, “Update”, “Save as…”, “New chain”, an “unsaved changes” dot, import and export of files, a bundle of chains. Stored locally; the panel over the Scheme tab has a “Chains” button too.
- **Workshop mods in the browser.** Pick a folder or drag it in; mods are parsed by the same code as the game files and stored only in this browser (IndexedDB). Mod label and icons, choices that wait for a missing mod, a “Mods” tab in Settings.
- **DLC “Space Program”** (dlc5): liquid oxygen, N2O4, refinery and UDMH factories; the N2O4 and UDMH resources.
- **Horse-drawn buildings** (`h_*`, `$HORSE_WORKPLACE`): labelled, taken only if you choose them (a setting for automatic choice).
- A hint about wood: logging trucks are not modelled, a base's output is an upper estimate.
- A site icon (favicon).

### Changed
- Engineers and professors (workers with higher education) are part of the full staff and of all calculations of people, water and base electricity.
- Table: “×N” before the number of buildings, vertical lines between column groups, new captions of the water columns.
- DLC names are not translated (“Space Program”, “Early Start”).
- New wording about the electricity of raw materials (“Exclude raw materials”).
- The target resource picker is a popover wider than the panel.
- Room is reserved for the scroll bar, so opening a block no longer shifts the panel.
- Data already saved in localStorage by 1.0.0 is still read.

### Fixed
- Six buildings did not count workers with higher education: `uranium_processing`, `uranium_conversion`, `nuclear_fuel_plant` (vanilla and dlc3).
- `scripts/chain.ts` printed `[object Object]` in the column of skipped treatment chemicals.
- The “Choose folder…” button in the mod loader did not pick folders.
- The buildings table overflowed with “Exclude raw materials” on: the “*” in the totals moved to the “Total *” label, the number is joined to “≥” by a narrow no-break space, the electricity columns are wider.

## 1.0.0 — 2026-12-05 — The First Five-Year Plan

First release: the production chain calculator (buildings, workers, inputs, water, electricity, year factors, source richness, quarry machines, waste recycling), Sankey diagram, in-game terms, English and Russian.
