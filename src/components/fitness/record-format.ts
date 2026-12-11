import type {
  ExerciseKind,
  ExerciseRecord,
  ProgressionMetric,
  RecordKind,
} from "@/domain/fitness/progression";
import type { SetRow } from "@/domain/fitness/workout-log";
import { t, type MessageKey } from "@/i18n";
import { fillMessage, formatDuration, formatKg } from "./fitness-format";

const RECORD_LABEL: Record<RecordKind, MessageKey> = {
  heaviest: "fitness.records.heaviest",
  e1rm: "fitness.records.e1rm",
  repsAtLoad: "fitness.records.repsAtLoad",
  mostReps: "fitness.records.mostReps",
  longestHold: "fitness.records.longestHold",
  leastAssistance: "fitness.records.leastAssistance",
};

const SUMMARY_LINE: Record<RecordKind, MessageKey> = {
  heaviest: "fitness.summary.record.heaviest",
  e1rm: "fitness.summary.record.e1rm",
  repsAtLoad: "fitness.summary.record.repsAtLoad",
  mostReps: "fitness.summary.record.mostReps",
  longestHold: "fitness.summary.record.longestHold",
  leastAssistance: "fitness.summary.record.leastAssistance",
};

/** A volume in whole kilos, grouped by thousands (« 2 450 kg »). */
const WHOLE = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

/** An estimated max is shown to a tenth of a kilo (« 81,7 kg »). */
const tenth = (value: number) => Math.round(value * 10) / 10;

/** « Charge max », « Max estimé »… */
export function recordLabel(record: Pick<ExerciseRecord, "kind">): string {
  return t(RECORD_LABEL[record.kind]);
}

/** « 70 kg », « 84 kg », « 12 rép. à 60 kg », « 18 rép. », « 1 min », « 15 kg ». */
export function recordValue(record: ExerciseRecord): string {
  switch (record.kind) {
    case "heaviest":
    case "leastAssistance":
      return formatKg(record.value);
    case "e1rm":
      return formatKg(tenth(record.value));
    case "repsAtLoad":
      return fillMessage(t("fitness.records.repsAtLoadValue"), {
        reps: record.value,
        load: formatKg(record.chargeKg ?? 0),
      });
    case "mostReps":
      return fillMessage(t("fitness.records.repsValue"), { reps: record.value });
    case "longestHold":
      return formatDuration(record.value);
  }
}

/** The finish summary line (« Développé couché · 84 kg, ton meilleur max estimé »). */
export function recordSummaryLine(record: ExerciseRecord, exercise: string): string {
  const value =
    record.kind === "heaviest" || record.kind === "leastAssistance"
      ? formatKg(record.value)
      : record.kind === "e1rm"
        ? formatKg(tenth(record.value))
        : record.kind === "longestHold"
          ? formatDuration(record.value)
          : String(record.value);
  return fillMessage(t(SUMMARY_LINE[record.kind]), {
    exercise,
    value,
    reps: record.value,
    load: formatKg(record.chargeKg ?? 0),
  });
}

const METRIC_LABEL: Record<ProgressionMetric, MessageKey> = {
  e1rm: "fitness.progression.metric.e1rm",
  heaviest: "fitness.progression.metric.load",
  volume: "fitness.progression.metric.volume",
  bestReps: "fitness.progression.metric.bestReps",
  totalReps: "fitness.progression.metric.totalReps",
  duration: "fitness.progression.metric.duration",
  assistance: "fitness.progression.metric.assistance",
};

/** The tab of a metric (« Max estimé », « Charge »…). */
export function metricLabel(metric: ProgressionMetric): string {
  return t(METRIC_LABEL[metric]);
}

const repsText = (reps: number | string) => fillMessage(t("fitness.records.repsValue"), { reps });

/** A value in the metric's unit (« 84 kg », « 2 450 kg », « 27 rép. », « 45 s »). */
export function formatMetricValue(metric: ProgressionMetric, value: number): string {
  switch (metric) {
    case "e1rm":
      return formatKg(Math.round(value));
    case "volume":
      return fillMessage(t("fitness.unit.kg"), { value: WHOLE.format(value) });
    case "heaviest":
    case "assistance":
      return formatKg(value);
    case "bestReps":
    case "totalReps":
      return repsText(value);
    case "duration":
      return formatDuration(value);
  }
}

const weightOf = (set: SetRow) =>
  set.chargeKg !== undefined && set.chargeKg > 0 ? set.chargeKg : null;

/** « 60 kg × 12, 12 · 62,5 kg × 8 », « 15, 12 rép. » or « 45 s, 1 min » (work sets of a séance). */
export function setsLine(sets: SetRow[], kind: ExerciseKind): string {
  if (kind.measure === "time") {
    return sets
      .flatMap((set) =>
        set.durationSeconds === undefined ? [] : [formatDuration(set.durationSeconds)],
      )
      .join(", ");
  }
  const groups: { weight: number | null; reps: number[] }[] = [];
  for (const set of sets) {
    if (set.reps === undefined) continue;
    const weight = kind.loadType === "assisted" ? (set.chargeKg ?? null) : weightOf(set);
    const last = groups.at(-1);
    if (last !== undefined && last.weight === weight) last.reps.push(set.reps);
    else groups.push({ weight, reps: [set.reps] });
  }
  return groups
    .map(({ weight, reps }) =>
      weight === null
        ? repsText(reps.join(", "))
        : fillMessage(t("fitness.workout.previousValue"), {
            load: formatKg(weight),
            reps: reps.join(", "),
          }),
    )
    .join(" · ");
}

/** An Exercices row: the best work set (« 60 kg × 12 »), or « 3 × 15 » when every set is equal. */
export function bestSetLine(sets: SetRow[], kind: ExerciseKind): string {
  if (sets.length === 0) return "";
  if (kind.measure === "time") {
    const durations = sets.flatMap((set) => set.durationSeconds ?? []);
    if (durations.length === 0) return "";
    const longest = Math.max(...durations);
    return durations.every((duration) => duration === longest) && durations.length > 1
      ? fillMessage(t("fitness.target.summary.time"), {
          sets: durations.length,
          duration: formatDuration(longest),
        })
      : formatDuration(longest);
  }
  const loaded = sets.filter((set) => weightOf(set) !== null && set.reps !== undefined);
  if (loaded.length > 0) {
    const best = loaded.reduce((a, b) =>
      weightOf(b)! > weightOf(a)! || (weightOf(b) === weightOf(a) && b.reps! > a.reps!) ? b : a,
    );
    return fillMessage(t("fitness.workout.previousValue"), {
      load: formatKg(weightOf(best)!),
      reps: best.reps!,
    });
  }
  const reps = sets.flatMap((set) => set.reps ?? []);
  if (reps.length === 0) return "";
  const most = Math.max(...reps);
  return reps.length > 1 && reps.every((count) => count === most)
    ? fillMessage(t("fitness.target.summary.fixed"), { sets: reps.length, reps: most })
    : repsText(most);
}
