# Changelog

All notable changes to this project are documented here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Русская версия — [CHANGELOG.ru.md](CHANGELOG.ru.md).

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
