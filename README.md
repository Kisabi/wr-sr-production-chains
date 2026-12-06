# WR:SR Chains

Калькулятор производственных цепочек для Workers & Resources: Soviet Republic. Данные берутся из ini-файлов игры.
Production chains calculator for Workers & Resources: Soviet Republic. Data comes from the game's ini files.

Статус: релиз «Второй пятилетний план» (2.0.0) — залежи по шахтам, сохранённые цепочки, моды Мастерской в браузере, DLC Space Program, ru/en. История — [CHANGELOG.ru.md](CHANGELOG.ru.md). / Status: release "The Second Five-Year Plan" (2.0.0) — source richness per mine, saved chains, Workshop mods in the browser, DLC Space Program, ru/en. History — [CHANGELOG.md](CHANGELOG.md).

Планы: «Третий пятилетний план» — `stats.ini` (цены, собственные ресурсы) и отходы. Версии — по номерам, у выпусков есть названия. / Plans: "Third Five-Year Plan" — `stats.ini` (prices, own resources) and waste. Versions are numbered; releases have names.

## Что считает / What it does

По выбранным целям (т/день или число зданий) и году строит цепочку производства: сколько зданий, работников, сырья, воды и электричества нужно, что остаётся в излишке. Используются только числа и названия из файлов игры (ini и .btf), без самих файлов; формулы сверены с игрой, что проверено и что взято из гайдов — в разделе «Как считается» на сайте. / For the chosen targets (t/day or number of buildings) and year it builds the production chain: buildings, workers, inputs, water and electricity needed, and the surplus. Only numbers and names from the game's ini and .btf files are used, not the files themselves; the section "How it is calculated" on the site says what is checked against the game and what comes from guides.

Богатство залежей задаётся по шахтам: группы «N шахт × богатство» и богатство остальных. Цепочки сохраняются в браузере (список «Цепочки», импорт и экспорт файлов). / Source richness is set per mine: groups "N mines × richness" and the richness of the rest. Chains are saved in the browser ("Chains" list, file import and export).

Моды Workshop: Настройки → «Моды» — перетащите папку мода или всю `…\steamapps\workshop\content84150`; здания разбираются тем же кодом, что и файлы игры. Все данные остаются в браузере (IndexedDB, localStorage); файлы игры в репозиторий и на сайт не попадают. / Workshop mods: Settings → "Mods" — drop a mod folder or the whole `…\steamapps\workshop\content84150`; buildings are parsed by the same code as the game files. All data stays in the browser (IndexedDB, localStorage); game files are never added to the repository or the site.

DLC «Space Program» (dlc5): в данные входят четыре фабрики (жидкий кислород, N2O4, НПЗ, НДМГ). Гужевые здания (`h_*`, `$HORSE_WORKPLACE`) помечены и в автовыбор не берутся, пока не включена настройка. / DLC "Space Program" (dlc5): four factories are included (liquid oxygen, N2O4, refinery, UDMH). Horse-drawn buildings (`h_*`, `$HORSE_WORKPLACE`) are labelled and excluded from automatic choice unless the setting is on.

## Запуск локально / Running locally

```
npm install
npm run dev        # сервер разработки / dev server
npm test           # тесты / tests
npm run typecheck  # проверка типов / type check
npm run build      # сборка в dist/ / production build
npm run chain -- steel:2b ecomponents:1b 2053   # расчёт в консоли / chain in the console (b = зданий/buildings, без b — т/день; --fixed — без автовыбора здания / no auto building choice)
npm run chain -- rawbauxite:200 dep:vanilla:bauxite_mine=2x80,1x40 rest:vanilla:bauxite_mine=60   # залежи: 2 шахты × 80 %, 1 × 40 %, остальные 60 % / sources by mine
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
