import { beforeEach, describe, expect, it } from "vitest";

import { createMusicCompositionUseCases } from "@/application/music-practice/composition";
import {
  SessionBusyError,
  createCompositionSessionUseCases,
} from "@/application/music-practice/composition-session";
import type { MetaStore } from "@/application/ports/item-repository";
import type { MusicComposition } from "@/domain/music-composition";
import {
  oldNotesAsSessions,
  type CompositionSession,
} from "@/domain/music-practice/composition-session";
import { memorySyncedStore } from "../../helpers/memory-synced-store";
import {
  COMPOSITION_NOW,
  COMPOSITION_TODAY,
  MIDNIGHT_SESSION,
  buildComposition,
  buildSession,
} from "./fixtures";

function memoryMeta(): MetaStore {
  const data = new Map<string, unknown>();
  return {
    get: async (key) => data.get(key) as never,
    set: async (key, value) => {
      data.set(key, value);
    },
  };
}

let ids = 0;
let nowMs = Date.parse(COMPOSITION_NOW);

function setup() {
  const compositions = memorySyncedStore<MusicComposition>();
  const sessions = memorySyncedStore<CompositionSession>();
  const meta = memoryMeta();
  const idGenerator = {
    newId: () => `bbbbbbbb-0000-4000-8000-${String(++ids).padStart(12, "0")}`,
  };
  const now = () => nowMs;
  const compositionUseCases = createMusicCompositionUseCases({
    compositions: compositions as never,
    meta,
    idGenerator,
    now,
  });
  const uc = createCompositionSessionUseCases({
    sessions: sessions as never,
    compositions: compositionUseCases,
    meta,
    idGenerator,
    now,
  });
  return { compositions, sessions, uc };
}

beforeEach(() => {
  ids = 0;
  nowMs = Date.parse(COMPOSITION_NOW);
});

const STOPPED = (minutes: number) => new Date(nowMs + minutes * 60_000).toISOString();

describe("startSession (FR-022)", () => {
  it("stores every field under one stamp, on the Paris day, and takes the next objective", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("stage_arrangement");
    await compositions.upsert(row);
    const { session, previousNextObjective } = await uc.startSession(row.id, {
      objective: "Finir le break",
      stage: "arrangement",
    });
    expect(session).toMatchObject({
      compositionId: row.id,
      date: COMPOSITION_TODAY,
      startedAt: COMPOSITION_NOW,
      endedAt: null,
      durationMinutes: null,
      objective: "Finir le break",
      stage: "arrangement",
      approach: null,
    });
    expect(new Set(Object.values(session.fieldsUpdatedAt)).size).toBe(1);
    expect(Object.keys(session.fieldsUpdatedAt)).toHaveLength(10);
    expect(previousNextObjective).toBe("Finir le break");
    expect((await compositions.get(row.id))?.nextObjective).toBeNull();
  });

  it("refuses while another session runs on this device", async () => {
    const { compositions, sessions, uc } = setup();
    await compositions.upsert(buildComposition("stage_arrangement"));
    await sessions.upsert(buildSession("running") as CompositionSession);
    await expect(
      uc.startSession(buildComposition("stage_arrangement").id, { objective: null, stage: null }),
    ).rejects.toBeInstanceOf(SessionBusyError);
  });

  it("« Annuler » deletes the session and gives the objective back", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("stage_arrangement");
    await compositions.upsert(row);
    const { session, previousNextObjective } = await uc.startSession(row.id, {
      objective: "Finir le break",
      stage: "arrangement",
    });
    await uc.undoStart(session.id, previousNextObjective);
    expect((await uc.getSession(session.id))?.deletedAt).not.toBeNull();
    expect((await compositions.get(row.id))?.nextObjective).toBe("Finir le break");
  });
});

describe("endSession (FR-025, FR-029, FR-030)", () => {
  it("writes the stop pair under one stamp and moves the composition's days", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("stage_arrangement", { startedAt: null, lastWorkedAt: null });
    await compositions.upsert(row);
    const { session } = await uc.startSession(row.id, { objective: "Break", stage: "arrangement" });
    nowMs += 47 * 60_000;
    const ended = await uc.endSession(session.id, {
      stoppedAt: new Date(nowMs).toISOString(),
      durationMinutes: 47,
      objectiveReached: false,
      note: "  presque  ",
      nextObjective: "Break",
    });
    expect(ended).toMatchObject({ durationMinutes: 47, objectiveReached: false, note: "presque" });
    expect(ended.fieldsUpdatedAt.endedAt).toBe(ended.fieldsUpdatedAt.durationMinutes);
    const composition = await compositions.get(row.id);
    expect(composition).toMatchObject({
      lastWorkedAt: COMPOSITION_TODAY,
      startedAt: COMPOSITION_TODAY,
      nextObjective: "Break",
    });
  });

  it("refuses without a duration (FR-026)", async () => {
    const { compositions, sessions, uc } = setup();
    await compositions.upsert(buildComposition("stage_arrangement"));
    await sessions.upsert(buildSession("left_running") as CompositionSession);
    await expect(
      uc.endSession(buildSession("left_running").id, {
        stoppedAt: COMPOSITION_NOW,
        durationMinutes: null as never,
      }),
    ).rejects.toThrow();
  });

  it("keeps a later lastWorkedAt", async () => {
    const { compositions, sessions, uc } = setup();
    await compositions.upsert(
      buildComposition("stage_arrangement", { lastWorkedAt: "2026-12-10" }),
    );
    await sessions.upsert(
      buildSession("running", {
        date: "2026-12-09",
        startedAt: "2026-12-09T19:00:00.000Z",
      }) as CompositionSession,
    );
    await uc.endSession(buildSession("running").id, {
      stoppedAt: COMPOSITION_NOW,
      durationMinutes: 60,
    });
    expect((await compositions.get(buildComposition("stage_arrangement").id))?.lastWorkedAt).toBe(
      "2026-12-10",
    );
  });

  it("23:40 → 00:50 is dated the start day and lasts 70 minutes (SC-012)", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("stage_arrangement");
    await compositions.upsert(row);
    nowMs = Date.parse(MIDNIGHT_SESSION.startedAt);
    const { session } = await uc.startSession(row.id, { objective: null, stage: "arrangement" });
    nowMs = Date.parse(MIDNIGHT_SESSION.endedAt);
    const ended = await uc.endSession(session.id, {
      stoppedAt: MIDNIGHT_SESSION.endedAt,
      durationMinutes: uc.proposedDuration(session, nowMs)!,
    });
    expect(ended.date).toBe(MIDNIGHT_SESSION.date);
    expect(ended.durationMinutes).toBe(70);
  });
});

describe("logSession, editSession, recordApproach (FR-028, FR-031, FR-055, FR-056)", () => {
  it("logs a past session without a timer, never in the future", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("stage_mixing", { lastWorkedAt: null });
    await compositions.upsert(row);
    const logged = await uc.logSession(row.id, {
      date: "2026-12-09",
      durationMinutes: 60,
      stage: "mixing",
    });
    expect(logged).toMatchObject({ startedAt: null, endedAt: null, durationMinutes: 60 });
    expect((await compositions.get(row.id))?.lastWorkedAt).toBe("2026-12-09");
    await expect(uc.logSession(row.id, { date: "2026-12-11" })).rejects.toThrow();
  });

  it("updates the stop pair together and the other fields one by one", async () => {
    const { compositions, sessions, uc } = setup();
    await compositions.upsert(buildComposition("stage_arrangement"));
    const ended = buildSession("ended") as CompositionSession;
    await sessions.upsert(ended);
    const { after: updated } = await uc.editSession(ended.id, () => ({
      durationMinutes: 90,
      note: "autre",
    }));
    expect(updated.durationMinutes).toBe(90);
    expect(updated.endedAt).toBe(ended.endedAt);
    expect(updated.fieldsUpdatedAt.endedAt).toBe(updated.fieldsUpdatedAt.durationMinutes);
    expect(updated.fieldsUpdatedAt.objective).toBe(ended.fieldsUpdatedAt.objective);
  });

  it("records an approach on a running session, and its objective when empty", async () => {
    const { compositions, sessions, uc } = setup();
    await compositions.upsert(buildComposition("stage_arrangement"));
    const running = buildSession("running", { objective: null }) as CompositionSession;
    await sessions.upsert(running);
    const tried = await uc.recordApproach(running.id, {
      approach: "loop_eight_bars",
      objective: "Finir 8 mesures en boucle",
    });
    expect(tried).toMatchObject({
      approach: "loop_eight_bars",
      objective: "Finir 8 mesures en boucle",
    });
    const again = await uc.recordApproach(running.id, {
      approach: "reference_track",
      objective: "Autre",
    });
    expect(again.objective).toBe("Finir 8 mesures en boucle");
  });

  it("deletes and restores a session, running ones included", async () => {
    const { compositions, sessions, uc } = setup();
    await compositions.upsert(buildComposition("stage_arrangement"));
    await sessions.upsert(buildSession("running") as CompositionSession);
    const deleted = await uc.deleteSession(buildSession("running").id);
    expect(deleted.deletedAt).not.toBeNull();
    expect((await uc.restoreSession(deleted.id)).deletedAt).toBeNull();
  });
});

describe("old notes (FR-042, R9)", () => {
  it("converts a note into a session with its id, then drops it from the array", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("old_notes");
    await compositions.upsert(row);
    const notes = await oldNotesAsSessions(row, new Set());
    const third = notes[2]!;
    const converted = await uc.convertOldNote(row.id, third.id);
    expect(converted).toMatchObject({ id: third.id, date: "2026-11-20", note: third.note });
    expect((await compositions.get(row.id))?.sessionNotes).toHaveLength(2);
    const history = await uc.listSessions(row.id);
    expect(history.map((session) => session.id).sort()).toEqual(notes.map((n) => n.id).sort());
  });

  it("stores identical twins together, so none of them vanishes (R9)", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("old_notes");
    await compositions.upsert(row);
    const notes = await oldNotesAsSessions(row, new Set());
    const converted = await uc.convertOldNote(row.id, notes[0]!.id);
    expect(converted.id).toBe(notes[0]!.id);
    expect((await compositions.get(row.id))?.sessionNotes).toEqual([row.sessionNotes[2]]);
    const history = await uc.listSessions(row.id);
    expect(history).toHaveLength(3);
    expect(new Set(history.map((session) => session.id))).toEqual(new Set(notes.map((n) => n.id)));
    expect(history.filter((session) => session.legacy === true)).toHaveLength(1);
  });

  it("lists stored sessions and old notes newest first, deleted ones left out", async () => {
    const { compositions, sessions, uc } = setup();
    await compositions.upsert(buildComposition("old_notes"));
    await sessions.upsert(buildSession("ended") as CompositionSession);
    await sessions.upsert(buildSession("deleted") as CompositionSession);
    const history = await uc.listSessions(buildComposition("old_notes").id);
    expect(history.map((session) => session.date)).toEqual([
      "2026-12-08",
      "2026-11-20",
      "2026-11-02",
      "2026-11-02",
    ]);
  });

  it("runningSessions ignores those of deleted compositions", async () => {
    const { compositions, sessions, uc } = setup();
    await compositions.upsert(buildComposition("deleted"));
    await sessions.upsert(
      buildSession("running", {
        compositionId: buildComposition("deleted").id,
      }) as CompositionSession,
    );
    expect(await uc.runningSessions()).toEqual([]);
  });
});
