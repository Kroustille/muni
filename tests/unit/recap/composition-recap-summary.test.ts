import { describe, expect, it } from "vitest";

import { createMusicPracticeRecapQuery } from "@/application/music-practice/practice-recap-query";
import { buildRecapSnapshot } from "@/application/recap/build-recap-snapshot";
import { compositionRecapSummary } from "@/application/recap/composition-recap-summary";
import { musicPracticeRecapContributor } from "@/application/recap/contributors/music-practice-contributor";
import {
  compositionOutcomesText,
  compositionSessionsText,
} from "@/components/recap/recap-composition-section";
import type { MusicComposition } from "@/domain/music-composition";
import type { CompositionSession } from "@/domain/music-practice/composition-session";
import type { CompositionStage } from "@/domain/music-practice/composition-stage";
import { buildMusicComposition } from "../music-practice/fixtures";
import { createRecapTestDeps } from "./recap-fixtures";

/** 022 US6, SC-010 (unit part): the November of the spec. */

const NOVEMBER = { startDate: "2026-11-01", endDate: "2026-11-30", timeZone: "Europe/Paris" };
const TODAY = "2026-12-05";

const NUIT = "aaaaaaaa-0000-4000-8000-000000000001";
const LUMIERE = "aaaaaaaa-0000-4000-8000-000000000002";
const GONE = "aaaaaaaa-0000-4000-8000-000000000003";
const OLD = "aaaaaaaa-0000-4000-8000-000000000004";

let counter = 0;
function session(
  compositionId: string,
  date: string,
  durationMinutes: number | null,
  stage: CompositionStage | null,
  extra: Partial<CompositionSession> = {},
): CompositionSession {
  counter += 1;
  return {
    id: `bbbbbbbb-0000-4000-8000-${String(counter).padStart(12, "0")}`,
    compositionId,
    date,
    startedAt: null,
    endedAt: null,
    durationMinutes,
    objective: null,
    objectiveReached: null,
    stage,
    approach: null,
    note: null,
    deletedAt: null,
    fieldsUpdatedAt: {},
    ...extra,
  };
}

function november() {
  const compositions: MusicComposition[] = [
    buildMusicComposition({
      id: NUIT,
      title: "Nuit claire",
      status: "finished",
      stage: "released",
      finishedAt: "2026-11-20",
      releasedOn: "2026-11-20",
    }),
    buildMusicComposition({
      id: LUMIERE,
      title: "Lumière basse",
      status: "finished",
      stage: "mastering",
      finishedAt: "2026-11-28",
    }),
    buildMusicComposition({
      id: GONE,
      title: "Supprimée",
      deletedAt: "2026-11-15T10:00:00.000Z",
    }),
    // An old note written before 022: a session without stage nor duration.
    buildMusicComposition({
      id: OLD,
      title: "Vieux carnet",
      status: "in_progress",
      stage: null,
      sessionNotes: [{ date: "2026-11-03", text: "une boucle de basse" }],
    }),
  ];
  const sessions: CompositionSession[] = [
    session(NUIT, "2026-11-02", 90, "development"),
    session(NUIT, "2026-11-04", 100, "development"),
    session(NUIT, "2026-11-06", 120, "arrangement"),
    session(NUIT, "2026-11-08", 120, "arrangement"),
    session(LUMIERE, "2026-11-10", 160, "arrangement"),
    session(LUMIERE, "2026-11-11", null, "arrangement"),
    session(NUIT, "2026-11-12", 60, "mixing"),
    session(NUIT, "2026-11-14", 60, "mixing"),
    session(LUMIERE, "2026-11-16", 60, "mixing"),
    session(LUMIERE, "2026-11-18", 90, "mixing"),
    // Not counted: a deleted composition's session, a deleted session, a running one, October.
    session(GONE, "2026-11-09", 45, "mixing"),
    session(NUIT, "2026-11-09", 45, "mixing", { deletedAt: "2026-11-10T10:00:00.000Z" }),
    session(LUMIERE, "2026-11-29", null, "mixing", { startedAt: "2026-11-29T19:00:00.000Z" }),
    session(NUIT, "2026-10-31", 45, "development"),
  ];
  const query = createMusicPracticeRecapQuery({
    compositions: { list: async () => compositions },
    compositionSessions: { listAll: async () => sessions },
    djSets: { list: async () => [] },
    logs: { list: async () => [] },
    exercises: { list: async () => [] },
    instruments: { list: async () => [] },
    learningPieces: { list: async () => [] },
  });
  return { compositions, sessions, query };
}

describe("listCompositionSessions", () => {
  it("lists ended sessions and old notes of live compositions only", async () => {
    const { query } = november();
    const rows = await query.listCompositionSessions!();
    expect(rows).toHaveLength(12);
    expect(rows.some((row) => row.compositionId === GONE)).toBe(false);
    expect(rows.some((row) => row.date === "2026-11-29")).toBe(false);
    expect(rows.find((row) => row.compositionId === OLD)).toMatchObject({
      compositionTitle: "Vieux carnet",
      date: "2026-11-03",
      durationMinutes: null,
      stage: null,
    });
  });
});

describe("compositionRecapSummary", () => {
  it("reads the spec's November: 11 sessions, 14 h 20, three stages, 2 finished, 1 released", async () => {
    const { query } = november();
    const summary = compositionRecapSummary({
      sessions: await query.listCompositionSessions!(),
      compositions: await query.listCompositions(),
      range: NOVEMBER,
      today: TODAY,
    });
    expect(summary).toEqual({
      sessions: 11,
      totalMinutes: 14 * 60 + 20,
      minutesByStage: [
        { stage: "development", minutes: 190 },
        { stage: "arrangement", minutes: 400 },
        { stage: "mixing", minutes: 270 },
      ],
      finished: [
        { id: NUIT, title: "Nuit claire", finishedOn: "2026-11-20" },
        { id: LUMIERE, title: "Lumière basse", finishedOn: "2026-11-28" },
      ],
      released: [{ id: NUIT, title: "Nuit claire", releasedOn: "2026-11-20" }],
    });
    expect(compositionSessionsText(summary!)).toBe("11 séances · 14 h 20");
    expect(compositionOutcomesText(summary!)).toBe(
      "2 compositions terminées · 1 morceau sorti : Nuit claire",
    );
  });

  it("reads the count alone when no duration is known, and leaves zero parts out", () => {
    const summary = compositionRecapSummary({
      sessions: [
        {
          id: "s1",
          compositionId: OLD,
          compositionTitle: "Vieux carnet",
          date: "2026-11-03",
          startedAt: null,
          durationMinutes: null,
          stage: null,
        },
      ],
      compositions: [],
      range: NOVEMBER,
      today: TODAY,
    })!;
    expect(compositionSessionsText(summary)).toBe("1 séance");
    expect(summary.minutesByStage).toEqual([]);
    expect(compositionOutcomesText(summary)).toBeNull();
  });

  it("puts timed sessions without a stage last, under « Sans étape »", () => {
    const summary = compositionRecapSummary({
      sessions: [
        {
          id: "s1",
          compositionId: NUIT,
          compositionTitle: "Nuit",
          date: "2026-11-02",
          startedAt: null,
          durationMinutes: 30,
          stage: null,
        },
        {
          id: "s2",
          compositionId: NUIT,
          compositionTitle: "Nuit",
          date: "2026-11-03",
          startedAt: null,
          durationMinutes: 45,
          stage: "idea",
        },
      ],
      compositions: [],
      range: NOVEMBER,
      today: TODAY,
    });
    expect(summary?.minutesByStage).toEqual([
      { stage: "idea", minutes: 45 },
      { stage: null, minutes: 30 },
    ]);
  });

  it("counts a release only from its day (FR-007a) and is null when the period has nothing", () => {
    const scheduled = buildMusicComposition({
      id: NUIT,
      title: "Nuit claire",
      status: "finished",
      stage: "released",
      releasedOn: "2026-11-25",
    });
    expect(
      compositionRecapSummary({
        sessions: [],
        compositions: [scheduled],
        range: NOVEMBER,
        today: "2026-11-20",
      }),
    ).toBeNull();
    expect(
      compositionRecapSummary({
        sessions: [],
        compositions: [scheduled],
        range: NOVEMBER,
        today: TODAY,
      })?.released,
    ).toEqual([{ id: NUIT, title: "Nuit claire", releasedOn: "2026-11-25" }]);
  });
});

describe("the récap of November", () => {
  it("has 11 Musique session lines and the composition summary", async () => {
    const { query } = november();
    const deps = createRecapTestDeps({ musicPractice: query });
    const lines = (await musicPracticeRecapContributor.collectAchievements(deps, NOVEMBER)).filter(
      (line) => line.musicLineKind === "composition_session",
    );
    expect(lines).toHaveLength(11);

    const snapshot = await buildRecapSnapshot({
      period: { granularity: "month", anchorDate: "2026-11-15", timeZone: "Europe/Paris" },
      deps,
      todayDateKey: TODAY,
    });
    expect(snapshot.composition?.sessions).toBe(11);
    expect(snapshot.composition?.released.map((row) => row.title)).toEqual(["Nuit claire"]);
  });

  it("is not empty with a release alone", async () => {
    const released = buildMusicComposition({
      id: NUIT,
      title: "Nuit claire",
      status: "finished",
      stage: "released",
      finishedAt: "2026-10-10",
      releasedOn: "2026-11-20",
    });
    const deps = createRecapTestDeps({
      musicPractice: createMusicPracticeRecapQuery({
        compositions: { list: async () => [released] },
        compositionSessions: { listAll: async () => [] },
        djSets: { list: async () => [] },
        logs: { list: async () => [] },
        exercises: { list: async () => [] },
        instruments: { list: async () => [] },
        learningPieces: { list: async () => [] },
      }),
    });
    const snapshot = await buildRecapSnapshot({
      period: { granularity: "month", anchorDate: "2026-11-15", timeZone: "Europe/Paris" },
      deps,
      todayDateKey: TODAY,
    });
    expect(snapshot.totalCount).toBe(0);
    expect(snapshot.empty).toBe(false);
  });
});
