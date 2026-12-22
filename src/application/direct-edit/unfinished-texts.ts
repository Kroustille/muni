import type {
  TabPresence,
  UnfinishedText,
  UnfinishedTextStore,
} from "@/application/ports/unfinished-text-store";

import type { FieldRef } from "./types";

export type UnfinishedTexts = {
  /** Written at most every 500 ms. */
  keep(ref: FieldRef, text: string, from: string, options?: { refused?: boolean }): void;
  flush(): void;
  /**
   * Removes this tab's copy. With `text`, only while it still holds these words: a save that ends
   * must not take away what was typed since.
   */
  forget(ref: FieldRef, text?: string): void;
  /** Copies of closed tabs, and the words refused here once their field is left. */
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

  /** Refused words are no longer being typed: they may be offered. */
  function tellPresence(): void {
    if ([...kept.values()].some((copy) => !copy.refused)) presence.hold();
    else presence.release();
  }

  function forget(ref: FieldRef, text?: string): void {
    const key = fieldKey(ref);
    if (text !== undefined && kept.has(key) && kept.get(key)!.text !== text) return;
    kept.delete(key);
    waiting.delete(key);
    store.remove(ref, presence.id);
    tellPresence();
  }

  return {
    keep(ref, text, from, options = {}) {
      if (closed) return;
      const key = fieldKey(ref);
      const { owner, field } = ref;
      const refused = options.refused ?? false;
      kept.set(key, { owner, field, tab: presence.id, text, from, at: now(), refused });
      waiting.add(key);
      tellPresence();
      const elapsed = now() - writtenAt;
      if (elapsed < 0 || elapsed >= WRITE_EVERY_MS) flush();
      else timer ??= setTimeout(flush, WRITE_EVERY_MS - elapsed);
    },
    flush,
    forget,
    async leftovers() {
      // Listed before asking who is open: a tab opened in between is not mistaken for a closed one.
      const listed = store.list();
      if (listed.length === 0) return [];
      const open = await presence.open();
      const isLeft = (copy: UnfinishedText): boolean => {
        if (copy.tab === presence.id) return copy.refused;
        return open === null ? now() - copy.at >= PRESUMED_OPEN_MS : !open.has(copy.tab);
      };
      const still = store.list();
      return listed.filter((copy) => isLeft(copy) && still.some((other) => sameCopy(copy, other)));
    },
    drop(copy) {
      if (copy.tab === presence.id) forget(copy, copy.text);
      else store.remove(copy, copy.tab);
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
