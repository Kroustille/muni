import type { LoadType, Measure } from "@/domain/fitness/catalog";
import type { ExerciseTarget } from "@/domain/fitness/exercise-target";
import { targetSummaryParts } from "@/domain/fitness/target-summary";
import type { WorkoutSummary } from "@/domain/fitness/workout-summary";
import { t, tPlural } from "@/i18n";

const fill = (template: string, params: Record<string, string | number>) =>
  Object.entries(params).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    template,
  );

/** 62.5 → « 62,5 »; at most two decimals. */
export function formatNumberFr(value: number): string {
  return String(Math.round(value * 100) / 100).replace(".", ",");
}

/** 62.5 → « 62,5 kg ». */
export function formatKg(value: number): string {
  return fill(t("fitness.unit.kg"), { value: formatNumberFr(value) });
}

/** 45 → « 45 s », 90 → « 1 min 30 », 120 → « 2 min ». */
export function formatDuration(seconds: number): string {
  if (seconds < 60) return fill(t("fitness.unit.seconds"), { value: seconds });
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (rest === 0) return fill(t("fitness.unit.minutes"), { value: minutes });
  return fill(t("fitness.unit.minutesSeconds"), {
    minutes,
    seconds: String(rest).padStart(2, "0"),
  });
}

/** « 3 × 8–12 · 60 kg », « lest 5 kg », « repos 2 min » (with `withRest`); "" without target. */
export function formatTargetSummary(
  target: ExerciseTarget,
  kind: { loadType: LoadType; measure: Measure },
  options: { withRest?: boolean } = {},
): string {
  const parts = targetSummaryParts(target, kind);
  const out: string[] = [];
  const volume = parts.volume;
  if (volume !== null) {
    switch (volume.kind) {
      case "fixed":
        out.push(fill(t("fitness.target.summary.fixed"), volume));
        break;
      case "range":
        out.push(fill(t("fitness.target.summary.range"), volume));
        break;
      case "time":
        out.push(
          fill(t("fitness.target.summary.time"), {
            sets: volume.sets,
            duration: formatDuration(volume.durationSeconds),
          }),
        );
        break;
      case "repsOnly":
        out.push(fill(t("fitness.target.summary.repsOnly"), volume));
        break;
      case "rangeOnly":
        out.push(fill(t("fitness.target.summary.rangeOnly"), volume));
        break;
      case "timeOnly":
        out.push(formatDuration(volume.durationSeconds));
        break;
      default:
        out.push(tPlural("fitness.target.summary.sets", volume.sets));
    }
  }
  if (parts.load !== null) {
    const load = formatKg(parts.load.kg);
    if (parts.load.role === "weight") out.push(load);
    else if (parts.load.role === "added") {
      out.push(fill(t("fitness.target.summary.added"), { load }));
    } else out.push(fill(t("fitness.target.summary.assistance"), { load }));
  }
  if (options.withRest === true && parts.restSeconds !== null && out.length > 0) {
    out.push(
      fill(t("fitness.target.summary.rest"), { duration: formatDuration(parts.restSeconds) }),
    );
  }
  return out.join(" · ");
}

/** « 5 exercices · 16 séries · 45 min ». */
export function formatWorkoutSummary(summary: WorkoutSummary): string {
  const parts = [
    tPlural("fitness.history.summary.exercises", summary.exerciseCount),
    tPlural("fitness.history.summary.sets", summary.workSetCount),
  ];
  if (summary.durationMinutes !== null) {
    parts.push(fill(t("fitness.history.summary.minutes"), { count: summary.durationMinutes }));
  }
  return parts.join(" · ");
}

/** An instant as « 18 h 05 », on this device's clock. */
export function formatClockTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours} h ${minutes}`;
}

const weekdayDayMonth = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** A planned day: « Aujourd'hui », « Demain », else « Samedi 12 déc. ». */
export function formatUpcomingDayFr(dateKey: string, todayKey: string): string {
  if (dateKey === todayKey) return t("fitness.planned.today");
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return dateKey;
  const today = new Date(`${todayKey}T00:00:00.000Z`);
  if (date.getTime() - today.getTime() === 86_400_000) return t("fitness.planned.tomorrow");
  const text = weekdayDayMonth.format(date);
  return text.charAt(0).toLocaleUpperCase("fr") + text.slice(1);
}

export { fill as fillMessage };
