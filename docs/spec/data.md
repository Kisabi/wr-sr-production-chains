# Данные: источники, парсер ini, токены, схема JSON

> Часть спецификации WR:SR Chains. Оглавление — [SPEC.md](../../SPEC.md); решения по релизам — [docs/decisions](../decisions/); открытые вопросы — [QUESTIONS.md](../../QUESTIONS.md).

## Источники данных

Здание опознаётся по пути к файлу, а не по `$NAME`: моды часто несут чужой (vanilla) id имени.

| Источник | Где лежит | Формат | id здания |
| --- | --- | --- | --- |
| Vanilla | `media_soviet/buildings_types/*.ini` | один плоский ini на здание | `vanilla:<имя файла без .ini>` |
| DLC Early Start | `media_soviet/dlc3/buildings/<name>/building.ini` | папка: `building.ini`, `renderconfig.ini`, `imagegui.png`, модели | `dlc3:<name>` |
| cwc (здания с бесплатными обновлениями, не DLC; метки нет) | `media_soviet/cwc/buildings/<name>/building.ini` | как dlc3; рядом лежат папки ресурсов (`Material`, `mtl`, `textures`) без `building.ini` — пропускаются | `cwc:<name>` |
| DLC Space Program (dlc5) | `media_soviet/dlc5/buildings/<name>/building.ini` | как dlc3; в данные идут только 4 фабрики (`lox_plant`, `n2o4_plant`, `refinery`, `udmh_plant`) | `dlc5:<name>` |
| Мод Workshop | `steamapps/workshop/content/784150/<ITEM_ID>/` | `workshopconfig.ini` + одна или несколько папок зданий (`$OBJECT_BUILDING`) | `workshop:<$ITEM_ID>/<имя папки>` |

Обнаружение мода (разведка 2026-12-06):

1. Найти `workshopconfig.ini`, разобрать тем же парсером (конец файла — `$END`).
2. Принимать только `$ITEM_TYPE WORKSHOP_ITEMTYPE_BUILDING`; остальные типы пропускать с сообщением.
3. **В моде может быть несколько `$OBJECT_BUILDING`** (2914240581 «Coal and iron mines» — две шахты): каждая строка — папка здания, в ней `building.ini`. Правило «один мод = одно здание» неверно. id здания — `workshop:<ITEM_ID>/<имя папки>`; `source = { kind: "workshop", path: "<ITEM_ID>/<папка>/building.ini", workshopId, folder, itemName }` (`itemName` — `$ITEM_NAME`).
4. **Имя здания** (решение автора 2026-12-06): 1) `$NAME_STR` из building.ini; 2) иначе числовой `$NAME`, совпавший с `nameId` здания из `data.json` (vanilla/DLC/cwc), — его `names` (ru/en) (у 2914240581 `$NAME 6159` / `6160` — те же, что у угольной и железной шахты игры); 3) иначе `$ITEM_NAME`, а если зданий в моде больше одного — «`$ITEM_NAME` · `<папка>`». Метка «мод» — всегда (как метка DLC); в карточке строка «Мод: <ITEM_NAME> (<ITEM_ID>)».
5. **Иконка** (решение автора 2026-12-06): `imagegui.png` из папки здания; нет — `previewimage.png` из корня мода (у 3723405070 `imagegui.png` нет); нет и его — запасная иконка (иконка основного выпуска здания или общая). Картинка уменьшается в браузере до размера иконок сайта (canvas / `createImageBitmap`) перед сохранением: `previewimage.png` бывает 400+ КБ.
6. Новые ресурсы модами в обычной игре не добавляются (только через загрузчики модов — не поддерживаем); здание с ресурсом, которого нет в `data.json`, — предупреждение в отчёте загрузки (ресурс показывается по id).
7. Папка `$OBJECT_BUILDING` может быть вложенной и записанной через «\»: `Barriers\Concrete` читается как `Barriers/Concrete` (замер 784150: так у мода 2301277477).
8. Принимаются здания того же типа, что берёт сборка (`isProducingBuilding`: factory / mine / станция водоподготовки с `$PRODUCTION`); остальные — пропуск «не тот тип» с `$TYPE`. Неизвестные токены считаются только у принятых зданий.

Здания с `$OBSOLETE` (старый кирпичный завод) парсятся, но помечаются флагом и по умолчанию скрыты в выборе рецепта.

Гужевые здания (`horse: true`): id с префиксом `h_` (vanilla / DLC) или токен `$HORSE_WORKPLACE` (у модов — только токен), плюс `scripts/config/horse-buildings.json` (`include` / `exclude`, id; exclude сильнее). В автовыбор не берутся, пока не включена настройка «Гужевые здания в автовыборе» (правило `takenInAuto`, см. журнал решений); в списках производителей есть всегда, с меткой «Гужевой транспорт».

Дубли с одинаковыми нормами скрываются списком `scripts/config/hidden-buildings.json` (флаг `hidden`, как `obsolete`): сейчас `vanilla:fertilizer_liquid`, показывается `_v2`.

## Правила парсера ini

Парсер — одна чистая функция `parseIni(text: string): Token[]` без доступа к файловой системе, чтобы она работала и в Node при сборке, и в браузере. `Token = { key: string; args: (string|number)[]; line: number }`.

1. Текст: читать как UTF-8; если встречаются невалидные байты — перечитать как windows-1250 (польские строки в модах). Переводы строк `\r\n` → `\n`, BOM убрать.
2. Комментарии: всё после `//` вне кавычек отбрасывается.
3. Значимы только строки, которые после trim начинаются с `$`. Строки на `-` (выключенные токены, разделители) и любой другой текст игнорируются. Отрицательные числа внутри `$`-строки (координаты) — обычные аргументы, их не фильтровать.
4. Разделители аргументов — пробелы и табы в любом количестве. Первый токен — ключ (`$PRODUCTION`), ключ хранить без `$` и в верхнем регистре.
5. Строка в кавычках — один аргумент; она может тянуться на несколько строк, содержать пустые строки, BBCode и `$` (пример: `$ITEM_DESC`). Пока кавычка открыта, правила 2–3 не действуют.
6. Аргумент, который целиком число (`-?\d+(\.\d+)?`), превращать в `number`; остальные оставлять строками (имена ресурсов — как есть, включая игровую опечатку `eletric`).
7. `end` и `$END` завершают файл; всё после них игнорируется.
8. Повторы ключей нормальны (`$PRODUCTION`, `$CONSUMPTION`, `$STORAGE`): парсер возвращает список в порядке файла, сборка в здание — отдельный шаг.
9. Неизвестные ключи не ошибка. При сборке данных считать их и выводить в отчёт, чтобы замечать новые токены после патчей.

Второй слой — `buildBuilding(tokens, source): Building`: выбирает известные ключи по таблице ниже, остальное не трогает.

## Токены и поля

Все количества ресурсов в ini заданы на одного рабочего в день; электричество — в МВт на здание.

| Токен | Аргументы | Поле JSON | Статус |
| --- | --- | --- | --- |
| `$TYPE_FACTORY`, `$TYPE_MINE_*`, `$TYPE_STORAGE`, `$TYPE_CARGO_STATION`, прочие `$TYPE_*` | — | `kind`, `typeToken` | проверено |
| `$OBSOLETE` | — | `obsolete: true` | проверено |
| `$NAME` | числовой id | `nameId` (только vanilla/DLC) | проверено |
| `$NAME_STR` | строка | `nameRaw` | проверено |
| `$WORKERS_NEEDED` | число | `workers` | проверено |
| `$PROFESORS_NEEDED` | число | `professors` (необязательное; нет токена — нет поля) | работники с высшим образованием — часть полного штата; читается с 2.0.0 (до этого был неизвестным токеном), см. «Работники с высшим образованием» |
| `$PRODUCTION` | ресурс, т/рабочего/день | `production[]` | проверено |
| `$CONSUMPTION` | ресурс, т/рабочего/день | `consumption[]` | проверено |
| `$CONSUMPTION_PER_SECOND eletric` | МВт | `electricity.processMW` | проверено |
| `$CONSUMPTION_PER_SECOND <другой>` | ресурс, число | `perSecond[]` (сырое, без расчёта) | не встречалось |
| `$PRODUCTION_DECREASE_ACCORDING_YEAR` | p1 p2 p3 | `yearFactors.production` | проверено |
| `$CONSUMPTION_INCREASE_ACCORDING_YEAR` | p1 p2 p3 | `yearFactors.consumption` | проверено |
| `$ELETRIC_CONSUMPTION_LIVING_WORKER_FACTOR` | число, по умолч. 1 | `electricity.workerFactors.living` | проверено частично |
| `$ELETRIC_CONSUMPTION_LIGHTING_WORKER_FACTOR`, `_HEATING_`, `$ELETRIC_WITHOUT_WORKING_FACTOR`, `$ELETRIC_WITHOUT_LIGHTING_FACTOR` | число | `electricity.workerFactors.*` | хранить, в расчёте не участвуют |
| `$ELETRIC_CONSUMPTION_LOADING_FIXED`, `_UNLOADING_FIXED` | МВт | `electricity.loading.*FixedMW` | хранить, формула неизвестна |
| `$VEHICLE_LOADING_FACTOR`, `$VEHICLE_UNLOADING_FACTOR` | число | `electricity.loading.*Factor` | хранить, формула неизвестна |
| `$VEHICLE_UNLOADINGLOADING_MAXVAGONS` | число | `electricity.loading.maxWagons` | хранить |
| `$WORKING_VEHICLES_NEEDED` | число | `vehicles.workingNeeded` | число мест для техники; для зданий из `vehicle-mining.json` — предел количества машин |
| (конфиг `scripts/config/vehicle-mining.json`) | — | `vehicles.miningSkill` | какой навык машин прибавляется к рабочим в выпуске (сейчас только `gravelMining`) |
| (конфиг `scripts/config/hidden-buildings.json`) | — | `hidden: true` | дубль; ведёт себя как `obsolete` |
| (конфиг `scripts/config/excluded-buildings.json`) | — | здания нет в `data.json` | убрано из калькулятора совсем (асфальтовые и бетонные заводы, компостная станция); в `reports/data.raw.json` остаётся; ресурсы без других производителей — импорт (список — в отчёте сборки) |
| `$NAME`, `$NAME_STR`, `$SKILL_GRAVELMINING`, `$AVAILABLE` в `vehicles/*/script.ini` | строка, id, число, годы | `Vehicle.nameRaw`, `names`, `skills.gravelMining`, `available` | только машины с навыком; `$AVAILABLE` `to` ≥ 3000 → без `to`, только показ |
| `$COUNTRY` в `vehicles/*/script.ini` | id строки .btf | `Vehicle.country` | как `localize_country` в wr-sr-wagons: строка языка, иначе английская; только показ |
| `$STORAGE*`, `$STORAGE_FUEL` | тип, объём | `storage[]` | только показ |
| `$POLLUTION_*` | — | `raw` | вне v1 |
| `$WASTE_PRODUCTION_DISABLE` | — | `wasteProductionDisabled: true` | здание без мусора производства (мусор работников остаётся); читается с 2.2a, раньше — неизвестный токен. `$WASTE_WORKERS_DISABLE`, `$WASTE_DISABLE`, `$WASTE_CUSTOMERS_DISABLE` у зданий `data.json` не встречаются — остаются неизвестными токенами |
| `$PRODUCTION vehicles`, `$CONSUMPTION vehicles` | норма на рабочего | `vehicleFlows.production`, `vehicleFlows.consumption` (и `raw`) | служебный ресурс (контейнеры), не поток цепочки (Q-21); норма × `$WORKERS_NEEDED` входит в мусор (раздел «Мусор»). В `data.json` — только `uranium_conversion` и `nuclear_fuel_plant` (vanilla, dlc3); читается с 2026-12-09 |
| (конфиг `scripts/config/waste-model.json`) | — | `GameData.wasteModel` | все числа модели мусора; форма A/B — по порогу, не списком (раздел «Мусор») |

Ключи типа здания: `TYPE_FACTORY` → `factory`, `TYPE_MINE_*` → `mine`, `TYPE_STORAGE` → `storage`, `TYPE_CARGO_STATION` → `station`, остальное → `other`. В расчёт цепочек попадают только `factory` и `mine` с хотя бы одним `$PRODUCTION`.

## Схема выходного JSON

Сборка выдаёт один файл `data.json` с двумя словарями: ресурсы и здания. В JSON хранятся сырые значения из ini (на рабочего, без годовых коэффициентов); всё производное считает калькулятор. Моды из браузера добавляются в тот же словарь `buildings` в памяти.

```typescript
interface GameData {
  schemaVersion: 1;
  generatedAt: string;          // ISO-дата сборки
  gameBuild?: string;           // если удастся вытащить версию
  resources: Record<string, Resource>;   // ключ = игровой id: "plastics", "eletric"
  buildings: Record<string, Building>;   // ключ = "vanilla:...", "dlc3:...", "workshop:..."
  vehicles?: Record<string, Vehicle>;    // машины с навыком добычи; ключ = "vanilla:<папка>", "dlc3:<папка>"
  defaultVehicle?: string;               // машина по умолчанию для зданий с vehicles.miningSkill
  wasteModel?: WasteModel;               // модель мусора (scripts/config/waste-model.json); нет — мусор не считается
}

type WasteKind = "construction" | "metal" | "aluminium" | "plastic" | "bio" | "fertiliser" | "burnable" | "hazardous" | "other" | "ash";
type WasteProfile = Partial<Record<WasteKind, number>>;   // доли, сумма 1

interface WasteModel {
  rateA: number; rateB: number; rateMine: number;          // 0.05, 0.0125, 0.0175
  thresholdA: number;                                       // 0.25: rateA × D ≥ порога → A, иначе B
  workerKg: number; workerKgMining: number; workerKgWell: number;   // 0.60, 0.43, 0.20 кг/сут на человека
  wellMineTypes: string[];                                  // $TYPE_MINE_WATER*, workerKgWell
  hazardShare: number;                                      // 0.3
  weights: Record<string, number>;                          // вес ресурса; нет — 1
  profiles: Record<string, WasteProfile>;                   // состав входного ресурса; нет — «не определён»
  noProduction: string[];                                   // без производственного мусора, флага нет
  livestockStorage: { bioPerDay: number; fertiliserPerDay: number };   // 0.003, 0.015 запаса в сутки
  mines: Record<string, WasteProfile>;                      // $TYPE_* шахты-залежи → состав
}

interface Vehicle {
  id: string;
  source: { kind: "vanilla" | "dlc"; path: string; dlc?: "dlc3" | "cwc" };
  nameRaw?: string;                      // $NAME_STR
  names: { en?: string; ru?: string };   // по $NAME через .btf, если есть
  skills: { gravelMining: number };      // $SKILL_GRAVELMINING
  available?: { from: number; to?: number };   // $AVAILABLE, только показ
  icon?: string;                         // png в папке машины, иначе preview.dds (DXT1/3/5, обрезка по альфе)
  country?: { en?: string; ru?: string };      // $COUNTRY через .btf, только показ (поле добавлено, schemaVersion 1)
}

type LineKind = "vehicle" | "rail" | "air" | "dock";   // вид производственной линии техники

interface Resource {
  id: string;
  names: { en?: string; ru?: string };
  unit: "t" | "m3" | "MWh" | "other" | "workday";   // workday — трудодни линии (только line:*)
  icon?: string;
  line?: LineKind;              // условный ресурс «трудодни линии» line:<вид>; в интерфейсе не показывается (isLineResource)
}

interface Building {
  id: string;
  source: { kind: "vanilla" | "dlc" | "workshop"; path: string; dlc?: "dlc3" | "cwc" | "dlc5"; workshopId?: string; folder?: string; itemName?: string };
  kind: "factory" | "mine" | "waterTreatment" | "productionLine" | "storage" | "station" | "other";
  line?: { kind: LineKind };    // только у productionLine: вид линии (поле добавлено, schemaVersion 1)
  typeToken: string;            // "TYPE_FACTORY", "TYPE_MINE_COAL", ...
  obsolete: boolean;
  hidden?: boolean;             // дубль из hidden-buildings.json
  horse?: true;                 // гужевое: $HORSE_WORKPLACE или префикс h_ (horse-buildings.json)
  recycling?: true;             // переработка отходов: вход из waste-resources.json
  nameId?: number;              // $NAME, только vanilla/DLC
  nameRaw?: string;             // $NAME_STR или $ITEM_NAME
  names: { en?: string; ru?: string };
  icon?: string;
  workers: number;
  professors?: number;          // $PROFESORS_NEEDED: работники с высшим образованием, часть полного штата (поле добавлено, schemaVersion 1)
  production: Flow[];
  consumption: Flow[];
  yearFactors?: {
    production?: { p1: number; p2: number; min: number };
    consumption?: { p1: number; p2: number; cap: number };
  };
  electricity: {
    processMW: number;          // $CONSUMPTION_PER_SECOND eletric, 0 если нет
    workerFactors: { living: number; lighting?: number; heating?: number; withoutWorking?: number; withoutLighting?: number };
    loading?: { loadingFixedMW?: number; unloadingFixedMW?: number; loadingFactor?: number; unloadingFactor?: number; maxWagons?: number };
    totalAccuracy: "exact" | "estimate";   // estimate, если есть loading
  };
  vehicles?: { workingNeeded?: number; miningSkill?: "gravelMining" };
  storage?: { kind: string; capacity: number; resource?: string }[];
  wasteProductionDisabled?: true;  // $WASTE_PRODUCTION_DISABLE (поле добавлено, schemaVersion 1)
  vehicleFlows?: { consumption?: number; production?: number };   // $CONSUMPTION / $PRODUCTION vehicles на рабочего: только мусор (поле добавлено, schemaVersion 1)
  raw?: Record<string, (string | number)[][]>;   // неизвестные токены, для отладки
}

interface Flow { resource: string; perWorkerDay: number }
```

Правила схемы:

- В `production`/`consumption` не попадает `eletric`: электричество живёт только в `electricity`.
- Вода для рабочих в JSON не хранится, её считает калькулятор по числу рабочих.
- Поля `vehicles`, `defaultVehicle`, `hidden`, `recycling`, `vehicles.miningSkill`, `professors`, `source.folder`, `source.itemName`, `wasteProductionDisabled`, `wasteModel`, `vehicleFlows`, `wasteModel.thresholdA` только добавлены: `schemaVersion` остаётся 1, отсутствие полей читается как «нет техники». `wasteModel.formB` и `wasteModel.mineRule` удалены (2026-12-09): модель мусора собирается вместе с сайтом, отдельно не читается.
- **Производственные линии и трудодни (2026-12-10, этап «Техника», шаг 4, этап 1).** Здания `$TYPE_PRODUCTION_LINE` с подтипом из `scripts/config/vehicle-lines.json` (7 в охвате и устаревшая `vanilla:production_train`) — `kind: "productionLine"`, `line: { kind }`, `production: [{ resource: "line:<вид>", perWorkerDay: 1 }]` (`$WORKERS_NEEDED` трудодней в сутки), `consumption: []`; нормы `$CONSUMPTION … 1` ini — не расход (recon-lines, п. 3), только в `raw`; `vehicleFlows` у линий нет. Ресурсы `line:vehicle`, `line:rail`, `line:air`, `line:dock` — `unit: "workday"`, поле `line`, без иконки. Поля `kind: "productionLine"`, `Building.line`, `Resource.unit: "workday"`, `Resource.line` только добавлены: `schemaVersion` остаётся 1. Линии не производители обычных ресурсов (`isProducingBuilding` — только factory / mine / waterTreatment; `producersOf` берёт линии только для `line:*` — с этапа 2, см. «Цель-техника в цепочке»); `line:*` в интерфейсе, режимах, статистике и консоли скрыты (`isLineResource`, `src/core/vehicleLine.ts`).
- Любое несовместимое изменение схемы → `schemaVersion + 1`; сайт проверяет версию при загрузке.
- Имена ресурсов из модов, которых нет в `resources`, добавляются с `names = {}` и показываются по id.
