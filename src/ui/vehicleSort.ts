/**
 * Поля сортировки окна (итерация 7, п. 2), в порядке списка «Сортировка». cat — группа «Вида», затем название; from / to — первый и
 * последний год выпуска; capacity — ΣC (т или места); power — ΣP; weight — как на карточке; speed — $MOVEMENT_SPEED головы; length — длина по bbox.bin (сумма по единицам состава, м);
 * workDays — трудодни на штуку; perDay — шт/сут на одной линии первого вида (vanilla). Нет bbox.bin — нет длины, модель в конце.
 */
export const SORT_FIELDS = ["name", "cat", "from", "to", "capacity", "power", "weight", "speed", "length", "workDays", "perDay"] as const;
export type PickerSort = (typeof SORT_FIELDS)[number] | `skill:${string}`;
export type SortDir = "asc" | "desc";
export const DEFAULT_SORT: PickerSort = "name";
export const DEFAULT_SORT_DIR: SortDir = "asc";
export const isPickerSort = (v: unknown): v is PickerSort => SORT_FIELDS.some((field) => field === v);
export const isSortDir = (v: unknown): v is SortDir => v === "asc" || v === "desc";
