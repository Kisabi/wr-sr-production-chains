# v2.4.0 — Инфраструктура и мусор / Infrastructure and waste

## Русский

Формат сохранённой цепочки — версия 3: цепочки и файлы 2.3.0 открываются, файлы 2.4.0 прежние версии сайта не откроют.

- «Что подключить» над вкладками: три карточки — электричество, вода и стоки, мусор; карточка открывает свой раздел вкладки «Коммуникации». Показ без выбора зданий; ЛЭП, трансформаторы, насосные и трубы не моделируются.
- Вкладка «Коммуникации» (бывшая «Утилизация»): разделы «Электричество», «Вода и стоки» и «Мусор». Выбор электростанции, очистных и водоочистных станций, скважины цепочки; число зданий и их нужды. Схема пути мусора: первичная или общая сортировка, завод утилизации опасных отходов, печь, свалка с выветриванием золы.
- «Не учитывать химикаты коммуникаций»: кнопка охватывает водоочистные, очистные стоков и завод утилизации опасных отходов. При выключенной кнопке спрос сохранённых цепочек вырастет на химикаты завода опасных.
- Уточнённые профили мусора: `fuel`, `boards`, `uf6` замерены; выветривание золы — по замерам май–декабрь; толщина лент на схемах — степень 0,33.
- Мусор от хранения скота входит в смешанные отходы (максимум при полном складе).

Подробно: [CHANGELOG.ru.md](../CHANGELOG.ru.md).

## English

Saved chain format is now version 3: chains and files from 2.3.0 still load; files from 2.4.0 cannot be opened by older versions of the site.

- “What to connect” above the tabs: three cards — electricity, water and sewage, waste; a card opens its section of the Utilities tab. Display only; power lines, transformers, pumping stations and pipes are not modelled.
- Utilities tab (formerly “Disposal”): Electricity, Water and sewage and Waste sections. Choice of power plant, sewage and water treatment plants, chain wells; building counts and their needs. Waste path diagram: primary or general sorting, the hazardous waste plant, incinerator, dump with ash wind loss.
- “Exclude utilities chemicals”: the switch covers water treatment, sewage treatment and the hazardous waste plant. With the switch off, the demand of saved chains grows by the hazardous waste plant’s chemicals.
- Refined waste profiles: `fuel`, `boards`, `uf6` measured; ash wind loss measured May–December; flow width on the diagrams follows the power 0.33.
- Livestock storage waste is part of mixed waste (maximum for a full store).

Details: [CHANGELOG.md](../CHANGELOG.md).
