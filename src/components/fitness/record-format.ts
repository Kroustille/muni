import type { ExerciseRecord, RecordKind } from "@/domain/fitness/progression";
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
