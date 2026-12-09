# WR:SR Chains

Калькулятор производственных цепочек для Workers & Resources: Soviet Republic. Данные берутся из ini-файлов игры.
Production chains calculator for Workers & Resources: Soviet Republic. Data comes from the game's ini files.

Статус: 2.1.0 — режим ресурса («Производить» / «Уже есть» / «Импорт»), статистика сохранения (`stats.ini`), показ мусора производства; до него — 2.0.0: залежи по шахтам, сохранённые цепочки, моды Мастерской, DLC Space Program, ru/en. История — [CHANGELOG.ru.md](CHANGELOG.ru.md). / Status: 2.1.0 — resource mode (Produce / Already have / Import), save statistics (`stats.ini`), production waste display; before it, 2.0.0: deposits per mine, saved chains, Workshop mods, DLC Space Program, ru/en. History: [CHANGELOG.md](CHANGELOG.md).

Дальше: производство техники; затем цены и расчёт отходов. Версии — semver: мажорная только при несовместимости сохранённых цепочек, настроек или файлов экспорта. / Next: vehicle production; then prices and waste calculation. Versions follow semver: a major bump only when saved chains, settings or export files become incompatible.

## Что считает / What it does

По выбранным целям (т/день или число зданий) и году строит цепочку производства: сколько зданий, работников, сырья, воды и электричества нужно, что остаётся в излишке. Используются только числа и названия из файлов игры (ini и .btf), без самих файлов; формулы сверены с игрой, что проверено и что взято из гайдов — в разделе «Как считается» на сайте. / For the chosen targets (t/day or number of buildings) and year it builds the production chain: buildings, workers, inputs, water and electricity needed, and the surplus. Only numbers and names from the game's ini and .btf files are used, not the files themselves; the section "How it is calculated" on the site says what is checked against the game and what comes from guides.

Богатство залежей задаётся по шахтам: группы «N шахт × богатство» и богатство остальных. Цепочки сохраняются в браузере (список «Цепочки», импорт и экспорт файлов). / Source richness is set per mine: groups "N mines × richness" and the richness of the rest. Chains are saved in the browser ("Chains" list, file import and export).

Статистика сохранения: Настройки → «Статистика сохранения» — выберите `stats.ini` из папки сохранения. Свободный остаток ресурсов за последние 365 дней (произведено − потреблено − экспорт) подставляется в «Уже есть» автоматически (переключатель в Настройках); ручные значения главнее. В браузере хранится только итог. / Save statistics: Settings → "Save statistics" — choose `stats.ini` from a save folder. The free surplus over the last 365 days (produced − consumed − export) goes into "Already have" automatically (a switch in Settings); manual values win. Only the summary is kept in the browser.

Моды Workshop: Настройки → «Моды» — перетащите папку мода или всю `…\steamapps\workshop\content\784150`; здания разбираются тем же кодом, что и файлы игры. Все данные остаются в браузере (IndexedDB, localStorage); файлы игры в репозиторий и на сайт не попадают. / Workshop mods: Settings → "Mods" — drop a mod folder or the whole `…\steamapps\workshop\content\784150`; buildings are parsed by the same code as the game files. All data stays in the browser (IndexedDB, localStorage); game files are never added to the repository or the site.

DLC «Space Program» (dlc5): в данные входят четыре фабрики (жидкий кислород, N2O4, НПЗ, НДМГ). Гужевые здания (`h_*`, `$HORSE_WORKPLACE`) помечены и в автовыбор не берутся, пока не включена настройка. / DLC "Space Program" (dlc5): four factories are included (liquid oxygen, N2O4, refinery, UDMH). Horse-drawn buildings (`h_*`, `$HORSE_WORKPLACE`) are labelled and excluded from automatic choice unless the setting is on.

## Запуск локально / Running locally

```
npm install
npm run dev        # сервер разработки / dev server
npm test           # тесты / tests
npm run typecheck  # проверка типов / type check
npm run build      # сборка в dist/ / production build
npm run chain -- steel:2b ecomponents:1b 2053   # расчёт в консоли / chain in the console (b = зданий/buildings, без b — т/день; --fixed — без автовыбора здания / no auto building choice; --raw — строить и сырьё / build raw materials too)
npm run chain -- rawbauxite:200 dep:vanilla:bauxite_mine=2x80,1x40 rest:vanilla:bauxite_mine=60   # залежи: 2 шахты × 80 %, 1 × 40 %, остальные 60 % / sources by mine
npm run chain -- alumina:6b have:bauxite=100 have:coal=all import:gravel   # «Уже есть» (т/день или all) и «Импорт» / already have (per day or all) and import
npm run chain -- steel:2b 2053 --stats "…\media_soviet\save\<имя>\stats.ini"   # «Уже есть» из статистики сохранения (--stats-export-free — экспорт свободен) / already have from save statistics
npm run stats -- "…\media_soviet\save\<имя>\stats.ini"   # таблица статистики за 365 дней / save statistics table, last 365 days
```

Нужен Node 22 (см. `.nvmrc`). / Node 22 required (see `.nvmrc`).

## Обновление данных после патча / Updating data after a game patch

```
npm run build-data -- "<путь к игре>"
```

Путь — папка игры (например, `D:\Steam\steamapps\common\SovietRepublic`). Скрипт только читает её и ничего не меняет. / The path is the game folder; the script only reads it.

Собранные `public/data/` коммитятся в репозиторий. / The generated `public/data/` is committed.

`scripts/data/resources.json` — таблица ресурсов игры: id → номер строки названия в .btf и единица. / Game resource table: id → .btf name string number and unit.

Файлы игры не включаются в репозиторий, только числа, названия и уменьшенные иконки. / Game files are not included, only numbers, names and downscaled icons.

## Лицензия / License

MIT. Все изображения и данные принадлежат разработчикам игры. / All images and data belong to the game's developers.
