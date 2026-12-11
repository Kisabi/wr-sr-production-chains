// Груз модели по ресурсам (SPEC, «Груз по ресурсам»): вместимость × плотность ресурса. Чистые функции, без DOM и fs.
// Плотности — НЕ из файлов игры (множителей в ini нет): замеры автора по тултипам игры, SPECIAL-токены складов и таблица сообщества
// (scripts/config/cargo-types.json, у каждой пары — источник src; не подтверждённые в правила не попадают).

/** Тип груза модели ($RESOURCE_TRANSPORT_TYPE без префикса: OPEN, COVERED, …) → ресурс → плотность (доля вместимости). */
export type CargoRules = Record<string, Record<string, number>>;

/**
 * Тонны ресурса при вместимости capacity и плотности density — как показывает игра: ≥ 10 т — дробь отбрасывается,
 * < 10 т — до десятых обычным округлением. Float считается как есть: 17 × 0,35 = 5,949999… → 5,9 (так и в игре);
 * для отбрасывания дроби — поправка на шум float (28,999999999999996 → 29).
 */
export function cargoTons(capacity: number, density: number): number {
  const x = capacity * density;
  if (x >= 10 - 1e-9) return Math.floor(x + 1e-9);
  return Math.round(x * 10) / 10;
}

export interface CargoLine {
  resource: string;
  tons: number;
}

/**
 * Что и сколько везёт модель с грузом transport и суммарной вместимостью capacity. Порядок — по убыванию тонн, затем по id ресурса
 * (интерфейс досортировывает по названию). only — $RESOURCE_ALLOW_ONLY модели (лесовоз): только эти ресурсы.
 * Нет правил для типа груза (CRYO, HYPERGOLIC и др.) → пустой список: вызывающий показывает общую вместимость.
 */
export function cargoLines(capacity: number, transport: string | undefined, rules: CargoRules | undefined, only?: readonly string[]): CargoLine[] {
  const byRes = transport ? rules?.[transport] : undefined;
  if (!byRes || !(capacity > 0)) return [];
  const lines: CargoLine[] = [];
  for (const [resource, density] of Object.entries(byRes)) {
    if (only && !only.includes(resource)) continue;
    const tons = cargoTons(capacity, density);
    if (tons > 0) lines.push({ resource, tons });
  }
  return lines.sort((a, b) => b.tons - a.tons || (a.resource < b.resource ? -1 : a.resource > b.resource ? 1 : 0));
}
