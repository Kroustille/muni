import type { PracticeExercise } from "@/domain/practice-exercise";
import type { PracticeLog } from "@/domain/practice-log";
import type {
  MusicPracticeExerciseRepository,
  Unsubscribe,
} from "@/application/ports/music-practice-exercise-repository";
import type { RemoteRowStore } from "@/application/ports/remote-row-store";
import type { MuniDb } from "./db";
import { inRowsTransaction, resolveRemoteRow, writeResolved } from "./remote-row";
import { sameStoredRow } from "./same-row";

export function createIndexedDbMusicPracticeExerciseRepository(
  db: MuniDb,
): MusicPracticeExerciseRepository & RemoteRowStore<PracticeExercise> {
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of [...listeners]) listener();
  };

  return {
    get: (id) => db.get("musicPracticeExercises", id),

    async list() {
      return (await db.getAll("musicPracticeExercises")).filter((e) => e.deletedAt === null);
    },

    async upsert(exercise, options = {}) {
      const enqueue = options.enqueue !== false;
      const tx = db.transaction(
        ["musicPracticeExercises", "musicPracticeExerciseOutbox"],
        "readwrite",
      );
      await tx.objectStore("musicPracticeExercises").put(exercise);
      if (enqueue) await tx.objectStore("musicPracticeExerciseOutbox").put({ id: exercise.id });
      await tx.done;
      notify();
      return exercise;
    },

    async update(id, change, logsOf) {
      const updated = await inRowsTransaction(
        db,
        ["musicPracticeExercises", "musicPracticeLogs"],
        async (exercises, logs) => {
          const before = (await exercises!.rows.get(id)) as PracticeExercise | undefined;
          if (before === undefined) return undefined;
          const after = change(before);
          if (after === null || sameStoredRow(before, after)) return { before, after: before };
          if (logsOf !== undefined) {
            const device = {
              logs: (await logs!.rows.getAll()) as PracticeLog[],
              exercises: (await exercises!.rows.getAll()) as PracticeExercise[],
            };
            for (const log of logsOf({ before, after }, device))
              await writeResolved(logs!.rows, logs!.outbox, undefined, log, true);
          }
          await writeResolved(exercises!.rows, exercises!.outbox, before, after, true);
          return { before, after };
        },
      );
      if (updated !== undefined && updated.after !== updated.before) notify();
      return updated;
    },

    subscribe(listener: () => void): Unsubscribe {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async outbox() {
      return (await db.getAllKeys("musicPracticeExerciseOutbox")) as string[];
    },

    async resolveRemote(id, resolve) {
      const { written } = await resolveRemoteRow(db, "musicPracticeExercises", id, resolve);
      if (written) notify();
    },

    async clearOutbox(ids) {
      const tx = db.transaction("musicPracticeExerciseOutbox", "readwrite");
      await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done]);
    },
  };
}
