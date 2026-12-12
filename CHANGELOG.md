# Changelog

All notable changes to this project are documented here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Русская версия — [CHANGELOG.ru.md](CHANGELOG.ru.md).

## 2.3.0 — 2026-12-12 — Order and settings

### Added
- **Settings → General → “Which DLC you own”.** Two switches, “Early Start” and “Space Program” (both on by default; the free updates need no switch). A turned-off DLC: its models are not shown in the vehicle picker (tab counts and “Type” groups skip them), its buildings are not listed in the producer lists (table cell, “Producers”, “Add mine…”) and are never picked automatically (default choice, “fewest workers”, the mine rule). A resource nothing else produces (without Space Program — kerosene, lox, udmh, n2o4) is imported, “no producer in the game”. What you already chose stays and is counted as chosen — a producer override, a producer by default, a mine deposit, a saved chain, a vehicle model, a production line: the list shows it greyed out, “Requires DLC …”, and the warnings list says so. The setting is global (like the quarry machines and the theme): saved chains do not keep it; old saves read as “everything on”.

- **Import reason “requires DLC …”.** A resource whose producer exists but its DLC is turned off is imported with the reason “requires DLC Space Program” (not “not in the game”; that stays for resources with no producer at all, such as grain). The “Covers the chain’s needs” switch of such a target stays, shown inactive; its value is kept and applies again when the DLC is on.
- **“Covers the chain’s needs”: warning for interdependent targets.** If two targets with the switch sit in each other’s branches, the warnings list says the result depends on the order of the targets.
- **“Reset modes outside the chain”.** A button in the “Not in the chain” group of the Resources tab removes the mode entries of the resources in that group only.
- **“Already have” source icon.** A small “S” (statistics) / “M” (manual) mark next to the number, explained in its tooltip and aria-label; the caption under the number keeps only “free X · taken Y”.

- **Model card: new lines read from the game files.** “Take-off distance” for airplanes (`$TAKEOFF_DISTANCE`: An-22 1,310 m, Il-76 870 m); a chip “Can load vehicles on flatbed · N t” for models with `$CARGOVEHICLE_VISUALIZATION` (the number equals the capacity); a chip “Can load horses” for livestock transport. Wingspan and ship dimensions are not in `script.ini`, so they are not shown.
- **Purchase currency in the model card.** A “Purchase” line: rubles ₽ or dollars $ (from `$COST_RUB` / `$COST_USD`; 870 models cost rubles, 280 dollars). The price itself is not shown.
- **Trolleybuses no longer show in the “Bus” group.** The articulated ones (ZiU-10, Škoda 15 Tr, Fi 2472) have `$PARTICLE_MOVEMENT_JOINT train_eletric` and were missed: trolleybuses are 29 now, not 26.
- **Model sizes from the game files.** The model card shows “Length” (all models), “Width” (airplanes — the wingspan; ships) and “Height” (ships), whole metres as in the game (An-22: 58 × 64 m; Container liner: 169 × 30 × 40 m). The size is read from `bbox.bin` next to each model’s `script.ini`; the length of a train is the sum over its units. The vehicle picker has the sort field “Length” again; models without a length go last. One model (`h_combine`) has no `bbox.bin` and shows no size.
- **New vehicle filter group “Disassembled”** (the road-tab models with `$TRAINBOX`: AGMu, MUV 69, Weimar crane, LTC), as in the game.

### Changed
- **Tons as in the game.** Cargo and capacity: 10 t and more without a fraction; 1–10 t one decimal; below 1 t two decimals (“0.90 t”); “0.00” becomes the first significant digit (“0.004 t”).
- **Measured in the game (2026-12-12):** the An-22 is a propeller aircraft — power in kW, not kN (the Il-76 stays 468 kN); the cost of the An-22, Il-76 and the Container liner matches the game card exactly.
- **Vehicle skills: names and numbers as in the game.** Names come from the game strings (“Excavator”, “Road crane”, “Track builder”, “Large container platform”…); the number is the first argument for every skill (railway cranes, track layer, excavators, tunnel boring, fire truck, loggers); each skill is its own chip; skills the game does not show (personal car, forklift, earthworks) are hidden; ambulances show no seat count.
- **Cargo block.** Water and sewage tanks show cargo and capacity in m³ (type names “Water tank”, “Sewage tank”); waste trucks show the game’s “No cargo/passengers” type line above the waste list; container ships show no cargo block (the game does not show one). Cargo tables were rechecked on the An-22, Il-76, Multicar M21, open trucks, hopper and waste trucks: no differences.
- **Vehicle filter groups:** the “Steam locomotive” group now includes the steam railcar and the steam track machines (as in the game); the road-tab group names were confirmed in English.
- **Vehicle picker: duplicate names.** Models with the same name from different filter groups get the group in brackets (“FSO Warszawa M20 (Ambulance)”); duplicates within one group stay without a suffix, as the cargo type, DLC and id only repeated the line. Other names are unchanged.
- **Resources tab: the statistics line** is one line (switches and the link to Settings); the explanation moved to an “i” tooltip.
- **Saved chains: unique names.** “Save as…” with a name that is already taken now adds a number (“Steel (2)”), the same as import; a chain without a name gets “Untitled”, also numbered.
- **“Already have” from statistics: noise threshold.** A leftover below max(0.1 t/day, 1 % of the output) is no longer filled in automatically (for example 0.06 t/day of raw coal at an output of 828 t/day). Values typed by hand are not affected.
- The hidden label of the deposit richness fields no longer ends with “, %” (the visible “%” stays next to the field).

### Internal
- Tests with a real DOM (`happy-dom`, enabled per file): the chains dialog, the resource popover and the vehicle picker (Esc, focus return, click outside, arrow keys on the type grid).
- `npm run measure-baseline`: timing of the second “Not counted × N” calculation (0.6–1.4 ms, no lazy calculation needed).

## 2.2.0 — 2026-12-10 — Vehicle production

### Added
- **Vehicle skills in the model card.** Chips under the specifications: “Harvesting · 28”, “Bulldozer · 25”, “Forklift”. The build reads every `$SKILL_*` of the models (22 kinds); names come from the game localization where the string is unambiguous (12), the rest are our own; the number is the game’s “Speed/Level”, shown only for skills with one varying value.
- **Cargo type in the model card.** A “Cargo type” line — the game’s own type name (“Oil tank”, “Dumper”, “Hypergolic tank”); wagons and ships show the cargo type too, not the filter group; passenger models and waste trucks (the game says “no cargo” for them) have no line. The build compares the cargo config with the SPECIAL storage tokens of every building (vanilla, cwc, dlc3, dlc5) and reports differences (first comparison: none).
- **Cargo by resource in the model card.** A “Cargo carried” block instead of one capacity number: a list like the game tooltip, one line per resource — icon, tonnage (its own right-aligned column), name; by tons descending, ties by name; the whole list is shown (the card body scrolls); container ships and wagons show one line “N t (container)”; passenger models show seats. Tons = capacity × density, written as in the game: ≥ 10 t without a fraction (“69 t”, “19 t” for 19.8), < 10 t always one decimal (“5.0 t”, “2.5 t”, “9.9 t”); capacity too. Cargo types and densities live in `scripts/config/cargo-types.json`: each pair is sourced from a SPECIAL storage token of a game building, an author’s measurement of the game tooltip, or the community table (concrete, water, usagewater only); unconfirmed pairs are not shown. Measured: OIL, GRAVEL, COVERED, CEMENT, COOLER, LIVESTOCK, OPEN, GENERAL, WASTE, CRYO, HYPERGOLIC; Space Program resources (kerosene, liquid oxygen, UDMH, N2O4) now appear in tank and cistern cards. The game files hold no densities. Ash, burnable and other waste are not shown: in the game they are only parts of mixed waste and are never hauled separately.
- **Vehicle targets.** Besides resources, a chain target can be a vehicle model: “model × N per month / per year” (a month is 365/12 days; fractional amounts are allowed). “+ Resource” and “+ Vehicle” buttons in the targets panel; up to 10 resource targets and 10 vehicle targets, counted separately; a chain may consist of vehicles only. Under the target row: units per day, number of lines and their load.
- **Model picker and model card.** Search by name (ru, en), tabs by line (Road / Rail / Aircraft / Ships, with model counts), a “Type” filter — the groups of the game’s “Filter by type” with names from the game localization (a model can be in several groups; ordered alphabetically in the interface language), “only models of the calculation year”, sorting by name or year. The card: production years, line, workdays and resource cost per unit rounded as on the game card, output of one line per day (vanilla and Early Start), power, weight, capacity. DLC models are labelled. The data holds 1150 models; 24 horse-drawn ones are shown inactive with “Cost not known” and the reason.
- **Production lines in the chain.** The vehicle factory, railway factory, aircraft factory (vanilla and Early Start) and the dry dock are ordinary buildings of the calculation. At full staff a line makes as many workdays per day as it has workers (engineers are required but do not raise the pace); models on one line add up, lines = ⌈workdays of all models per day / workers of one line⌉. Materials follow units produced; workers, water and electricity follow lines built; “No surplus” does not apply to lines. Vanilla / Early Start is chosen the same way as for other buildings (in the table cell and in Settings → “Producers”).
- **Results with vehicles.** “Buildings”: the line’s “Output” cell lists “<model> — N units/mo” per model and the load; workdays and the per-model breakdown are in the tooltip. “Resources”: vehicle materials are part of “Need”. “Diagram”: a vehicle target node; the width of the “line → vehicle” link follows the model’s material mass per day. “How it is calculated” has a “Vehicles” group.
- **Line waste.** Production waste is 0.0125 of materials mass, composition by line type (the aircraft factory includes aluminium scrap); workers’ waste as at factories.
- **Saving vehicle targets.** Vehicle targets are part of the current chain (`targets.v2`), saved chains and export files (field `vehicleTargets`). A model that is not in the game data: the target is removed with a warning; a target whose model is not computed stays, marked, and is left out of the calculation.
- Console: `npm run chain -- veh:<model id>=<N>[m|y]` (m — per month, default; y — per year); `npm run build-vehicles -- "<game path>"` builds `public/data/vehicles.json`.
- **“Buildings” mode for vehicle targets.** The switch reads “buildings | per month | per year”: N lines of the kind the chain places for the model run at full capacity and full staff (units/day = N × line staff ÷ workdays per unit), load 100 %. The hint under the row: “≈ X units/mo · <line>: N lines, 100 % load”. Saved chains with “per month / per year” load unchanged.
- **Card: cost “per unit | per day”.** In the picker the card has a switch: “per day” is one vanilla line at full staff (cost per unit × line pace, t/day); the choice is remembered. The pace on one line is shown in the most readable period (units/day → units/mo → units/yr, threshold 0.25).

### Changed
- **Vehicle picker: “Type” as a grid.** Instead of a drop-down list, a button opens a popover with the game’s two-column grid of group buttons: “All” on its own row, then the groups (alphabetical in the interface language) with the model count muted on the right; the chosen one is highlighted, empty groups are hidden, one column on a narrow screen. Keyboard: arrows move over the grid, Enter / Space choose and close, Esc closes the popover only, focus returns to the “Type” button.
- **Vehicle picker: sorting.** A “Sort” list plus an ↑ / ↓ direction button: name, type, production start, production end (“still produced” last when ascending), capacity, power, weight, speed (the model’s `$MOVEMENT_SPEED`, km/h), workdays per unit, output per line (units/day on the vanilla line). Models without a value always go last, ties by name. Field and direction are remembered. Name, capacity and speed are also quick buttons next to the list (as in the game); pressing the active one flips the direction. Length is not in the game files, so there is no such field.
- **Model card: “Cargo carried” gauge.** A muted “up to N t” chip next to the heading (N = the model’s capacity) and a thin load bar under every row — its length is the share of capacity the cargo takes (full for tankers, shorter for open and gravel bodies); row tooltip “<resource>: N t — X % of capacity”.
- **Targets block in the panel.** “Targets” is a section heading with a divider above, styled like “Parameters”; two sub-sections “Resources” and “Vehicles” (shown only when they have rows), one divider only between them, targets inside a sub-section separated by spacing; the factory row is named “Production line”.
- **Model card in blocks.** Header with years and line on a second line; “Specifications” as tiles (power, weight, capacity or seats) plus skills; “Cost” with the “per unit | per day” switch in its heading, workdays apart from materials; “Line pace”; “Cargo”. In the picker the header and the “Add” button stay visible and only the card body scrolls; the card is wider (up to 400 px).
- “Only models of N” in the vehicle picker is the same switch as “Covers the chain’s needs” in the target row (with the “i” hint).
- Vehicle picker: the mouse wheel over the card header, its padding and the “Add” button scrolls the card body (it used to do nothing there); the card body is limited to the window height, also on a short screen (150 % zoom).
- “Resources”: a long resource name stays on one line with an ellipsis (full name in the tooltip), the “target” badge no longer overlaps “Balance”; the “Already have” source badge no longer sticks to the number. In the “Resources” tab the “Mode” column is wider and the “Covers needs” label wraps instead of being cut off.
- **Loading a saved factory:** a model of another line kind is removed from the row with a one-time note under the row.
- **Target “covers the chain’s needs”.** A resource target has a checkbox (in the target card and in the “Mode” column of the “Resources” tab; off by default, as before). On: demand for the resource is the larger of the target and the chain’s own needs (other targets and their branches), not their sum — e.g. “Electrical components 3.75 t/day” + one truck a month needs 3.75, not 3.76; the trucks take it from the target’s output. If the chain needs more than the target, it is built for the chain’s need and the target row says so. “Already have” still covers only the chain’s needs: the result is max(target, needs − have). The scheme and tables stay consistent; the flag is saved with the chain and in saved chains (old saves — off).
- **“Resources”: stable rows.** Rows have a fixed height; under a number there is at most one short one-line caption (“all own”, “not in game”, “free X · used Y”), the rest (branch not built, why imported, the source “stats” / “manual”) is in the tooltip and the aria-label. The table no longer jumps with “Import” / “Own” / “Already have”.
- **“Free export”** moved from Settings to the statistics line of the “Resources” tab, next to “Already have from statistics”; it is enabled only when statistics are loaded and that switch is on (otherwise disabled with the reason in the tooltip).
- **Vehicle picker on a short screen** (browser zoom 125–150 %): the window takes the screen height, header, filters and card are more compact (card icon 64 px); the card scrolls as a whole and “Select” stays visible.
- A chevron next to the target icon (resource and vehicle) shows that it opens a picker.
- “Resources”: the numbers of every row are centred on the balance bar (including cells with a caption under the number).
- Scrollbars across the site are thinner (8 px) and use the theme colours: the thumb in the border colour, the muted text colour on hover; the same in every scrollable area.
- Vehicle picker: no vertical scrollbar on the tabs; the card and the list start and end on the same lines (the list was inset by 16 px); the “Type” list has no empty icon slot.
- Model card: the workdays row has a worker icon; rows with no power or weight (wagons, horse-drawn) are hidden.
- Model icons are sharper: the list and target row use 96 px images, the card loads a 192 px image (`icons/models-lg/`, ~7.2 MB) and shows the small one until it arrives.

- **Factory in “buildings” mode.** A vehicle row is now N lines of one kind with up to 5 models, each with a share of capacity (shown in %, always 100 in total; equal split by default; typing a % rescales the others). All models of a row belong to one line kind; the picker locks other tabs. Switching to a period is allowed with one model only. Old saves load as a one-model factory at 100 %.
- **Line “Output” cell:** model icons plus the line load; the tooltip is a table (per day / month / year, share of workdays).
- **Workdays** use the game's worker icon; the line resource is named after the line building (no “Workdays:” prefix).
- **Electricity totals** explain “estimated minimum consumption” (summary card, table total, tooltip).
- “Covers the chain's needs” is a compact switch (like “Exclude raw materials”).
- English panel: no horizontal scroll (short labels at narrow widths, shrinking number input and switch).

### Fixed
- Panel header: the “PARAMETERS” title no longer jumps when the panel is pinned (the header has a fixed height).
- Badges (ES / SP / auto / mod) and the “+100” higher-education label sat 1 px above the building name in lists and tables; they now share the name’s baseline.
- Mouse wheel over an open building list (and the resource picker) did nothing when the list was short; now a long list scrolls itself, a short one passes the wheel to the panel and then to the page.
- Model icons: the small preview showed through the large one (the preview is transparent). The preview is removed once the large icon has loaded.
- “Cement wagon Raj”: the icon was a blurred texture instead of the wagon (the build took the first `*.png` of the model folder). Only `imagegui.png` or `preview.dds` are used now; this was the only model affected.

### Not done
- The game files hold no cargo densities: the source is the author’s tooltip measurements; concrete, water and usagewater (concrete, water, sewage) come from the community table without a measurement. The “Can carry horses” chip is not added: the model token is ambiguous (S-107). Whether “no cargo” for waste trucks comes from the WASTE type or from the waste-container skill cannot be told from the files (S-108). `$RESOURCE_ALLOW_ONLY` models: S-96, S-97 in QUESTIONS.md.

### What is calculated and what is not
- Cost per unit follows formulas derived from the game’s cards (power, weight and capacity from the model files); the calculation uses unrounded values. The formulas are checked against 74 game cards (480 values).
- Not included: partial staff and missing engineers; transport of materials to the line and of finished vehicles from it; loading and unloading — so line electricity is shown as “≥”. In the game the output is lower than calculated when people or materials are short.
- Not computed: horse-drawn vehicles and cabins (no cost formulas), vehicles from Workshop mods.
- Vehicle data (`vehicles.json`) is loaded only with the first vehicle target or when the picker opens.

### Compatibility
- Saved chains, export files and settings from 2.1.0 load unchanged; the snapshot format stays version 1 (new field `vehicleTargets`). Site version 2.1.0 reading a new snapshot loses only the vehicle targets; a vehicles-only chain opens there with the default target and a warning.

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
