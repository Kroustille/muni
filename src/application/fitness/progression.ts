import {
  defaultStepKg,
  harderVariantOf,
  loadTypeOf,
  measureOf,
  type ExerciseCatalogEntry,
} from "@/domain/fitness/catalog";
import { rowWithTarget, targetOfRow, type ExerciseTarget } from "@/domain/fitness/exercise-target";
import {
  historyForRow,
  suggestProgression,
  type ProgressionSuggestion,
} from "@/domain/fitness/progression-rules";
import type { FitnessSessionTemplate, TemplateExercise } from "@/domain/fitness/session-template";
import { setExerciseSnapshot } from "@/domain/fitness/workout-edits";
import { suggestionsEnabled, type FitnessUserSettings } from "@/domain/fitness/workout-log";
import type { FitnessSessionTemplateUseCases } from "./session-template";
import type { FitnessWorkoutUseCases } from "./workout";

export type FitnessProgressionUseCasesDeps = {
  templates: Pick<FitnessSessionTemplateUseCases, "getTemplate" | "editExerciseRows">;
  workouts: Pick<
    FitnessWorkoutUseCases,
    "listWorkouts" | "editLoggedExercises" | "saveWorkoutAsTemplate"
  >;
  settings: () => Promise<FitnessUserSettings | undefined>;
  catalog: () => Promise<ExerciseCatalogEntry[]>;
};

export type RowSuggestion = {
  rowIndex: number;
  exerciseId: string;
  suggestion: ProgressionSuggestion;
};

/** What **Appliquer** changed, for « Annuler » (FR-033). */
export type AppliedSuggestion = {
  templateId: string;
  templateExerciseKey: string;
  previousRow: TemplateExercise;
  workout?: { id: string; exerciseIndex: number; previousTarget: ExerciseTarget | undefined };
};

export type FitnessProgressionUseCases = {
  /** The suggestion of each row of a séance, if any (FR-030, FR-034). */
  suggestionsForTemplate(templateId: string): Promise<RowSuggestion[]>;
  /**
   * Writes the suggested target into the séance row and clears its dismissal. The workout in
   * progress gets the new snapshot too, unless its editor applies it (`updateWorkout: false`).
   */
  applySuggestion(
    templateId: string,
    suggestion: ProgressionSuggestion,
    options?: { updateWorkout?: boolean },
  ): Promise<AppliedSuggestion | undefined>;
  undoApply(applied: AppliedSuggestion): Promise<void>;
  /** « Plus tard »: hidden until a new séance changes the basis (FR-032). */
  dismissSuggestion(templateId: string, suggestion: ProgressionSuggestion): Promise<void>;
  /** « Garder … comme objectif ? » after a free workout: a séance with those targets. */
  setTargetFromWorkout(workoutId: string): Promise<FitnessSessionTemplate | undefined>;
};

const targetOnly = (target: ExerciseTarget & { exerciseId?: string }): ExerciseTarget => {
  const next = { ...target };
  delete next.exerciseId;
  return next;
};

/** The row a suggestion is about: by its key, or, for a row with none yet, by its exercise. */
function rowIndexOf(rows: TemplateExercise[], key: string): number {
  const byKey = rows.findIndex((row) => row.key === key);
  if (byKey >= 0) return byKey;
  return rows.findIndex((row, index) => row.key === undefined && legacyKey(row, index) === key);
}

const legacyKey = (row: TemplateExercise, index: number) => `${row.exerciseId}#${index}`;

export function createFitnessProgressionUseCases(
  deps: FitnessProgressionUseCasesDeps,
): FitnessProgressionUseCases {
  async function liveTemplateWorkout(templateId: string) {
    const logs = await deps.workouts.listWorkouts();
    return logs.find(
      (log) =>
        log.status === "in_progress" &&
        log.deletedAt === null &&
        log.sessionTemplateId === templateId,
    );
  }

  return {
    async suggestionsForTemplate(templateId) {
      const template = await deps.templates.getTemplate(templateId);
      if (template === undefined || template.deletedAt !== null) return [];
      const [logs, settings, entries] = await Promise.all([
        deps.workouts.listWorkouts(),
        deps.settings(),
        deps.catalog(),
      ]);
      const catalog = new Map(entries.map((entry) => [entry.id, entry]));
      const globallyOn = settings === undefined || suggestionsEnabled(settings);
      return template.templateExercises.flatMap((row, rowIndex) => {
        const entry = catalog.get(row.exerciseId);
        const target = targetOfRow(row);
        const suggestion = suggestProgression({
          templateExerciseKey: row.key ?? legacyKey(row, rowIndex),
          exerciseId: row.exerciseId,
          target,
          loadType: loadTypeOf(entry),
          measure: measureOf(entry),
          stepKg: target.loadStepKg ?? defaultStepKg(entry),
          harderVariantId: harderVariantOf(entry),
          history: historyForRow({ logs, templateId, row }),
          dismissedKey: row.dismissedSuggestionKey ?? null,
          enabled: globallyOn && target.progression !== "off",
        });
        return suggestion === null ? [] : [{ rowIndex, exerciseId: row.exerciseId, suggestion }];
      });
    },

    async applySuggestion(templateId, suggestion, options = {}) {
      const template = await deps.templates.getTemplate(templateId);
      if (template === undefined || template.deletedAt !== null) return undefined;
      const index = rowIndexOf(template.templateExercises, suggestion.templateExerciseKey);
      const previousRow = template.templateExercises[index];
      if (previousRow === undefined) return undefined;
      const target = targetOnly(suggestion.to);
      const saved = await deps.templates.editExerciseRows(templateId, (rows) =>
        rows.map((row, i) => {
          if (i !== index) return row;
          const next = rowWithTarget({ ...row, exerciseId: suggestion.to.exerciseId }, target);
          delete next.dismissedSuggestionKey;
          return next;
        }),
      );
      const key = saved.templateExercises[index]?.key ?? suggestion.templateExerciseKey;
      const applied: AppliedSuggestion = { templateId, templateExerciseKey: key, previousRow };

      const sameExercise = suggestion.to.exerciseId === suggestion.from.exerciseId;
      if (options.updateWorkout !== false && sameExercise) {
        const live = await liveTemplateWorkout(templateId);
        const exerciseIndex =
          live?.loggedExercises.findIndex((exercise) => exercise.templateExerciseKey === key) ?? -1;
        if (live !== undefined && exerciseIndex >= 0) {
          applied.workout = {
            id: live.id,
            exerciseIndex,
            previousTarget: live.loggedExercises[exerciseIndex]!.target,
          };
          await deps.workouts.editLoggedExercises(live.id, (exercises) =>
            setExerciseSnapshot(exercises, exerciseIndex, target),
          );
        }
      }
      return applied;
    },

    async undoApply(applied) {
      await deps.templates.editExerciseRows(applied.templateId, (rows) =>
        rows.map((row) =>
          row.key === applied.templateExerciseKey ? { ...applied.previousRow, key: row.key } : row,
        ),
      );
      const workout = applied.workout;
      if (workout === undefined) return;
      await deps.workouts.editLoggedExercises(workout.id, (exercises) => {
        const exercise = exercises[workout.exerciseIndex];
        if (exercise === undefined) return exercises;
        const next = { ...exercise };
        if (workout.previousTarget === undefined) delete next.target;
        else next.target = workout.previousTarget;
        return exercises.map((current, i) => (i === workout.exerciseIndex ? next : current));
      });
    },

    async dismissSuggestion(templateId, suggestion) {
      const template = await deps.templates.getTemplate(templateId);
      if (template === undefined) return;
      const index = rowIndexOf(template.templateExercises, suggestion.templateExerciseKey);
      if (index < 0) return;
      await deps.templates.editExerciseRows(templateId, (rows) =>
        rows.map((row, i) =>
          i === index ? { ...row, dismissedSuggestionKey: suggestion.key } : row,
        ),
      );
    },

    setTargetFromWorkout: (workoutId) => deps.workouts.saveWorkoutAsTemplate(workoutId),
  };
}
