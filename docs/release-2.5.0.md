# v2.5.0 — Залежи и моды / Deposits and mods

## Русский

### Залежи
- Заданная техника карьера теперь выбирается отдельно для каждой залежи и для «остальных» шахт. Формат сохранённых цепочек остаётся версии 3.
- Заданные залежи разных типов на одном ресурсе считаются вместе. Если цель ресурса задана числом зданий, его залежи не используются.
- Вместимость склада скота учитывается как 75 % ёмкости из файлов игры; вместе с ней скорректирован максимум производимого мусора.

### Моды техники Workshop
- Модели производственных линий разбираются и добавляются в браузерный каталог вместе с иконками `preview.dds`; расход считается общими формулами группы.
- Модели модов доступны в обычном пикере, фильтрах и карточках. Цели для отключённых или незагруженных модов сохраняются и не участвуют в расчёте; сайт показывает предупреждение.
- Четыре машины модов с навыком гравийного карьера доступны в «Технике карьеров». Сохранённый выбор незагруженной машины остаётся, пока расчёт использует доступную технику по умолчанию.
- При загрузке сохранённой цепочки сайт сообщает, какие моды нужны для выбранных зданий, моделей техники и машин залежей.

### Схема
- Узел ресурса с шахтами нескольких типов показывает их общее число и количество типов; карточка узла содержит разбивку по типам.

Формулы и решения: [CHANGELOG.ru.md](../CHANGELOG.ru.md).

## English

### Deposits
- Quarry machines can be selected per deposit and for the “other mines”. Saved chains remain at format version 3.
- Listed deposits of different mine types on one resource are counted together. A target specified as a number of buildings ignores that resource’s deposits.
- Livestock storage capacity is 75% of the capacity in the game files; the maximum waste from a full store is adjusted accordingly.

### Workshop vehicle mods
- Production line models are parsed into the browser catalog with their `preview.dds` icons; costs use the shared group formulas.
- Mod models use the regular picker, filters, and cards. Targets for disabled or unloaded mods are kept out of calculations and show a warning.
- Four mod vehicles with the gravel mining skill are available in Quarry Machines. A saved selection remains when its mod is unavailable, while calculations use an available default vehicle.
- When loading a saved chain, the app lists required mods for selected buildings, vehicle models, and deposit machines.

### Scheme
- A resource node with mines of several types shows the combined mine count and number of types; its card breaks down the mines by type.

Details: [CHANGELOG.md](../CHANGELOG.md).
