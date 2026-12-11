import { loadTypeOf, measureOf, type ExerciseCatalogEntry } from "@/domain/fitness/catalog";
import { hasTarget, targetOfRow } from "@/domain/fitness/exercise-target";
import type { FitnessSessionTemplate, TemplateExercise } from "@/domain/fitness/session-template";
import { targetFromWorkSets } from "@/domain/fitness/target-from-sets";
import { workSets, type FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import { formatDaysAgoFr } from "@/i18n/format";
import { t, tPlural } from "@/i18n";
import { fillMessage, formatTargetSummary } from "./fitness-format";

/** The name to show for an exercise: the catalog's, or the id of one no longer in it. */
export function exerciseName(
  catalog: Map<string, ExerciseCatalogEntry>,
  exerciseId: string,
  fallback?: string,
): string {
  return catalog.get(exerciseId)?.nameFr ?? fallback ?? exerciseId;
}

const lowerFirst = (text: string) => text.charAt(0).toLocaleLowerCase("fr") + text.slice(1);

/** A row's target, written for its exercise (« 3 × 8–12 · 60 kg »); "" without target. */
export function rowTargetSummary(
  row: TemplateExercise,
  catalog: Map<string, ExerciseCatalogEntry>,
  options: { withRest?: boolean; withLoad?: boolean } = {},
): string {
  const entry = catalog.get(row.exerciseId);
  const target = targetOfRow(row);
  return formatTargetSummary(
    target,
    {
      loadType: options.withLoad === false ? "none" : loadTypeOf(entry),
      measure: measureOf(entry),
    },
    { withRest: options.withRest },
  );
}

/**
 * The séance list's meta line: the first two targets with their exercise
 * (« 3 × 15 pompes · 3 × 8–12 développé couché »), else the exercise count.
 */
export function sessionTargetsLine(
  template: FitnessSessionTemplate,
  catalog: Map<string, ExerciseCatalogEntry>,
): string {
  const parts = template.templateExercises
    .filter((row) => hasTarget(targetOfRow(row)))
    .slice(0, 2)
    .map((row) =>
      fillMessage(t("fitness.target.summary.withExercise"), {
        summary: rowTargetSummary(row, catalog, { withLoad: false }),
        exercise: lowerFirst(exerciseName(catalog, row.exerciseId)),
      }),
    );
  if (parts.length > 0) return parts.join(" · ");
  return tPlural("fitness.sessions.exerciseCount", template.templateExercises.length);
}

/** The last day this séance was done (« il y a 3 jours »), or « jamais faite ». */
export function sessionLastDone(
  templateId: string,
  logs: FitnessWorkoutLog[],
  todayKey: string,
): string {
  const dates = logs
    .filter(
      (log) =>
        log.sessionTemplateId === templateId &&
        log.status === "completed" &&
        log.deletedAt === null,
    )
    .map((log) => log.calendarDate)
    .sort();
  const last = dates.at(-1);
  return last === undefined ? t("fitness.sessions.neverDone") : formatDaysAgoFr(last, todayKey);
}

export function sortedTemplates(templates: FitnessSessionTemplate[]): FitnessSessionTemplate[] {
  return templates
    .filter((template) => template.deletedAt === null)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title, "fr"));
}

/** « Garder … comme objectif ? » after a free workout: what its first two exercises became. */
export function freeTargetsLine(
  workout: FitnessWorkoutLog,
  catalog: Map<string, ExerciseCatalogEntry>,
): string {
  return workout.loggedExercises
    .map((exercise) => {
      const entry = catalog.get(exercise.exerciseId);
      const kind = { loadType: loadTypeOf(entry), measure: measureOf(entry) };
      const target = targetFromWorkSets(workSets(exercise), kind.loadType, kind.measure);
      if (!hasTarget(target)) return "";
      return fillMessage(t("fitness.target.summary.withExercise"), {
        summary: formatTargetSummary(target, kind),
        exercise: lowerFirst(exerciseName(catalog, exercise.exerciseId, exercise.nameFrSnapshot)),
      });
    })
    .filter((part) => part !== "")
    .slice(0, 2)
    .join(" · ");
}
