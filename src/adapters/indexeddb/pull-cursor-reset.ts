import type { PullCursorReset } from "@/application/ports/pull-cursor-reset";
import type { MuniDb } from "./db";

export function createIndexedDbPullCursorReset(db: MuniDb): PullCursorReset {
  return {
    async resetOnce(done, cursors) {
      if ((await db.get("meta", done)) !== undefined) return;
      const tx = db.transaction("meta", "readwrite");
      const ended = tx.done;
      try {
        // Read again: another tab may have done it since.
        if ((await tx.store.get(done)) === undefined) {
          for (const cursor of cursors) await tx.store.delete(cursor);
          await tx.store.put("done", done);
        }
      } catch (error) {
        try {
          tx.abort();
        } catch {
          // Already aborted by the failed request.
        }
        await ended.catch(() => undefined);
        throw error;
      }
      await ended;
    },
  };
}
