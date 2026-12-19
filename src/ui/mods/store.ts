// Хранилище модов: IndexedDB (БД wrsr-chains, хранилище mods), запись «насквозь» поверх списка в памяти.
// Любая ошибка IndexedDB (нет API, приватный режим, квота) — моды работают в памяти до перезагрузки страницы, failed = true:
// интерфейс показывает одно сообщение «моды не сохранятся в этом браузере».
import type { Building, ModReport, Vehicle, VehicleRecord } from "../../core";

export const MODS_DB = "wrsr-chains";
export const MODS_STORE = "mods";
const DB_VERSION = 1;

/** Мод в хранилище: разобранные здания и техника, уменьшенные иконки и отчёт разбора. */
export interface StoredMod {
  itemId: string;
  itemName: string;
  enabled: boolean;
  /** ISO 8601. */
  loadedAt: string;
  buildings: Building[];
  /** Модели производственной техники; отсутствует у старых записей IndexedDB. */
  vehicles?: VehicleRecord[];
  /** Машины с навыком добычи для Настроек → «Техника карьеров»; отсутствует у старых записей. */
  miningVehicles?: Vehicle[];
  /** Уменьшенные иконки preview.dds: id модели → data:-URL; отсутствует у старых записей. */
  vehicleIcons?: Record<string, string>;
  /** id здания → data:-URL иконки (уменьшена до размера иконок сайта); нет — запасная. */
  icons: Record<string, string>;
  report: ModReport;
}

const req = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error("IndexedDB"));
  });

const done = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB aborted"));
  });

function openDb(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = factory.open(MODS_DB, DB_VERSION);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(MODS_STORE)) r.result.createObjectStore(MODS_STORE, { keyPath: "itemId" });
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error("IndexedDB open"));
    r.onblocked = () => reject(new Error("IndexedDB blocked"));
  });
}

const isStoredMod = (v: unknown): v is StoredMod => {
  const o = v as Partial<StoredMod> | null;
  return !!o && typeof o.itemId === "string" && typeof o.itemName === "string" && typeof o.enabled === "boolean" && Array.isArray(o.buildings);
};

export class ModStore {
  private readonly mem = new Map<string, StoredMod>();
  private db: IDBDatabase | null;
  /** IndexedDB недоступна или отказала: моды только в памяти. */
  failed: boolean;

  private constructor(db: IDBDatabase | null) {
    this.db = db;
    this.failed = db === null;
  }

  /** Открыть и прочитать моды. Нет IndexedDB или ошибка — хранилище в памяти (failed). */
  static async open(factory: IDBFactory | undefined = globalThis.indexedDB): Promise<ModStore> {
    if (!factory) return new ModStore(null);
    let db: IDBDatabase;
    try {
      db = await openDb(factory);
    } catch {
      return new ModStore(null);
    }
    const store = new ModStore(db);
    try {
      const all = await req(db.transaction(MODS_STORE, "readonly").objectStore(MODS_STORE).getAll());
      for (const m of all) if (isStoredMod(m)) store.mem.set(m.itemId, { ...m, vehicles: m.vehicles ?? [], miningVehicles: m.miningVehicles ?? [], icons: m.icons ?? {}, vehicleIcons: m.vehicleIcons ?? {} });
    } catch {
      store.fail();
    }
    return store;
  }

  /** Только память (тесты, сервер). */
  static memory(): ModStore {
    return new ModStore(null);
  }

  private fail() {
    this.failed = true;
    try {
      this.db?.close();
    } catch {
      // уже закрыта
    }
    this.db = null;
  }

  /** Моды по имени. */
  list(): StoredMod[] {
    return [...this.mem.values()].sort((a, b) => a.itemName.localeCompare(b.itemName) || (a.itemId < b.itemId ? -1 : 1));
  }

  get(itemId: string): StoredMod | undefined {
    return this.mem.get(itemId);
  }

  private async write(f: (s: IDBObjectStore) => void): Promise<void> {
    if (!this.db) return;
    try {
      const tx = this.db.transaction(MODS_STORE, "readwrite");
      f(tx.objectStore(MODS_STORE));
      await done(tx);
    } catch {
      this.fail();
    }
  }

  async put(mod: StoredMod): Promise<void> {
    this.mem.set(mod.itemId, mod);
    await this.write((s) => s.put(mod));
  }

  async remove(itemId: string): Promise<void> {
    this.mem.delete(itemId);
    await this.write((s) => s.delete(itemId));
  }
}
