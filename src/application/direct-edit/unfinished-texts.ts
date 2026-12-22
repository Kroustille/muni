import type {
  TabPresence,
  UnfinishedText,
  UnfinishedTextStore,
} from "@/application/ports/unfinished-text-store";

import type { FieldRef } from "./types";

export type UnfinishedTexts = {
  /**
   * Written at most every 500 ms. `session` tells two openings of one field apart: words refused
   * in the first are not written over by the second.
   */
  keep(
    ref: FieldRef,
    text: string,
    from: string,
    options?: { refused?: boolean; session?: number },
  ): void;
  flush(): void;
  /**
   * Removes this tab's copies of a field, or the one of a `session`. With `text`, only while it
   * still holds these words: a save that ends must not take away what was typed since.
   */
  forget(ref: FieldRef, options?: { text?: string; session?: number }): void;
  /** Copies of closed tabs, and the words refused in this one (to offer once their field is left). */
  leftovers(): Promise<UnfinishedText[]>;
  drop(copy: UnfinishedText): void;
  close(): void;
};

const WRITE_EVERY_MS = 500;
/** Without Web Locks: a younger copy may still be typed in another tab. */
const PRESUMED_OPEN_MS = 60_000;

const fieldKey = ({ owner, field }: FieldRef): string => `${owner.kind}:${owner.id}:${field}`;

const sameCopy = (a: UnfinishedText, b: UnfinishedText): boolean =>
  a.tab === b.tab && a.at === b.at && a.text === b.text && fieldKey(a) === fieldKey(b);

/** The tab a copy belongs to: « tab.3 » is the third text opened in « tab ». */
const pageOf = (copy: UnfinishedText): string => copy.tab.split(".", 1)[0]!;

/** The copies of what is typed and not saved yet (028 US4): this tab's, and those left behind. */
export function createUnfinishedTexts(deps: {
  store: UnfinishedTextStore;
  presence: TabPresence;
  now: () => number;
}): UnfinishedTexts {
  const { store, presence, now } = deps;
  /** This tab's copies, as last typed: written or about to be. */
  const kept = new Map<string, UnfinishedText>();
  const waiting = new Set<string>();
  let writtenAt = Number.NEGATIVE_INFINITY;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;

  function flush(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (waiting.size === 0) return;
    for (const key of waiting) store.write(kept.get(key)!);
    waiting.clear();
    writtenAt = now();
  }

  const copyTab = (session: number | undefined): string =>
    session === undefined ? presence.id : `${presence.id}.${session}`;
  const keptKey = (ref: FieldRef, tab: string): string => `${tab}:${fieldKey(ref)}`;

  /** Another tab must not take words this one still answers for. */
  function tellPresence(): void {
    if (kept.size > 0) presence.hold();
    else presence.release();
  }

  function remove(ref: FieldRef, tab: string): void {
    const key = keptKey(ref, tab);
    kept.delete(key);
    waiting.delete(key);
    store.remove(ref, tab);
    tellPresence();
  }

  return {
    keep(ref, text, from, { refused = false, session } = {}) {
      if (closed) return;
      const tab = copyTab(session);
      const key = keptKey(ref, tab);
      const { owner, field } = ref;
      kept.set(key, { owner, field, tab, text, from, at: now(), refused });
      waiting.add(key);
      tellPresence();
      const elapsed = now() - writtenAt;
      if (elapsed < 0 || elapsed >= WRITE_EVERY_MS) flush();
      else timer ??= setTimeout(flush, WRITE_EVERY_MS - elapsed);
    },
    flush,
    forget(ref, { text, session } = {}) {
      const tabs =
        session === undefined
          ? [...kept.values()]
              .filter((copy) => fieldKey(copy) === fieldKey(ref))
              .map(({ tab }) => tab)
          : [copyTab(session)];
      for (const tab of tabs) {
        const copy = kept.get(keptKey(ref, tab));
        if (text === undefined || copy === undefined || copy.text === text) remove(ref, tab);
      }
    },
    async leftovers() {
      // Listed before asking who is open: a tab opened in between is not mistaken for a closed one.
      const listed = store.list();
      if (listed.length === 0) return [];
      const open = await presence.open();
      const isLeft = (copy: UnfinishedText): boolean => {
        if (pageOf(copy) === presence.id) return copy.refused;
        return open === null ? now() - copy.at >= PRESUMED_OPEN_MS : !open.has(pageOf(copy));
      };
      const still = store.list();
      return listed.filter((copy) => isLeft(copy) && still.some((other) => sameCopy(copy, other)));
    },
    drop(copy) {
      // Typed again since it was read, here or in a tab thought closed: not the words to drop.
      const current =
        kept.get(keptKey(copy, copy.tab)) ??
        store.list().find((other) => other.tab === copy.tab && fieldKey(other) === fieldKey(copy));
      if (current !== undefined && sameCopy(current, copy)) remove(copy, copy.tab);
    },
    close() {
      closed = true;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      kept.clear();
      waiting.clear();
      store.close();
      presence.release();
    },
  };
}
