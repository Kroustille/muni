import { describe, expect, it } from "vitest";

import {
  COMPOSITION_STAGES,
  RELEASE_MAX_DAYS_AHEAD,
  compositionState,
  effectiveStage,
  effectiveStatus,
  isReleasePlanned,
  nextStage,
  releaseFinishedAt,
  stageRank,
  validateReleaseDate,
  WORKING_STAGES,
} from "@/domain/music-practice/composition-stage";
import { addDays } from "@/domain/music-practice/composition-day";
import { musicPracticeServerToday } from "@/application/server/music-practice-sync-service";
import { COMPOSITION_TODAY } from "./fixtures";

describe("stages (FR-001)", () => {
  it("are seven, in the owner's order", () => {
    expect(COMPOSITION_STAGES).toEqual([
      "idea",
      "development",
      "sound_design",
      "arrangement",
      "mixing",
      "mastering",
      "released",
    ]);
    expect(WORKING_STAGES).toEqual(COMPOSITION_STAGES.slice(0, 6));
  });

  it("rank idea 0 … released 6, none −1", () => {
    expect(COMPOSITION_STAGES.map(stageRank)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(stageRank(null)).toBe(-1);
  });

  it("« Étape suivante » skips Sound design and stops before Sorti", () => {
    expect(nextStage(null)).toBe("idea");
    expect(nextStage("idea")).toBe("development");
    expect(nextStage("development")).toBe("arrangement");
    expect(nextStage("sound_design")).toBe("arrangement");
    expect(nextStage("arrangement")).toBe("mixing");
    expect(nextStage("mixing")).toBe("mastering");
    expect(nextStage("mastering")).toBeNull();
    expect(nextStage("released")).toBeNull();
  });
});

describe("effective read (data-model § Effective read)", () => {
  const cases: [string, string | null, string, string | null][] = [
    ["idea", null, "in_progress", "idea"],
    ["idea", "arrangement", "in_progress", "arrangement"],
    ["in_progress", null, "in_progress", null],
    ["paused", null, "paused", null],
    ["finished", null, "finished", null],
    ["archived", null, "archived", null],
    ["paused", "mixing", "paused", "mixing"],
    ["finished", "released", "finished", "released"],
  ];
  for (const [status, stage, readStatus, readStage] of cases) {
    it(`${status} + ${stage ?? "no stage"} reads ${readStatus} at ${readStage ?? "none"}`, () => {
      const row = { status: status as never, stage: stage as never };
      expect(effectiveStatus(row.status)).toBe(readStatus);
      expect(effectiveStage(row)).toBe(readStage);
      expect(compositionState(row)).toMatchObject({ status: readStatus, stage: readStage });
    });
  }

  it("started: a session, or a stage that is none or past Idée", () => {
    expect(compositionState({ status: "in_progress", stage: "idea" }).started).toBe(false);
    expect(compositionState({ status: "idea", stage: null }).started).toBe(false);
    expect(compositionState({ status: "in_progress", stage: "idea" }, true).started).toBe(true);
    expect(compositionState({ status: "in_progress", stage: null }).started).toBe(true);
    expect(compositionState({ status: "in_progress", stage: "mixing" }).started).toBe(true);
  });
});

describe("release dates (FR-007, FR-007a)", () => {
  const today = COMPOSITION_TODAY;

  it("a date after today is a scheduled release, which reads « Sorti » from its day", () => {
    const tomorrow = addDays(today, 1);
    expect(isReleasePlanned(tomorrow, today)).toBe(true);
    expect(isReleasePlanned(tomorrow, tomorrow)).toBe(false);
    expect(isReleasePlanned(today, today)).toBe(false);
    expect(isReleasePlanned(null, today)).toBe(false);
  });

  it("finishes on the earlier of the release date and today", () => {
    expect(releaseFinishedAt("2026-12-01", today)).toBe("2026-12-01");
    expect(releaseFinishedAt(addDays(today, 10), today)).toBe(today);
  });

  it("accepts up to a year ahead on the client, a day more on the server", () => {
    expect(RELEASE_MAX_DAYS_AHEAD).toBe(365);
    expect(validateReleaseDate(addDays(today, 365), today)).toBeNull();
    expect(validateReleaseDate(addDays(today, 366), today)).toBe("release date too far");
    expect(validateReleaseDate("2020-01-01", today)).toBeNull();
    // The server's day is Paris today + 1 (contract § 1c).
    const serverToday = musicPracticeServerToday(new Date("2026-12-10T19:00:00.000Z"));
    expect(validateReleaseDate(addDays(today, 366), serverToday)).toBeNull();
    expect(validateReleaseDate(addDays(today, 367), serverToday)).toBe("release date too far");
  });
});
