import type {
  MusicPracticeExerciseRepository,
  PracticeExerciseWrite,
  Unsubscribe,
} from "@/application/ports/music-practice-exercise-repository";
import type { MetaStore } from "@/application/ports/item-repository";
import type { IdGenerator } from "@/application/ports/id-generator";
import { logsWithRenamedNote } from "@/domain/music-practice/exercise-practice";
import {
  practiceExerciseSchema,
  validatePracticeExercise,
  type PracticeExercise,
} from "@/domain/practice-exercise";
import { createMusicPracticeHlc } from "./hlc";

export type PracticeExerciseUseCasesDeps = {
  exercises: MusicPracticeExerciseRepository;
  meta: MetaStore;
  idGenerator: IdGenerator;
  now: () => number;
};

export type PracticeExercisePatch = Partial<
  Pick<PracticeExercise, "title" | "instrumentId" | "category" | "notes">
>;

export type PracticeExerciseUseCases = {
  listExercises(): Promise<PracticeExercise[]>;
  getExercise(id: string): Promise<PracticeExercise | undefined>;
  upsertExercise(exercise: PracticeExercise): Promise<PracticeExercise>;
  /**
   * Changes a live exercise as it is now, in the transaction that queues it, and returns the row it
   * replaced (028: « Annuler » puts it back). `change` may run twice and must not await: keep it a
   * pure function. When nothing changed, nothing is written and `after` is `before`. Its notes of
   * the days follow a new title.
   */
  editExercise(
    id: string,
    change: (current: PracticeExercise) => PracticeExercisePatch,
  ): Promise<PracticeExerciseWrite>;
  deleteExercise(id: string): Promise<PracticeExercise>;
  createQuick(input: { title: string; instrumentId?: string | null }): Promise<PracticeExercise>;
  restoreExercise(id: string): Promise<PracticeExercise>;
  /** Calls `listener` after each change of the device's exercises, a pull included. */
  subscribeExercises(listener: () => void): Unsubscribe;
};

type ExerciseFields = Partial<
  Pick<PracticeExercise, "title" | "instrumentId" | "category" | "notes" | "deletedAt">
>;

const optionalText = (value: string | null): string | null => value?.trim() || null;

/** What a patch stores: trimmed texts, and only what it names. */
const cleaned = ({ title, instrumentId, category, notes }: PracticeExercisePatch) => ({
  ...(title === undefined ? {} : { title: title.trim() }),
  ...(instrumentId === undefined ? {} : { instrumentId }),
  ...(category === undefined ? {} : { category: optionalText(category) }),
  ...(notes === undefined ? {} : { notes: optionalText(notes) }),
});

const changedFields = (current: PracticeExercise, fields: ExerciseFields) =>
  (Object.keys(fields) as (keyof ExerciseFields)[]).filter(
    (field) => fields[field] !== current[field],
  );

/** Writes only the fields whose value changed, each with a fresh stamp. */
function withChanges(
  current: PracticeExercise,
  fields: ExerciseFields,
  stamp: string,
): PracticeExercise | null {
  const changed = changedFields(current, fields);
  if (changed.length === 0) return null;
  const next = {
    ...current,
    ...Object.fromEntries(changed.map((field) => [field, fields[field]])),
    fieldsUpdatedAt: {
      ...current.fieldsUpdatedAt,
      ...Object.fromEntries(changed.map((field) => [field, stamp])),
    },
  };
  const err = validatePracticeExercise(next);
  if (err !== null) throw new Error(err);
  return practiceExerciseSchema.parse(next) as PracticeExercise;
}

export function createPracticeExerciseUseCases(
  deps: PracticeExerciseUseCasesDeps,
): PracticeExerciseUseCases {
  const hlc = createMusicPracticeHlc(deps.meta, deps.idGenerator, deps.now);
  let queue: Promise<unknown> = Promise.resolve();
  /** One write at a time on this page: the stamps follow the order of the gestures. */
  const serialized = <R>(task: () => Promise<R>): Promise<R> => {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  };

  /**
   * Every write to an existing row, as `people-places-use-cases.ts` does: the first read draws no
   * stamp when nothing changes, then the store applies `fieldsOf` again to the row as it is then.
   */
  const write = (
    id: string,
    fieldsOf: (current: PracticeExercise) => ExerciseFields,
  ): Promise<PracticeExerciseWrite> =>
    serialized(async () => {
      const seen = await deps.exercises.get(id);
      if (seen === undefined) throw new Error("exercise not found");
      const fields = fieldsOf(seen);
      if (changedFields(seen, fields).length === 0) return { before: seen, after: seen };
      const stamp = await hlc.nextFieldStamp();
      const written = await deps.exercises.update(
        id,
        (current) => withChanges(current, fieldsOf(current), stamp),
        fields.title === undefined
          ? undefined
          : (row, device) => logsWithRenamedNote(row, device, stamp),
      );
      if (written === undefined) throw new Error("exercise not found");
      return written;
    });

  return {
    listExercises: () => deps.exercises.list(),
    getExercise: (id) => deps.exercises.get(id),

    async createQuick(input) {
      const stamp = await hlc.nextFieldStamp();
      const exercise = practiceExerciseSchema.parse({
        id: deps.idGenerator.newId(),
        title: input.title.trim(),
        instrumentId: input.instrumentId ?? null,
        category: null,
        notes: null,
        deletedAt: null,
        fieldsUpdatedAt: { title: stamp },
      }) as PracticeExercise;
      const err = validatePracticeExercise(exercise);
      if (err !== null) throw new Error(err);
      return deps.exercises.upsert(exercise);
    },

    async upsertExercise(exercise) {
      const err = validatePracticeExercise(exercise);
      if (err !== null) throw new Error(err);
      const stamp = await hlc.nextFieldStamp();
      return deps.exercises.upsert(
        practiceExerciseSchema.parse({
          ...exercise,
          fieldsUpdatedAt: { ...exercise.fieldsUpdatedAt, title: stamp },
        }) as PracticeExercise,
      );
    },

    editExercise: (id, change) =>
      write(id, (current) => {
        if (current.deletedAt !== null) throw new Error("exercise not found");
        return cleaned(change(current));
      }),

    async deleteExercise(id) {
      const deletedAt = new Date(deps.now()).toISOString();
      const { after } = await write(id, (current) =>
        current.deletedAt === null ? { deletedAt } : {},
      );
      return after;
    },

    restoreExercise: async (id) => (await write(id, () => ({ deletedAt: null }))).after,

    subscribeExercises: (listener) => deps.exercises.subscribe(listener),
  };
}
