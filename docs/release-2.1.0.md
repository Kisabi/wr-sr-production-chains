# v2.1.0 — Режим ресурса, статистика сохранения, мусор / Resource mode, save statistics, waste

## Русский

Новые возможности без изменения форматов: сохранённые цепочки и файлы экспорта 2.0.0 читаются.

- Режим ресурса: «Производить» / «Уже есть» / «Импорт»; «Уже есть» — число в день или «Всё: ветка не строится».
- Статистика сохранения (`stats.ini`): свободный остаток ресурсов за 365 дней подставляется в «Уже есть» автоматически; в браузере хранится только итог.
- Показ мусора производства: вкладка «Мусор» с составом по контейнерам (модель по карточкам игры, на расчёт не влияет).
- Вкладки «Схема / Здания / Ресурсы / Мусор», единый стиль таблиц, меню разделов в Настройках.
- Консоль: `have:` / `import:`, `--stats`, `npm run stats`.

Подробно: [CHANGELOG.ru.md](../CHANGELOG.ru.md).

## English

New features with no format changes: saved chains and export files from 2.0.0 still load.

- Resource mode: “Produce” / “Already have” / “Import”; “Already have” takes an amount per day or “All: branch not built”.
- Save statistics (`stats.ini`): the free surplus over 365 days goes into “Already have” automatically; only the summary is kept in the browser.
- Production waste display: a “Waste” tab with composition per container (a model from the game's cards, does not affect the calculation).
- Tabs “Diagram / Buildings / Resources / Waste”, one table style, a section menu in Settings.
- Console: `have:` / `import:`, `--stats`, `npm run stats`.

Details: [CHANGELOG.md](../CHANGELOG.md).
