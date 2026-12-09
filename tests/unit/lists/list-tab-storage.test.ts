import { describe, expect, it } from "vitest";

import {
  listTabStorageKey,
  readRememberedTab,
  rememberTab,
} from "@/components/lists/list-tab-storage";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

const throwing = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("quota");
  },
};

describe("list tab storage", () => {
  it("keys the tab per list type", () => {
    expect(listTabStorageKey("book")).toBe("muni-list-tab:book");
  });

  it("remembers and reads back the tab of each list", () => {
    const storage = memoryStorage();
    rememberTab("book", "read", storage);
    rememberTab("movie", "watched", storage);
    expect(readRememberedTab("book", storage)).toBe("read");
    expect(readRememberedTab("movie", storage)).toBe("watched");
    expect(readRememberedTab("music_track", storage)).toBeNull();
  });

  it("degrades to nothing when storage is missing or throws", () => {
    expect(readRememberedTab("book", null)).toBeNull();
    expect(readRememberedTab("book", throwing)).toBeNull();
    expect(() => rememberTab("book", "read", throwing)).not.toThrow();
    expect(() => rememberTab("book", "read", null)).not.toThrow();
    // Node has no window: the default storage is unavailable, never an error.
    expect(readRememberedTab("book")).toBeNull();
  });
});
