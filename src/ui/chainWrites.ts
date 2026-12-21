import {
  SAVED_CHAINS_KEY, importChains, newChainId, parseSavedChains, serializeSavedChains, writeSavedChains,
  type ChainSnapshot,
} from "./savedChains";

type List = ChainSnapshot[];
export type LibraryEdit = (current: List) => List;
const same = (a: ChainSnapshot | undefined, b: ChainSnapshot | undefined) =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

/** Сверка по ID относительно последнего прочитанного списка. Не откатываем чужие правки нетронутых строк. */
export function mergeLibrary(base: List, local: List, remote: List, untitled: string) {
  const before = new Map(base.map(c => [c.id, c]));
  const edited = new Map(local.map(c => [c.id, c]));
  const seen = new Set<string>();
  const kept: List = [];
  const copies: List = [];
  let conflict = false;
  for (const other of remote) {
    seen.add(other.id);
    const old = before.get(other.id);
    const mine = edited.get(other.id);
    if (!old || same(old, mine)) {
      kept.push(other);
    } else if (same(old, other) || same(mine, other)) {
      if (mine) kept.push(mine);
    } else {
      // Правка важнее удаления. При двух правках оставляем текущий ID локальной версии.
      conflict = true;
      if (mine) {
        kept.push(mine);
        copies.push(other);
      } else kept.push(other);
    }
  }
  const additions = local.filter(c => {
    const old = before.get(c.id);
    if (!old) return true;
    if (seen.has(c.id) || same(old, c)) return false;
    conflict = true;
    return true;
  });
  const { chains } = importChains(kept, [...additions, ...copies], newChainId, untitled);
  return { chains, conflict };
}

/** На экземпляр App. В памяти остаются и не записанные из-за квоты изменения. */
export function createChainWriter(initial: List) {
  let base = initial;
  let baseRaw: string | null = serializeSavedChains(initial);
  let memory = initial;
  return async (edit: LibraryEdit, untitled: string) => {
    const commit = (canWrite: boolean) => {
      const proposed = edit(memory);
      let conflict = false;
      memory = proposed;
      if (canWrite) {
        let raw: string | null;
        try {
          raw = localStorage.getItem(SAVED_CHAINS_KEY);
        } catch {
          return { chains: memory, ok: false, conflict };
        }
        if (raw !== baseRaw) {
          const disk = parseSavedChains(raw, { newId: newChainId, now: new Date() });
          const merged = mergeLibrary(base, proposed, disk.chains, untitled);
          base = disk.chains;
          baseRaw = raw;
          memory = merged.chains;
          conflict = merged.conflict;
        }
      }
      const ok = canWrite && writeSavedChains(memory);
      if (ok) {
        base = memory;
        baseRaw = serializeSavedChains(memory);
      }
      return { chains: memory, ok, conflict };
    };
    // В блокировке только синхронное чтение, слияние и запись. Без Web Locks видны
    // завершённые внешние записи, но нет взаимного исключения между вкладками.
    let started = false;
    try {
      if (typeof globalThis.navigator?.locks?.request === "function") {
        return await navigator.locks.request(SAVED_CHAINS_KEY, () => {
          started = true;
          return commit(true);
        });
      }
    } catch (error) {
      if (started) throw error;
      return commit(false);
    }
    return commit(true);
  };
}
