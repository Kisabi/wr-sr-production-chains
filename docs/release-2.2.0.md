# v2.2.0 — Производство техники / Vehicle production

## Русский

Новые возможности без изменения форматов: сохранённые цепочки, файлы экспорта и настройки 2.1.0 читаются.

- Цель-техника: «модель × N в месяц / в год» рядом с целями-ресурсами; до 10 моделей; цепочка может состоять только из техники.
- Окно выбора модели (поиск, вкладки по линии, фильтр «Вид» — группы фильтра игры, год) и карточка модели: трудодни и расход ресурсов на штуку, выпуск одной линии, мощность, масса, вместимость.
- Автозавод, железнодорожный и авиастроительный заводы (vanilla и Early Start) и сухой док — здания цепочки: число линий, загрузка, работники и инженеры, вода, электричество «≥», мусор линий.
- «Здания»: выпуск линии — модели в шт/период и загрузка; «Схема»: узел цели-техники.
- Не учитываются: неполный штат, перевозка материалов и готовой техники, погрузка (электричество «≥»). Не считаются гужевая техника, кабины и техника из модов.
- Консоль: `veh:<id модели>=<N>[m|y]`.

Подробно: [CHANGELOG.ru.md](../CHANGELOG.ru.md).

## English

New features with no format changes: saved chains, export files and settings from 2.1.0 still load.

- Vehicle targets: “model × N per month / per year” next to resource targets; up to 10 models; a chain may consist of vehicles only.
- Model picker (search, tabs by line, “Type” filter — the game’s vehicle groups, year) and model card: workdays and resource cost per unit, output of one line, power, weight, capacity.
- The vehicle factory, railway and aircraft factories (vanilla and Early Start) and the dry dock are chain buildings: line count, load, workers and engineers, water, electricity “≥”, line waste.
- “Buildings”: line output lists models in units per period and the load; “Diagram”: a vehicle target node.
- Not included: partial staff, transport of materials and finished vehicles, loading (electricity “≥”). Horse-drawn vehicles, cabins and vehicles from mods are not computed.
- Console: `veh:<model id>=<N>[m|y]`.

Details: [CHANGELOG.md](../CHANGELOG.md).
