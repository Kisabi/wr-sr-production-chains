# WR:SR Chains

Калькулятор производственных цепочек для Workers & Resources: Soviet Republic. Данные берутся из ini-файлов игры.
Production chains calculator for Workers & Resources: Soviet Republic. Data comes from the game's ini files.

Статус: минимальный интерфейс — ресурс, тонн в день, год, качество → здания, импорт, излишки. / Status: minimal UI — resource, tons per day, year, quality → buildings, import, surplus.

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
