import type { UnfinishedText } from "@/application/ports/unfinished-text-store";

import type { FieldRef } from "./types";

/** Types only (T2803): T2807 adds the implementation. */
export type UnfinishedTexts = {
  /** Written at most every 500 ms. */
  keep(ref: FieldRef, text: string, from: string, options?: { refused?: boolean }): void;
  flush(): void;
  /**
   * Removes this tab's copy. With `text`, only while it still holds these words: a save that ends
   * must not take away what was typed since.
   */
  forget(ref: FieldRef, text?: string): void;
  /** Copies of closed tabs. */
  leftovers(): Promise<UnfinishedText[]>;
  drop(copy: UnfinishedText): void;
  close(): void;
};
