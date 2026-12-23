import { normalizeMusicComposition, type MusicComposition } from "@/domain/music-composition";
import type {
  MusicPracticeCompositionRepository,
  Unsubscribe,
} from "@/application/ports/music-practice-composition-repository";
import type { RemoteRowStore } from "@/application/ports/remote-row-store";
import type { MuniDb } from "./db";
import { localRowUpdate, resolveRemoteRow } from "./remote-row";

export function createIndexedDbMusicPracticeCompositionRepository(
  db: MuniDb,
): MusicPracticeCompositionRepository & RemoteRowStore<MusicComposition> {
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of [...listeners]) listener();
  };
  const updateRow = localRowUpdate<MusicComposition>(db, "musicPracticeCompositions", notify);

  return {
    // Rows stored before 022 lack its fields: read them with their defaults.
    async get(id) {
      const row = await db.get("musicPracticeCompositions", id);
      return row === undefined ? undefined : normalizeMusicComposition(row);
    },

    async list() {
      return (await db.getAll("musicPracticeCompositions"))
        .filter((c) => c.deletedAt === null)
        .map(normalizeMusicComposition);
    },

    async listAll() {
      return (await db.getAll("musicPracticeCompositions")).map(normalizeMusicComposition);
    },

    async upsert(composition, options = {}) {
      const enqueue = options.enqueue !== false;
      const tx = db.transaction(
        ["musicPracticeCompositions", "musicPracticeCompositionOutbox"],
        "readwrite",
      );
      await tx.objectStore("musicPracticeCompositions").put(composition);
      if (enqueue)
        await tx.objectStore("musicPracticeCompositionOutbox").put({ id: composition.id });
      await tx.done;
      notify();
      return composition;
    },

    async update(id, change) {
      const written = await updateRow(id, (row) => change(normalizeMusicComposition(row)));
      if (written === undefined) return undefined;
      const before = normalizeMusicComposition(written.before);
      return { before, after: written.after === written.before ? before : written.after };
    },

    subscribe(listener: () => void): Unsubscribe {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async outbox() {
      return (await db.getAllKeys("musicPracticeCompositionOutbox")) as string[];
    },

    async resolveRemote(id, resolve) {
      const { written } = await resolveRemoteRow(db, "musicPracticeCompositions", id, resolve);
      if (written) notify();
    },

    async clearOutbox(ids) {
      const tx = db.transaction("musicPracticeCompositionOutbox", "readwrite");
      await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done]);
    },
  };
}
