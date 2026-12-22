import { describe, expect, it } from "vitest";

import {
  createBrowserLocalDataWiper,
  type DeletableDatabases,
  type DeletableCaches,
} from "@/adapters/browser/local-data-wiper";
import {
  createBrowserUnfinishedTextStore,
  UNFINISHED_TEXT_PREFIX,
} from "@/adapters/browser/unfinished-text-store";
import { EDIT_HINT_STORAGE_KEY } from "@/application/direct-edit/hint-key";
import type { LocalDataRestart } from "@/application/ports/local-data-wiper";

class MemoryStorage {
  private readonly entries = new Map<string, string>();
  constructor(initial: Record<string, string> = {}) {
    for (const [key, value] of Object.entries(initial)) this.entries.set(key, value);
  }
  get length(): number {
    return this.entries.size;
  }
  key(index: number): string | null {
    return [...this.entries.keys()][index] ?? null;
  }
  getItem(key: string): string | null {
    return this.entries.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.entries.set(key, value);
  }
  removeItem(key: string): void {
    this.entries.delete(key);
  }
  clear(): void {
    this.entries.clear();
  }
  keys(): string[] {
    return [...this.entries.keys()];
  }
}

type FakeRequest = {
  onsuccess: (() => void) | null;
  onerror: (() => void) | null;
  onblocked: (() => void) | null;
};

function fakeDatabases(
  names: string[],
  outcome: "success" | "error" | "blocked" = "success",
): DeletableDatabases & { deleted: string[] } {
  const deleted: string[] = [];
  return {
    deleted,
    async databases() {
      return names.map((name) => ({ name, version: 1 }));
    },
    deleteDatabase(name: string) {
      const request: FakeRequest = { onsuccess: null, onerror: null, onblocked: null };
      queueMicrotask(() => {
        if (outcome === "blocked") {
          request.onblocked?.();
          return;
        }
        deleted.push(name);
        if (outcome === "success") request.onsuccess?.();
        else request.onerror?.();
      });
      return request as unknown as IDBOpenDBRequest;
    },
  };
}

function fakeCaches(names: string[]): DeletableCaches & { names: string[] } {
  const state = { names: [...names] };
  return {
    get names() {
      return state.names;
    },
    async keys() {
      return [...state.names];
    },
    async delete(name: string) {
      const had = state.names.includes(name);
      state.names = state.names.filter((entry) => entry !== name);
      return had;
    },
  };
}

function setup(overrides: Partial<Parameters<typeof createBrowserLocalDataWiper>[0]> = {}) {
  const restarts: LocalDataRestart[] = [];
  let closed = 0;
  const indexedDB = fakeDatabases(["muni", "muni-legacy"]);
  const caches = fakeCaches([
    "serwist-precache-v2-https://muni.example/",
    "apis",
    "pages",
    "muni-covers",
  ]);
  const localStorage = new MemoryStorage({
    "muni-theme": "dark",
    "muni.fitness.recentExercises": '["squat"]',
    "muni.lists.tab.books": "reading",
  });
  const sessionStorage = new MemoryStorage({ "muni.celebrations.seen": '["a"]' });
  const wiper = createBrowserLocalDataWiper({
    databaseNames: ["muni"],
    closeConnections: () => {
      closed += 1;
    },
    indexedDB,
    caches,
    localStorage,
    sessionStorage,
    keepLocalStorageKeys: ["muni-theme"],
    restart: (then) => restarts.push(then),
    blockedTimeoutMs: 20,
    ...overrides,
  });
  return {
    wiper,
    restarts,
    indexedDB,
    caches,
    localStorage,
    sessionStorage,
    closed: () => closed,
  };
}

describe("browser local data wiper", () => {
  it("closes this tab's connection, deletes every database of the origin and restarts", async () => {
    const ctx = setup();
    await ctx.wiper.wipeLocalData("sign-in");

    expect(ctx.closed()).toBe(1);
    expect([...ctx.indexedDB.deleted].sort()).toEqual(["muni", "muni-legacy"]);
    expect(ctx.restarts).toEqual(["sign-in"]);
  });

  it("deletes every cache except the Serwist precache (the offline app shell)", async () => {
    const ctx = setup();
    await ctx.wiper.wipeLocalData("reload");

    expect(ctx.caches.names).toEqual(["serwist-precache-v2-https://muni.example/"]);
    expect(ctx.restarts).toEqual(["reload"]);
  });

  it("clears Web Storage but keeps device preferences such as the theme", async () => {
    const ctx = setup();
    await ctx.wiper.wipeLocalData("sign-in");

    expect(ctx.localStorage.keys()).toEqual(["muni-theme"]);
    expect(ctx.sessionStorage.keys()).toEqual([]);
  });

  it("removes the words being typed for good, and keeps the theme and the hint (028)", async () => {
    const localStorage = new MemoryStorage({ "muni-theme": "dark", [EDIT_HINT_STORAGE_KEY]: "1" });
    const store = createBrowserUnfinishedTextStore(() => localStorage);
    const copy = {
      owner: { kind: "souvenir" as const, id: "s1" },
      field: "body",
      tab: "a",
      text: "Il pleuvait",
      from: "f",
      at: 1,
      refused: false,
    };
    store.write(copy);
    store.write({ ...copy, field: "title" });
    expect(
      localStorage.keys().filter((key) => key.startsWith(UNFINISHED_TEXT_PREFIX)),
    ).toHaveLength(2);

    const ctx = setup({
      localStorage,
      keepLocalStorageKeys: ["muni-theme", EDIT_HINT_STORAGE_KEY],
      closeConnections: () => store.close(),
    });
    await ctx.wiper.wipeLocalData("sign-in");
    store.write(copy);
    expect(localStorage.keys()).toEqual(["muni-theme", EDIT_HINT_STORAGE_KEY]);
  });

  it("still restarts when a deletion fails or another tab blocks it", async () => {
    const failing = setup({ indexedDB: fakeDatabases(["muni"], "error") });
    await failing.wiper.wipeLocalData("sign-in");
    expect(failing.restarts).toEqual(["sign-in"]);

    const blocked = setup({ indexedDB: fakeDatabases(["muni"], "blocked") });
    await blocked.wiper.wipeLocalData("reload");
    expect(blocked.restarts).toEqual(["reload"]);
  });

  it("restarts even without IndexedDB, Cache Storage or Web Storage", async () => {
    const ctx = setup({
      indexedDB: undefined,
      caches: undefined,
      localStorage: null,
      sessionStorage: null,
      closeConnections: () => {
        throw new Error("already closed");
      },
    });
    await ctx.wiper.wipeLocalData("sign-in");
    expect(ctx.restarts).toEqual(["sign-in"]);
  });
});
