import { compareHlc } from "@/domain/clock";
import { deterministicUuid } from "@/domain/deterministic-uuid";
import type { PracticeExercise } from "@/domain/practice-exercise";
import { PRACTICE_LOG_NOTES_MAX, type PracticeLog } from "@/domain/practice-log";

/** Namespace of the day log ids below. Never change: devices derive the same ids from it. */
export const PRACTICE_LOG_NAMESPACE = "3f6c2a9e-5b1d-4e7a-8c2f-012012012012";

/**
 * Id of the log a tap creates for a day and an instrument: the same on every device, so two
 * devices tapping offline on the same day write one row that per-field (and per-exercise) LWW
 * merges, instead of two entries. Rows are keyed by user and id on the server.
 */
export function dayLogId(date: string, instrumentId: string | null): Promise<string> {
  return deterministicUuid(
    PRACTICE_LOG_NAMESPACE,
    `practice_log:${date}:${instrumentId ?? "none"}`,
  );
}

/**
 * « Pratiqué aujourd'hui » on an exercise (one tap, nothing to fill in). An exercise was practised
 * on a day and an instrument when a live practice log of that day and instrument lists it; that
 * pair counts once however many logs do.
 *
 * A tap joins the day's log for its instrument (one entry per day and instrument in the history
 * and the récap) and creates it when there is none: a guitar log and a piano log of the same day
 * stay apart. The « séances » réalisation therefore counts practice days per instrument, not taps.
 */

const isLive = (log: PracticeLog): boolean => log.deletedAt === null;
const compareIds = (a: PracticeLog, b: PracticeLog): number =>
  a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

/**
 * Live logs of `date` that list the exercise, on `instrumentId` when given (null = no instrument),
 * on any instrument when omitted.
 */
export function logsWithExerciseOn(
  logs: readonly PracticeLog[],
  exerciseId: string,
  date: string,
  instrumentId?: string | null,
): PracticeLog[] {
  return logs.filter(
    (log) =>
      isLive(log) &&
      log.practicedAt === date &&
      log.exerciseIds.includes(exerciseId) &&
      (instrumentId === undefined || log.instrumentId === instrumentId),
  );
}

export function isExercisePractisedOn(
  logs: readonly PracticeLog[],
  exerciseId: string,
  date: string,
  instrumentId?: string | null,
): boolean {
  return logsWithExerciseOn(logs, exerciseId, date, instrumentId).length > 0;
}

const isPlainSession = (log: PracticeLog): boolean =>
  log.practiceKind === "structured" && log.learningPieceId === null;

/**
 * The log a tap on `date` joins: a live log of that day for the same instrument (none matches
 * none), preferring the plain session (structured, no repertoire piece) over a piece session or an
 * improvisation. On a tie (two devices each created one offline) the lowest id wins, so every
 * device picks the same.
 */
export function findDaySessionLog(
  logs: readonly PracticeLog[],
  date: string,
  instrumentId: string | null,
): PracticeLog | undefined {
  return logs
    .filter((log) => isLive(log) && log.practicedAt === date && log.instrumentId === instrumentId)
    .sort((a, b) => Number(!isPlainSession(a)) - Number(!isPlainSession(b)) || compareIds(a, b))[0];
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

/*
 * The optional note of a tap (« + note ») lives in the day log's `notes`, one line per exercise:
 * « <exercise title> : <note> ». The log is shared by the day's exercises on that instrument, so
 * the title keeps each line attributable; undo takes the exercise's line out with it.
 */
const NOTE_SEPARATOR = " : ";
/** Keeps a day's shared notes well under the log's 2000 characters. */
export const EXERCISE_NOTE_MAX = 280;

const noteLines = (notes: string | null): string[] =>
  notes === null ? [] : notes.split("\n").filter((line) => line.trim() !== "");

const joinLines = (lines: string[]): string | null => (lines.length > 0 ? lines.join("\n") : null);

/** This exercise's note in a log's notes, or null. */
export function exerciseNoteIn(notes: string | null, exerciseTitle: string): string | null {
  const prefix = `${exerciseTitle}${NOTE_SEPARATOR}`;
  const line = noteLines(notes).find((row) => row.startsWith(prefix));
  return line === undefined ? null : line.slice(prefix.length);
}

/** The notes without this exercise's line (null when nothing is left). */
export function withoutExerciseNote(notes: string | null, exerciseTitle: string): string | null {
  const prefix = `${exerciseTitle}${NOTE_SEPARATOR}`;
  return joinLines(noteLines(notes).filter((row) => !row.startsWith(prefix)));
}

/** The notes with this exercise's line set to `note` (replaced, or removed when blank). */
export function withExerciseNote(
  notes: string | null,
  exerciseTitle: string,
  note: string,
): string | null {
  const kept = noteLines(withoutExerciseNote(notes, exerciseTitle));
  const text = note.replace(/\s+/g, " ").trim().slice(0, EXERCISE_NOTE_MAX);
  return joinLines(text === "" ? kept : [...kept, `${exerciseTitle}${NOTE_SEPARATOR}${text}`]);
}

/**
 * The notes once an exercise changes its title: its line takes the new one, so its note stays its
 * own (028). `others`: the titles of the day's other exercises. A log where either title is also
 * another line's stays as it is, or giving the old title back would take that line along.
 */
export function withRenamedNote(
  notes: string | null,
  { from, to, others }: { from: string; to: string; others: readonly string[] },
): string | null {
  if (others.includes(from) || others.includes(to)) return notes;
  if (exerciseNoteIn(notes, to) !== null) return notes;
  const prefix = `${from}${NOTE_SEPARATOR}`;
  const isMine = (line: string) =>
    line.startsWith(prefix) &&
    !others.some(
      (title) => title.length > from.length && line.startsWith(`${title}${NOTE_SEPARATOR}`),
    );
  const lines = notes?.split("\n") ?? [];
  if (!lines.some(isMine)) return notes;
  const renamed = lines
    .map((line) => (isMine(line) ? `${to}${NOTE_SEPARATOR}${line.slice(prefix.length)}` : line))
    .join("\n");
  return renamed.length > PRACTICE_LOG_NOTES_MAX ? notes : renamed;
}

/** The logs whose notes change with an exercise's title. Nothing else of a day changes. */
export function logsWithRenamedNote(
  { before, after }: { before: PracticeExercise; after: PracticeExercise },
  device: { logs: readonly PracticeLog[]; exercises: readonly PracticeExercise[] },
  stamp: string,
): PracticeLog[] {
  if (before.title === after.title) return [];
  const titles = new Map(device.exercises.map((exercise) => [exercise.id, exercise.title]));
  return device.logs
    .filter((log) => log.exerciseIds.includes(after.id))
    .flatMap((log) => {
      const others = log.exerciseIds
        .filter((id) => id !== after.id)
        .flatMap((id) => titles.get(id) ?? []);
      const notes = withRenamedNote(log.notes, { from: before.title, to: after.title, others });
      if (notes === log.notes) return [];
      return [{ ...log, notes, fieldsUpdatedAt: { ...log.fieldsUpdatedAt, notes: stamp } }];
    });
}

function compareStamps(x: string, y: string): number {
  try {
    return compareHlc(x, y);
  } catch {
    return x < y ? -1 : x > y ? 1 : 0;
  }
}

/** Newest first: by day, then by the log's creation stamp. */
function newestFirst(a: PracticeLog, b: PracticeLog): number {
  if (a.practicedAt !== b.practicedAt) return a.practicedAt < b.practicedAt ? 1 : -1;
  const [x, y] = [a.fieldsUpdatedAt.practicedAt, b.fieldsUpdatedAt.practicedAt];
  if (x !== undefined && y !== undefined && x !== y) return compareStamps(y, x);
  return compareIds(a, b);
}

/**
 * The instrument offered first in the chooser: the one this exercise was last practised on,
 * otherwise the last instrument practised at all.
 */
export function lastUsedInstrumentId(
  logs: readonly PracticeLog[],
  exerciseId: string,
): string | null {
  const withInstrument = logs.filter((log) => isLive(log) && log.instrumentId !== null);
  const sorted = [...withInstrument].sort(newestFirst);
  const forExercise = sorted.find((log) => log.exerciseIds.includes(exerciseId));
  return (forExercise ?? sorted[0])?.instrumentId ?? null;
}

/** Instruments in chooser order: `preferred` first when it is one of them. */
export function orderedInstrumentChoices(
  instrumentIds: readonly string[],
  preferred: string | null,
): string[] {
  if (preferred === null || !instrumentIds.includes(preferred)) return [...instrumentIds];
  return [preferred, ...instrumentIds.filter((id) => id !== preferred)];
}

export type TapInstrument =
  | { kind: "direct"; instrumentId: string | null }
  /** Several instruments and none on the exercise: a quick choice at the tap. */
  | { kind: "choose"; options: string[] };

/**
 * Which instrument a tap records: the exercise's own, unless it was removed; otherwise the only instrument there is (or
 * none); otherwise a quick choice, last used first.
 */
export function resolveTapInstrument(input: {
  exerciseInstrumentId: string | null;
  /** Live instruments, in display order. */
  instrumentIds: readonly string[];
  lastUsedInstrumentId: string | null;
}): TapInstrument {
  if (
    input.exerciseInstrumentId !== null &&
    input.instrumentIds.includes(input.exerciseInstrumentId)
  ) {
    return { kind: "direct", instrumentId: input.exerciseInstrumentId };
  }
  if (input.instrumentIds.length <= 1) {
    return { kind: "direct", instrumentId: input.instrumentIds[0] ?? null };
  }
  return {
    kind: "choose",
    options: orderedInstrumentChoices(input.instrumentIds, input.lastUsedInstrumentId),
  };
}

/** Newest live practice day of every exercise that has one (library rows). */
export function lastPracticeDayByExercise(logs: readonly PracticeLog[]): Map<string, string> {
  const last = new Map<string, string>();
  for (const log of logs) {
    if (!isLive(log)) continue;
    for (const exerciseId of log.exerciseIds) {
      const previous = last.get(exerciseId);
      if (previous === undefined || log.practicedAt > previous) {
        last.set(exerciseId, log.practicedAt);
      }
    }
  }
  return last;
}

export type ExercisePracticeEntry = {
  date: string;
  instrumentId: string | null;
  /** The tap's note for this exercise that day, if any. */
  note: string | null;
};

export type ExercisePracticeSummary = {
  /** One per day and instrument, newest first. */
  entries: ExercisePracticeEntry[];
  /** Distinct days, newest first. */
  days: string[];
  count: number;
  lastDay: string | null;
  /** Last day per instrument, most recent first. */
  lastByInstrument: { instrumentId: string | null; date: string }[];
  /** Practised on more than one instrument (or with and without one): show instrument names. */
  severalInstruments: boolean;
  practisedToday: boolean;
};

export function summarizeExercisePractice(
  logs: readonly PracticeLog[],
  exercise: { id: string; title: string },
  today: string,
): ExercisePracticeSummary {
  const entries: ExercisePracticeEntry[] = [];
  const byKey = new Map<string, ExercisePracticeEntry>();
  for (const log of [...logs].sort(newestFirst)) {
    if (!isLive(log) || !log.exerciseIds.includes(exercise.id)) continue;
    const key = `${log.practicedAt}|${log.instrumentId ?? ""}`;
    const note = exerciseNoteIn(log.notes, exercise.title);
    const existing = byKey.get(key);
    if (existing === undefined) {
      const entry = { date: log.practicedAt, instrumentId: log.instrumentId, note };
      byKey.set(key, entry);
      entries.push(entry);
    } else if (existing.note === null) {
      existing.note = note;
    }
  }
  const days = [...new Set(entries.map((entry) => entry.date))];
  const lastByInstrument: ExercisePracticeSummary["lastByInstrument"] = [];
  for (const entry of entries) {
    if (lastByInstrument.some((row) => row.instrumentId === entry.instrumentId)) continue;
    lastByInstrument.push({ instrumentId: entry.instrumentId, date: entry.date });
  }
  return {
    entries,
    days,
    count: days.length,
    lastDay: days[0] ?? null,
    lastByInstrument,
    severalInstruments: lastByInstrument.length > 1,
    practisedToday: days.includes(today),
  };
}
