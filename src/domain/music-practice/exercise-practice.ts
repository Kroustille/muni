import type { PracticeLog } from "@/domain/practice-log";

/**
 * « Pratiqué aujourd'hui » on an exercise (one tap, nothing to fill in). An exercise was practised
 * on a day when a live practice log of that day lists it; a day counts once however many logs do.
 *
 * A tap joins the day's session for the exercise's instrument (one structured log per day and
 * instrument, not tied to a repertoire piece) rather than adding a log per exercise, so the récap
 * shows one « Séance de pratique » line per day and the « séances » réalisation counts sessions,
 * not taps.
 */

const isLive = (log: PracticeLog): boolean => log.deletedAt === null;

/** Live logs of `date` that list the exercise. */
export function logsWithExerciseOn(
  logs: readonly PracticeLog[],
  exerciseId: string,
  date: string,
): PracticeLog[] {
  return logs.filter(
    (log) => isLive(log) && log.practicedAt === date && log.exerciseIds.includes(exerciseId),
  );
}

export function isExercisePractisedOn(
  logs: readonly PracticeLog[],
  exerciseId: string,
  date: string,
): boolean {
  return logsWithExerciseOn(logs, exerciseId, date).length > 0;
}

/**
 * The session a tap on `date` joins: a live structured log of that day for the same instrument
 * (none matches none), without a repertoire piece. When two devices each created one offline, the
 * lowest id wins so every device picks the same.
 */
export function findDaySessionLog(
  logs: readonly PracticeLog[],
  date: string,
  instrumentId: string | null,
): PracticeLog | undefined {
  return logs
    .filter(
      (log) =>
        isLive(log) &&
        log.practicedAt === date &&
        log.practiceKind === "structured" &&
        log.learningPieceId === null &&
        log.instrumentId === instrumentId,
    )
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0];
}

/** A structured log with nothing left to say: deleted rather than kept as an empty session. */
export function isEmptySessionLog(log: PracticeLog): boolean {
  return (
    log.practiceKind === "structured" &&
    log.exerciseIds.length === 0 &&
    log.learningPieceId === null &&
    log.durationMinutes === null &&
    (log.notes === null || log.notes.trim() === "")
  );
}

/** Distinct days the exercise was practised, newest first. */
export function exercisePracticeDays(logs: readonly PracticeLog[], exerciseId: string): string[] {
  const days = new Set<string>();
  for (const log of logs) {
    if (isLive(log) && log.exerciseIds.includes(exerciseId)) days.add(log.practicedAt);
  }
  return [...days].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
}

export type ExercisePracticeSummary = {
  /** Newest first, one entry per day. */
  days: string[];
  lastDay: string | null;
  count: number;
  practisedToday: boolean;
};

export function summarizeExercisePractice(
  logs: readonly PracticeLog[],
  exerciseId: string,
  today: string,
): ExercisePracticeSummary {
  const days = exercisePracticeDays(logs, exerciseId);
  return {
    days,
    lastDay: days[0] ?? null,
    count: days.length,
    practisedToday: days.includes(today),
  };
}
