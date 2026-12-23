import type { MusicPracticeCompositionSessionRepository } from "@/application/ports/music-practice-composition-session-repository";
import type { Unsubscribe } from "@/application/ports/music-practice-composition-session-repository";
import type { RemoteRowStore } from "@/application/ports/remote-row-store";
import type { CompositionSession } from "@/domain/music-practice/composition-session";
import type { MuniDb } from "./db";
import { localRowUpdate, resolveRemoteRow } from "./remote-row";

/** Composition sessions (022): rows and their outbox, read per composition by index. */
export function createIndexedDbMusicPracticeCompositionSessionRepository(
  db: MuniDb,
): MusicPracticeCompositionSessionRepository & RemoteRowStore<CompositionSession> {
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of [...listeners]) listener();
  };

  return {
    get: (id) => db.get("musicPracticeCompositionSessions", id),

    listAll: () => db.getAll("musicPracticeCompositionSessions"),

    listByComposition: (compositionId) =>
      db.getAllFromIndex("musicPracticeCompositionSessions", "compositionId", compositionId),

    async upsert(session, options = {}) {
      const enqueue = options.enqueue !== false;
      const tx = db.transaction(
        ["musicPracticeCompositionSessions", "musicPracticeCompositionSessionOutbox"],
        "readwrite",
      );
      await tx.objectStore("musicPracticeCompositionSessions").put(session);
      if (enqueue) {
        await tx.objectStore("musicPracticeCompositionSessionOutbox").put({ id: session.id });
      }
      await tx.done;
      notify();
      return session;
    },

    update: localRowUpdate<CompositionSession>(db, "musicPracticeCompositionSessions", notify),

    subscribe(listener: () => void): Unsubscribe {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async outbox() {
      return (await db.getAllKeys("musicPracticeCompositionSessionOutbox")) as string[];
    },

    async resolveRemote(id, resolve) {
      const { written } = await resolveRemoteRow(
        db,
        "musicPracticeCompositionSessions",
        id,
        resolve,
      );
      if (written) notify();
    },

    async clearOutbox(ids) {
      const tx = db.transaction("musicPracticeCompositionSessionOutbox", "readwrite");
      await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done]);
    },
  };
}
