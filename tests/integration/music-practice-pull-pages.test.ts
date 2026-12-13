import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createIndexedDbMusicPracticeCompositionRepository } from "@/adapters/indexeddb/music-practice-composition-repository";
import { createIndexedDbMusicPracticeLogRepository } from "@/adapters/indexeddb/music-practice-log-repository";
import { musicCompositionToWire, type MusicComposition } from "@/domain/music-composition";
import type { PracticeLog } from "@/domain/practice-log";
import {
  MUSIC_PRACTICE_APP_URL,
  startMusicPracticeSyncServer,
  type MusicPracticeSyncServer,
} from "../helpers/music-practice-sync-devices";
import {
  SERVER_DAY_CASE,
  buildComposition,
  buildSession,
  compositionFixtureToWire,
  hlcAt,
  sessionFixtureToWire,
} from "../unit/music-practice/fixtures";

/**
 * 022 release 1 through the routes, the server merge and PostgreSQL (contract
 * composition-sync-api § Integration tests, cases 1–4): tolerant reads, per-table paging, the
 * server's Paris day, a strict push body. Pre-022 tabs keep working against this server.
 */

let server: MusicPracticeSyncServer;

beforeAll(async () => {
  server = await startMusicPracticeSyncServer("pages@music-practice.test");
});

afterAll(async () => {
  await server?.stop();
});

beforeEach(async () => {
  await server.clear();
});

const STAMP = hlcAt("2026-12-01T10:00:00.000Z");

function practiceLog(index: number): PracticeLog {
  const day = String((index % 28) + 1).padStart(2, "0");
  return {
    id: `77777777-7777-4777-8777-${String(index).padStart(12, "0")}`,
    practicedAt: `2026-11-${day}`,
    practiceKind: "structured",
    instrumentId: null,
    exerciseIds: [],
    learningPieceId: null,
    durationMinutes: 20,
    notes: `Séance ${index}`,
    deletedAt: null,
    fieldsUpdatedAt: { practicedAt: STAMP, notes: STAMP },
  };
}

function composition(index: number, overrides: Partial<MusicComposition> = {}): MusicComposition {
  return {
    ...buildComposition("legacy_in_progress"),
    id: `c0000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    title: `Morceau ${index}`,
    ...overrides,
  };
}

const TRACKING_KEYS = [
  "stage",
  "released_on",
  "checklist",
  "next_objective",
  "focus_pinned_at",
  "stall_reminded_on",
  "stall_snoozed_until",
];

/** Plays a release-2 server: every composition carries the seven new keys and their stamps. */
function asReleaseTwo(answer: Record<string, unknown>): Record<string, unknown> {
  const compositions = (answer.compositions as Record<string, unknown>[]).map((wire) => {
    const fixture = buildComposition("stage_arrangement");
    const releaseTwo = compositionFixtureToWire(fixture, null);
    const extra = Object.fromEntries(TRACKING_KEYS.map((key) => [key, releaseTwo[key]]));
    const stamps = Object.fromEntries(
      TRACKING_KEYS.flatMap((key) => {
        const stamp = releaseTwo.fields_updated_at[key];
        return stamp === undefined ? [] : [[key, stamp]];
      }),
    );
    return {
      ...wire,
      ...extra,
      fields_updated_at: { ...(wire.fields_updated_at as object), ...stamps },
    };
  });
  return {
    ...answer,
    compositions,
    compositionSessions: [sessionFixtureToWire(buildSession("running"))],
  };
}

async function pushRaw(body: unknown): Promise<Response> {
  return server.routesFetch(`${MUSIC_PRACTICE_APP_URL}/api/sync/music-practice/push`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function pullRaw(since: string | null): Promise<Record<string, unknown>> {
  const query = new URLSearchParams({ limit: "100" });
  if (since !== null) query.set("since", since);
  const response = await server.routesFetch(
    `${MUSIC_PRACTICE_APP_URL}/api/sync/music-practice/pull?${query.toString()}`,
  );
  return (await response.json()) as Record<string, unknown>;
}

const ids = (rows: unknown) => (rows as { id: string }[]).map((row) => row.id);

describe("1. a release-1 tab reads what a release-2 server sends (SC-007, release-1 part)", () => {
  it("stores compositions without the new keys and stamps, keeps nested entries, and syncs on", async () => {
    const a = await server.device("device-a");
    const noted = composition(1, {
      sessionNotes: [{ date: "2026-11-02", text: "Boucle de basse", mood: "calme" } as never],
      fieldsUpdatedAt: { title: STAMP, status: STAMP, sessionNotes: STAMP },
    });
    await createIndexedDbMusicPracticeCompositionRepository(a.db).upsert(noted, { enqueue: true });
    expect((await a.sync()).quarantined).toEqual([]);

    const b = await server.device("device-b", { pullAnswer: asReleaseTwo });
    expect((await b.sync()).quarantined).toEqual([]);

    const stored = await createIndexedDbMusicPracticeCompositionRepository(b.db).get(noted.id);
    expect(stored).toBeDefined();
    for (const key of [...TRACKING_KEYS, "releasedOn", "nextObjective", "focusPinnedAt"]) {
      expect(stored).not.toHaveProperty(key);
      expect(stored!.fieldsUpdatedAt).not.toHaveProperty(key);
    }
    expect(stored!.fieldsUpdatedAt).toEqual(noted.fieldsUpdatedAt);
    // The nested entry is kept, with what the later version wrote in it (loose, as 019).
    expect(stored!.sessionNotes).toEqual([
      { date: "2026-11-02", text: "Boucle de basse", mood: "calme" },
    ]);
    // The pull went through: its cursor is stored.
    expect(await b.musicPractice.compositionUseCases.listCompositions()).toHaveLength(1);

    // B renames it and pushes to the strict release-1 route: accepted, no stamp it cannot hold.
    await b.musicPractice.compositionUseCases.updateComposition(noted.id, { title: "Nuit claire" });
    expect((await b.sync()).quarantined).toEqual([]);
    const row = await server.testDb.db
      .selectFrom("music_composition")
      .select(["title", "fields_updated_at", "session_notes"])
      .where("id", "=", noted.id)
      .executeTakeFirstOrThrow();
    expect(row.title).toBe("Nuit claire");
    expect(Object.keys(row.fields_updated_at).sort()).toEqual(["session_notes", "status", "title"]);
    expect(row.session_notes).toEqual([
      { date: "2026-11-02", text: "Boucle de basse", mood: "calme" },
    ]);
  });
});

describe("2. per-table paging (SC-008, release-1 part)", () => {
  async function seedLogsAndCompositions() {
    const a = await server.device("device-a");
    const logs = createIndexedDbMusicPracticeLogRepository(a.db);
    const compositions = createIndexedDbMusicPracticeCompositionRepository(a.db);
    const logIds: string[] = [];
    // 120 logs, then 3 compositions changed in between, then 130 more logs: three pushes.
    for (let index = 0; index < 120; index++) {
      logIds.push((await logs.upsert(practiceLog(index), { enqueue: true })).id);
    }
    await a.sync();
    const compositionIds: string[] = [];
    for (const index of [1, 2, 3]) {
      compositionIds.push((await compositions.upsert(composition(index), { enqueue: true })).id);
    }
    await a.sync();
    for (let index = 120; index < 250; index++) {
      logIds.push((await logs.upsert(practiceLog(index), { enqueue: true })).id);
    }
    await a.sync();
    return { logIds, compositionIds };
  }

  it("pages 250 logs in three pulls, true, true, false; every row arrives, each log once", async () => {
    const { logIds, compositionIds } = await seedLogsAndCompositions();
    server.pulls.length = 0;

    const b = await server.device("device-b");
    await b.sync();

    expect(server.pulls.map((answer) => answer.hasMore)).toEqual([true, true, false]);
    const pulledLogIds = server.pulls.flatMap((answer) => ids(answer.logs));
    expect(pulledLogIds).toHaveLength(250);
    expect(new Set(pulledLogIds)).toEqual(new Set(logIds));
    const onB = await createIndexedDbMusicPracticeLogRepository(b.db).list();
    expect(new Set(onB.map((log) => log.id))).toEqual(new Set(logIds));
    const compositionsOnB = await createIndexedDbMusicPracticeCompositionRepository(b.db).list();
    expect(compositionsOnB.map((row) => row.id).sort()).toEqual([...compositionIds].sort());
  });

  it("each pushed row has its own server time, so no page ends inside a tie", async () => {
    await seedLogsAndCompositions();
    const stamps = await server.testDb.db
      .selectFrom("practice_log")
      .select("server_updated_at")
      .execute();
    const distinct = new Set(stamps.map((row) => new Date(row.server_updated_at).getTime()));
    expect(distinct.size).toBe(250);
  });

  it("a pre-022 tab (one page per run, no hasMore) still receives every row, run after run", async () => {
    const { logIds, compositionIds } = await seedLogsAndCompositions();
    // What the engine did before 022: one pull per run, keep the cursor when there is one.
    let cursor: string | null = null;
    const seenLogs = new Set<string>();
    const seenCompositions = new Set<string>();
    for (let run = 0; run < 4; run++) {
      const answer = await pullRaw(cursor);
      ids(answer.logs).forEach((id) => seenLogs.add(id));
      ids(answer.compositions).forEach((id) => seenCompositions.add(id));
      if (typeof answer.cursor === "string" && answer.cursor !== "") cursor = answer.cursor;
    }
    expect(seenLogs).toEqual(new Set(logIds));
    expect(seenCompositions).toEqual(new Set(compositionIds));
    // Caught up: the next run brings nothing new.
    const caughtUp = await pullRaw(cursor);
    expect(ids(caughtUp.logs)).toEqual([]);
    expect(caughtUp.hasMore).toBe(false);
  });
});

describe("3. the server's Paris day (§ 1c)", () => {
  it("at 23:30 UTC on 10 Dec, accepts last_worked_at = 11 Dec and refuses 13 Dec", async () => {
    server.setNow(new Date(SERVER_DAY_CASE.now));
    const accepted = composition(1, { lastWorkedAt: SERVER_DAY_CASE.parisToday });
    const response = await pushRaw({ compositions: [musicCompositionToWire(accepted)] });
    expect(response.status).toBe(200);

    const refused = composition(2, { lastWorkedAt: SERVER_DAY_CASE.firstRefused });
    const refusal = await pushRaw({ compositions: [musicCompositionToWire(refused)] });
    expect(refusal.status).toBe(422);
    expect(await refusal.json()).toEqual({
      errors: [
        expect.objectContaining({ id: refused.id, message: "date cannot be in the future" }),
      ],
    });

    const stored = await server.testDb.db.selectFrom("music_composition").select("id").execute();
    expect(stored.map((row) => row.id)).toEqual([accepted.id]);
  });

  it("a device finishing a composition just after midnight in Paris is not quarantined", async () => {
    server.setNow(new Date(SERVER_DAY_CASE.now));
    const a = await server.device("device-a");
    const finished = composition(3, {
      status: "finished",
      finishedAt: SERVER_DAY_CASE.parisToday,
      lastWorkedAt: SERVER_DAY_CASE.parisToday,
      fieldsUpdatedAt: { title: STAMP, status: STAMP, finishedAt: STAMP, lastWorkedAt: STAMP },
    });
    await createIndexedDbMusicPracticeCompositionRepository(a.db).upsert(finished, {
      enqueue: true,
    });
    expect((await a.sync()).quarantined).toEqual([]);
    expect(await createIndexedDbMusicPracticeCompositionRepository(a.db).outbox()).toEqual([]);
  });
});

describe("4. a strict push body (§ 1d)", () => {
  it("answers 400 to an unknown top-level key, and stores nothing of the batch", async () => {
    const response = await pushRaw({
      compositions: [musicCompositionToWire(composition(1))],
      compositionSessions: [sessionFixtureToWire(buildSession("ended"))],
    });
    expect(response.status).toBe(400);
    const stored = await server.testDb.db.selectFrom("music_composition").select("id").execute();
    expect(stored).toEqual([]);
  });

  it("a later client pushing sessions to this server keeps its outbox", async () => {
    const later = await server.device("device-later", {
      pushBody: (body) => ({
        ...body,
        compositionSessions: [sessionFixtureToWire(buildSession("ended"))],
      }),
    });
    const queued = composition(4);
    const repo = createIndexedDbMusicPracticeCompositionRepository(later.db);
    await repo.upsert(queued, { enqueue: true });

    const result = await later.sync();

    expect(result.quarantined).toEqual([]);
    expect(await repo.outbox()).toEqual([queued.id]);
    const stored = await server.testDb.db.selectFrom("music_composition").select("id").execute();
    expect(stored).toEqual([]);
  });
});
