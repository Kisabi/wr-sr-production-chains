# WR:SR Chains

Калькулятор производственных цепочек для Workers & Resources: Soviet Republic. Данные берутся из ini-файлов игры.
Production chains calculator for Workers & Resources: Soviet Republic. Data comes from the game's ini files.

Статус: релиз «Первый пятилетний план» (1.0.0) — таблица цепочки, схема Санки, термины как в игре, электричество производств (≥), вода и очистка (тексты воды), подсказки без дублей, техника карьеров с названиями из игры, настройки, ru/en. / Status: release "First Five-Year Plan" (1.0.0) — chain table, Sankey diagram, in-game terms, production electricity (≥), water and treatment (water texts), tooltips without duplicates, quarry machines with in-game names, settings, ru/en.

Планы: «Второй пятилетний план» — моды Workshop в браузере (перетащить папку мода, разбор тем же кодом); «Третий пятилетний план» — `stats.ini` (цены, собственные ресурсы) и отходы. Версии — по номерам, у выпусков есть названия. / Plans: "Second Five-Year Plan" — Workshop mods in the browser (drop a mod folder, parsed by the same code); "Third Five-Year Plan" — `stats.ini` (prices, own resources) and waste. Versions are numbered; releases have names.

## Что считает / What it does

По выбранным целям (т/день или число зданий) и году строит цепочку производства: сколько зданий, работников, сырья, воды и электричества нужно, что остаётся в излишке. Используются только числа и названия из файлов игры (ini и .btf), без самих файлов; формулы сверены с игрой, что проверено и что взято из гайдов — в разделе «Как считается» на сайте. / For the chosen targets (t/day or number of buildings) and year it builds the production chain: buildings, workers, inputs, water and electricity needed, and the surplus. Only numbers and names from the game's ini and .btf files are used, not the files themselves; the section "How it is calculated" on the site says what is checked against the game and what comes from guides.

## Запуск локально / Running locally

```
npm install
npm run dev        # сервер разработки / dev server
npm test           # тесты / tests
npm run typecheck  # проверка типов / type check
npm run build      # сборка в dist/ / production build
npm run chain -- steel:2b ecomponents:1b 2053   # расчёт в консоли / chain in the console (b = зданий/buildings, без b — т/день; --fixed — без автовыбора здания / no auto building choice)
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
