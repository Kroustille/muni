import { describe, expect, it } from "vitest";

import {
  exerciseNoteIn,
  findDaySessionLog,
  isEmptySessionLog,
  isExercisePractisedOn,
  lastPracticeDayByExercise,
  lastUsedInstrumentId,
  logsWithExerciseOn,
  orderedInstrumentChoices,
  resolveTapInstrument,
  summarizeExercisePractice,
  withExerciseNote,
  withRenamedNote,
  withoutExerciseNote,
} from "@/domain/music-practice/exercise-practice";
import { buildPracticeLog } from "./fixtures";

const EXERCISE = "44444444-4444-4444-8444-444444444444";
const OTHER_EXERCISE = "44444444-4444-4444-8444-000000000002";
const GUITAR = "33333333-3333-4333-8333-333333333333";
const PIANO = "33333333-3333-4333-8333-000000000002";
const BASS = "33333333-3333-4333-8333-000000000003";
const PIECE = "88888888-8888-4888-8888-888888888888";
const TITLE = "Impro sur la gamme de la mineur";

const log = (id: string, overrides: Parameters<typeof buildPracticeLog>[0] = {}) =>
  buildPracticeLog({ id: `77777777-7777-4777-8777-${id.padStart(12, "0")}`, ...overrides });

describe("exercise practice days (one tap = practised that day)", () => {
  it("finds the live logs of a day that list the exercise, on one instrument or any", () => {
    const logs = [
      log("1", { practicedAt: "2026-06-15", exerciseIds: [EXERCISE], instrumentId: GUITAR }),
      log("2", { practicedAt: "2026-06-15", exerciseIds: [OTHER_EXERCISE] }),
      log("3", { practicedAt: "2026-06-14", exerciseIds: [EXERCISE] }),
      log("4", {
        practicedAt: "2026-06-15",
        exerciseIds: [EXERCISE],
        deletedAt: "2026-06-15T10:00:00.000Z",
      }),
      log("5", { practicedAt: "2026-06-15", exerciseIds: [EXERCISE], instrumentId: PIANO }),
    ];
    expect(logsWithExerciseOn(logs, EXERCISE, "2026-06-15").map((row) => row.id)).toEqual([
      logs[0]!.id,
      logs[4]!.id,
    ]);
    expect(isExercisePractisedOn(logs, EXERCISE, "2026-06-15", GUITAR)).toBe(true);
    expect(isExercisePractisedOn(logs, EXERCISE, "2026-06-15", BASS)).toBe(false);
    expect(isExercisePractisedOn(logs, EXERCISE, "2026-06-15", null)).toBe(false);
    expect(isExercisePractisedOn(logs, OTHER_EXERCISE, "2026-06-14")).toBe(false);
  });

  it("summarizes one entry per day and instrument, the days, and whether it was today", () => {
    const logs = [
      log("1", { practicedAt: "2026-06-10", exerciseIds: [EXERCISE] }),
      log("2", { practicedAt: "2026-06-12", exerciseIds: [EXERCISE] }),
      log("3", { practicedAt: "2026-06-12", exerciseIds: [EXERCISE, OTHER_EXERCISE] }),
      log("4", {
        practicedAt: "2026-06-11",
        exerciseIds: [EXERCISE],
        deletedAt: "2026-06-11T10:00:00.000Z",
      }),
    ];
    const summary = summarizeExercisePractice(logs, { id: EXERCISE, title: TITLE }, "2026-06-15");
    expect(summary.entries).toEqual([
      { date: "2026-06-12", instrumentId: null, note: null },
      { date: "2026-06-10", instrumentId: null, note: null },
    ]);
    expect(summary.days).toEqual(["2026-06-12", "2026-06-10"]);
    expect(summary.count).toBe(2);
    expect(summary.lastDay).toBe("2026-06-12");
    expect(summary.practisedToday).toBe(false);
    expect(summary.severalInstruments).toBe(false);
    expect(
      summarizeExercisePractice(logs, { id: EXERCISE, title: TITLE }, "2026-06-12").practisedToday,
    ).toBe(true);
    expect(summarizeExercisePractice([], { id: EXERCISE, title: TITLE }, "2026-06-15")).toEqual({
      entries: [],
      days: [],
      count: 0,
      lastDay: null,
      lastByInstrument: [],
      severalInstruments: false,
      practisedToday: false,
    });
  });

  it("keeps the last day per instrument and each entry's note when two instruments share a day", () => {
    const logs = [
      log("1", {
        practicedAt: "2026-06-14",
        exerciseIds: [EXERCISE],
        instrumentId: GUITAR,
        notes: `${TITLE} : essayé en dorien`,
      }),
      log("2", { practicedAt: "2026-06-14", exerciseIds: [EXERCISE], instrumentId: PIANO }),
      log("3", { practicedAt: "2026-06-01", exerciseIds: [EXERCISE], instrumentId: PIANO }),
      log("4", { practicedAt: "2026-06-15", exerciseIds: [EXERCISE], instrumentId: GUITAR }),
    ];
    const summary = summarizeExercisePractice(logs, { id: EXERCISE, title: TITLE }, "2026-06-15");
    expect(summary.count).toBe(3);
    expect(summary.severalInstruments).toBe(true);
    expect(summary.lastByInstrument).toEqual([
      { instrumentId: GUITAR, date: "2026-06-15" },
      { instrumentId: PIANO, date: "2026-06-14" },
    ]);
    expect(summary.entries.filter((entry) => entry.date === "2026-06-14")).toEqual(
      expect.arrayContaining([
        { date: "2026-06-14", instrumentId: GUITAR, note: "essayé en dorien" },
        { date: "2026-06-14", instrumentId: PIANO, note: null },
      ]),
    );
  });
});

describe("last practice day per exercise (library rows)", () => {
  it("keeps the newest live day of each exercise", () => {
    const logs = [
      log("1", { practicedAt: "2026-06-10", exerciseIds: [EXERCISE, OTHER_EXERCISE] }),
      log("2", { practicedAt: "2026-06-12", exerciseIds: [EXERCISE] }),
      log("3", {
        practicedAt: "2026-06-14",
        exerciseIds: [OTHER_EXERCISE],
        deletedAt: "2026-06-14T10:00:00.000Z",
      }),
    ];
    const last = lastPracticeDayByExercise(logs);
    expect(last.get(EXERCISE)).toBe("2026-06-12");
    expect(last.get(OTHER_EXERCISE)).toBe("2026-06-10");
    expect(last.size).toBe(2);
  });
});

describe("the day's log a tap joins (per day and instrument)", () => {
  it("is a live log of that day for the same instrument, never another instrument's", () => {
    const logs = [
      log("1", { practicedAt: "2026-06-15", instrumentId: PIANO, exerciseIds: [OTHER_EXERCISE] }),
      log("4", {
        practicedAt: "2026-06-15",
        instrumentId: GUITAR,
        deletedAt: "2026-06-15T09:00:00.000Z",
      }),
      log("5", { practicedAt: "2026-06-14", instrumentId: GUITAR }),
    ];
    expect(findDaySessionLog(logs, "2026-06-15", GUITAR)).toBeUndefined();
    expect(findDaySessionLog(logs, "2026-06-15", PIANO)?.id).toBe(logs[0]!.id);
  });

  it("prefers the plain session, then joins a piece session or an improvisation of that day", () => {
    const piece = log("2", {
      practicedAt: "2026-06-15",
      instrumentId: GUITAR,
      learningPieceId: PIECE,
    });
    const impro = log("3", {
      practicedAt: "2026-06-15",
      instrumentId: GUITAR,
      practiceKind: "improvisation",
    });
    const plain = log("6", { practicedAt: "2026-06-15", instrumentId: GUITAR });
    expect(findDaySessionLog([piece, impro, plain], "2026-06-15", GUITAR)?.id).toBe(plain.id);
    expect(findDaySessionLog([impro, piece], "2026-06-15", GUITAR)?.id).toBe(piece.id);
  });

  it("matches an exercise without instrument with a log without instrument", () => {
    const logs = [
      log("1", { practicedAt: "2026-06-15", instrumentId: GUITAR }),
      log("2", { practicedAt: "2026-06-15", instrumentId: null }),
    ];
    expect(findDaySessionLog(logs, "2026-06-15", null)?.id).toBe(logs[1]!.id);
  });

  it("picks the same one on every device when two sessions of the day exist", () => {
    const a = log("9", { practicedAt: "2026-06-15" });
    const b = log("3", { practicedAt: "2026-06-15" });
    expect(findDaySessionLog([a, b], "2026-06-15", null)?.id).toBe(b.id);
    expect(findDaySessionLog([b, a], "2026-06-15", null)?.id).toBe(b.id);
  });
});

describe("a session left empty", () => {
  it("is a structured log with no exercise, piece, duration or notes", () => {
    expect(isEmptySessionLog(log("1"))).toBe(true);
    expect(isEmptySessionLog(log("1", { notes: "  " }))).toBe(true);
    expect(isEmptySessionLog(log("1", { exerciseIds: [EXERCISE] }))).toBe(false);
    expect(isEmptySessionLog(log("1", { learningPieceId: PIECE }))).toBe(false);
    expect(isEmptySessionLog(log("1", { durationMinutes: 20 }))).toBe(false);
    expect(isEmptySessionLog(log("1", { notes: "Tempo 80" }))).toBe(false);
    expect(isEmptySessionLog(log("1", { practiceKind: "improvisation" }))).toBe(false);
  });
});

describe("the tap's optional note, one line per exercise in the log notes", () => {
  it("adds, replaces and removes this exercise's line, leaving the others", () => {
    const withMine = withExerciseNote(null, TITLE, "  essayé   en dorien ");
    expect(withMine).toBe(`${TITLE} : essayé en dorien`);
    expect(exerciseNoteIn(withMine, TITLE)).toBe("essayé en dorien");

    const shared = withExerciseNote(withMine, "Arpèges", "tempo 90");
    expect(shared).toBe(`${TITLE} : essayé en dorien\nArpèges : tempo 90`);
    expect(exerciseNoteIn(shared, "Arpèges")).toBe("tempo 90");

    const replaced = withExerciseNote(shared, TITLE, "en lydien");
    expect(replaced).toBe(`Arpèges : tempo 90\n${TITLE} : en lydien`);

    expect(withoutExerciseNote(replaced, TITLE)).toBe("Arpèges : tempo 90");
    expect(withoutExerciseNote(`${TITLE} : x`, TITLE)).toBeNull();
    expect(withExerciseNote(`${TITLE} : x`, TITLE, "   ")).toBeNull();
    expect(exerciseNoteIn("Séance libre au parc", TITLE)).toBeNull();
    expect(withoutExerciseNote("Séance libre au parc", TITLE)).toBe("Séance libre au parc");
  });
});

describe("the note of a day, once its exercise has another title (028)", () => {
  const rename = (notes: string | null, others: string[] = [], from = TITLE, to = "Impro") =>
    withRenamedNote(notes, { from, to, others });

  it("takes the new title, and gives the exact notes back when undone", () => {
    const notes = `Au parc\n\n${TITLE} : essayé en dorien\nArpèges : tempo 90`;
    const renamed = rename(notes, ["Arpèges"]);
    expect(renamed).toBe("Au parc\n\nImpro : essayé en dorien\nArpèges : tempo 90");
    expect(rename(renamed, ["Arpèges"], "Impro", TITLE)).toBe(notes);
    expect(rename(null)).toBeNull();
    expect(rename("Au parc")).toBe("Au parc");
  });

  it("leaves a day alone when another of its exercises has one of the two titles", () => {
    const shared = `${TITLE} : en dorien\nImpro : en lydien`;
    expect(rename(shared, ["Impro"])).toBe(shared);
    expect(rename(shared, ["Impro"], "Impro", TITLE)).toBe(shared);
    expect(rename(shared, [TITLE])).toBe(shared);
    expect(rename(shared)).toBe(shared);
  });

  it("never takes the line of an exercise whose title starts the same", () => {
    const notes = "Gammes : mineures : tempo 80\nGammes : majeures";
    expect(rename(notes, ["Gammes : mineures"], "Gammes")).toBe(
      "Gammes : mineures : tempo 80\nImpro : majeures",
    );
  });

  it("never makes the notes of a day too long to be stored", () => {
    const notes = `Impro : ${"a".repeat(1_900)}`;
    expect(rename(notes, [], "Impro", "b".repeat(200))).toBe(notes);
  });
});

describe("which instrument a tap records", () => {
  const instruments = [GUITAR, PIANO, BASS];

  it("uses the exercise's instrument", () => {
    expect(
      resolveTapInstrument({
        exerciseInstrumentId: PIANO,
        instrumentIds: instruments,
        lastUsedInstrumentId: GUITAR,
      }),
    ).toEqual({ kind: "direct", instrumentId: PIANO });
  });

  it("forgets an instrument that was removed", () => {
    expect(
      resolveTapInstrument({
        exerciseInstrumentId: "gone",
        instrumentIds: [GUITAR],
        lastUsedInstrumentId: null,
      }),
    ).toEqual({ kind: "direct", instrumentId: GUITAR });
  });

  it("uses the only instrument silently, or none when there is none", () => {
    expect(
      resolveTapInstrument({
        exerciseInstrumentId: null,
        instrumentIds: [GUITAR],
        lastUsedInstrumentId: null,
      }),
    ).toEqual({ kind: "direct", instrumentId: GUITAR });
    expect(
      resolveTapInstrument({
        exerciseInstrumentId: null,
        instrumentIds: [],
        lastUsedInstrumentId: null,
      }),
    ).toEqual({ kind: "direct", instrumentId: null });
  });

  it("asks with chips, last used first, when the exercise has none and there are several", () => {
    expect(
      resolveTapInstrument({
        exerciseInstrumentId: null,
        instrumentIds: instruments,
        lastUsedInstrumentId: BASS,
      }),
    ).toEqual({ kind: "choose", options: [BASS, GUITAR, PIANO] });
    expect(orderedInstrumentChoices(instruments, null)).toEqual(instruments);
    expect(orderedInstrumentChoices(instruments, "gone")).toEqual(instruments);
  });

  it("remembers the instrument this exercise was last practised on, else the last one used", () => {
    const logs = [
      log("1", {
        practicedAt: "2026-06-10",
        instrumentId: PIANO,
        exerciseIds: [EXERCISE],
      }),
      log("2", {
        practicedAt: "2026-06-12",
        instrumentId: GUITAR,
        exerciseIds: [OTHER_EXERCISE],
        fieldsUpdatedAt: { practicedAt: `${Date.UTC(2026, 5, 12, 9)}-0-dev` },
      }),
      log("3", {
        practicedAt: "2026-06-12",
        instrumentId: BASS,
        exerciseIds: [OTHER_EXERCISE],
        fieldsUpdatedAt: { practicedAt: `${Date.UTC(2026, 5, 12, 18)}-0-dev` },
      }),
      log("4", {
        practicedAt: "2026-06-14",
        instrumentId: null,
        exerciseIds: [EXERCISE],
      }),
    ];
    expect(lastUsedInstrumentId(logs, EXERCISE)).toBe(PIANO);
    expect(lastUsedInstrumentId(logs, "44444444-4444-4444-8444-000000000009")).toBe(BASS);
    expect(lastUsedInstrumentId([], EXERCISE)).toBeNull();
  });
});
