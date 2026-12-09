import type { CelebrationSeenStore } from "@/application/ports/celebrations";

export const CELEBRATION_SEEN_KEY = "muni.celebrations.seen";
/** Plenty for one session; the oldest keys go first. */
const MAX_KEYS = 200;

type SessionStorageLike = Pick<Storage, "getItem" | "setItem">;

function browserSessionStorage(): SessionStorageLike | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    // Storage blocked (privacy settings): fall back to memory for this page.
    return null;
  }
}

/**
 * Celebration keys seen in this tab (sessionStorage), so a reload never replays a celebration.
 * Reads lazily: safe to build during server rendering.
 */
export function createSessionCelebrationSeenStore(
  storage: () => SessionStorageLike | null = browserSessionStorage,
): CelebrationSeenStore {
  let keys: string[] | null = null;

  const load = (): string[] => {
    if (keys !== null) return keys;
    keys = [];
    try {
      const parsed: unknown = JSON.parse(storage()?.getItem(CELEBRATION_SEEN_KEY) ?? "[]");
      if (Array.isArray(parsed)) keys = parsed.filter((key) => typeof key === "string");
    } catch {
      keys = [];
    }
    return keys;
  };

  const save = (next: string[]) => {
    keys = next.slice(-MAX_KEYS);
    try {
      storage()?.setItem(CELEBRATION_SEEN_KEY, JSON.stringify(keys));
    } catch {
      // Quota or blocked storage: memory still dedupes for this page.
    }
  };

  return {
    has: (key) => load().includes(key),
    add(key) {
      const current = load();
      if (!current.includes(key)) save([...current, key]);
    },
    delete(key) {
      const current = load();
      if (current.includes(key)) save(current.filter((other) => other !== key));
    },
  };
}
