import type { MetaKey } from "./item-repository";

export interface PullCursorReset {
  /**
   * Forgets the stored `cursors` and notes `done`, in one write that is whole or absent. Does
   * nothing when `done` is already noted, by this page or by another tab.
   */
  resetOnce(done: Extract<MetaKey, "missedRowsRepair">, cursors: readonly MetaKey[]): Promise<void>;
}
