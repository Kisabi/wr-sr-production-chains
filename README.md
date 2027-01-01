# WR:SR Chains

Калькулятор производственных цепочек для Workers & Resources: Soviet Republic. Данные берутся из ini-файлов игры.
Production chains calculator for Workers & Resources: Soviet Republic. Data comes from the game's ini files.

Статус: 2.2.0 — производство техники (цель «модель × N в месяц / в год», производственные линии в цепочке); до него — 2.1.0: режим ресурса, статистика сохранения, показ мусора; 2.0.0: залежи по шахтам, сохранённые цепочки, моды Мастерской, DLC Space Program, ru/en. История — [CHANGELOG.ru.md](CHANGELOG.ru.md). / Status: 2.2.0 — vehicle production (target “model × N per month / per year”, production lines in the chain); before it, 2.1.0: resource mode, save statistics, waste display; 2.0.0: deposits per mine, saved chains, Workshop mods, DLC Space Program, ru/en. History: [CHANGELOG.md](CHANGELOG.md).

Дальше: цены; расчёт отходов; выбор DLC в Настройках; гужевая техника и кабины. Версии — semver: мажорная только при несовместимости сохранённых цепочек, настроек или файлов экспорта. / Next: prices; waste calculation; DLC selection in Settings; horse-drawn vehicles and cabins. Versions follow semver: a major bump only when saved chains, settings or export files become incompatible.

## Что считает / What it does

По выбранным целям (т/день или число зданий) и году строит цепочку производства: сколько зданий, работников, сырья, воды и электричества нужно, что остаётся в излишке. Используются только числа и названия из файлов игры (ini и .btf), без самих файлов; формулы сверены с игрой, что проверено и что взято из гайдов — в разделе «Справка» на сайте. / For the chosen targets (t/day or number of buildings) and year it builds the production chain: buildings, workers, inputs, water and electricity needed, and the surplus. Only numbers and names from the game's ini and .btf files are used, not the files themselves; the section "Help" on the site says what is checked against the game and what comes from guides.

Богатство залежей задаётся по шахтам: группы «N шахт × богатство» и богатство остальных. Цепочки сохраняются в браузере (список «Цепочки», импорт и экспорт файлов). / Source richness is set per mine: groups "N mines × richness" and the richness of the rest. Chains are saved in the browser ("Chains" list, file import and export).

Техника: «+ Техника» в панели целей — по умолчанию выбран режим «Здания». Укажите число заводов и очередь до 24 позиций или задайте выпуск в месяц или год. Под моделью укажите размер партии. Повторяется весь список. Модель выбирается в окне (поиск, вкладки Дорожная / Ж/д / Авиация / Суда, фильтр «Вид» по группам фильтра игры), рядом — карточка модели с трудоднями и расходом ресурсов на штуку. Автозавод, ж/д и авиастроительный заводы и сухой док считаются как здания цепочки: число линий, загрузка, работники, вода, электричество «≥», материалы и мусор. Не учитываются неполный штат, перевозки и погрузка; гужевая техника, кабины и техника модов не считаются. Данные техники (`public/data/vehicles.json`) загружаются только при первой цели-технике. / Vehicles: “+ Vehicle” in the targets panel — Buildings is selected by default. Set the number of factories and queue up to 24 entries, or enter monthly or yearly output. Enter the batch size below each model. The entire list repeats. The model is chosen in a picker (search, Road / Rail / Aircraft / Ships tabs, a “Type” filter by the game’s vehicle groups) with a model card showing workdays and resource cost per unit. Vehicle, railway and aircraft factories and the dry dock are calculated as chain buildings: line count, load, workers, water, electricity “≥”, materials and waste. Partial staff, transport and loading are not included; horse-drawn vehicles, cabins and mod vehicles are not computed. Vehicle data (`public/data/vehicles.json`) is loaded only with the first vehicle target.

Чтобы передать расчёт с остатками, включите автозаполнение из статистики и при сохранении отметьте «Зафиксировать остатки из статистики». Экспортируйте запись из библиотеки. Получателю нужны совместимая версия сайта (формат 5 для очередей, иначе 4), те же данные, моды, DLC и настройки расчёта. При обновлении цепочки остатки сохраняются до явной замены. / To share a calculation with available amounts, enable statistics autofill, select “Freeze available amounts from statistics” when saving and export the saved entry. The recipient needs a compatible app (format 5 for queues, otherwise 4), matching data, mods, DLC and calculation settings. Updating the chain keeps the frozen amounts until you replace them.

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
npm run chain -- veh:vanilla:personal_f125=30 veh:vanilla:an12=12y   # техника: 30 шт в месяц, 12 в год (m — месяц, по умолчанию; y — год) / vehicles: 30 per month, 12 per year
npm run chain -- steel:2b 2053 --stats "…\media_soviet\save\<имя>\stats.ini"   # «Уже есть» из статистики сохранения (--stats-export-free — экспорт свободен) / already have from save statistics
npm run stats -- "…\media_soviet\save\<имя>\stats.ini"   # таблица статистики за 365 дней / save statistics table, last 365 days
```

Нужен Node 26.13.1 (см. `.nvmrc`). / Node 26.13.1 required (see `.nvmrc`).

## Обновление данных после патча / Updating data after a game patch

```
npm run build-data -- "<путь к игре>"
```

```
npm run build-vehicles -- "<путь к игре>"
```

Путь — папка игры (например, `D:\Steam\steamapps\common\SovietRepublic`). Скрипты только читают её и ничего не меняют; `build-data` собирает `data.json`, `build-vehicles` — `vehicles.json` и иконки моделей. / The path is the game folder; the scripts only read it: `build-data` builds `data.json`, `build-vehicles` builds `vehicles.json` and model icons.

Собранные `public/data/` коммитятся в репозиторий. / The generated `public/data/` is committed.

`scripts/data/resources.json` — таблица ресурсов игры: id → номер строки названия в .btf и единица. / Game resource table: id → .btf name string number and unit.

Файлы игры не включаются в репозиторий, только числа, названия и уменьшенные иконки. / Game files are not included, only numbers, names and downscaled icons.

## Лицензия / License

MIT. Все изображения и данные принадлежат разработчикам игры. / All images and data belong to the game's developers.
