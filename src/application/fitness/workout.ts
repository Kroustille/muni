import {
  fitnessSessionTemplateSchema,
  type FitnessSessionTemplate,
  type TemplateExercise,
} from "@/domain/fitness/session-template";
import type { FitnessScheduledSession } from "@/domain/fitness/scheduled-session";
import type { FitnessSessionTemplateRepository } from "@/application/ports/fitness-session-template-repository";
import type { FitnessScheduledSessionRepository } from "@/application/ports/fitness-scheduled-session-repository";
import type { FitnessSkipRepository } from "@/application/ports/fitness-skip-repository";
import type {
  FitnessSettingsRepository,
  FitnessExerciseCatalogStore,
} from "@/application/ports/fitness-settings-repository";
import type {
  FitnessWorkoutRepository,
  Unsubscribe,
} from "@/application/ports/fitness-workout-repository";
import type { IdGenerator } from "@/application/ports/id-generator";
import type { MetaStore } from "@/application/ports/item-repository";
import {
  defaultFitnessUserSettings,
  fitnessSkipRecordSchema,
  fitnessWorkoutLogSchema,
  type FitnessWorkoutLog,
  type LoggedExercise,
} from "@/domain/fitness/workout-log";
import { mergeExercises } from "@/domain/fitness/exercise-identity";
import { sanitizeLoggedExercises } from "@/domain/fitness/field-input";
import { loadTypeOf, measureOf } from "@/domain/fitness/catalog";
import {
  hasTarget,
  rowWithTarget,
  targetOfRow,
  type ExerciseTarget,
} from "@/domain/fitness/exercise-target";
import type { SetPlaceholder } from "@/domain/fitness/set-placeholders";
import { targetFromWorkSets } from "@/domain/fitness/target-from-sets";
import * as edits from "@/domain/fitness/workout-edits";
import type { RemovedExercise, RemovedSet, SetPosition } from "@/domain/fitness/workout-edits";
import { workSets } from "@/domain/fitness/workout-log";
import { createFitnessHlc } from "./hlc";
import { localCalendarDate } from "./today";
import {
  textFields,
  WORKOUT_TITLE_MAX,
  workoutTexts,
  type WorkoutTexts,
  type WorkoutTextsPatch,
} from "./workout-texts";
import { sameValue } from "@/domain/same-value";

export type FitnessWorkoutUseCasesDeps = {
  workouts: FitnessWorkoutRepository;
  templates: FitnessSessionTemplateRepository;
  scheduled: FitnessScheduledSessionRepository;
  skips: FitnessSkipRepository;
  settings: FitnessSettingsRepository;
  catalog: FitnessExerciseCatalogStore;
  meta: MetaStore;
  idGenerator: IdGenerator;
  now: () => number;
  /** Stored titles, in the app's language (from i18n, through the composition). */
  titles: { freeWorkout: string; untitled: string };
};

export type FitnessWorkoutUseCases = {
  getWorkout(id: string): Promise<FitnessWorkoutLog | undefined>;
  listWorkouts(): Promise<FitnessWorkoutLog[]>;
  listSkips(): Promise<import("@/domain/fitness/workout-log").FitnessSkipRecord[]>;
  startWorkoutFromTemplate(
    template: FitnessSessionTemplate,
    scheduled?: FitnessScheduledSession,
  ): Promise<FitnessWorkoutLog>;
  startFreeWorkout(): Promise<FitnessWorkoutLog>;
  completeWorkout(id: string): Promise<FitnessWorkoutLog>;
  abandonWorkout(id: string): Promise<FitnessWorkoutLog>;
  /** « Passer » (US6): the day reads « passé » on the week strip. */
  skipScheduledSession(
    scheduledSessionId: string,
    note?: string,
  ): Promise<import("@/domain/fitness/workout-log").FitnessSkipRecord>;
  /** Undo of « Passer »: the « passé » record is soft-deleted with a later stamp, so it syncs. */
  unskipScheduledSession(skipId: string): Promise<void>;
  /**
   * The exercises as a page holds them. `from`: what it had read, or last wrote; what another
   * device changed since then stays (028 T2896). Without it, they replace the row's.
   */
  updateLoggedExercises(
    id: string,
    loggedExercises: LoggedExercise[],
    options?: { from?: LoggedExercise[] },
  ): Promise<FitnessWorkoutLog>;
  updateRecovery(id: string, recovery: FitnessWorkoutLog["recovery"]): Promise<FitnessWorkoutLog>;
  deleteWorkout(id: string): Promise<void>;
  /** Undo of `deleteWorkout`: the row comes back with a later stamp, so it syncs too. */
  restoreWorkout(id: string): Promise<FitnessWorkoutLog | undefined>;
  applyRemoteWorkouts(rows: FitnessWorkoutLog[]): Promise<void>;
  /** 019: any edit of the exercises, applied to the stored row and stamped. */
  editLoggedExercises(
    id: string,
    edit: (exercises: LoggedExercise[]) => LoggedExercise[],
  ): Promise<FitnessWorkoutLog>;
  /** ✓ (FR-023): the placeholders fill the empty fields; ✓ again keeps the values. */
  toggleDone(id: string, at: SetPosition, placeholder: SetPlaceholder): Promise<FitnessWorkoutLog>;
  addSet(id: string, exerciseIndex: number): Promise<FitnessWorkoutLog>;
  deleteSet(id: string, at: SetPosition): Promise<RemovedSet | undefined>;
  restoreSet(id: string, removed: RemovedSet): Promise<FitnessWorkoutLog>;
  setWarmup(id: string, at: SetPosition, warmup: boolean): Promise<FitnessWorkoutLog>;
  setExerciseNote(id: string, exerciseIndex: number, note: string): Promise<FitnessWorkoutLog>;
  removeExercise(id: string, exerciseIndex: number): Promise<RemovedExercise | undefined>;
  restoreExercise(id: string, removed: RemovedExercise): Promise<FitnessWorkoutLog>;
  moveExercise(id: string, exerciseIndex: number, direction: -1 | 1): Promise<FitnessWorkoutLog>;
  /** « OK » of « Modifier » on a finished workout (FR-006): the exercises and the day, together. */
  correctWorkout(id: string, correction: WorkoutCorrection): Promise<FitnessWorkoutLog>;
  /**
   * The title and the day's notes, edited where they are read (028), on the workout as it is now.
   * `change` may run twice: a pure function. When nothing changed, `after` is `before`.
   */
  editWorkout(
    id: string,
    change: (current: WorkoutTexts) => WorkoutTextsPatch,
  ): Promise<{ before: WorkoutTexts; after: WorkoutTexts }>;
  subscribeWorkouts(listener: () => void): Unsubscribe;
  /** « Refaire » (FR-065): a new workout with the same exercises and targets, nothing performed. */
  redoWorkout(sourceId: string): Promise<FitnessWorkoutLog>;
  /** « Enregistrer comme séance » (FR-065): targets taken from the work sets. */
  saveWorkoutAsTemplate(sourceId: string): Promise<FitnessSessionTemplate>;
};

export type WorkoutCorrection = {
  exercises: LoggedExercise[];
  /** What « Modifier » started from. */
  from: LoggedExercise[];
  calendarDate?: string;
};

const TITLE_MAX = WORKOUT_TITLE_MAX;
const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isCalendarDate(value: string): boolean {
  if (!CALENDAR_DATE.test(value)) return false;
  const date = new Date(`${value}T12:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

async function catalogVersion(catalog: FitnessExerciseCatalogStore): Promise<number> {
  return (await catalog.getVersion()) ?? 1;
}

async function ensureSettings(settings: FitnessSettingsRepository): Promise<void> {
  const row = await settings.get();
  if (row === undefined) {
    await settings.upsert(defaultFitnessUserSettings());
  }
}

/**
 * One logged exercise per template row (FR-016): as many empty rows as the target's sets (one
 * without), the target snapshot and the row key. The target is never written into the sets
 * (A11): it shows as placeholders until ✓.
 */
function exercisesFromTemplate(
  template: FitnessSessionTemplate,
  catalog: FitnessExerciseCatalogStore,
): Promise<LoggedExercise[]> {
  return Promise.all(
    template.templateExercises.map(async (planned) => {
      const entry = await catalog.getById(planned.exerciseId);
      const target = targetOfRow(planned);
      const exercise: LoggedExercise = {
        exerciseId: planned.exerciseId,
        nameFrSnapshot: entry?.nameFr ?? planned.exerciseId,
        sets: Array.from({ length: target.sets ?? 1 }, () => ({})),
      };
      if (planned.key !== undefined) exercise.templateExerciseKey = planned.key;
      if (Object.keys(target).length > 0) exercise.target = target;
      return exercise;
    }),
  );
}

/** The current target of a row when the template still has it, else the snapshot. */
function currentTarget(
  template: FitnessSessionTemplate | undefined,
  exercise: LoggedExercise,
): ExerciseTarget | undefined {
  const row = template?.templateExercises.find(
    (candidate) => candidate.key !== undefined && candidate.key === exercise.templateExerciseKey,
  );
  if (row !== undefined) {
    const target = targetOfRow(row);
    return Object.keys(target).length > 0 ? target : undefined;
  }
  return exercise.target;
}

export function createFitnessWorkoutUseCases(
  deps: FitnessWorkoutUseCasesDeps,
): FitnessWorkoutUseCases {
  const hlc = createFitnessHlc(deps.meta, deps.idGenerator, deps.now);
  // Writes run one after the other: two saves in flight never read the same row or tick the
  // clock together, so the later save always lands last, with the later stamp.
  let queue: Promise<unknown> = Promise.resolve();
  const serialized = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  };
  type WorkoutFields = Partial<Omit<FitnessWorkoutLog, "id" | "fieldsUpdatedAt">>;

  /** The row with the fields that changed, each with the stamp; null when none did. */
  function withFields(
    current: FitnessWorkoutLog,
    fields: WorkoutFields,
    stamp: string,
  ): FitnessWorkoutLog | null {
    const changed = Object.entries(fields).filter(
      ([field, value]) => !sameValue(value, current[field as keyof WorkoutFields]),
    );
    if (changed.length === 0) return null;
    const next = {
      ...current,
      ...Object.fromEntries(changed),
      fieldsUpdatedAt: {
        ...current.fieldsUpdatedAt,
        ...Object.fromEntries(changed.map(([field]) => [field, stamp])),
      },
    };
    // Deleting asks nothing of the rest of the row, whatever wrote it.
    return "deletedAt" in fields
      ? next
      : (fitnessWorkoutLogSchema.parse(next) as FitnessWorkoutLog);
  }

  /**
   * Every write on a stored workout (028 T2896). The first read draws no stamp when nothing
   * changes; then the store's transaction applies `fieldsOf` again to the row as it is then, so
   * what a sync, another tab or another field wrote meanwhile stays.
   */
  async function write(
    id: string,
    fieldsOf: (current: FitnessWorkoutLog) => WorkoutFields,
  ): Promise<{ before: FitnessWorkoutLog; after: FitnessWorkoutLog } | undefined> {
    const seen = await deps.workouts.get(id);
    if (seen === undefined) return undefined;
    if (withFields(seen, fieldsOf(seen), "") === null) return { before: seen, after: seen };
    const stamp = await hlc.nextFieldStamp();
    return deps.workouts.update(id, (current) => withFields(current, fieldsOf(current), stamp));
  }

  async function writeKnown(
    id: string,
    fieldsOf: (current: FitnessWorkoutLog) => WorkoutFields,
  ): Promise<{ before: FitnessWorkoutLog; after: FitnessWorkoutLog }> {
    const written = await write(id, fieldsOf);
    if (written === undefined) throw new Error("workout not found");
    return written;
  }

  async function editExercises(
    id: string,
    edit: (exercises: LoggedExercise[]) => LoggedExercise[],
  ): Promise<FitnessWorkoutLog> {
    const { after } = await writeKnown(id, (current) => {
      const loggedExercises = edit(current.loggedExercises);
      if (loggedExercises === current.loggedExercises) return {};
      // An invalid value is dropped on its own: the rest of the workout is still saved (A1).
      return { loggedExercises: sanitizeLoggedExercises(loggedExercises) };
    });
    return after;
  }

  /** « Terminer », or « Abandonner »: only a workout in progress ends, and once. */
  async function end(id: string, status: "completed" | "abandoned") {
    const completedAt = new Date(deps.now()).toISOString();
    return writeKnown(id, (current) =>
      current.status === "in_progress" ? { status, completedAt } : {},
    );
  }

  const assertSingleInProgress = async (): Promise<void> => {
    const existing = await deps.workouts.getInProgress();
    if (existing !== undefined) {
      throw new Error("WORKOUT_IN_PROGRESS");
    }
  };

  const useCases: FitnessWorkoutUseCases = {
    getWorkout: (id) => deps.workouts.get(id),
    listWorkouts: () => deps.workouts.list(),
    listSkips: () => deps.skips.list(),

    async startWorkoutFromTemplate(template, scheduled) {
      await assertSingleInProgress();
      await ensureSettings(deps.settings);
      const stamp = await hlc.nextFieldStamp();
      const version = await catalogVersion(deps.catalog);
      const calendarDate = localCalendarDate(deps.now());
      const loggedExercises = await exercisesFromTemplate(template, deps.catalog);
      const log = fitnessWorkoutLogSchema.parse({
        id: deps.idGenerator.newId(),
        status: "in_progress",
        calendarDate,
        sessionTemplateId: template.id,
        scheduledSessionId: scheduled?.id ?? null,
        title: template.title,
        startedAt: new Date(deps.now()).toISOString(),
        completedAt: null,
        catalogVersion: version,
        loggedExercises,
        recovery: null,
        deletedAt: null,
        fieldsUpdatedAt: { status: stamp, loggedExercises: stamp, title: stamp },
      }) as FitnessWorkoutLog;
      return deps.workouts.upsert(log);
    },

    async startFreeWorkout() {
      await assertSingleInProgress();
      await ensureSettings(deps.settings);
      const stamp = await hlc.nextFieldStamp();
      const version = await catalogVersion(deps.catalog);
      const log = fitnessWorkoutLogSchema.parse({
        id: deps.idGenerator.newId(),
        status: "in_progress",
        calendarDate: localCalendarDate(deps.now()),
        sessionTemplateId: null,
        scheduledSessionId: null,
        title: deps.titles.freeWorkout,
        startedAt: new Date(deps.now()).toISOString(),
        completedAt: null,
        catalogVersion: version,
        loggedExercises: [],
        recovery: null,
        deletedAt: null,
        fieldsUpdatedAt: { status: stamp, title: stamp },
      }) as FitnessWorkoutLog;
      return deps.workouts.upsert(log);
    },

    async completeWorkout(id) {
      const { before, after: saved } = await end(id, "completed");
      if (saved === before) return saved;

      if (saved.scheduledSessionId !== null) {
        const scheduled = await deps.scheduled.get(saved.scheduledSessionId);
        if (scheduled !== undefined && scheduled.deletedAt === null) {
          let templateExercisesSnapshot = scheduled.templateExercisesSnapshot;
          if (saved.sessionTemplateId !== null) {
            const template = await deps.templates.get(saved.sessionTemplateId);
            if (
              saved.loggedExercises.length === 0 &&
              template !== undefined &&
              templateExercisesSnapshot === null
            ) {
              templateExercisesSnapshot = template.templateExercises;
            }
          }
          const scheduledStamp = await hlc.nextFieldStamp();
          const scheduledFields: Record<string, string> = {
            ...scheduled.fieldsUpdatedAt,
            titleSnapshot: scheduledStamp,
          };
          if (templateExercisesSnapshot !== scheduled.templateExercisesSnapshot) {
            scheduledFields.templateExercisesSnapshot = scheduledStamp;
          }
          await deps.scheduled.upsert({
            ...scheduled,
            titleSnapshot: saved.title,
            templateExercisesSnapshot,
            fieldsUpdatedAt: scheduledFields,
          });
        }
      }

      return saved;
    },

    abandonWorkout: async (id) => (await end(id, "abandoned")).after,

    async skipScheduledSession(scheduledSessionId, note) {
      const scheduled = await deps.scheduled.get(scheduledSessionId);
      if (scheduled === undefined || scheduled.deletedAt !== null) {
        throw new Error("scheduled session not found");
      }
      const template = await deps.templates.get(scheduled.sessionTemplateId);
      const titleSnapshot = template?.title ?? scheduled.titleSnapshot ?? deps.titles.untitled;
      const stamp = await hlc.nextFieldStamp();
      const record = fitnessSkipRecordSchema.parse({
        id: deps.idGenerator.newId(),
        calendarDate: scheduled.calendarDate,
        scheduledSessionId,
        sessionTemplateId: scheduled.sessionTemplateId,
        titleSnapshot,
        note: note?.trim() || null,
        deletedAt: null,
        fieldsUpdatedAt: { scheduledSessionId: stamp, calendarDate: stamp, titleSnapshot: stamp },
      });
      await deps.skips.upsert(record);
      if (scheduled.titleSnapshot === null) {
        await deps.scheduled.upsert({
          ...scheduled,
          titleSnapshot,
          fieldsUpdatedAt: { ...scheduled.fieldsUpdatedAt, titleSnapshot: stamp },
        });
      }
      return record;
    },

    async unskipScheduledSession(skipId) {
      const current = await deps.skips.get(skipId);
      if (current === undefined || current.deletedAt !== null) return;
      const stamp = await hlc.nextFieldStamp();
      await deps.skips.upsert({
        ...current,
        deletedAt: new Date(deps.now()).toISOString(),
        fieldsUpdatedAt: { ...current.fieldsUpdatedAt, deletedAt: stamp },
      });
    },

    updateLoggedExercises: (id, mine, { from } = {}) =>
      editExercises(id, (row) => (from === undefined ? mine : mergeExercises({ from, mine, row }))),

    updateRecovery: async (id, recovery) => (await writeKnown(id, () => ({ recovery }))).after,

    async deleteWorkout(id) {
      const deletedAt = new Date(deps.now()).toISOString();
      await write(id, (current) => (current.deletedAt === null ? { deletedAt } : {}));
    },

    restoreWorkout: async (id) => (await write(id, () => ({ deletedAt: null })))?.after,

    async applyRemoteWorkouts(rows) {
      for (const row of rows) {
        await deps.workouts.upsert(row, { enqueue: false });
      }
    },

    editLoggedExercises: (id, edit) => editExercises(id, edit),

    toggleDone: (id, at, placeholder) =>
      editExercises(id, (exercises) => edits.toggleSetDone(exercises, at, placeholder)),

    addSet: (id, exerciseIndex) =>
      editExercises(id, (exercises) => edits.addSet(exercises, exerciseIndex)),

    async deleteSet(id, at) {
      let removed: RemovedSet | null = null;
      await editExercises(id, (exercises) => {
        const result = edits.removeSet(exercises, at);
        removed = result.removed;
        return result.exercises;
      });
      return removed ?? undefined;
    },

    restoreSet: (id, removed) =>
      editExercises(id, (exercises) => edits.restoreSet(exercises, removed)),

    setWarmup: (id, at, warmup) =>
      editExercises(id, (exercises) => edits.setSetWarmup(exercises, at, warmup)),

    setExerciseNote: (id, exerciseIndex, note) =>
      editExercises(id, (exercises) => edits.setExerciseNote(exercises, exerciseIndex, note)),

    async removeExercise(id, exerciseIndex) {
      let removed: RemovedExercise | null = null;
      await editExercises(id, (exercises) => {
        const result = edits.removeExercise(exercises, exerciseIndex);
        removed = result.removed;
        return result.exercises;
      });
      return removed ?? undefined;
    },

    restoreExercise: (id, removed) =>
      editExercises(id, (exercises) => edits.restoreExercise(exercises, removed)),

    moveExercise: (id, exerciseIndex, direction) =>
      editExercises(id, (exercises) => edits.moveExercise(exercises, exerciseIndex, direction)),

    async correctWorkout(id, { exercises, from, calendarDate }) {
      if (calendarDate !== undefined && !isCalendarDate(calendarDate)) {
        throw new Error("INVALID_DATE");
      }
      const { after } = await writeKnown(id, ({ loggedExercises: row }) => ({
        loggedExercises: sanitizeLoggedExercises(mergeExercises({ from, mine: exercises, row })),
        ...(calendarDate === undefined ? {} : { calendarDate }),
      }));
      return after;
    },

    async editWorkout(id, change) {
      const { before, after } = await writeKnown(id, (current) => {
        if (current.deletedAt !== null) throw new Error("workout deleted");
        return textFields(current, change(workoutTexts(current)));
      });
      const was = workoutTexts(before);
      return { before: was, after: after === before ? was : workoutTexts(after) };
    },

    subscribeWorkouts: (listener) => deps.workouts.subscribe(listener),

    async redoWorkout(sourceId) {
      await assertSingleInProgress();
      const source = await deps.workouts.get(sourceId);
      if (source === undefined) throw new Error("workout not found");
      await ensureSettings(deps.settings);
      const template =
        source.sessionTemplateId === null
          ? undefined
          : await deps.templates.get(source.sessionTemplateId);
      const live = template?.deletedAt === null ? template : undefined;
      const loggedExercises = source.loggedExercises.map((exercise) => {
        const next: LoggedExercise = {
          exerciseId: exercise.exerciseId,
          nameFrSnapshot: exercise.nameFrSnapshot,
          // Last time shows as placeholders: no performed value is copied (A9).
          sets:
            exercise.sets.length === 0
              ? [{}]
              : exercise.sets.map((set) => (set.warmup === true ? { warmup: true } : {})),
        };
        if (exercise.templateExerciseKey) next.templateExerciseKey = exercise.templateExerciseKey;
        const target = currentTarget(live, exercise);
        if (target !== undefined) next.target = target;
        return next;
      });
      const stamp = await hlc.nextFieldStamp();
      const log = fitnessWorkoutLogSchema.parse({
        id: deps.idGenerator.newId(),
        status: "in_progress",
        calendarDate: localCalendarDate(deps.now()),
        sessionTemplateId: source.sessionTemplateId,
        scheduledSessionId: null,
        title: source.title,
        startedAt: new Date(deps.now()).toISOString(),
        completedAt: null,
        catalogVersion: await catalogVersion(deps.catalog),
        loggedExercises,
        recovery: null,
        deletedAt: null,
        fieldsUpdatedAt: { status: stamp, loggedExercises: stamp, title: stamp },
      }) as FitnessWorkoutLog;
      return deps.workouts.upsert(log);
    },

    async saveWorkoutAsTemplate(sourceId) {
      const source = await deps.workouts.get(sourceId);
      if (source === undefined) throw new Error("workout not found");
      const templateExercises: TemplateExercise[] = await Promise.all(
        source.loggedExercises.map(async (exercise) => {
          const entry = await deps.catalog.getById(exercise.exerciseId);
          const target = targetFromWorkSets(
            workSets(exercise),
            loadTypeOf(entry),
            measureOf(entry),
          );
          const row: TemplateExercise = {
            exerciseId: exercise.exerciseId,
            key: deps.idGenerator.newId(),
          };
          return hasTarget(target) ? rowWithTarget(row, target) : row;
        }),
      );
      const existing = await deps.templates.list();
      const stamp = await hlc.nextFieldStamp();
      const template = fitnessSessionTemplateSchema.parse({
        id: deps.idGenerator.newId(),
        title: source.title.trim().slice(0, TITLE_MAX) || deps.titles.untitled,
        sortOrder: existing.length,
        templateExercises,
        deletedAt: null,
        fieldsUpdatedAt: { title: stamp, templateExercises: stamp, sortOrder: stamp },
      }) as FitnessSessionTemplate;
      return deps.templates.upsert(template);
    },
  };

  const writes: Record<string, unknown> = { ...useCases };
  for (const key of WORKOUT_WRITES) {
    const write = useCases[key] as (...args: unknown[]) => Promise<unknown>;
    writes[key] = (...args: unknown[]) => serialized(() => write(...args));
  }
  return writes as FitnessWorkoutUseCases;
}

export const WORKOUT_WRITES = [
  "startWorkoutFromTemplate",
  "startFreeWorkout",
  "completeWorkout",
  "abandonWorkout",
  "skipScheduledSession",
  "unskipScheduledSession",
  "updateLoggedExercises",
  "updateRecovery",
  "deleteWorkout",
  "restoreWorkout",
  "applyRemoteWorkouts",
  "editLoggedExercises",
  "toggleDone",
  "addSet",
  "deleteSet",
  "restoreSet",
  "setWarmup",
  "setExerciseNote",
  "removeExercise",
  "restoreExercise",
  "moveExercise",
  "correctWorkout",
  "editWorkout",
  "redoWorkout",
  "saveWorkoutAsTemplate",
] as const satisfies readonly (keyof FitnessWorkoutUseCases)[];
