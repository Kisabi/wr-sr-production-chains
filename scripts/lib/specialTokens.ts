// Сверка конфига груза со SPECIAL-токенами складов зданий игры: `$STORAGE_SPECIAL`, `$STORAGE_IMPORT_SPECIAL`, `$STORAGE_EXPORT_SPECIAL`
// и их `_TRASH_BIG` / `_TRASH_SMALL` — `<токен> RESOURCE_TRANSPORT_<ТИП> <ёмкость> <id ресурса>` (notes/reports/archive/2.2.0/cargo-types-recon.md, п. 2).
// Единственное место в ini, где игра сама связывает ресурс с типом груза. Эвристику «единственный ресурс здания» не используем.
// Чистые функции, без fs: тексты ini приходят снаружи (строки, уже декодированные).
import type { CargoConfig } from "./cargoRules";

const SPECIAL = /^\$STORAGE(?:_IMPORT|_EXPORT)?_SPECIAL(?:_TRASH_BIG|_TRASH_SMALL)?$/;

/** Пары «тип + ресурс» из текста ini одного здания: ключ «ТИП/ресурс» → число строк. Закомментированные (`--`) строки пропускаются. */
export function specialPairs(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const a = raw.trim().split(/\s+/);
    if (a.length < 4 || !SPECIAL.test(a[0]!) || !a[1]!.startsWith("RESOURCE_TRANSPORT_")) continue;
    out.push(`${a[1]!.slice("RESOURCE_TRANSPORT_".length)}/${a[3]}`);
  }
  return out;
}

export interface SpecialCheck {
  /** Пары SPECIAL, которых нет в конфиге (ни с каким src). */
  missingInConfig: string[];
  /** Пары конфига с src file, которых нет в SPECIAL. */
  notInSpecial: string[];
  /** Всего различных пар в SPECIAL. */
  total: number;
}

/** Сравнение. pairs — объединение specialPairs по всем зданиям (vanilla, cwc, dlc3, dlc5). */
export function checkSpecial(cfg: CargoConfig, pairs: Iterable<string>): SpecialCheck {
  const special = new Set(pairs);
  const inCfg = new Set<string>();
  const notInSpecial: string[] = [];
  for (const [type, t] of Object.entries(cfg.types)) {
    for (const [id, r] of Object.entries(t.resources)) {
      inCfg.add(`${type}/${id}`);
      if (r.src.split("+").includes("file") && !special.has(`${type}/${id}`)) notInSpecial.push(`${type}/${id}`);
    }
  }
  return { missingInConfig: [...special].filter((p) => !inCfg.has(p)).sort(), notInSpecial: notInSpecial.sort(), total: special.size };
}
