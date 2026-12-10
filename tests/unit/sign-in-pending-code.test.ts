import { describe, expect, it } from "vitest";
import {
  clearPendingCode,
  loadPendingCode,
  parsePendingCode,
  PENDING_CODE_STORAGE_KEY,
  pendingCodeValue,
  savePendingCode,
} from "@/app/(auth)/sign-in/pending-code";

const MINUTE = 60 * 1000;
const SENT = 1_800_000_000_000;

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

const failingStorage = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("quota");
  },
  removeItem: () => {
    throw new Error("blocked");
  },
};

describe("pending sign-in code", () => {
  it("offers the address again while its code lives (15 minutes)", () => {
    const raw = pendingCodeValue("ada@example.test", SENT);

    expect(parsePendingCode(raw, SENT)).toBe("ada@example.test");
    expect(parsePendingCode(raw, SENT + 15 * MINUTE - 1)).toBe("ada@example.test");
    expect(parsePendingCode(raw, SENT + 15 * MINUTE)).toBeNull();
    expect(parsePendingCode(raw, SENT - 1)).toBeNull();
  });

  it.each([null, "", "not json", "{}", '{"email":1,"sentAt":2}', '{"email":"a@b.co"}'])(
    "ignores the stored value %j",
    (raw) => {
      expect(parsePendingCode(raw, SENT)).toBeNull();
    },
  );

  it("saves, loads and clears through the storage", () => {
    const storage = memoryStorage();

    savePendingCode("ada@example.test", SENT, storage);
    expect(storage.values.has(PENDING_CODE_STORAGE_KEY)).toBe(true);
    expect(loadPendingCode(SENT + MINUTE, storage)).toBe("ada@example.test");

    clearPendingCode(storage);
    expect(loadPendingCode(SENT + MINUTE, storage)).toBeNull();
  });

  it("never throws when storage is blocked or missing", () => {
    expect(() => savePendingCode("ada@example.test", SENT, failingStorage)).not.toThrow();
    expect(loadPendingCode(SENT, failingStorage)).toBeNull();
    expect(() => clearPendingCode(failingStorage)).not.toThrow();
    expect(loadPendingCode(SENT, null)).toBeNull();
  });
});
