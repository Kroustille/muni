import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createPostgresMusicPracticeCompositionRepository } from "@/adapters/postgres/music-practice-composition-repository";
import { createPostgresMusicPracticeCompositionSessionRepository } from "@/adapters/postgres/music-practice-composition-session-repository";
import { createPostgresMusicPracticeDjSetRepository } from "@/adapters/postgres/music-practice-dj-set-repository";
import { createPostgresMusicPracticeExerciseRepository } from "@/adapters/postgres/music-practice-exercise-repository";
import { createPostgresMusicPracticeInstrumentRepository } from "@/adapters/postgres/music-practice-instrument-repository";
import { createPostgresMusicPracticeLearningPieceRepository } from "@/adapters/postgres/music-practice-learning-piece-repository";
import { createPostgresMusicPracticeLogRepository } from "@/adapters/postgres/music-practice-log-repository";
import { createPostgresMusicPracticePlanRepository } from "@/adapters/postgres/music-practice-plan-repository";
import { createPostgresUserRepository } from "@/adapters/postgres/user-repository";
import { createMusicPracticeSyncService } from "@/application/server/music-practice-sync-service";
import { musicCompositionToWire, type MusicComposition } from "@/domain/music-composition";
import {
  oldNotesAsSessions,
  type CompositionSession,
} from "@/domain/music-practice/composition-session";
import * as migration from "../../db/migrations/0030_composition_tracking";
import {
  MUSIC_PRACTICE_APP_URL,
  startMusicPracticeSyncServer,
  type MusicPracticeDevice,
  type MusicPracticeSyncServer,
} from "../helpers/music-practice-sync-devices";
import { createTestDatabase } from "../helpers/postgres-test-db";
import {
  MIDNIGHT_SESSION,
  buildComposition,
  buildSession,
  compositionFixtureToWire,
  hlcAt,
  sessionFixtureToWire,
} from "../unit/music-practice/fixtures";

/**
 * 022 release 2 through the routes, the server merge and PostgreSQL (contract composition-sync-api
 * § Integration tests, cases 5–18): the seven composition fields and the eighth table.
 */

let server: MusicPracticeSyncServer;

beforeAll(async () => {
  server = await startMusicPracticeSyncServer("composition@music-practice.test");
});

afterAll(async () => {
  await server?.stop();
});

beforeEach(async () => {
  await server.clear();
});

const TRACKING_KEYS = [
  "stage",
  "released_on",
  "checklist",
  "next_objective",
  "focus_pinned_at",
  "stall_reminded_on",
  "stall_snoozed_until",
] as const;

async function pushRaw(body: unknown): Promise<Response> {
  return server.routesFetch(`${MUSIC_PRACTICE_APP_URL}/api/sync/music-practice/push`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function pullRaw(since: string | null = null): Promise<Record<string, unknown>> {
  const query = new URLSearchParams({ limit: "100" });
  if (since !== null) query.set("since", since);
  const response = await server.routesFetch(
    `${MUSIC_PRACTICE_APP_URL}/api/sync/music-practice/pull?${query.toString()}`,
  );
  return (await response.json()) as Record<string, unknown>;
}

const compositionsOf = (device: MusicPracticeDevice) => device.musicPractice.compositionUseCases;
const sessionsOf = (device: MusicPracticeDevice) => device.musicPractice.compositionSessionUseCases;

async function storedSessions(): Promise<Record<string, unknown>[]> {
  return server.testDb.db.selectFrom("music_composition_session").selectAll().execute();
}

async function storedCompositions(): Promise<Record<string, unknown>[]> {
  return server.testDb.db.selectFrom("music_composition").selectAll().execute();
}

/** A composition both devices know: created on A, pulled by B. */
async function sharedComposition(): Promise<{
  a: MusicPracticeDevice;
  b: MusicPracticeDevice;
  composition: MusicComposition;
}> {
  const a = await server.device("device-a");
  const b = await server.device("device-b");
  const composition = await compositionsOf(a).createComposition({ title: "Nuit claire" });
  await a.sync();
  await b.sync();
  return { a, b, composition };
}

async function syncAll(...devices: MusicPracticeDevice[]): Promise<void> {
  for (const device of devices) expect((await device.sync()).quarantined).toEqual([]);
  for (const device of devices) expect((await device.sync()).quarantined).toEqual([]);
}

describe("5. round trip", () => {
  it("a composition with every new field and three sessions arrives identical on B", async () => {
    const a = await server.device("device-a");
    const uc = compositionsOf(a);
    const created = await uc.createComposition({ title: "Nuit claire" });
    await uc.setStage(created.id, "arrangement");
    await uc.toggleChecklistItem(created.id, "arrangement.structure");
    await uc.addOwnItem(created.id, "arrangement", "Couper la nappe");
    await uc.setNextObjective(created.id, "Finir le break");
    await uc.pin(created.id);
    await uc.claimStallReminder(created.id, "2026-12-01");
    await uc.snoozeStall(created.id, "2027-01-09");
    for (const date of ["2026-12-01", "2026-12-03", "2026-12-05"]) {
      await sessionsOf(a).logSession(created.id, {
        date,
        durationMinutes: 45,
        stage: "arrangement",
        note: `Séance du ${date}`,
      });
    }
    await syncAll(a);

    const b = await server.device("device-b");
    await syncAll(b);
    expect(await compositionsOf(b).getComposition(created.id)).toEqual(
      await uc.getComposition(created.id),
    );
    const onA = await sessionsOf(a).listSessions(created.id);
    expect(onA).toHaveLength(3);
    expect(await sessionsOf(b).listSessions(created.id)).toEqual(onA);
  });
});

describe("6. a release-1 push on a release-2 row (SC-007)", () => {
  it("keeps the seven fields and their stamps", async () => {
    const fixture = buildComposition("pinned", {
      nextObjective: "Finir le break",
      stallSnoozedUntil: "2027-01-09",
    });
    const releaseTwo = compositionFixtureToWire(
      { ...fixture, fieldsUpdatedAt: { ...fixture.fieldsUpdatedAt } },
      null,
    );
    expect((await pushRaw({ compositions: [releaseTwo] })).status).toBe(200);

    // What a release-1 tab pushes: the 012 keys only, a newer title stamp.
    const releaseOne: Record<string, unknown> = { ...releaseTwo, title: "Nuit claire, v2" };
    const stamps = { ...(releaseTwo.fields_updated_at as Record<string, string>) };
    for (const key of TRACKING_KEYS) {
      delete releaseOne[key];
      delete stamps[key];
    }
    stamps.title = hlcAt("2026-12-11T10:00:00.000Z");
    releaseOne.fields_updated_at = stamps;
    expect((await pushRaw({ compositions: [releaseOne] })).status).toBe(200);

    const [row] = await storedCompositions();
    expect(row).toMatchObject({
      title: "Nuit claire, v2",
      stage: "arrangement",
      next_objective: "Finir le break",
      stall_snoozed_until: "2027-01-09",
    });
    expect(new Date(row!.focus_pinned_at as string).toISOString()).toBe(fixture.focusPinnedAt);
    const stored = row!.fields_updated_at as Record<string, string>;
    for (const key of ["stage", "released_on", "next_objective", "focus_pinned_at"]) {
      expect(stored[key]).toBe((releaseTwo.fields_updated_at as Record<string, string>)[key]);
    }
  });
});

describe("7. a pre-022 row", () => {
  it("status idea without a stage is accepted and pulled with stage null", async () => {
    const legacy = buildComposition("legacy_idea");
    const wire: Record<string, unknown> = { ...musicCompositionToWire(legacy) };
    for (const key of TRACKING_KEYS) delete wire[key];
    expect((await pushRaw({ compositions: [wire] })).status).toBe(200);
    const pulled = (await pullRaw()).compositions as Record<string, unknown>[];
    expect(pulled[0]).toMatchObject({
      status: "idea",
      stage: null,
      released_on: null,
      checklist: { done: [], own: [] },
      next_objective: null,
    });
  });
});

describe("8–11. sessions on two devices", () => {
  it("8. B ends the session A started: A gets the same stop", async () => {
    const { a, b, composition } = await sharedComposition();
    const { session } = await sessionsOf(a).startSession(composition.id, {
      objective: "Finir le break",
      stage: "idea",
    });
    await syncAll(a, b);
    const stoppedAt = new Date(Date.parse(session.startedAt!) + 50 * 60_000).toISOString();
    await sessionsOf(b).endSession(session.id, { stoppedAt, durationMinutes: 50 });
    await syncAll(b, a);
    expect(await sessionsOf(a).getSession(session.id)).toMatchObject({
      endedAt: stoppedAt,
      durationMinutes: 50,
    });
  });

  it("9. concurrent stops: both keep the later stop with its own duration (SC-004)", async () => {
    const { a, b, composition } = await sharedComposition();
    const { session } = await sessionsOf(a).startSession(composition.id, {
      objective: null,
      stage: "idea",
    });
    await syncAll(a, b);
    const at = (minutes: number) =>
      new Date(Date.parse(session.startedAt!) + minutes * 60_000).toISOString();
    await sessionsOf(a).endSession(session.id, { stoppedAt: at(30), durationMinutes: 30 });
    await sessionsOf(b).endSession(session.id, { stoppedAt: at(45), durationMinutes: 45 });
    await syncAll(a, b);
    for (const device of [a, b]) {
      expect(await sessionsOf(device).getSession(session.id)).toMatchObject({
        endedAt: at(45),
        durationMinutes: 45,
      });
    }
  });

  it("10. sessions logged offline on both devices are both kept", async () => {
    const { a, b, composition } = await sharedComposition();
    const onA = await sessionsOf(a).logSession(composition.id, {
      date: "2026-12-08",
      durationMinutes: 30,
    });
    const onB = await sessionsOf(b).logSession(composition.id, {
      date: "2026-12-09",
      durationMinutes: 40,
    });
    await syncAll(a, b);
    for (const device of [a, b]) {
      const ids = (await sessionsOf(device).listSessions(composition.id)).map((s) => s.id);
      expect(ids.sort()).toEqual([onA.id, onB.id].sort());
    }
  });

  it("11. the note from A and the answer from B are both kept", async () => {
    const { a, b, composition } = await sharedComposition();
    const logged = await sessionsOf(a).logSession(composition.id, {
      date: "2026-12-08",
      durationMinutes: 30,
      objective: "Basse",
    });
    await syncAll(a, b);
    await sessionsOf(a).editSession(logged.id, () => ({ note: "La basse tient" }));
    await sessionsOf(b).editSession(logged.id, () => ({ objectiveReached: true }));
    await syncAll(a, b);
    for (const device of [a, b]) {
      expect(await sessionsOf(device).getSession(logged.id)).toMatchObject({
        note: "La basse tient",
        objectiveReached: true,
      });
    }
  });
});

describe("12. the release pair", () => {
  it("a later move back to Mixage wins as a pair; the status stays finished", async () => {
    const { a, b, composition } = await sharedComposition();
    await compositionsOf(a).release(composition.id, { releasedOn: "2026-12-01" });
    await compositionsOf(b).setStage(composition.id, "mixing");
    await syncAll(a, b);
    for (const device of [a, b]) {
      expect(await compositionsOf(device).getComposition(composition.id)).toMatchObject({
        stage: "mixing",
        releasedOn: null,
        status: "finished",
      });
    }
    const [row] = await storedCompositions();
    expect(row).toMatchObject({ stage: "mixing", released_on: null, status: "finished" });
  });
});

describe("13. validation", () => {
  const composition = (overrides: Parameters<typeof buildComposition>[1]) =>
    compositionFixtureToWire(buildComposition("stage_mixing", overrides), null);
  const session = (overrides: Parameters<typeof buildSession>[1]) =>
    sessionFixtureToWire(buildSession("ended", overrides), null);

  const refusedCompositions: [string, Record<string, unknown>][] = [
    ["released without a date", composition({ stage: "released", releasedOn: null })],
    ["a date without released", composition({ releasedOn: "2026-12-01" })],
    [
      "a release more than a year ahead",
      composition({ stage: "released", releasedOn: "2029-01-01" }),
    ],
    ["an objective too long", composition({ nextObjective: "x".repeat(201) })],
    [
      "an own item at released",
      composition({
        checklist: {
          done: [],
          own: [{ id: "c0000000-0000-4000-8000-0000000000b1", stage: "released", label: "x" }],
        },
      }),
    ],
    ["an unknown stage", { ...composition({}), stage: "printing" }],
  ];
  const refusedSessions: [string, Record<string, unknown>][] = [
    ["a stop without a start", session({ startedAt: null })],
    ["a stop before the start", session({ endedAt: "2026-12-08T18:00:00.000Z" })],
    ["a running session with a duration", session({ endedAt: null })],
    ["a day in the future", session({ date: "2027-01-01" })],
    ["a duration of 0", session({ durationMinutes: 0 })],
    ["a duration of 721", session({ durationMinutes: 721 })],
    ["an objective too long", session({ objective: "x".repeat(201) })],
    ["a note too long", session({ note: "x".repeat(2001) })],
    ["an unknown approach", { ...session({}), approach: "shout" }],
  ];

  it.each(refusedCompositions)("refuses a composition with %s", async (_, wire) => {
    const fine = sessionFixtureToWire(buildSession("manual"), null);
    const response = await pushRaw({ compositions: [wire], compositionSessions: [fine] });
    expect(response.status).toBe(422);
    expect(await storedCompositions()).toEqual([]);
    expect(await storedSessions()).toEqual([]);
  });

  it.each(refusedSessions)("refuses a session with %s", async (_, wire) => {
    const fine = compositionFixtureToWire(buildComposition("stage_mixing"), null);
    const response = await pushRaw({ compositions: [fine], compositionSessions: [wire] });
    expect(response.status).toBe(422);
    expect(await storedCompositions()).toEqual([]);
    expect(await storedSessions()).toEqual([]);
  });

  it("the database checks refuse the same rows inserted directly", async () => {
    const [user] = await server.testDb.db.selectFrom("users").select("id").execute();
    const base = {
      user_id: user!.id,
      id: "5e550000-0000-4000-8000-0000000000f1",
      composition_id: "c0000000-0000-4000-8000-000000000001",
      date: "2026-12-08",
      fields_updated_at: JSON.stringify({}),
      server_updated_at: new Date().toISOString(),
    };
    const insert = (values: Record<string, unknown>) =>
      server.testDb.db
        .insertInto("music_composition_session")
        .values({ ...base, ...values })
        .execute();
    await expect(insert({ ended_at: "2026-12-08T20:00:00Z" })).rejects.toThrow();
    await expect(
      insert({ started_at: "2026-12-08T20:00:00Z", ended_at: "2026-12-08T19:00:00Z" }),
    ).rejects.toThrow();
    await expect(
      insert({ started_at: "2026-12-08T20:00:00Z", duration_minutes: 30 }),
    ).rejects.toThrow();
    await expect(insert({ duration_minutes: 721 })).rejects.toThrow();
    await expect(insert({ approach: "shout" })).rejects.toThrow();
    await expect(insert({ objective: "" })).rejects.toThrow();
    await expect(
      server.testDb.db
        .updateTable("music_composition")
        .set({ stage: "released" })
        .where("user_id", "=", user!.id)
        .execute(),
    ).resolves.toBeDefined();
    const fixture = compositionFixtureToWire(buildComposition("stage_mixing"), null);
    expect((await pushRaw({ compositions: [fixture] })).status).toBe(200);
    await expect(
      server.testDb.db.updateTable("music_composition").set({ stage: "released" }).execute(),
    ).rejects.toThrow();
    await expect(
      server.testDb.db.updateTable("music_composition").set({ stage: "printing" }).execute(),
    ).rejects.toThrow();
  });
});

describe("14. paging over eight tables (SC-008)", () => {
  it("250 sessions and 3 compositions changed in between: no row skipped", async () => {
    const a = await server.device("device-a");
    const composition = await compositionsOf(a).createComposition({ title: "Nuit claire" });
    const sessionIds: string[] = [];
    const logMany = async (count: number) => {
      for (let index = 0; index < count; index++) {
        const day = `2026-11-${String((index % 28) + 1).padStart(2, "0")}`;
        sessionIds.push(
          (await sessionsOf(a).logSession(composition.id, { date: day, durationMinutes: 20 })).id,
        );
      }
      await a.sync();
    };
    await logMany(120);
    const others: string[] = [];
    for (const title of ["Un", "Deux", "Trois"]) {
      others.push((await compositionsOf(a).createComposition({ title })).id);
    }
    await a.sync();
    await logMany(130);

    server.pulls.length = 0;
    const b = await server.device("device-b");
    await b.sync();
    expect(server.pulls.length).toBeGreaterThanOrEqual(3);
    const pulled = server.pulls.flatMap((answer) =>
      (answer.compositionSessions as { id: string }[]).map((row) => row.id),
    );
    expect(new Set(pulled)).toEqual(new Set(sessionIds));
    const onB = await sessionsOf(b).listSessions(composition.id);
    expect(onB).toHaveLength(250);
    const compositionsOnB = await compositionsOf(b).listCompositions();
    expect(compositionsOnB.map((row) => row.id).sort()).toEqual([composition.id, ...others].sort());
  });
});

describe("15. isolation", () => {
  it("another person neither reads nor overwrites these sessions", async () => {
    const { a, composition } = await sharedComposition();
    const logged = await sessionsOf(a).logSession(composition.id, {
      date: "2026-12-08",
      note: "À moi",
    });
    await a.sync();
    const other = await createPostgresUserRepository(server.testDb.db).create({
      id: "20000000-0000-4000-8000-000000000229",
      email: "other@music-practice.test",
      googleSub: null,
      createdAt: new Date(),
    });
    const db = server.testDb.db;
    const service = createMusicPracticeSyncService({
      compositions: createPostgresMusicPracticeCompositionRepository(db),
      djSets: createPostgresMusicPracticeDjSetRepository(db),
      instruments: createPostgresMusicPracticeInstrumentRepository(db),
      exercises: createPostgresMusicPracticeExerciseRepository(db),
      plans: createPostgresMusicPracticePlanRepository(db),
      logs: createPostgresMusicPracticeLogRepository(db),
      learningPieces: createPostgresMusicPracticeLearningPieceRepository(db),
      compositionSessions: createPostgresMusicPracticeCompositionSessionRepository(db),
    });
    expect((await service.pull(other.id, null, 100)).compositionSessions).toEqual([]);
    const theirs: CompositionSession = {
      ...logged,
      note: "À quelqu'un d'autre",
      fieldsUpdatedAt: { ...logged.fieldsUpdatedAt, note: hlcAt("2027-01-01T00:00:00.000Z") },
    };
    const wire = sessionFixtureToWire(theirs as never, null);
    await service.push(other.id, { compositionSessions: [wire] });
    const rows = await db
      .selectFrom("music_composition_session")
      .select(["user_id", "note"])
      .where("id", "=", logged.id)
      .orderBy("note")
      .execute();
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.user_id === other.id)?.note).toBe("À quelqu'un d'autre");
    expect(rows.find((row) => row.user_id !== other.id)?.note).toBe("À moi");
  });
});

describe("16. old notes converted while an older tab appends", () => {
  it("the composition holds one array (LWW) and the reader shows each note once", async () => {
    const legacy = buildComposition("old_notes");
    expect((await pushRaw({ compositions: [compositionFixtureToWire(legacy, null)] })).status).toBe(
      200,
    );
    const a = await server.device("device-a");
    await a.sync();
    const notes = await oldNotesAsSessions(legacy, new Set());
    await sessionsOf(a).convertOldNote(legacy.id, notes[2]!.id);
    await a.sync();

    // A release-1 tab appends to the array it holds, with an older stamp.
    const older: Record<string, unknown> = {
      ...musicCompositionToWire({
        ...legacy,
        sessionNotes: [...legacy.sessionNotes, { date: "2026-11-25", text: "Ajout ancien" }],
      }),
    };
    for (const key of TRACKING_KEYS) delete older[key];
    expect((await pushRaw({ compositions: [older] })).status).toBe(200);
    await a.sync();

    const history = await sessionsOf(a).listSessions(legacy.id);
    const ids = history.map((session) => session.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(history.filter((session) => session.note === notes[2]!.note)).toHaveLength(1);
  });
});

describe("17. a session across midnight", () => {
  it("dated the start day, 70 minutes, is accepted at 00:20 UTC", async () => {
    server.setNow(new Date("2026-12-11T00:20:00.000Z"));
    const fixture = compositionFixtureToWire(buildComposition("stage_arrangement"), null);
    const wire = sessionFixtureToWire(
      buildSession("ended", {
        date: MIDNIGHT_SESSION.date,
        startedAt: MIDNIGHT_SESSION.startedAt,
        endedAt: MIDNIGHT_SESSION.endedAt,
        durationMinutes: MIDNIGHT_SESSION.durationMinutes,
      }),
      null,
    );
    const response = await pushRaw({ compositions: [fixture], compositionSessions: [wire] });
    expect(response.status).toBe(200);
    const [row] = await storedSessions();
    expect(row).toMatchObject({ date: "2026-12-10", duration_minutes: 70 });
  });
});

describe("18. the migration (SC-015)", () => {
  it(
    "up, down, up; then the previous release's writes keep every check",
    { timeout: 30_000 },
    async () => {
      const db = await createTestDatabase();
      try {
        await db.underSchemaLock(() => migration.down(db.db));
        await db.underSchemaLock(() => migration.up(db.db));
        const user = await createPostgresUserRepository(db.db).create({
          id: "20000000-0000-4000-8000-000000000228",
          email: "composition-migration@test.local",
          googleSub: null,
          createdAt: new Date(),
        });
        // The previous release's insert and upsert never name the new columns.
        const id = "c0000000-0000-4000-8000-000000000099";
        await db.db
          .insertInto("music_composition")
          .values({
            user_id: user.id,
            id,
            title: "Ancien",
            status: "idea",
            session_notes: JSON.stringify([]),
            fields_updated_at: JSON.stringify({ title: hlcAt("2026-12-01T10:00:00.000Z") }),
            server_updated_at: new Date().toISOString(),
          })
          .execute();
        await db.db
          .updateTable("music_composition")
          .set({ title: "Ancien, repris", status: "in_progress" })
          .where("id", "=", id)
          .execute();
        const row = await db.db
          .selectFrom("music_composition")
          .selectAll()
          .where("id", "=", id)
          .executeTakeFirstOrThrow();
        expect(row).toMatchObject({
          title: "Ancien, repris",
          stage: null,
          released_on: null,
          checklist: { done: [], own: [] },
          next_objective: null,
        });
        const tables = await sql<{ table_name: string }>`
          SELECT table_name FROM information_schema.tables
          WHERE table_schema = ${db.schema} AND table_name = 'music_composition_session'`.execute(
          db.db,
        );
        expect(tables.rows).toHaveLength(1);
      } finally {
        await db.destroy();
      }
    },
  );
});
