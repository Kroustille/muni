import { describe, expect, it } from "vitest";

import {
  exercisePracticeDays,
  findDaySessionLog,
  isEmptySessionLog,
  isExercisePractisedOn,
  logsWithExerciseOn,
  summarizeExercisePractice,
} from "@/domain/music-practice/exercise-practice";
import { buildPracticeLog } from "./fixtures";

const EXERCISE = "44444444-4444-4444-8444-444444444444";
const OTHER_EXERCISE = "44444444-4444-4444-8444-000000000002";
const GUITAR = "33333333-3333-4333-8333-333333333333";
const PIANO = "33333333-3333-4333-8333-000000000002";
const PIECE = "88888888-8888-4888-8888-888888888888";

const log = (id: string, overrides: Parameters<typeof buildPracticeLog>[0] = {}) =>
  buildPracticeLog({ id: `77777777-7777-4777-8777-${id.padStart(12, "0")}`, ...overrides });

describe("exercise practice days (one tap = practised that day)", () => {
  it("finds the live logs of a day that list the exercise", () => {
    const logs = [
      log("1", { practicedAt: "2026-06-15", exerciseIds: [EXERCISE] }),
      log("2", { practicedAt: "2026-06-15", exerciseIds: [OTHER_EXERCISE] }),
      log("3", { practicedAt: "2026-06-14", exerciseIds: [EXERCISE] }),
      log("4", {
        practicedAt: "2026-06-15",
        exerciseIds: [EXERCISE],
        deletedAt: "2026-06-15T10:00:00.000Z",
      }),
    ];
    expect(logsWithExerciseOn(logs, EXERCISE, "2026-06-15").map((row) => row.id)).toEqual([
      logs[0]!.id,
    ]);
    expect(isExercisePractisedOn(logs, EXERCISE, "2026-06-15")).toBe(true);
    expect(isExercisePractisedOn(logs, OTHER_EXERCISE, "2026-06-14")).toBe(false);
  });

  it("counts a day once however many logs list the exercise, newest day first", () => {
    const logs = [
      log("1", { practicedAt: "2026-06-10", exerciseIds: [EXERCISE] }),
      log("2", { practicedAt: "2026-06-15", exerciseIds: [EXERCISE] }),
      log("3", { practicedAt: "2026-06-15", exerciseIds: [EXERCISE, OTHER_EXERCISE] }),
      log("4", {
        practicedAt: "2026-06-12",
        exerciseIds: [EXERCISE],
        deletedAt: "2026-06-12T10:00:00.000Z",
      }),
    ];
    expect(exercisePracticeDays(logs, EXERCISE)).toEqual(["2026-06-15", "2026-06-10"]);
  });

  it("summarizes the days, the last one and whether it was today", () => {
    const logs = [
      log("1", { practicedAt: "2026-06-12", exerciseIds: [EXERCISE] }),
      log("2", { practicedAt: "2026-06-09", exerciseIds: [EXERCISE] }),
    ];
    expect(summarizeExercisePractice(logs, EXERCISE, "2026-06-15")).toEqual({
      days: ["2026-06-12", "2026-06-09"],
      lastDay: "2026-06-12",
      count: 2,
      practisedToday: false,
    });
    expect(summarizeExercisePractice(logs, EXERCISE, "2026-06-12").practisedToday).toBe(true);
    expect(summarizeExercisePractice([], EXERCISE, "2026-06-15")).toEqual({
      days: [],
      lastDay: null,
      count: 0,
      practisedToday: false,
    });
  });
});

describe("the day's session a tap joins", () => {
  it("is the live structured log of that day for the same instrument, without a piece", () => {
    const logs = [
      log("1", { practicedAt: "2026-06-15", instrumentId: PIANO, exerciseIds: [OTHER_EXERCISE] }),
      log("2", { practicedAt: "2026-06-15", instrumentId: GUITAR, learningPieceId: PIECE }),
      log("3", { practicedAt: "2026-06-15", instrumentId: GUITAR, practiceKind: "improvisation" }),
      log("4", {
        practicedAt: "2026-06-15",
        instrumentId: GUITAR,
        deletedAt: "2026-06-15T09:00:00.000Z",
      }),
      log("5", { practicedAt: "2026-06-14", instrumentId: GUITAR }),
    ];
    expect(findDaySessionLog(logs, "2026-06-15", GUITAR)).toBeUndefined();

    const session = log("6", {
      practicedAt: "2026-06-15",
      instrumentId: GUITAR,
      exerciseIds: [OTHER_EXERCISE],
    });
    expect(findDaySessionLog([...logs, session], "2026-06-15", GUITAR)?.id).toBe(session.id);
    expect(findDaySessionLog(logs, "2026-06-15", PIANO)?.id).toBe(logs[0]!.id);
  });

  it("matches an exercise without instrument with a session without instrument", () => {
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
    expect(isEmptySessionLog(log("1", { exerciseIds: [EXERCISE] }))).toBe(false);
    expect(isEmptySessionLog(log("1", { learningPieceId: PIECE }))).toBe(false);
    expect(isEmptySessionLog(log("1", { durationMinutes: 20 }))).toBe(false);
    expect(isEmptySessionLog(log("1", { notes: "Tempo 80" }))).toBe(false);
    expect(isEmptySessionLog(log("1", { practiceKind: "improvisation" }))).toBe(false);
  });
});
