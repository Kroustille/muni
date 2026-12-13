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
import type { FitnessWorkoutRepository } from "@/application/ports/fitness-workout-repository";
import type { IdGenerator } from "@/application/ports/id-generator";
import type { MetaStore } from "@/application/ports/item-repository";
import {
  defaultFitnessUserSettings,
  fitnessSkipRecordSchema,
  fitnessWorkoutLogSchema,
  type FitnessWorkoutLog,
  type LoggedExercise,
} from "@/domain/fitness/workout-log";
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
  updateLoggedExercises(id: string, loggedExercises: LoggedExercise[]): Promise<FitnessWorkoutLog>;
  updateRecovery(id: string, recovery: FitnessWorkoutLog["recovery"]): Promise<FitnessWorkoutLog>;
  duplicateWorkoutAsTemplate(sourceId: string): Promise<FitnessWorkoutLog>;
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
  /** « Renommer », and « Modifier » on a finished workout (FR-006): title and day, stamped. */
  updateWorkoutDetails(
    id: string,
    patch: { title?: string; calendarDate?: string },
  ): Promise<FitnessWorkoutLog>;
  /** « Refaire » (FR-065): a new workout with the same exercises and targets, nothing performed. */
  redoWorkout(sourceId: string): Promise<FitnessWorkoutLog>;
  /** « Enregistrer comme séance » (FR-065): targets taken from the work sets. */
  saveWorkoutAsTemplate(sourceId: string): Promise<FitnessSessionTemplate>;
};

const TITLE_MAX = 200;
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
  async function editExercises(
    id: string,
    edit: (exercises: LoggedExercise[]) => LoggedExercise[],
  ): Promise<FitnessWorkoutLog> {
    const current = await deps.workouts.get(id);
    if (current === undefined) throw new Error("workout not found");
    const loggedExercises = edit(current.loggedExercises);
    if (loggedExercises === current.loggedExercises) return current;
    const stamp = await hlc.nextFieldStamp();
    const next = {
      ...current,
      // An invalid value is dropped on its own: the rest of the workout is still saved (A1).
      loggedExercises: sanitizeLoggedExercises(loggedExercises),
      fieldsUpdatedAt: { ...current.fieldsUpdatedAt, loggedExercises: stamp },
    };
    return deps.workouts.upsert(fitnessWorkoutLogSchema.parse(next) as FitnessWorkoutLog);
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
        title: "Séance libre",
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
      const current = await deps.workouts.get(id);
      if (current === undefined) throw new Error("workout not found");
      if (current.status !== "in_progress") return current;
      const stamp = await hlc.nextFieldStamp();
      const next = {
        ...current,
        status: "completed" as const,
        completedAt: new Date(deps.now()).toISOString(),
        fieldsUpdatedAt: { ...current.fieldsUpdatedAt, status: stamp, completedAt: stamp },
      };
      const saved = await deps.workouts.upsert(
        fitnessWorkoutLogSchema.parse(next) as FitnessWorkoutLog,
      );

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

    async abandonWorkout(id) {
      const current = await deps.workouts.get(id);
      if (current === undefined) throw new Error("workout not found");
      if (current.status !== "in_progress") return current;
      const stamp = await hlc.nextFieldStamp();
      const next = {
        ...current,
        status: "abandoned" as const,
        completedAt: new Date(deps.now()).toISOString(),
        fieldsUpdatedAt: { ...current.fieldsUpdatedAt, status: stamp, completedAt: stamp },
      };
      return deps.workouts.upsert(fitnessWorkoutLogSchema.parse(next) as FitnessWorkoutLog);
    },

    async skipScheduledSession(scheduledSessionId, note) {
      const scheduled = await deps.scheduled.get(scheduledSessionId);
      if (scheduled === undefined || scheduled.deletedAt !== null) {
        throw new Error("scheduled session not found");
      }
      const template = await deps.templates.get(scheduled.sessionTemplateId);
      const titleSnapshot = template?.title ?? scheduled.titleSnapshot ?? "Séance";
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

    async updateLoggedExercises(id, loggedExercises) {
      const current = await deps.workouts.get(id);
      if (current === undefined) throw new Error("workout not found");
      const stamp = await hlc.nextFieldStamp();
      const next = {
        ...current,
        // An invalid value is dropped on its own: the rest of the workout is still saved.
        loggedExercises: sanitizeLoggedExercises(loggedExercises),
        fieldsUpdatedAt: { ...current.fieldsUpdatedAt, loggedExercises: stamp },
      };
      return deps.workouts.upsert(fitnessWorkoutLogSchema.parse(next) as FitnessWorkoutLog);
    },

    async updateRecovery(id, recovery) {
      const current = await deps.workouts.get(id);
      if (current === undefined) throw new Error("workout not found");
      const stamp = await hlc.nextFieldStamp();
      const next = {
        ...current,
        recovery,
        fieldsUpdatedAt: { ...current.fieldsUpdatedAt, recovery: stamp },
      };
      return deps.workouts.upsert(fitnessWorkoutLogSchema.parse(next) as FitnessWorkoutLog);
    },

    async duplicateWorkoutAsTemplate(sourceId) {
      await assertSingleInProgress();
      const source = await deps.workouts.get(sourceId);
      if (source === undefined) throw new Error("workout not found");
      const stamp = await hlc.nextFieldStamp();
      const version = await catalogVersion(deps.catalog);
      const log = fitnessWorkoutLogSchema.parse({
        id: deps.idGenerator.newId(),
        status: "in_progress",
        calendarDate: localCalendarDate(deps.now()),
        sessionTemplateId: null,
        scheduledSessionId: null,
        title: source.title,
        startedAt: new Date(deps.now()).toISOString(),
        completedAt: null,
        catalogVersion: version,
        loggedExercises: structuredClone(source.loggedExercises),
        recovery: null,
        deletedAt: null,
        fieldsUpdatedAt: { status: stamp, loggedExercises: stamp, title: stamp },
      }) as FitnessWorkoutLog;
      return deps.workouts.upsert(log);
    },

    async deleteWorkout(id) {
      const current = await deps.workouts.get(id);
      if (current === undefined) return;
      const stamp = await hlc.nextFieldStamp();
      await deps.workouts.upsert({
        ...current,
        deletedAt: new Date(deps.now()).toISOString(),
        fieldsUpdatedAt: { ...current.fieldsUpdatedAt, deletedAt: stamp },
      });
    },

    async restoreWorkout(id) {
      const current = await deps.workouts.get(id);
      if (current === undefined) return undefined;
      const stamp = await hlc.nextFieldStamp();
      return deps.workouts.upsert({
        ...current,
        deletedAt: null,
        fieldsUpdatedAt: { ...current.fieldsUpdatedAt, deletedAt: stamp },
      });
    },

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

    async updateWorkoutDetails(id, patch) {
      const current = await deps.workouts.get(id);
      if (current === undefined) throw new Error("workout not found");
      const title = patch.title?.trim();
      if (title !== undefined && (title.length === 0 || title.length > TITLE_MAX)) {
        throw new Error("INVALID_TITLE");
      }
      if (patch.calendarDate !== undefined && !isCalendarDate(patch.calendarDate)) {
        throw new Error("INVALID_DATE");
      }
      const stamp = await hlc.nextFieldStamp();
      const next: FitnessWorkoutLog = {
        ...current,
        fieldsUpdatedAt: { ...current.fieldsUpdatedAt },
      };
      if (title !== undefined && title !== current.title) {
        next.title = title;
        next.fieldsUpdatedAt.title = stamp;
      }
      if (patch.calendarDate !== undefined && patch.calendarDate !== current.calendarDate) {
        next.calendarDate = patch.calendarDate;
        next.fieldsUpdatedAt.calendarDate = stamp;
      }
      return deps.workouts.upsert(fitnessWorkoutLogSchema.parse(next) as FitnessWorkoutLog);
    },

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
        title: source.title.trim().slice(0, TITLE_MAX) || "Séance",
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
  "duplicateWorkoutAsTemplate",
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
  "updateWorkoutDetails",
  "redoWorkout",
  "saveWorkoutAsTemplate",
] as const satisfies readonly (keyof FitnessWorkoutUseCases)[];
