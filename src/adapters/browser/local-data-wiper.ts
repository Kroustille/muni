import type { LocalDataRestart, LocalDataWiper } from "@/application/ports/local-data-wiper";

export type DeletableDatabases = {
  deleteDatabase(name: string): IDBOpenDBRequest;
  databases?(): Promise<{ name?: string }[]>;
};

export type DeletableCaches = Pick<CacheStorage, "keys" | "delete">;

type WebStorage = Pick<Storage, "length" | "key" | "removeItem" | "clear">;

export type BrowserLocalDataWiperDeps = {
  /** Databases to delete even where `indexedDB.databases()` is missing (older Safari/Firefox). */
  databaseNames: readonly string[];
  /** Closes this tab's own connections, which would otherwise block the deletion. */
  closeConnections: () => void;
  indexedDB?: DeletableDatabases;
  caches?: DeletableCaches;
  localStorage?: WebStorage | null;
  sessionStorage?: WebStorage | null;
  /** Device preferences that are not account data (the theme). */
  keepLocalStorageKeys?: readonly string[];
  /** Full navigation, so no in-memory store survives: `/sign-in` or the current page. */
  restart: (then: LocalDataRestart) => void;
  /**
   * Another tab may hold the database open: the deletion then waits for it. The request stays
   * queued (the next open of the database waits behind it), so the restart need not wait.
   */
  blockedTimeoutMs?: number;
};

/** Serwist's precache holds the app shell (no account data): offline start keeps working. */
function isAppShellPrecache(cacheName: string): boolean {
  return cacheName.includes("-precache-");
}

function deleteDatabase(
  indexedDB: DeletableDatabases,
  name: string,
  blockedTimeoutMs: number,
): Promise<void> {
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const done = () => {
      if (timer !== undefined) clearTimeout(timer);
      resolve();
    };
    try {
      const request = indexedDB.deleteDatabase(name);
      request.onsuccess = done;
      request.onerror = done;
      request.onblocked = () => {
        timer = setTimeout(done, blockedTimeoutMs);
      };
    } catch {
      done();
    }
  });
}

async function databaseNamesOf(deps: BrowserLocalDataWiperDeps): Promise<string[]> {
  const names = new Set(deps.databaseNames);
  try {
    const listed = (await deps.indexedDB?.databases?.()) ?? [];
    for (const { name } of listed) if (name) names.add(name);
  } catch {
    // `databases()` unsupported: the known names are enough.
  }
  return [...names];
}

async function deleteRuntimeCaches(caches: DeletableCaches): Promise<void> {
  const names = await caches.keys();
  await Promise.all(
    names.filter((name) => !isAppShellPrecache(name)).map((name) => caches.delete(name)),
  );
}

function clearStorage(storage: WebStorage, keep: readonly string[]): void {
  if (keep.length === 0) {
    storage.clear();
    return;
  }
  const doomed: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key !== null && !keep.includes(key)) doomed.push(key);
  }
  for (const key of doomed) storage.removeItem(key);
}

async function bestEffort(task: () => void | Promise<void>): Promise<void> {
  try {
    await task();
  } catch {
    // Storage may be missing or locked (private mode): wiping must never block the restart.
  }
}

/**
 * Wipes the device for sign-out and account switches (see `LocalDataWiper`): every IndexedDB
 * database of the origin, every Cache Storage entry but the Serwist precache (including the
 * service worker's "apis" and covers caches), and Web Storage except device preferences.
 */
export function createBrowserLocalDataWiper(deps: BrowserLocalDataWiperDeps): LocalDataWiper {
  const blockedTimeoutMs = deps.blockedTimeoutMs ?? 2_000;

  return {
    async wipeLocalData(then: LocalDataRestart): Promise<void> {
      await bestEffort(deps.closeConnections);
      const { indexedDB, caches } = deps;
      if (indexedDB) {
        const names = await databaseNamesOf(deps);
        await Promise.all(names.map((name) => deleteDatabase(indexedDB, name, blockedTimeoutMs)));
      }
      if (caches) await bestEffort(() => deleteRuntimeCaches(caches));
      const keep = deps.keepLocalStorageKeys ?? [];
      if (deps.localStorage) {
        const storage = deps.localStorage;
        await bestEffort(() => clearStorage(storage, keep));
      }
      if (deps.sessionStorage) {
        const storage = deps.sessionStorage;
        await bestEffort(() => clearStorage(storage, []));
      }
      deps.restart(then);
    },
  };
}
