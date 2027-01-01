# Changelog

All notable changes to this project are documented here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Русская версия — [CHANGELOG.ru.md](CHANGELOG.ru.md).

## 2.8.0 — 2027-01-01 — Interface, tooltips and help

- New vehicle targets start in Buildings mode with Queue selected. Drag a model icon or use Ctrl + ←/→ to reorder batches. Tooltips highlight daily inputs and show small amounts in kilograms or grams. The line and Buildings tooltips now round daily vehicle output consistently. English output labels now use the singular for one vehicle (1 unit/mo).
- Buildings mode now supports a repeating vehicle queue with up to 24 entries. Change batch sizes, reorder models and check cycle time, output and materials. A missing model pauses that line without losing the queue.
- Saved chains with queues and bundles containing them use format 5. Other files stay on format 4. Existing workday shares are preserved.

- Filter vehicles by purchase currency. Type sits beside the transport tabs, with sorting and currency below. Quick sorts and relevant skills share a separate row.
- In Buildings, the shared refinery load control and percentage are centered across product rows. Fuel and bitumen amounts line up.

- Tooltips stay open when the browser scrolls to the focused value. If a Workshop vehicle is unavailable, its warning links directly to the Mods section in Settings and preserves the target. Long vehicle cards fit the window and support scrolling with the mouse wheel or Page Up and Page Down.

- Open **Help** from the header. A book icon marks links to individual topics. Each of the ten topics has its own link, a worked example and a note on limitations. Open relevant topics from staffing, resource supply or the diagram and return to the same draft.
- Buildings separates monthly or yearly vehicle output from the line load percentage. The tooltip shows fractional workdays. Tooltip tables highlight the key figure and use familiar icons for materials, water and power.

- Diagram targets now include surplus in final output. Hiding separate surplus nodes leaves target flows intact. Staffing tooltips highlight required headcount. Factory cards show daily inputs for the selected vehicle mix across the whole line, separately from per-building figures.

- Mine tooltips show total mining required, output from the mines in the row and their capacity in exact load mode. Long labels wrap so large daily amounts stay visible. Resource balance tooltips now separate production used to meet demand from surplus. Power and waste tooltips show a breakdown. In diagrams, Esc closes an open tooltip first and keeps the selected building highlighted.

- In Buildings, the line load tooltip now shows output by model and daily material requirements for the entire line. Number tooltips show required staff and available positions, demand and output, water use, sewage, power and daily energy consumption.

- Save and rename confirmations now have a green tint in both themes. Long button labels wrap. When removing a mod, focus starts on Cancel and Esc returns it to Remove…

- Clarified Russian and English labels and hints. The balance identifies demand covered by your own supply. The diagram labels the part of a target left after internal use as “Final output”. Updated daily units, the statistics period and guidance on when treatment chemicals count towards demand.

## 2.7.0 — 2026-12-29 — Staffing, refineries and shared chains

- Updated the calculation guide to explain when workers’ bio waste is collected separately and why power, water and sewage facilities are planned with full staffing.
- Resource and waste diagrams now have smoother ribbon joins. Long ribbons run separately where there is enough space between blocks.
- Clicking or tapping a flow now keeps the building selected. Keyboard focus highlights the ribbon itself without a rectangular outline. Enter and Space toggle its details.
- The left panel shows saved target icons. Suggested names include the amount for a single target, or the first two names and a count of the remaining targets. Replacing frozen amounts now reports how many resources changed or confirms that the amounts already match.
- Saved chains can now include frozen daily amounts for resources used in the calculation. These snapshots work without local statistics and warn about differences in catalogs, DLC and settings. New chains and bundles use format 4. Import supports formats 1–4.
- Building totals now match the visible rows. Water supply appears in Utilities and has separate staffing and power rows. When water is a target, its producer stays in Buildings.
- Fuel, bitumen and kerosene assigned to the same refinery now share its capacity, oil and staff. One load switch controls all orders for that refinery. Orders assigned to different refineries stay separate.
- Expand Complex staff to compare required staff with available positions across the chain and services. The Buildings table shows how to distribute staff evenly or fill buildings in sequence.
- Staff water, sewage, electricity and waste now follow the workers and engineers needed for planned output. Waste processing also accounts for actual tonnage. Critical services retain full staff.
- Mining machines keep producing even when demand is lower. The calculator shows the excess as surplus even with “No surplus” enabled.
- When switching chains or starting a new one, the prompt names the current chain and shows Save, Don’t save and Cancel below the question.
- The chain library and the current chain header show the in-game year of each saved version.
- When you load save statistics from a different year, you can use the save year or keep the calculation year. This choice is available even when autofill is off.
- A new chain starts empty. You can remove the last target and return to the empty draft after reloading. Add a target before saving to the library.
- Search for resources and vehicles in Russian or English. Search ignores case, spaces, hyphens and the difference between е and ё.
- The Resources tab now explains why a resource is imported, including zero extraction and insufficient deposits. When raw materials are excluded, External supply shows how much you still need after using your own stock.

## 2.6.5 — 2026-12-29 — Water, power and resource balances

### Fixed

- Small nonzero quantities now remain visible in tables and save statistics. Small electricity totals marked ≥ show two significant digits. Hover or focus a shortened value to see its full amount. Diagrams and cards use kilograms or grams for small masses.
- The diagram shows how much of a target is left for export after internal use. When the chain uses the entire requested amount, any surplus appears in the target itself without a duplicate node. Imports covering a mine shortfall have a separate flow. The waste power summary shows average MW with MWh/day underneath.
- The incinerator power plant estimate now accounts for the waste mix that reaches the furnace after sorting and treatment. The Electricity section shows the estimated energy per tonne. The estimate does not reduce the number of power plants required.
- In the Buildings table, the wastewater icon is centered, the extra line above its label is gone, and load percentages align with output. Large electricity totals have more room.
- Removed the stray right border on the row for buildings that are not built. Adjusted control alignment in the input panel and deposits dialog when scrolling at 100% zoom.
- The Water and sewage card and the water totals in Buildings now show consumption for the visible chain. Tooltips break out water intake, water treatment, sewage treatment and waste processing.
- Well and treatment plant counts now include water and sewage for waste processing and sewage treatment staff. Utilities shows the combined demand.

## 2.6.0 — 2026-12-23 — Calculator interface

- Mine cards have stronger contrast. Utilities now shows sewage and hazardous waste icons, processing staff waste in a tooltip, and a separate landfill forecast.

- Pick the incinerator and landfill directly in their cards. The incinerator shows how much of its input comes from processing staff. The landfill shows ash inflow and time to fill.

- The vehicle picker shows two columns of models and adds a Workshop filter beside search. Click a production-line model to replace it or use its remove button.
- The landfill forecast highlights the number for continuous operation beside the selected landfill icon. Key metrics have stronger labels in the summary cards. The chain tooltip explains power demand, with incinerator information on its own row. The waste processing route has a divider and left-aligned connectors. Well output captions sit closer to their values. The waste summary connects sorting and hazardous waste treatment with a plus sign and the following stages with arrows. Switch help uses info icons. The resource grid starts with raw materials and fills down each column, from the leftmost to the rightmost, in both languages. The resource picker shows names beside icons, keeps search visible, highlights selection, hover and keyboard focus, and adjusts its grid to the window and resource count. Dropdowns gently reveal partially visible items on hover. The Add mine button is smaller and badges share the same alignment.

- Quarry slots take less space in the deposit editor. Lists omit missing image placeholders. Power station cards show fuel consumption, and waste processing cards show load, throughput and spare capacity.

- Quarry staffing can follow Settings or be set independently for each deposit group and the remaining mines. Well and water treatment cards sit side by side when space permits. Utility cards retain decimal precision for large values.

- Each deposit group and the remaining quarries can now use different excavators in each slot. Electricity, water and sewage requirements now use building cards in Utilities.

- Mine deposits are editable directly in a two-column grid that switches to one column on narrow screens. Mines outside the chain are grouped separately. Adding a mine focuses its count field.

- Waste processing requirements now appear as building cards in Utilities. Hover over the flow to see utilization, total throughput and spare capacity.

- Smoother dropdown scrolling and diagram highlighting. Table values of 5,000 or more are rounded to whole numbers, with full values in tooltips. The detailed building table has a separate sewage icon. Workers and workdays share one icon.

- Wide screens have more room for names. Table headings and diagram labels are larger. Hover to highlight immediate connections or hide surplus on the production diagram without changing the calculation.
- Power cards now include a capacity usage indicator below them. Sewage treatment and waste processing buildings show chemical use in matching tooltips. The resource legend explains the demand marker. Waste rows use the square-root scale to keep small flows visible. Percentages show each row’s share of the total.

- Year, default deposit quality and individual mine settings now appear above the targets. Click an arrow to adjust a value by one or hold it down for progressively faster changes.
- On desktop, the highlighted buttons for adding resources and vehicles share a row equally and stay above the targets as you scroll. The resource button opens a search. A target appears only after you choose a resource, with its quantity ready for editing.
- Individual mine deposits now open in a separate dialog with live updates. The year and default deposit quality remain in the panel.
- Choose a vehicle category to sort by numeric skills using the menu or quick buttons. Tooltips show truncated category names in full and explain why other tabs are unavailable for the selected factory. Quick sort buttons show the sort direction and keep their width.
- Long flows in the diagram now bend around intermediate nodes. The diagram adjusts the order of neighboring nodes to reduce crossings.

## 2.5.1 — 2026-12-21 — Saved chains and performance

### Changed
- Production chains update faster when editing targets, especially with large building catalogs.

### Fixed
- Overlapping imports no longer replace earlier changes to the chain library. When another tab edits the same chain, both versions are kept. An edit takes precedence over a concurrent deletion.
- If “Save and continue” fails, the current chain stays open for retry or export.
- Workshop vehicle names and cards now show the source pack. Search accepts pack names, and duplicate packs are distinguished by item ID.
- Incomplete building and vehicle catalogs now produce an error message during loading.

## 2.5.0 — 2026-12-19 — Deposits and mods

### Added
- **Workshop vehicle mods: parsing, icons, and catalog integration.** The app reads `script.ini` for every `$OBJECT_VEHICLE` in one item and builds complete consists through the shared vehicle parser. `preview.dds` becomes a 64 px icon in IndexedDB. Enabled models join the lazily loaded catalog. Targets for disabled or unloaded mod models are kept, marked “mod not loaded,” and excluded from calculations; unknown vanilla/DLC models are still removed. Saved chains identify required mods, including vehicle targets and deposit machines.
- **Workshop excavators in Quarry Machines.** Four `$SKILL_GRAVELMINING` vehicles from mods are available when enabled, with a mod badge and source card. A selection from a disabled or unloaded mod is kept; calculations use the default vehicle and show a warning.
- **Workshop vehicle models in the picker and cards.** Mod models use the existing line tabs, category filters, cargo and size details, model cards, and group cost formulas. The list and card mark their source; duplicate model names in the list show the mod name, the model folder when needed, and the Workshop ID if mod names collide.
- **Scheme: a node with mines of several types.** When a resource node builds mines of more than one type (listed sources of several types), its label reads “N mines, 2 types”, where N is all mines of the node (also on the “×N” badge); the hover card lists each type with its number of mines. A node with one type is unchanged.
- **A machine of its own for each source.** In “Sources by mine”, every source and the “other mines” row can have its own quarry machine (bauxite, gravel; first item “As in Settings”, the default). All occupied slots of the group use it; the slot count and “No workers” still come from Settings → Quarry machines. The summary shows the machine name only where it is its own; the building card names it next to the source. Saved chains store it (format version stays 3; older chains load as before); a machine missing from the data falls back to the Settings machines with a warning. CLI: `dep:<id>=<N>x<%>@<machine>`.

### Changed
- Vehicle `script.ini` parsing and model sizing now live in pure `src/core` modules. Vanilla/DLC catalog behavior is unchanged; Workshop `$TRAINSET <ITEM_ID>/<folder>` references resolve within one Workshop item, with purchase-excluded parts kept inside the complete consist.
- **Listed sources of several mine types on one resource are counted together.** Listed sources are mines that already stand on the map, including different types (an old Early Start mine and a new vanilla one on one resource). Listed mines of all types are always built; if they are not enough, extra mines of one type are added — with one type of listed sources it is that type, with several it is the default building among the producers of the resource, with the quality and machine of its “other mines”. The table has a row for each type with the breakdown of its own mines; output and load are shared across the types. A building chosen in the table still means “this type only”: sources of other types are not used (the panel shows “Sources not used”). A target in buildings ignores the sources of all types. Saved chains with sources of one type give the same numbers; with two types the second type is no longer ignored. Storage format unchanged.
- **A target in buildings does not use the sources.** If a resource target is set as “N buildings”, the sources of that resource are ignored in the whole chain (as when another building is chosen in the table): N mines are counted with the quality of the “other mines” of the type and their machine, or with the general quality if not set. The panel marks the type “Sources not used” with the reason “the target is set in buildings”. A “t/day” target (also after two targets of one resource merge into it) uses the sources as before, “Already have” and “Import” are unchanged. Saved chains with sources and an “N buildings” target now give different numbers (mine counts and what depends on them); the sources themselves stay saved. CLI: `rest:<id>=<%>@<machine>` sets the machine of the “other mines”.
- **Livestock storage waste uses 75 % of the store capacity.** A full store on the game card holds 0.75 × the capacity from the ini (farm 26.25 of 35 t, Early Start farm 18.75 of 25 t, slaughterhouse 11.25 of 15 t; measured), so the maximum waste is lower by a quarter: a farm gives bio waste 0.079 and fertiliser 0.394 t/day instead of 0.105 and 0.525.

## 2.4.0 — 2026-12-16 — Infrastructure and waste

### Added
- **“Utilities” tab (formerly “Disposal”) with sections Electricity | Water and sewage | Waste.** The section is remembered. Every section and sub-block has one layout: title and rule → number tiles → building choice → tables → notes. The choice of a power plant, sewage treatment plant, water treatment plant, incinerator or dump is in the name cell of the table, with the same list as the producer choice in Buildings (icon, name, ES badge right after the name, staff, card on hover). Formulas are in “How it is calculated”.
- **Electricity.** Plant choice, number of buildings (chain electricity plus waste-processing electricity divided by the plant output, rounded up), output, fuel and workers. Output measured in game = `$PRODUCTION eletric` × workers: coal 1400 MWh/day, Early Start coal 600, gas 1050, solar 560, single-reactor nuclear 4680, twin-reactor 9360, Early Start nuclear 2320; wind turbines are not offered (weather). The incinerator power plant is shown for reference only: 660 MWh/day per 60 t/day ≈ 11 MWh per 1 t, on average proportional to the flow; waste arrives in batches, so it cannot be the only source and pays to be connected through a substation with the highest consumption priority; it is not part of the plant count or the totals.
- **Water and sewage.** Two sub-blocks. Water: “Total water (before purification)” = purified water + raw water of buildings used directly (= demand of the Water node), tiles total / purified / raw with the breakdown in the hint; water treatment plants (moved here from the Buildings table; they stay in the chain totals, “Exclude raw” works as before) and chain wells (display only). Sewage: sewage treatment plant (by volume or pollution, whichever is larger: big 440 m³/day and 220 m³ of neutralisation, small 165 / 80), chemicals, workers, electricity, marked “pollution per guide”. The resource diagram is unchanged.
- **“What to connect” summary above the tabs.** Three cards — Electricity (chain, waste processing on a separate line that is not in the chain totals, the total, “power plant ×N”), Water and sewage (water, sewage, “sewage treatment ×N”), Waste (mixed and hazardous t/day, building counts, the selected dump: per year and “so that none fills up”, or “One is enough”). Always visible; a card is a link (click, Enter or Space opens its section of the Utilities tab; keyboard-focusable); the “i” icon next to values shows a hint and does not navigate. Three cards of equal height from 1200 px wide, one column when narrower. Icons come from the game. It replaces the former Electricity, Treated water, Sewage, Mixed waste and Hazardous waste cards. Power lines, transformers, pumping stations and pipes are not modelled — a line under the block.
- **Waste path diagram** (Utilities → Waste; the Waste tab keeps the table by building and a “Utilities →” link). The diagram looks like the resource diagram: bands, nodes with icons, “×N”, load, hover cards, path highlighting on click, Esc, “Expand”. Left to right: mixed and hazardous waste (t/day, “Waste table →” leads to the Waste tab) → the yard at the producer (primary sorting) or the general separation plant, the hazardous waste treatment plant (chemicals as an input), processing workers’ waste → incinerator → ash → dump; on the right, the sorted kinds (kinds with zero are hidden), “Destroyed” and “Burned”. Band colours match the Waste table legend; hovering a node shows its input and output by kind. Mixed waste → general sorting → the rest of sortable kinds becomes “other” → incinerator → ash → dumps; hazardous → plant (10 % destroyed, 90 % to “other”, no ash) → straight to the incinerator.
- **Incinerator, dump and primary sorting choice** above the diagram. Incinerator: large by default; small, small Early Start, heating plant, power plant (the last two note that their output is not calculated). Dump: 5 types, “Dump (medium)” 220 t by default; workers are not shown. Switches “Primary sorting at the producer” and “Bio waste separately too”. Saved with the chain. The two small incinerators share a game name: the Early Start one is told apart by the ES badge, staff is at the worker icon. The choice sits in a fixed grid that does not jump with name length.
- **Dump node:** capacity, wind loss, ash inflow and three numbers — “One fills up in N days”, “Per year ≈ N dumps”, “So that none fills up: N”; if the wind loss exceeds the inflow — “One is enough: …”.
- **Processing needs** under the diagram, in the style of the Buildings table, not included in chain totals or demand: buildings with icons, count, flow and load, workers, electricity per whole building; treatment plant chemicals per processed amount (0.049 t per 1 t) and processing workers’ waste (straight to the incinerator) as rows. Electricity comes from the game files (the process token plus the workers’ base 0.0005 MW per worker); incinerators, the waste power plant and the heating plant have no process token, so only the workers’ base is counted — the game card shows more (an incinerator at least 3.0 MWh/day), the note is in “How it is calculated”.
- **Power plants, sewage treatment plants and water wells in `data.json` (`utilityInfra`)** and **waste processing buildings (`wasteInfra`)**. Numbers come from the ini (output, staff, engineers, fuel, chemicals, electricity, throughput, extraction and destruction shares, ash flag, dump capacity, DLC, icons); the lists are `scripts/config/utility-infra.json` and `waste-infra.json`. Dump wind loss comes from in-game measurements. The buildings are not in the production graph.

### Changed
- **Flow width on both diagrams** now follows the amount to the power 0.33 (was the square root), with a minimum of 4 % of the thickest flow and at least 2 px, so thin flows stay visible and thick ones are narrower.
- **The chemicals switch now covers the hazardous waste plant.** “Exclude treatment consumables” is renamed “Exclude utilities chemicals” (water treatment, sewage treatment, hazardous waste plant). On (default): as before. Off: the chemicals of the hazardous waste plant (0.0493 t per t processed) are added to chain demand together with the water treatment chemicals — so saved chains with the switch off now have extra chemicals demand. The chemical plant makes hazardous waste itself; the loop is solved by repeated passes until it settles. In “Processing needs” the row is marked “in chain demand”. With the switch on, the “!” mark next to it also covers the hazardous waste plant’s chemicals: the card lists each consumption on its own line (“Water treatment”, “Waste disposal”), not a sum.
- **Ash wind loss at dumps — measured May–December.** The loss does not depend on how full the dump is, down to empty, and is not lower in winter. The calculation uses the mean of both measurements weighted by days, rounded down: small 0.16, small with crane 0.27, medium 0.27, large with crane 0.40, rail 0.57 t/day (was 0.16 / 0.26 / 0.25 / 0.40 / 0.53). January–April were not checked.
- **Livestock storage waste is now part of mixed waste.** The maximum for a full store (bio waste 0.3 %, fertiliser 1.5 % of the stock per day; measured on a farm) is added to the mixed container, its total and the processing path; the livestock group in the Waste tab is marked “with a full store” instead of “not in the total”.
- **Building flags `$WASTE_DISABLE` and `$WASTE_WORKERS_DISABLE` are read** (checked against game cards): the first removes production waste (workers’ waste stays), the second removes workers’ waste. No production building of the game has them; mod buildings follow the same rule.
- **Waste composition: `fuel`, `boards` and `uf6` profiles measured.** `fuel` (Space Program UDMH plant) is now burnable 0.7 / hazardous 0.2 / other 0.1 (was 0.8 / 0.1 / 0.1, derived from oil); `boards` is burnable 0.95 / other 0.05 (was 0.9 / 0.1); `uf6` is hazardous 0.8 / other 0.2 (was 0.7 / 0.3). Measured on tank readings and test mods with the resource as the only input. Hazardous-container shares of the UDMH and nuclear fuel plants shift by 1–3 points; the electronics plant (Early Start) shifts 0.003 t/day from “other” to “burnable”.
- **Saved chain format version 3.** Chains store the waste path options (incinerator, dump, primary sorting) and the chosen power plant and sewage treatment plant (a water-well field, if present, is ignored). Chains and files of 2.3.0 (versions 1 and 2) open with the missing options at their defaults; files of version 3 cannot be opened by older versions of the site.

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
