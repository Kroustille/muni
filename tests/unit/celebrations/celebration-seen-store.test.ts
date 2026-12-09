import { describe, expect, it } from "vitest";

import {
  CELEBRATION_SEEN_KEY,
  createSessionCelebrationSeenStore,
} from "@/adapters/browser/celebration-seen-store";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    storage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
    },
  };
}

describe("session celebration seen store", () => {
  it("remembers keys across stores of the same tab (reload)", () => {
    const { storage, data } = memoryStorage();
    const first = createSessionCelebrationSeenStore(() => storage);
    first.add("book_read:a");
    first.add("book_read:a");
    expect(JSON.parse(data.get(CELEBRATION_SEEN_KEY)!)).toEqual(["book_read:a"]);

    const afterReload = createSessionCelebrationSeenStore(() => storage);
    expect(afterReload.has("book_read:a")).toBe(true);
    afterReload.delete("book_read:a");
    afterReload.delete("book_read:missing");
    expect(createSessionCelebrationSeenStore(() => storage).has("book_read:a")).toBe(false);
  });

  it("keeps the most recent 200 keys", () => {
    const { storage, data } = memoryStorage();
    const store = createSessionCelebrationSeenStore(() => storage);
    for (let i = 0; i < 205; i += 1) store.add(`k${i}`);
    const saved = JSON.parse(data.get(CELEBRATION_SEEN_KEY)!) as string[];
    expect(saved).toHaveLength(200);
    expect(saved[0]).toBe("k5");
  });

  it("falls back to memory when storage is missing, corrupt or throws", () => {
    const none = createSessionCelebrationSeenStore(() => null);
    none.add("a");
    expect(none.has("a")).toBe(true);

    const corrupt = memoryStorage({ [CELEBRATION_SEEN_KEY]: "{not json" });
    expect(createSessionCelebrationSeenStore(() => corrupt.storage).has("a")).toBe(false);
    const notArray = memoryStorage({ [CELEBRATION_SEEN_KEY]: '{"a":1}' });
    expect(createSessionCelebrationSeenStore(() => notArray.storage).has("a")).toBe(false);

    const throwing = createSessionCelebrationSeenStore(() => ({
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    }));
    throwing.add("b");
    expect(throwing.has("b")).toBe(true);
  });

  it("works with the default storage lookup outside a browser", () => {
    const store = createSessionCelebrationSeenStore();
    store.add("c");
    expect(store.has("c")).toBe(true);
  });
});
