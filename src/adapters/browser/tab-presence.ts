import type { TabPresence } from "@/application/ports/unfinished-text-store";

const LOCK_PREFIX = "muni.typing:";

type LockNames = readonly { name?: string }[];

/** The part of Web Locks used here (`navigator.locks`). */
export type TabLocks = {
  request(name: string, callback: () => Promise<void>): Promise<unknown>;
  query(): Promise<{ held?: LockNames; pending?: LockNames }>;
};

/**
 * Tells the other tabs that a text is open in this one, with a Web Lock: the browser frees it
 * when the tab goes, killed included (028). `id` lives as long as the page, not the tab.
 */
export function createTabPresence(deps: { id: string; locks: TabLocks | undefined }): TabPresence {
  const { id, locks } = deps;
  let letGo: (() => void) | null = null;

  return {
    id,
    hold() {
      if (letGo !== null || locks === undefined) return;
      const released = new Promise<void>((resolve) => {
        letGo = resolve;
      });
      // Refused (blocked storage): the others wait a minute instead, see `open`.
      void locks.request(`${LOCK_PREFIX}${id}`, () => released).catch(() => undefined);
    },
    release() {
      letGo?.();
      letGo = null;
    },
    async open() {
      if (locks === undefined) return null;
      try {
        const { held = [], pending = [] } = await locks.query();
        return new Set(
          [...held, ...pending].flatMap(({ name }) =>
            name?.startsWith(LOCK_PREFIX) ? [name.slice(LOCK_PREFIX.length)] : [],
          ),
        );
      } catch {
        return null;
      }
    },
  };
}
