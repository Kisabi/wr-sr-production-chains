# v2.5.1 — Сохранение цепочек и производительность / Saved chains and performance

## Русский

Цепочки пересчитываются быстрее при изменении целей. Особенно заметна разница при большом количестве зданий в каталоге. Формулы расчёта и формат сохранений остались прежними.

### Библиотека цепочек

- Если запустить второй импорт до завершения первого, результаты обоих импортов останутся в библиотеке.
- Если при сохранении обнаружены разные правки одной цепочки в двух вкладках, калькулятор сохранит обе версии. При конфликте изменения с удалением сохранится изменённая цепочка.
- Если «Сохранить и продолжить» не удалось, текущая цепочка останется открытой. Можно повторить сохранение или экспортировать цепочку в файл.

### Техника и здания

- В списке и карточках техники Workshop видны названия модов. По названию мода можно найти его модели. Одноимённые моды различаются по ID.
- Если каталог зданий или техники загрузился не полностью, калькулятор сообщит об ошибке.

## English

Production chains update faster when you edit a target, especially with a large building catalog. Calculation formulas and the saved chain format are unchanged.

### Chain library

- If you start a second import while the first is still running, the library keeps the results of both imports.
- When the calculator detects conflicting edits to the same chain in two tabs, it saves both versions. If one tab deletes a chain while another edits it, the edited chain is kept.
- If “Save and continue” fails, the current chain stays open. You can try saving again or export the chain to a file.

### Vehicles and buildings

- Workshop vehicles now show the mod name in the list and on the vehicle card. Search by mod name to find its models. Item IDs distinguish mods with the same name.
- The calculator reports a loading error if the building or vehicle catalog is incomplete.
