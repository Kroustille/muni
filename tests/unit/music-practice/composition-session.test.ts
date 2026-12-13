import { describe, expect, it } from "vitest";

import {
  compareSessionHistory,
  compositionSessionSchema,
  compositionSessionToWire,
  compositionSessionWireSchema,
  elapsedMinutes,
  isLeftRunning,
  isRunningSession,
  liveSessionViews,
  oldNotesAsSessions,
  proposedDurationMinutes,
  showsGoodLength,
  validateCompositionSession,
  wireToCompositionSession,
  type CompositionSession,
} from "@/domain/music-practice/composition-session";
import { buildMusicComposition } from "./fixtures";
import {
  COMPOSITION_FIXTURE_IDS,
  COMPOSITION_NOW,
  MIDNIGHT_SESSION,
  buildComposition,
  buildSession,
  sessionFixtureToWire,
} from "./fixtures";

const NOW = Date.parse(COMPOSITION_NOW);
const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

describe("schema and wire (FR-020)", () => {
  it.each(["running", "ended", "manual", "with_approach", "deleted"] as const)(
    "%s round-trips",
    (state) => {
      const session = buildSession(state) as CompositionSession;
      expect(compositionSessionSchema.safeParse(session).success).toBe(true);
      const wire = compositionSessionToWire(session, "2026-12-10T19:00:01.000Z");
      expect(compositionSessionWireSchema.safeParse(wire).success).toBe(true);
      expect(wire).toEqual(sessionFixtureToWire(buildSession(state)));
      expect(wireToCompositionSession(wire)).toEqual(session);
    },
  );

  it("refuses a duration outside 1–720, an empty or long objective, a long note", () => {
    const base = buildSession("ended") as CompositionSession;
    for (const patch of [
      { durationMinutes: 0 },
      { durationMinutes: 721 },
      { objective: "" },
      { objective: "x".repeat(201) },
      { note: "x".repeat(2001) },
      { stage: "nope" },
      { approach: "nope" },
    ]) {
      expect(compositionSessionSchema.safeParse({ ...base, ...patch }).success).toBe(false);
    }
    expect(compositionSessionSchema.safeParse({ ...base, futureKey: 1 }).success).toBe(false);
  });

  it("the pull reader drops an unknown key and its stamp", () => {
    const wire = {
      ...sessionFixtureToWire(buildSession("ended")),
      mood: "calme",
      fields_updated_at: {
        ...(sessionFixtureToWire(buildSession("ended")).fields_updated_at as object),
        mood: "x",
      },
    };
    const row = wireToCompositionSession(wire as never);
    expect(row).not.toHaveProperty("mood");
    expect(row.fieldsUpdatedAt).not.toHaveProperty("mood");
  });
});

describe("cross-field rules (data-model § Cross-field rules)", () => {
  const base = { date: "2026-12-10", startedAt: null, endedAt: null, durationMinutes: null };
  it.each([
    [{ ...base, endedAt: COMPOSITION_NOW }, "endedAt requires startedAt"],
    [{ ...base, startedAt: COMPOSITION_NOW, endedAt: minutesAgo(10) }, "endedAt before startedAt"],
    [
      { ...base, startedAt: COMPOSITION_NOW, durationMinutes: 10 },
      "a running session has no duration",
    ],
    [{ ...base, date: "2026-12-11" }, "date cannot be in the future"],
  ])("%o → %s", (session, message) => {
    expect(validateCompositionSession(session, "2026-12-10")).toBe(message);
  });

  it("accepts a running, an ended and a manual session", () => {
    for (const state of ["running", "ended", "manual"] as const) {
      expect(validateCompositionSession(buildSession(state), "2026-12-10")).toBeNull();
    }
  });
});

describe("timer math (R5)", () => {
  it("running: started, not stopped, not deleted", () => {
    expect(isRunningSession(buildSession("running"))).toBe(true);
    expect(isRunningSession(buildSession("ended"))).toBe(false);
    expect(isRunningSession(buildSession("manual"))).toBe(false);
    expect(isRunningSession({ ...buildSession("running"), deletedAt: COMPOSITION_NOW })).toBe(
      false,
    );
  });

  it("elapsed time is whole minutes from the stored start, never below 0", () => {
    expect(elapsedMinutes(minutesAgo(47), NOW)).toBe(47);
    expect(elapsedMinutes(new Date(NOW - 47 * 60_000 - 59_000).toISOString(), NOW)).toBe(47);
    expect(elapsedMinutes(minutesAgo(-5), NOW)).toBe(0);
  });

  it("left running after 240 minutes, not at 240", () => {
    const at = (minutes: number) => ({
      ...buildSession("running"),
      startedAt: minutesAgo(minutes),
    });
    expect(isLeftRunning(at(240), NOW)).toBe(false);
    expect(isLeftRunning(at(241), NOW)).toBe(true);
    expect(isLeftRunning(buildSession("left_running"), NOW)).toBe(true);
  });

  it("proposes the elapsed time rounded, 1 to 720, none when left running", () => {
    expect(proposedDurationMinutes(minutesAgo(47), NOW)).toBe(47);
    expect(proposedDurationMinutes(new Date(NOW - 47 * 60_000 - 31_000).toISOString(), NOW)).toBe(
      48,
    );
    expect(proposedDurationMinutes(new Date(NOW - 10_000).toISOString(), NOW)).toBe(1);
    expect(proposedDurationMinutes(minutesAgo(240), NOW)).toBe(240);
    expect(proposedDurationMinutes(minutesAgo(241), NOW)).toBeNull();
    expect(
      proposedDurationMinutes(MIDNIGHT_SESSION.startedAt, Date.parse(MIDNIGHT_SESSION.endedAt)),
    ).toBe(MIDNIGHT_SESSION.durationMinutes);
  });

  it("the 90-minute line shows from 90 to 240 minutes", () => {
    expect(showsGoodLength(89)).toBe(false);
    expect(showsGoodLength(90)).toBe(true);
    expect(showsGoodLength(240)).toBe(true);
    expect(showsGoodLength(241)).toBe(false);
  });
});

describe("history order (FR-032)", () => {
  it("newest day first, then the later start, manual sessions after timers, then id", () => {
    const rows = [
      { id: "b", date: "2026-12-08", startedAt: null },
      { id: "a", date: "2026-12-08", startedAt: null },
      { id: "c", date: "2026-12-08", startedAt: "2026-12-08T19:00:00.000Z" },
      { id: "d", date: "2026-12-09", startedAt: null },
      { id: "e", date: "2026-12-08", startedAt: "2026-12-08T21:00:00.000Z" },
    ];
    expect([...rows].sort(compareSessionHistory).map((row) => row.id)).toEqual([
      "d",
      "e",
      "c",
      "a",
      "b",
    ]);
  });
});

describe("old session notes read as sessions (FR-040, FR-041, SC-006 unit part)", () => {
  it("gives stable ids, distinct for identical notes", async () => {
    const composition = buildComposition("old_notes");
    const first = await oldNotesAsSessions(composition, new Set());
    const again = await oldNotesAsSessions(composition, new Set());
    expect(first.map((session) => session.id)).toEqual(again.map((session) => session.id));
    expect(new Set(first.map((session) => session.id)).size).toBe(3);
    expect(first[0]).toMatchObject({
      compositionId: composition.id,
      date: "2026-11-02",
      note: "Boucle de basse trouvée",
      startedAt: null,
      durationMinutes: null,
      stage: null,
      legacy: true,
    });
  });

  it("hides a note whose id is stored, live or deleted", async () => {
    const composition = buildComposition("old_notes");
    const [first, second] = await oldNotesAsSessions(composition, new Set());
    const shown = await oldNotesAsSessions(composition, new Set([first!.id, second!.id]));
    expect(shown.map((session) => session.note)).toEqual(["Le break respire mieux sans la nappe"]);
  });

  it("shows each of 40 notes once, duplicates and same-day notes included", async () => {
    const notes = Array.from({ length: 40 }, (_, index) => ({
      date: `2026-11-${String((index % 10) + 1).padStart(2, "0")}`,
      text: index % 4 === 0 ? "Même note" : `Note ${index}`,
    }));
    const composition = buildMusicComposition({ sessionNotes: notes });
    const sessions = await oldNotesAsSessions(composition, new Set());
    expect(sessions).toHaveLength(40);
    expect(new Set(sessions.map((session) => session.id)).size).toBe(40);
  });

  it("liveSessionViews hides deleted sessions and those of deleted compositions", async () => {
    const live = buildComposition("old_notes");
    const deleted = buildComposition("deleted");
    const sessions = [
      buildSession("ended"),
      buildSession("deleted"),
      buildSession("of_deleted_composition"),
    ] as CompositionSession[];
    const views = await liveSessionViews([live, deleted], sessions);
    expect(views.filter((view) => !view.legacy).map((view) => view.id)).toEqual([
      buildSession("ended").id,
    ]);
    expect(views.filter((view) => view.legacy)).toHaveLength(3);
    expect(views.every((view) => view.compositionId === COMPOSITION_FIXTURE_IDS.composition)).toBe(
      true,
    );
  });
});
