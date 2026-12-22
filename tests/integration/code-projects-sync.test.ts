import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import * as migration from "../../db/migrations/0026_code_projects";
import { createPostgresCodeProjectsRepository } from "@/adapters/postgres/code-projects-repositories";
import { createPostgresMemoriesGrowthRepositories } from "@/adapters/postgres/memories-growth-repositories";
import { createPostgresUserRepository } from "@/adapters/postgres/user-repository";
import {
  createCodeProjectsSyncService,
  type CodeProjectsSyncService,
} from "@/application/server/code-projects-sync-service";
import { createMemoriesGrowthSyncService } from "@/application/server/memories-growth-sync-service";
import { SyncValidationError, type RowError } from "@/application/server/sync-service";
import { codeProjectToWire, type CodeProjectWire } from "@/domain/code-project";
import { codeProgressId, codeProgressToWire, type CodeProgressWire } from "@/domain/code-progress";
import { achievementToWire } from "@/domain/achievement";
import { souvenirToWire } from "@/domain/souvenir";
import { createTestDatabase, type TestDatabase } from "../helpers/postgres-test-db";
import { runningClock } from "../helpers/running-clock";
import { buildAchievement, buildSouvenir } from "../unit/memories-growth/fixtures";
import {
  DEVICE_ONE,
  DEVICE_TWO,
  PROJECT_ID,
  buildProgress,
  buildProject,
  projectWithLink,
  stampOn,
} from "../unit/code-projects/fixtures";

/** 020 contract § Tests, items 1–8. */

const NOW = new Date("2026-12-10T12:00:00.000Z");
const EMPTY = { projects: [] as CodeProjectWire[], progress: [] as CodeProgressWire[] };

let testDb: TestDatabase | undefined;
let sync: CodeProjectsSyncService;
let userA: string;
let userB: string;
let projectCounter = 0;

/** A fresh project id per test, so tests sharing the schema never collide. */
function nextProjectId(): string {
  projectCounter += 1;
  return `c0de0000-0000-4000-8000-${String(projectCounter).padStart(12, "0")}`;
}

async function progressWire(
  projectId: string,
  progressOn: string,
  overrides: Parameters<typeof buildProgress>[0] = {},
): Promise<CodeProgressWire> {
  return codeProgressToWire(await buildProgress({ projectId, progressOn, ...overrides }));
}

async function rejection(run: Promise<unknown>): Promise<RowError[]> {
  try {
    await run;
  } catch (error) {
    if (error instanceof SyncValidationError) return error.rowErrors;
    throw error;
  }
  throw new Error("expected a SyncValidationError");
}

async function countRows(table: "code_project" | "code_progress", userId: string) {
  const row = await testDb!.db
    .selectFrom(table)
    .select(sql<string>`count(*)`.as("count"))
    .where("user_id", "=", userId)
    .executeTakeFirstOrThrow();
  return Number(row.count);
}

describe("code-projects sync (020)", () => {
  beforeAll(async () => {
    testDb = await createTestDatabase();
    const users = createPostgresUserRepository(testDb.db);
    userA = (
      await users.create({
        id: "20000000-0000-4000-8000-000000000020",
        email: "code-projects-a@test.local",
        googleSub: null,
        createdAt: NOW,
      })
    ).id;
    userB = (
      await users.create({
        id: "20000000-0000-4000-8000-000000000021",
        email: "code-projects-b@test.local",
        googleSub: null,
        createdAt: NOW,
      })
    ).id;
    sync = createCodeProjectsSyncService({
      repository: createPostgresCodeProjectsRepository(testDb.db),
      now: runningClock(NOW),
    });
  });

  afterAll(async () => {
    await testDb?.destroy();
  });

  it("round-trips a project and a progress, then pulls nothing new from the cursor", async () => {
    const project = codeProjectToWire(
      projectWithLink({
        id: nextProjectId(),
        links: [{ kind: "item", id: "a7d10000-0000-4000-8000-000000000001" }],
        fieldsUpdatedAt: { name: stampOn(DEVICE_ONE, 1) },
      }),
    );
    const progress = await progressWire(project.id, "2026-12-10", {
      note: "refonte du login",
      fieldsUpdatedAt: { note: stampOn(DEVICE_ONE, 2) },
    });

    const pushed = await sync.push(userA, { projects: [project], progress: [progress] });
    expect(pushed.projects).toHaveLength(1);
    expect(pushed.progress).toHaveLength(1);

    const pulled = await sync.pull(userA, null, 100);
    expect(pulled.projects).toContainEqual({
      ...project,
      server_updated_at: pushed.projects[0]!.server_updated_at,
    });
    expect(pulled.progress).toContainEqual({
      ...progress,
      server_updated_at: pushed.progress[0]!.server_updated_at,
    });
    expect(pulled.hasMore).toBe(false);

    const again = await sync.pull(userA, pulled.cursor, 100);
    expect(again.projects).toEqual([]);
    expect(again.progress).toEqual([]);
  });

  it("isolates users: reads, progress on another's project, and a project id reused", async () => {
    const projectA = codeProjectToWire(buildProject({ id: nextProjectId(), name: "Projet de A" }));
    await sync.push(userA, { ...EMPTY, projects: [projectA] });

    const pulledB = await sync.pull(userB, null, 100);
    expect(pulledB.projects.map((row) => row.id)).not.toContain(projectA.id);

    const attach = await progressWire(projectA.id, "2026-12-09");
    const errors = await rejection(sync.push(userB, { ...EMPTY, progress: [attach] }));
    expect(errors).toEqual([{ index: 0, id: attach.id, message: "project_id not found" }]);
    expect(await countRows("code_progress", userB)).toBe(0);

    const sameIdForB = codeProjectToWire(buildProject({ id: projectA.id, name: "Projet de B" }));
    await sync.push(userB, { ...EMPTY, projects: [sameIdForB] });
    const ofB = (await sync.pull(userB, null, 100)).projects.find((row) => row.id === projectA.id);
    const ofA = (await sync.pull(userA, null, 100)).projects.find((row) => row.id === projectA.id);
    expect(ofB?.name).toBe("Projet de B");
    expect(ofA?.name).toBe("Projet de A");
  });

  it("merges the same day recorded on two devices into one row", async () => {
    const project = codeProjectToWire(buildProject({ id: nextProjectId() }));
    await sync.push(userA, { ...EMPTY, projects: [project] });

    const fromOne = await progressWire(project.id, "2026-12-08", {
      createdAt: "2026-12-08T20:00:00.000Z",
      fieldsUpdatedAt: {
        projectId: stampOn(DEVICE_ONE, 10),
        progressOn: stampOn(DEVICE_ONE, 10),
        note: stampOn(DEVICE_ONE, 10),
        deletedAt: stampOn(DEVICE_ONE, 10),
      },
    });
    const fromTwo = await progressWire(project.id, "2026-12-08", {
      createdAt: "2026-12-08T21:30:00.000Z",
      fieldsUpdatedAt: {
        projectId: stampOn(DEVICE_TWO, 11),
        progressOn: stampOn(DEVICE_TWO, 11),
        note: stampOn(DEVICE_TWO, 11),
        deletedAt: stampOn(DEVICE_TWO, 11),
      },
    });
    expect(fromOne.id).toBe(fromTwo.id);
    await sync.push(userA, { ...EMPTY, progress: [fromOne] });
    await sync.push(userA, { ...EMPTY, progress: [fromTwo] });

    const rowsOfDay = async () =>
      (await sync.pull(userA, null, 500)).progress.filter((row) => row.id === fromOne.id);
    expect(await rowsOfDay()).toHaveLength(1);

    // A later removal wins over the earlier creation…
    const removed = {
      ...fromOne,
      deleted_at: "2026-12-09T08:00:00.000Z",
      fields_updated_at: { ...fromOne.fields_updated_at, deleted_at: stampOn(DEVICE_ONE, 30) },
    };
    await sync.push(userA, { ...EMPTY, progress: [removed] });
    // …and a note stamped later than that removal survives it (fields merge independently).
    const noted = {
      ...fromTwo,
      note: "refonte du login",
      fields_updated_at: { ...fromTwo.fields_updated_at, note: stampOn(DEVICE_TWO, 40) },
    };
    await sync.push(userA, { ...EMPTY, progress: [noted] });

    const [row] = await rowsOfDay();
    expect(row?.deleted_at).toBe("2026-12-09T08:00:00.000Z");
    expect(row?.note).toBe("refonte du login");
  });

  it("rejects rows that break a rule and writes nothing of the batch", async () => {
    const project = codeProjectToWire(buildProject({ id: nextProjectId() }));
    const good = await progressWire(project.id, "2026-12-01");
    const before = {
      projects: await countRows("code_project", userA),
      progress: await countRows("code_progress", userA),
    };

    const randomId = { ...(await progressWire(project.id, "2026-12-02")), id: nextProjectId() };
    expect(
      await rejection(sync.push(userA, { projects: [project], progress: [good, randomId] })),
    ).toEqual([{ index: 1, id: randomId.id, message: "id does not match project and day" }]);

    const twoDaysAhead = await progressWire(project.id, "2026-12-12");
    expect(
      await rejection(sync.push(userA, { projects: [project], progress: [twoDaysAhead] })),
    ).toEqual([{ index: 0, id: twoDaysAhead.id, message: "progress_on is in the future" }]);

    const longNote = await progressWire(project.id, "2026-12-03", { note: "x".repeat(281) });
    expect(
      await rejection(sync.push(userA, { projects: [project], progress: [longNote] })),
    ).toHaveLength(1);

    const badUrl = { ...project, url: "javascript:alert(1)" };
    expect(await rejection(sync.push(userA, { ...EMPTY, projects: [badUrl] }))).toEqual([
      { index: 0, id: project.id, message: "invalid url" },
    ]);

    const tooManyLinks = {
      ...project,
      links: Array.from({ length: 21 }, (_, n) => ({
        kind: "item" as const,
        id: `a7d10000-0000-4000-8000-${String(n).padStart(12, "0")}`,
      })),
    };
    expect(await rejection(sync.push(userA, { ...EMPTY, projects: [tooManyLinks] }))).toHaveLength(
      1,
    );

    const withUserId = { ...project, user_id: userB } as unknown as CodeProjectWire;
    expect(await rejection(sync.push(userA, { ...EMPTY, projects: [withUserId] }))).toEqual([
      { index: 0, id: project.id, message: "user_id must not be present" },
    ]);

    expect(await countRows("code_project", userA)).toBe(before.projects);
    expect(await countRows("code_progress", userA)).toBe(before.progress);
  });

  it("accepts the day after the server's UTC date (devices east of UTC)", async () => {
    const project = codeProjectToWire(buildProject({ id: nextProjectId() }));
    const tomorrowUtc = await progressWire(project.id, "2026-12-11");
    const pushed = await sync.push(userA, { projects: [project], progress: [tomorrowUtc] });
    expect(pushed.progress.map((row) => row.progress_on)).toEqual(["2026-12-11"]);
  });

  it("takes a project and its progress in one batch, not a progress before its project", async () => {
    const project = codeProjectToWire(buildProject({ id: nextProjectId() }));
    const first = await progressWire(project.id, "2026-12-05");
    const alone = await progressWire(project.id, "2026-12-06");

    const errors = await rejection(sync.push(userA, { ...EMPTY, progress: [alone] }));
    expect(errors[0]?.message).toBe("project_id not found");

    const pushed = await sync.push(userA, { projects: [project], progress: [first] });
    expect(pushed.progress).toHaveLength(1);
    const later = await sync.push(userA, { ...EMPTY, progress: [alone] });
    expect(later.progress).toHaveLength(1);
  });

  it("never lets a stored progress change its project or day", async () => {
    const project = codeProjectToWire(buildProject({ id: nextProjectId() }));
    await sync.push(userA, { ...EMPTY, projects: [project] });
    // A forged row under the id of another day (only reachable by writing around the service).
    const id = await codeProgressId(project.id, "2026-11-20");
    await testDb!.db
      .insertInto("code_progress")
      .values({
        user_id: userA,
        id,
        project_id: project.id,
        progress_on: "2026-11-21",
        note: null,
        created_at: NOW,
        deleted_at: null,
        fields_updated_at: JSON.stringify({}),
        server_updated_at: NOW,
      })
      .execute();
    const legit = await progressWire(project.id, "2026-11-20");
    expect(await rejection(sync.push(userA, { ...EMPTY, progress: [legit] }))).toEqual([
      { index: 0, id, message: "progress identity is immutable" },
    ]);
  });

  it("pages progress with a small limit and skips no row", async () => {
    const project = codeProjectToWire(buildProject({ id: nextProjectId() }));
    const rows = await Promise.all(
      ["2026-10-01", "2026-10-02", "2026-10-03"].map((day) => progressWire(project.id, day)),
    );
    await sync.push(userB, { projects: [project], progress: rows });

    const seenProgress = new Set<string>();
    const seenProjects = new Set<string>();
    let since: string | null = null;
    for (let page = 0; page < 10; page++) {
      const pulled = await sync.pull(userB, since, 2);
      pulled.progress.forEach((row) => seenProgress.add(row.id));
      pulled.projects.forEach((row) => seenProjects.add(row.id));
      since = pulled.cursor;
      if (!pulled.hasMore) break;
    }
    for (const row of rows) expect(seenProgress).toContain(row.id);
    expect(seenProjects).toContain(project.id);
  });
});

describe("souvenir and réalisation links to a project (020 contract test 7)", () => {
  // Its own database, migrated from scratch: as slow as the migration test below.
  it(
    "stores and pulls a souvenir and a manual réalisation linking a project",
    { timeout: 30_000 },
    async () => {
      const db = await createTestDatabase();
      try {
        const user = await createPostgresUserRepository(db.db).create({
          id: "20000000-0000-4000-8000-000000000007",
          email: "code-projects-links@test.local",
          googleSub: null,
          createdAt: NOW,
        });
        const memories = createMemoriesGrowthSyncService({
          ...createPostgresMemoriesGrowthRepositories(db.db),
          now: () => NOW,
        });
        const link = { kind: "code_project" as const, id: PROJECT_ID };
        await memories.push(user.id, {
          souvenirs: [souvenirToWire(buildSouvenir({ links: [link] }))],
          goals: [],
          goalCheckins: [],
          achievements: [
            achievementToWire(
              buildAchievement({
                id: "d1111111-2222-4333-8444-000000000020",
                origin: "manual",
                ruleId: null,
                ruleVersion: null,
                threshold: null,
                title: "Mise en ligne",
                links: [link],
              }),
            ),
          ],
        });
        const pulled = await memories.pull(user.id, null, 100);
        expect(pulled.souvenirs[0]?.links).toEqual([link]);
        expect(pulled.achievements[0]?.links).toEqual([link]);
      } finally {
        await db.destroy();
      }
    },
  );
});

describe("migration 0026_code_projects", () => {
  it(
    "goes down and up again, and the older channels keep answering",
    { timeout: 30_000 },
    async () => {
      const db = await createTestDatabase();
      try {
        await db.underSchemaLock(() => migration.down(db.db));
        const tables = async () =>
          (
            await sql<{ table_name: string }>`
            SELECT table_name FROM information_schema.tables
            WHERE table_schema = ${db.schema} AND table_name LIKE 'code_%'`.execute(db.db)
          ).rows.map((row) => row.table_name);
        expect(await tables()).toEqual([]);
        await db.underSchemaLock(() => migration.up(db.db));
        expect((await tables()).sort()).toEqual(["code_progress", "code_project"]);

        const users = createPostgresUserRepository(db.db);
        const user = await users.create({
          id: "20000000-0000-4000-8000-000000000027",
          email: "code-projects-migration@test.local",
          googleSub: null,
          createdAt: NOW,
        });
        const memories = createMemoriesGrowthSyncService({
          ...createPostgresMemoriesGrowthRepositories(db.db),
          now: () => NOW,
        });
        await memories.push(user.id, {
          souvenirs: [souvenirToWire(buildSouvenir())],
          goals: [],
          goalCheckins: [],
          achievements: [],
        });
        expect((await memories.pull(user.id, null, 100)).souvenirs).toHaveLength(1);
      } finally {
        await db.destroy();
      }
    },
  );
});
