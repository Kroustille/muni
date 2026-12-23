import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTabPresence, type TabLocks } from "@/adapters/browser/tab-presence";
import {
  createBrowserUnfinishedTextStore,
  UNFINISHED_TEXT_PREFIX,
} from "@/adapters/browser/unfinished-text-store";
import type { FieldRef } from "@/application/direct-edit/types";
import { createUnfinishedTexts } from "@/application/direct-edit/unfinished-texts";
import type { TabPresence } from "@/application/ports/unfinished-text-store";

const title: FieldRef = { owner: { kind: "souvenir", id: "s1" }, field: "title" };
const body: FieldRef = { owner: { kind: "souvenir", id: "s1" }, field: "body" };

function memoryStorage() {
  const entries = new Map<string, string>();
  const state = { writes: 0, full: false };
  return {
    entries,
    state,
    get length() {
      return entries.size;
    },
    key: (index: number) => [...entries.keys()][index] ?? null,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (state.full) throw new Error("QuotaExceededError");
      state.writes += 1;
      entries.set(key, value);
    },
    removeItem: (key: string) => void entries.delete(key),
  };
}

/** The tabs of one browser: `null` when it can't tell which ones have a text open. */
function browser(canTell = true) {
  const storage = memoryStorage();
  const held = new Set<string>();
  const tab = (id: string) => {
    const presence: TabPresence = {
      id,
      hold: () => void held.add(id),
      release: () => void held.delete(id),
      open: async () => (canTell ? new Set(held) : null),
    };
    const store = createBrowserUnfinishedTextStore(() => storage);
    return createUnfinishedTexts({ store, presence, now: () => Date.now() });
  };
  const words = () => createBrowserUnfinishedTextStore(() => storage).list();
  return { storage, held, tab, words };
}

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse("2026-12-22T10:00:00Z") });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("keeping the words being typed", () => {
  it("writes the first at once, then at most every 500 ms, and never misses the last", () => {
    const { storage, tab, words } = browser();
    const texts = tab("a");
    for (let index = 1; index <= 20; index += 1) {
      texts.keep(title, "x".repeat(index), "f");
      vi.advanceTimersByTime(100);
    }
    // Two seconds of typing: at 0, 500, 1 000, 1 500 and 2 000 ms.
    expect(storage.state.writes).toBe(5);
    vi.advanceTimersByTime(5_000);
    expect(storage.state.writes).toBe(5);
    expect(words()).toEqual([
      {
        ...title,
        tab: "a",
        text: "x".repeat(20),
        from: "f",
        at: Date.parse("2026-12-22T10:00:01.900Z"),
        refused: false,
      },
    ]);
  });

  it("writes at once on flush, and nothing again after it", () => {
    const { storage, tab, words } = browser();
    const texts = tab("a");
    texts.keep(title, "D", "f");
    texts.keep(title, "Dî", "f");
    texts.keep(body, "Il", "g", { refused: true });
    texts.flush();
    expect(words().map((copy) => [copy.field, copy.text, copy.refused])).toEqual([
      ["title", "Dî", false],
      ["body", "Il", true],
    ]);
    const { writes } = storage.state;
    texts.flush();
    vi.advanceTimersByTime(1_000);
    expect(storage.state.writes).toBe(writes);
  });

  it("forgets a copy and the write still to come", () => {
    const { tab, words } = browser();
    const texts = tab("a");
    texts.keep(title, "D", "f");
    texts.keep(title, "Dî", "f");
    texts.forget(title);
    vi.advanceTimersByTime(1_000);
    expect(words()).toEqual([]);
  });

  it("doesn't forget words typed since the ones that were saved", () => {
    const { tab, words } = browser();
    const texts = tab("a");
    texts.keep(title, "Dîner", "f");
    texts.keep(title, "Dîner chez", "f");
    texts.forget(title, { text: "Dîner" });
    vi.advanceTimersByTime(1_000);
    expect(words()).toMatchObject([{ text: "Dîner chez" }]);
    texts.forget(title, { text: "Dîner chez" });
    expect(words()).toEqual([]);
  });

  it("forgets every copy of a field, whichever opening typed it", () => {
    const { tab, words } = browser();
    const texts = tab("a");
    texts.keep(title, "un", "f", { session: 1, refused: true });
    texts.keep(title, "deux", "f", { session: 2 });
    texts.keep(body, "trois", "f", { session: 3 });
    texts.flush();
    texts.forget(title);
    expect(words()).toMatchObject([{ text: "trois" }]);
  });

  it("writes nothing once closed, not even what was waiting", () => {
    const { tab, words, held } = browser();
    const texts = tab("a");
    texts.keep(title, "D", "f");
    texts.forget(title);
    texts.keep(title, "Dî", "f");
    texts.close();
    texts.keep(title, "Dîn", "f");
    texts.flush();
    vi.advanceTimersByTime(1_000);
    expect(words()).toEqual([]);
    expect(held.size).toBe(0);
  });

  it("never throws on a full or missing storage", async () => {
    const { storage, tab } = browser();
    storage.state.full = true;
    const texts = tab("a");
    expect(() => {
      texts.keep(title, "D", "f");
      texts.flush();
      texts.forget(title);
    }).not.toThrow();
    for (const blocked of [
      () => null,
      () => {
        throw new Error("SecurityError");
      },
    ]) {
      const store = createBrowserUnfinishedTextStore(blocked);
      const copy = { ...title, tab: "a", text: "D", from: "f", at: 0, refused: false };
      expect(() => {
        store.write(copy);
        store.remove(title, "a");
      }).not.toThrow();
      expect(store.list()).toEqual([]);
    }
  });
});

describe("the words left behind", () => {
  it("are those of closed tabs, never of a tab where a text is open", async () => {
    const { tab, held } = browser();
    const [first, second, third] = [tab("a"), tab("b"), tab("c")];
    first.keep(title, "D", "f");
    second.keep(body, "Il", "f");
    expect(await third.leftovers()).toEqual([]);
    expect(await first.leftovers()).toEqual([]);

    held.delete("b"); // killed
    const [left, ...others] = await third.leftovers();
    expect(others).toEqual([]);
    expect(left).toMatchObject({ field: "body", tab: "b", text: "Il" });
    third.drop(left!);
    expect(await third.leftovers()).toEqual([]);
  });

  it("include this tab's refused words once their field is left, until they are typed again", async () => {
    const { tab } = browser();
    const texts = tab("a");
    texts.keep(title, "trop long", "f", { refused: true });
    texts.flush();
    const [refused] = await texts.leftovers();
    expect(refused).toMatchObject({ text: "trop long", refused: true });
    texts.keep(title, "moins long", "f");
    texts.flush();
    expect(await texts.leftovers()).toEqual([]);
    texts.drop(refused!);
    texts.keep(title, "encore", "f", { refused: true });
    texts.flush();
    const [again] = await texts.leftovers();
    expect(again).toMatchObject({ text: "encore" });
    texts.drop(again!);
    expect(await texts.leftovers()).toEqual([]);
  });

  it("keep refused words apart from those typed when the field is opened again", async () => {
    const { tab, words, held } = browser();
    const texts = tab("a");
    texts.keep(title, "trop long", "f", { session: 1, refused: true });
    texts.keep(title, "autre", "f", { session: 2 });
    texts.flush();
    expect(words().map((copy) => copy.text)).toEqual(["trop long", "autre"]);
    expect(await texts.leftovers()).toMatchObject([{ text: "trop long" }]);
    texts.forget(title, { session: 2 });
    // This tab still answers for them: no other one takes them.
    expect(await tab("b").leftovers()).toEqual([]);
    held.delete("a");
    expect(await tab("b").leftovers()).toMatchObject([{ text: "trop long" }]);
  });

  it("wait a minute when the browser can't tell which tabs are open", async () => {
    const { tab } = browser(false);
    tab("a").keep(title, "D", "f");
    const other = tab("b");
    vi.advanceTimersByTime(59_000);
    expect(await other.leftovers()).toEqual([]);
    vi.advanceTimersByTime(1_000);
    expect(await other.leftovers()).toHaveLength(1);
  });

  it("are not dropped when their tab was not closed after all, and typed more", async () => {
    const { tab, words } = browser(false);
    const typing = tab("a");
    typing.keep(title, "D", "f");
    vi.advanceTimersByTime(60_000);
    const [presumed] = await tab("b").leftovers();
    typing.keep(title, "Dîner", "f");
    tab("b").drop(presumed!);
    expect(words()).toMatchObject([{ text: "Dîner" }]);
  });

  it("skip a copy saved while asking which tabs are open", async () => {
    const { tab, held } = browser();
    const closing = tab("a");
    closing.keep(title, "D", "f");
    held.clear();
    const asked = tab("b").leftovers();
    closing.forget(title);
    expect(await asked).toEqual([]);
  });

  it("keep a field of a list apart from the others: « quote:{id} »", () => {
    const { tab, words } = browser();
    const quote: FieldRef = { owner: { kind: "book_quote", id: "q1" }, field: "quote:q1" };
    tab("a").keep(quote, "Mots", "f");
    expect(words()).toMatchObject([quote]);
  });

  it("ignore what can't be read", async () => {
    const { storage, tab, words } = browser();
    const good = { text: "D", from: "f", at: 0, refused: false };
    const key = (rest: string) => `${UNFINISHED_TEXT_PREFIX}${rest}`;
    storage.entries.set("muni-theme", "dark");
    storage.entries.set(key("x:souvenir:s1:title"), "{");
    storage.entries.set(key("x:souvenir:s2:title"), "null");
    storage.entries.set(key("x:souvenir:s3:title"), JSON.stringify({ ...good, text: 3 }));
    storage.entries.set(key("x:spaceship:s4:title"), JSON.stringify(good));
    storage.entries.set(key("x:souvenir"), JSON.stringify(good));
    storage.entries.set(key("x:souvenir:s5:title"), JSON.stringify(good));
    expect(words()).toHaveLength(1);
    expect(await tab("b").leftovers()).toMatchObject([{ owner: { kind: "souvenir", id: "s5" } }]);
  });
});

describe("tab presence", () => {
  /** Web Locks of one browser; granted on the next turn, as the real ones. */
  function fakeLocks() {
    const held: string[] = [];
    const pending: string[] = [];
    const locks: TabLocks = {
      async request(name, callback) {
        pending.push(name);
        await Promise.resolve();
        pending.splice(pending.indexOf(name), 1);
        held.push(name);
        await callback();
        held.splice(held.indexOf(name), 1);
      },
      query: async () => ({
        held: held.map((name) => ({ name })),
        pending: pending.map((name) => ({ name })),
      }),
    };
    return { locks, held };
  }
  const settled = () => vi.advanceTimersByTimeAsync(0);

  it("names the tabs holding a text, from the moment they ask", async () => {
    const { locks, held } = fakeLocks();
    const a = createTabPresence({ id: "a", locks });
    const b = createTabPresence({ id: "b", locks });
    a.hold();
    expect(await b.open()).toEqual(new Set(["a"]));
    a.hold();
    await settled();
    expect(held).toHaveLength(1);
    a.release();
    a.release();
    await settled();
    expect(await b.open()).toEqual(new Set());
    a.hold();
    await settled();
    expect(await b.open()).toEqual(new Set(["a"]));
  });

  it("lets go of a lock released before it was granted", async () => {
    const { locks, held } = fakeLocks();
    const a = createTabPresence({ id: "a", locks });
    a.hold();
    a.release();
    await settled();
    expect(held).toEqual([]);
  });

  it("can't tell without Web Locks, or when they fail", async () => {
    const without = createTabPresence({ id: "a", locks: undefined });
    without.hold();
    without.release();
    expect(await without.open()).toBeNull();
    const failing = createTabPresence({
      id: "a",
      locks: {
        request: () => Promise.reject(new Error("SecurityError")),
        query: () => Promise.reject(new Error("SecurityError")),
      },
    });
    failing.hold();
    await settled();
    expect(await failing.open()).toBeNull();
  });
});
