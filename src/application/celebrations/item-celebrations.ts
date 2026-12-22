import type { ItemUseCases } from "@/application/items";
import type { ItemPatch } from "@/domain/item";
import type { CelebrationTriggers } from "./triggers";

export type ItemCelebrations = {
  /**
   * The item use cases handed to the UI, with celebrations on single-item status writes: row
   * swipe and actions sheet, detail status tabs and form, quick-add status choice, episodes.
   * Sync never goes through them (it uses the unwrapped use cases and `applyRemote`).
   */
  wrap(items: ItemUseCases): ItemUseCases;
  /** Runs a bulk action (007): writes made while it runs never celebrate. */
  withoutCelebrations<T>(task: () => Promise<T>): Promise<T>;
};

/**
 * Only a status, the film/series kind or the finish day (« Terminé quand ? ») can move an item
 * in or out of a celebrated done state.
 */
const mayChangeDoneState = (patch: ItemPatch): boolean =>
  patch.status !== undefined ||
  patch.mediaKind !== undefined ||
  patch.finishedOn !== undefined ||
  patch.watchedAt !== undefined ||
  patch.finishDateUnknown !== undefined;

export function createItemCelebrations(triggers: CelebrationTriggers): ItemCelebrations {
  let bulkDepth = 0;
  // Status writes read the item before writing; one at a time keeps that read honest when
  // two taps race (« Lu » then « En cours »).
  let statusWrites: Promise<unknown> = Promise.resolve();
  const oneAtATime = <T>(task: () => Promise<T>): Promise<T> => {
    const run = statusWrites.then(task, task);
    statusWrites = run.catch(() => undefined);
    return run;
  };

  return {
    wrap(items) {
      return {
        ...items,
        updateItem(id, patch, options) {
          if (!mayChangeDoneState(patch)) return items.updateItem(id, patch, options);
          const origin = bulkDepth > 0 ? "bulk" : "local";
          return oneAtATime(async () => {
            const before = await items.getItem(id);
            const after = await items.updateItem(id, patch, options);
            void triggers.itemWritten(before, after, origin);
            return after;
          });
        },
        // What `change` returns is known only at the write, so every edit takes its turn here.
        editItem(id, change, options) {
          const origin = bulkDepth > 0 ? "bulk" : "local";
          return oneAtATime(async () => {
            const edit = await items.editItem(id, change, options);
            void triggers.itemWritten(edit.before, edit.after, origin);
            return edit;
          });
        },
        async deleteItem(id) {
          const before = await items.getItem(id);
          await items.deleteItem(id);
          // A deleted book is not celebrated; retracting is never noise, even in bulk.
          void triggers.itemWritten(before, undefined, bulkDepth > 0 ? "bulk" : "local");
        },
      };
    },

    async withoutCelebrations(task) {
      bulkDepth += 1;
      try {
        return await task();
      } finally {
        bulkDepth -= 1;
      }
    },
  };
}
