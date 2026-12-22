import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createPostgresUserRepository } from "@/adapters/postgres/user-repository";
import { loadConfig } from "@/composition/config";
import { createServerContainer, type ServerContainer } from "@/composition/server";
import { bookQuoteToWire, newBookQuote } from "@/domain/book-quote";
import { codeProgressToWire } from "@/domain/code-progress";
import { codeProjectToWire } from "@/domain/code-project";
import { cookbookToWire, newCookbook } from "@/domain/cookbook";
import { djSetToWire } from "@/domain/dj-set";
import { fitnessSessionTemplateToWire } from "@/domain/fitness/session-template";
import { fitnessWorkoutLogToWire } from "@/domain/fitness/workout-log";
import { goalToWire } from "@/domain/goal";
import { movieQuoteToWire, newMovieQuote } from "@/domain/movie-quote";
import { musicCompositionToWire } from "@/domain/music-composition";
import { personToWire } from "@/domain/person";
import { placeToWire } from "@/domain/place";
import { plantToWire } from "@/domain/plant";
import { readingDayToWire } from "@/domain/reading-day";
import { souvenirToWire } from "@/domain/souvenir";
import { vegetableCultureToWire } from "@/domain/vegetable-culture";
import { createHoldableDatabase, type HoldableDatabase } from "../helpers/held-commits";
import { createTestDatabase, type TestDatabase } from "../helpers/postgres-test-db";
import { makeServerItemWire } from "../helpers/server-item-wire";
import { buildProgress, buildProject } from "../unit/code-projects/fixtures";
import { template, workoutLog } from "../unit/fitness/fixtures";
import { buildGoal, buildSouvenir } from "../unit/memories-growth/fixtures";
import { buildDjSet, buildMusicComposition } from "../unit/music-practice/fixtures";
import { buildPerson, buildPlace } from "../unit/people-places/fixtures";
import { buildPlant } from "../unit/plants-garden/fixtures";
import { buildReadingDay } from "../unit/reading-days/fixtures";

/**
 * A row gets its server time before its transaction commits. A pull landing in between used to
 * read a later row, move the device's cursor past the invisible one, and leave it behind for good.
 *
 * Three processes on one real PostgreSQL schema, each with its own services, clock and pool: the
 * phone, whose COMMIT the test holds, the laptop, and the tablet that pulls.
 */

const NOW = "2026-12-20T10:00:00.000Z";

let testDb: TestDatabase;
let phoneDb: HoldableDatabase;
let laptopDb: HoldableDatabase;
let tabletDb: HoldableDatabase;
let phone: ServerContainer;
let laptop: ServerContainer;
let tablet: ServerContainer;

function container(database: HoldableDatabase): ServerContainer {
  const config = loadConfig({
    DATABASE_URL: "postgres://unused@localhost/unused",
    APP_URL: "http://muni.test",
    SMTP_HOST: "localhost",
    SMTP_PORT: "1025",
    SMTP_FROM: "muni@muni.test",
    COVER_FETCHER: "fixture",
  });
  return createServerContainer(config, database);
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  phoneDb = createHoldableDatabase(testDb.schema);
  laptopDb = createHoldableDatabase(testDb.schema);
  tabletDb = createHoldableDatabase(testDb.schema);
  phone = container(phoneDb);
  laptop = container(laptopDb);
  tablet = container(tabletDb);
});

afterAll(async () => {
  await Promise.all([phoneDb?.destroy(), laptopDb?.destroy(), tabletDb?.destroy()]);
  await testDb?.destroy();
});

async function newAccount(): Promise<string> {
  const id = randomUUID();
  await createPostgresUserRepository(testDb.db).create({
    id,
    email: `${id}@muni.test`,
    googleSub: null,
    createdAt: new Date(NOW),
  });
  return id;
}

/** What one push sends, and the ids a pull must give back for it. */
type Push = { ids: string[]; run(server: ServerContainer): Promise<unknown> };
type Pulled = { ids: string[]; cursor: string };
/** A push body and the id of the row it carries. */
type Sent<Body> = [body: Body, id: string];

type Case = {
  group: string;
  tables: "one table" | "two tables";
  /** The phone's push (`early`) takes its server time first and commits last. */
  prepare(userId: string): Promise<{ early: Push; late: Push }>;
  pull(server: ServerContainer, userId: string, since: string | null): Promise<Pulled>;
};

/** The ids of every table of a pull answer. */
function idsOf(answer: Record<string, unknown>): string[] {
  return Object.values(answer)
    .filter((value): value is { id: string }[] => Array.isArray(value))
    .flat()
    .map((row) => row.id);
}

/** A group whose service takes `push(userId, body)` and answers its tables and a cursor. */
function groupCase<Body>(input: {
  group: string;
  tables: Case["tables"];
  service(server: ServerContainer): {
    push(userId: string, body: Body): Promise<unknown>;
    pull(userId: string, since: string | null, limit: number): Promise<{ cursor: string }>;
  };
  bodies(userId: string): Promise<{ early: Sent<NoInfer<Body>>; late: Sent<NoInfer<Body>> }>;
}): Case {
  return {
    group: input.group,
    tables: input.tables,
    async prepare(userId) {
      const { early, late } = await input.bodies(userId);
      const push = ([body, id]: Sent<Body>): Push => ({
        ids: [id],
        run: (server) => input.service(server).push(userId, body),
      });
      return { early: push(early), late: push(late) };
    },
    async pull(server, userId, since) {
      const answer = await input.service(server).pull(userId, since, 100);
      return { ids: idsOf(answer), cursor: answer.cursor };
    },
  };
}

const NO_FITNESS = {
  sessionTemplates: [],
  scheduledSessions: [],
  workoutLogs: [],
  skipRecords: [],
  settings: [],
};
const NO_PLANTS = { plants: [], careEvents: [], careProfiles: [], cultures: [], milestones: [] };
const NO_MEMORIES = { souvenirs: [], goals: [], goalCheckins: [], achievements: [] };

const itemRow = () => makeServerItemWire({ id: randomUUID() });
const compositionRow = () => musicCompositionToWire(buildMusicComposition({ id: randomUUID() }));
const workoutRow = () => fitnessWorkoutLogToWire(workoutLog({ id: randomUUID() }));
const plantRow = () => plantToWire(buildPlant({ id: randomUUID() }));
const souvenirRow = () => souvenirToWire(buildSouvenir({ id: randomUUID() }));
const personRow = () => personToWire(buildPerson({ id: randomUUID() }));

const CASES: Case[] = [
  groupCase({
    group: "items",
    tables: "one table",
    service: (server) => server.sync,
    bodies: async () => {
      const [a, b] = [itemRow(), itemRow()];
      return { early: [[a], a.id], late: [[b], b.id] };
    },
  }),
  groupCase({
    group: "music practice",
    tables: "one table",
    service: (server) => server.musicPracticeSync,
    bodies: async () => {
      const [a, b] = [compositionRow(), compositionRow()];
      return { early: [{ compositions: [a] }, a.id], late: [{ compositions: [b] }, b.id] };
    },
  }),
  groupCase({
    group: "music practice",
    tables: "two tables",
    service: (server) => server.musicPracticeSync,
    bodies: async () => {
      const a = compositionRow();
      const b = djSetToWire(buildDjSet({ id: randomUUID() }));
      return { early: [{ compositions: [a] }, a.id], late: [{ djSets: [b] }, b.id] };
    },
  }),
  groupCase({
    group: "fitness",
    tables: "one table",
    service: (server) => server.fitnessSync,
    bodies: async () => {
      const [a, b] = [workoutRow(), workoutRow()];
      return {
        early: [{ ...NO_FITNESS, workoutLogs: [a] }, a.id],
        late: [{ ...NO_FITNESS, workoutLogs: [b] }, b.id],
      };
    },
  }),
  groupCase({
    group: "fitness",
    tables: "two tables",
    service: (server) => server.fitnessSync,
    bodies: async () => {
      const a = fitnessSessionTemplateToWire({ ...template(), id: randomUUID() });
      const b = workoutRow();
      return {
        early: [{ ...NO_FITNESS, sessionTemplates: [a] }, a.id],
        late: [{ ...NO_FITNESS, workoutLogs: [b] }, b.id],
      };
    },
  }),
  groupCase({
    group: "memories and growth",
    tables: "one table",
    service: (server) => server.memoriesGrowthSync,
    bodies: async () => {
      const [a, b] = [souvenirRow(), souvenirRow()];
      return {
        early: [{ ...NO_MEMORIES, souvenirs: [a] }, a.id],
        late: [{ ...NO_MEMORIES, souvenirs: [b] }, b.id],
      };
    },
  }),
  groupCase({
    group: "memories and growth",
    tables: "two tables",
    service: (server) => server.memoriesGrowthSync,
    bodies: async () => {
      const a = souvenirRow();
      const b = goalToWire(buildGoal({ id: randomUUID() }));
      return {
        early: [{ ...NO_MEMORIES, souvenirs: [a] }, a.id],
        late: [{ ...NO_MEMORIES, goals: [b] }, b.id],
      };
    },
  }),
  groupCase({
    group: "people and places",
    tables: "one table",
    service: (server) => server.peoplePlacesSync,
    bodies: async () => {
      const [a, b] = [personRow(), personRow()];
      return { early: [{ persons: [a] }, a.id], late: [{ persons: [b] }, b.id] };
    },
  }),
  groupCase({
    group: "people and places",
    tables: "two tables",
    service: (server) => server.peoplePlacesSync,
    bodies: async () => {
      const a = personRow();
      const b = placeToWire(buildPlace({ id: randomUUID() }));
      return { early: [{ persons: [a] }, a.id], late: [{ places: [b] }, b.id] };
    },
  }),
  groupCase({
    group: "code projects",
    tables: "two tables",
    service: (server) => server.codeProjectsSync,
    bodies: async (userId) => {
      const project = codeProjectToWire(buildProject({ id: randomUUID() }));
      await laptop.codeProjectsSync.push(userId, { projects: [project], progress: [] });
      const a = codeProgressToWire(await buildProgress({ projectId: project.id }));
      const b = codeProjectToWire(buildProject({ id: randomUUID() }));
      return {
        early: [{ projects: [], progress: [a] }, a.id],
        late: [{ projects: [b], progress: [] }, b.id],
      };
    },
  }),
  groupCase({
    group: "reading days",
    tables: "one table",
    service: (server) => server.readingDaysSync,
    bodies: async () => {
      const bookId = randomUUID();
      const a = readingDayToWire(await buildReadingDay({ bookId, readOn: "2026-12-15" }));
      const b = readingDayToWire(await buildReadingDay({ bookId, readOn: "2026-12-16" }));
      return { early: [{ days: [a] }, a.id], late: [{ days: [b] }, b.id] };
    },
  }),
  groupCase({
    group: "cookbooks",
    tables: "one table",
    service: (server) => server.cookbookSync,
    bodies: async () => {
      const row = (title: string) =>
        cookbookToWire(newCookbook({ id: randomUUID(), title, createdAt: NOW }));
      const [a, b] = [row("Simple"), row("Plenty")];
      return { early: [[a], a.id], late: [[b], b.id] };
    },
  }),
  groupCase({
    group: "book quotes",
    tables: "one table",
    service: (server) => server.bookQuoteSync,
    bodies: async (userId) => {
      // One book each: two quotes of one book wait for each other on its row.
      const parents = [0, 1].map(() =>
        makeServerItemWire({ id: randomUUID(), item: { type: "book", status: "reading" } }),
      );
      await laptop.sync.push(userId, parents);
      const row = (text: string, parent: number) =>
        bookQuoteToWire(
          newBookQuote({ id: randomUUID(), bookItemId: parents[parent]!.id, text, createdAt: NOW }),
        );
      const [a, b] = [row("Un", 0), row("Deux", 1)];
      return { early: [[a], a.id], late: [[b], b.id] };
    },
  }),
  groupCase({
    group: "movie quotes",
    tables: "one table",
    service: (server) => server.movieQuoteSync,
    bodies: async (userId) => {
      // One movie each: two quotes of one movie wait for each other on its row.
      const parents = [0, 1].map(() =>
        makeServerItemWire({ id: randomUUID(), item: { type: "movie", status: "watched" } }),
      );
      await laptop.sync.push(userId, parents);
      const row = (text: string, parent: number) =>
        movieQuoteToWire(
          newMovieQuote({
            id: randomUUID(),
            movieItemId: parents[parent]!.id,
            text,
            createdAt: NOW,
          }),
        );
      const [a, b] = [row("Un", 0), row("Deux", 1)];
      return { early: [[a], a.id], late: [[b], b.id] };
    },
  }),
  groupCase({
    group: "plants and garden",
    tables: "one table",
    service: (server) => server.plantsGardenSync,
    bodies: async () => {
      const [a, b] = [plantRow(), plantRow()];
      return {
        early: [{ ...NO_PLANTS, plants: [a] }, a.id],
        late: [{ ...NO_PLANTS, plants: [b] }, b.id],
      };
    },
  }),
  groupCase({
    group: "plants and garden",
    tables: "two tables",
    service: (server) => server.plantsGardenSync,
    bodies: async () => {
      const a = plantRow();
      const b = vegetableCultureToWire({
        id: randomUUID(),
        title: "Tomates",
        locationNote: null,
        variety: null,
        notes: null,
        plantId: null,
        deletedAt: null,
        fieldsUpdatedAt: { title: `${Date.parse(NOW)}-0-dev` },
      });
      return {
        early: [{ ...NO_PLANTS, plants: [a] }, a.id],
        late: [{ ...NO_PLANTS, cultures: [b] }, b.id],
      };
    },
  }),
];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("a pull that lands while a push is committing", () => {
  it.each(CASES)("$group ($tables): the row being committed reaches the device", async (group) => {
    const userId = await newAccount();
    const { early, late } = await group.prepare(userId);

    const held = phoneDb.hold();
    const earlyPush = early.run(phone);
    await held.reached;
    await wait(5);
    // Commits first when nothing makes it wait for the phone's.
    const latePush = late.run(laptop);
    await Promise.race([latePush, wait(150)]);

    // The early row has its server time, older than the late row's, and is not visible yet.
    const firstPull = group.pull(tablet, userId, null);
    await Promise.race([firstPull, wait(150)]);
    held.release();
    await Promise.all([earlyPush, latePush]);

    const first = await firstPull;
    const second = await group.pull(tablet, userId, first.cursor || null);
    const received = new Set([...first.ids, ...second.ids]);
    for (const id of [...early.ids, ...late.ids]) expect(received).toContain(id);

    // Caught up: nothing is sent again.
    await wait(2);
    const third = await group.pull(tablet, userId, second.cursor || null);
    expect(third).toEqual({ ids: [], cursor: second.cursor });
  });

  it("makes neither another account nor another group wait", async () => {
    const [userId, neighbour] = [await newAccount(), await newAccount()];
    const held = phoneDb.hold();
    const push = phone.sync.push(userId, [itemRow()]);
    await held.reached;

    // Would hang here: the phone's push commits only after both answers.
    expect((await tablet.sync.pull(neighbour, null, 100)).items).toEqual([]);
    expect((await tablet.musicPracticeSync.pull(userId, null, 100)).compositions).toEqual([]);
    held.release();
    await push;
  });

  it("lets more pushes than the pool has connections through, each waiting with its own", async () => {
    const userId = await newAccount();
    const pushes = Array.from({ length: 12 }, () =>
      laptop.musicPracticeSync.push(userId, {
        compositions: [compositionRow()],
        djSets: [djSetToWire(buildDjSet({ id: randomUUID() }))],
      }),
    );
    const pull = laptop.musicPracticeSync.pull(userId, null, 100);
    await Promise.all([...pushes, pull]);
    const all = await laptop.musicPracticeSync.pull(userId, null, 100);
    expect([all.compositions.length, all.djSets.length]).toEqual([12, 12]);
  });

  it("does not hold up the pull after a push that failed", async () => {
    const userId = await newAccount();
    const row = compositionRow();
    // The database refuses it after the lock was taken: no such account.
    await expect(
      phone.musicPracticeSync.push(randomUUID(), { compositions: [row] }),
    ).rejects.toThrow();
    await phone.musicPracticeSync.push(userId, { compositions: [row] });
    expect((await tablet.musicPracticeSync.pull(userId, null, 100)).compositions).toHaveLength(1);
  });
});

/**
 * Two devices create the same row (its id comes from its content, as a project's day) and push it
 * at once. Each used to find no stored row, and the second overwrote the first without a merge.
 */
describe("two devices pushing the same new row at once", () => {
  const at = (minute: number, device: string) => `${Date.parse(NOW) + minute * 60_000}-0-${device}`;

  async function pushBoth(first: () => Promise<unknown>, second: () => Promise<unknown>) {
    const held = phoneDb.hold();
    const firstPush = first();
    await held.reached;
    const secondPush = second();
    await wait(100);
    held.release();
    await Promise.all([firstPush, secondPush]);
  }

  it("code projects: keeps the note one of them wrote", async () => {
    const userId = await newAccount();
    const project = codeProjectToWire(buildProject({ id: randomUUID() }));
    await laptop.codeProjectsSync.push(userId, { projects: [project], progress: [] });
    const day = await buildProgress({ projectId: project.id });
    const withNote = codeProgressToWire({
      ...day,
      note: "refonte du login",
      fieldsUpdatedAt: { note: at(1, "phone") },
    });
    await pushBoth(
      () => phone.codeProjectsSync.push(userId, { projects: [], progress: [withNote] }),
      () =>
        laptop.codeProjectsSync.push(userId, { projects: [], progress: [codeProgressToWire(day)] }),
    );
    const { progress } = await tablet.codeProjectsSync.pull(userId, null, 100);
    expect(progress).toMatchObject([{ note: "refonte du login" }]);
  });

  it("reading days: keeps the page one of them wrote", async () => {
    const userId = await newAccount();
    const day = await buildReadingDay({ bookId: randomUUID() });
    const withPage = readingDayToWire({
      ...day,
      page: 212,
      fieldsUpdatedAt: { ...day.fieldsUpdatedAt, page: at(1, "phone") },
    });
    await pushBoth(
      () => phone.readingDaysSync.push(userId, { days: [withPage] }),
      () => laptop.readingDaysSync.push(userId, { days: [readingDayToWire(day)] }),
    );
    const { days } = await tablet.readingDaysSync.pull(userId, null, 100);
    expect(days).toMatchObject([{ page: 212 }]);
  });

  it("people and places: keeps the note one of them wrote", async () => {
    const userId = await newAccount();
    const person = buildPerson({ id: randomUUID() });
    const withNote = personToWire({
      ...person,
      note: "Ma sœur",
      fieldsUpdatedAt: { ...person.fieldsUpdatedAt, note: at(1, "phone") },
    });
    await pushBoth(
      () => phone.peoplePlacesSync.push(userId, { persons: [withNote] }),
      () => laptop.peoplePlacesSync.push(userId, { persons: [personToWire(person)] }),
    );
    const { persons } = await tablet.peoplePlacesSync.pull(userId, null, 100);
    expect(persons).toMatchObject([{ note: "Ma sœur" }]);
  });
});

describe("a device pulling a group with more rows than a page", () => {
  const cookbook = (n: number) =>
    cookbookToWire(newCookbook({ id: randomUUID(), title: `Livre ${n}`, createdAt: NOW }));
  const GROUPS: {
    group: string;
    table: "items" | "cookbooks" | "plant";
    push(userId: string, count: number): Promise<{ id: string }[]>;
    pull: Case["pull"];
  }[] = [
    {
      group: "items",
      table: "items",
      push: (userId, count) => laptop.sync.push(userId, Array.from({ length: count }, itemRow)),
      pull: async (server, userId, since) => {
        const answer = await server.sync.pull(userId, since, 10);
        return { ids: idsOf(answer), cursor: answer.cursor };
      },
    },
    {
      group: "cookbooks",
      table: "cookbooks",
      push: (userId, count) =>
        laptop.cookbookSync.push(
          userId,
          Array.from({ length: count }, (_, n) => cookbook(n)),
        ),
      pull: async (server, userId, since) => {
        const answer = await server.cookbookSync.pull(userId, since, 10);
        return { ids: idsOf(answer), cursor: answer.cursor };
      },
    },
    {
      group: "plants and garden",
      table: "plant",
      push: async (userId, count) =>
        (
          await laptop.plantsGardenSync.push(userId, {
            ...NO_PLANTS,
            plants: Array.from({ length: count }, plantRow),
          })
        ).plants,
      pull: async (server, userId, since) => {
        const answer = await server.plantsGardenSync.pull(userId, since, 10);
        return { ids: idsOf(answer), cursor: answer.cursor };
      },
    },
  ];

  /** Pulls as the client does until a short page; fails rather than turn for ever. */
  async function pullAll(group: (typeof GROUPS)[number], userId: string): Promise<string[]> {
    const received: string[] = [];
    let since: string | null = null;
    for (let page = 0; page < 20; page++) {
      const { ids, cursor } = await group.pull(tablet, userId, since);
      received.push(...ids);
      since = cursor || null;
      if (ids.length < 10) return received;
    }
    throw new Error("the pull never ends");
  }

  it.each(GROUPS)("$group: receives each row once, page after page", async (group) => {
    const userId = await newAccount();
    const rows = await group.push(userId, 25);
    const received = await pullAll(group, userId);
    expect(received.toSorted()).toEqual(rows.map((row) => row.id).toSorted());
  });

  it.each(GROUPS)("$group: receives rows that share a server time", async (group) => {
    const userId = await newAccount();
    const rows = await group.push(userId, 33);
    // As rows were stamped before: 5, then 12 at once, then the rest three by three.
    await sql`
      update ${sql.table(group.table)} as t
      set server_updated_at = ${NOW}::timestamptz + interval '1 millisecond'
        * case when r.n <= 5 then r.n when r.n <= 17 then 10 else 20 + r.n / 3 end
      from (
        select id, row_number() over (order by server_updated_at) as n
        from ${sql.table(group.table)} where user_id = ${userId}
      ) as r
      where t.user_id = ${userId} and t.id = r.id
    `.execute(testDb.db);
    const received = new Set(await pullAll(group, userId));
    expect(rows.filter((row) => !received.has(row.id))).toEqual([]);
  });
});

describe("devices pushing while another pulls page after page", () => {
  it("lose no row, whatever the order of the commits", async () => {
    const userId = await newAccount();
    const sent = new Set<string>();
    const received = new Set<string>();
    const delay = () => Math.random() * 12;
    phoneDb.delayCommits(delay);
    laptopDb.delayCommits(delay);

    const pushes = async (server: ServerContainer) => {
      for (let n = 0; n < 25; n++) {
        const composition = compositionRow();
        const djSet = djSetToWire(buildDjSet({ id: randomUUID() }));
        const item = itemRow();
        await Promise.all([
          server.musicPracticeSync.push(userId, { compositions: [composition], djSets: [djSet] }),
          server.sync.push(userId, [item]),
        ]);
        for (const row of [composition, djSet, item]) sent.add(row.id);
      }
    };

    let [musicCursor, itemCursor]: [string | null, string | null] = [null, null];
    /** As the client does: small pages, the cursor kept after each one. */
    const pullOnce = async () => {
      const [music, items] = await Promise.all([
        tablet.musicPracticeSync.pull(userId, musicCursor, 4),
        tablet.sync.pull(userId, itemCursor, 4),
      ]);
      for (const id of [...idsOf(music), ...idsOf(items)]) received.add(id);
      musicCursor = music.cursor || musicCursor;
      itemCursor = items.cursor || itemCursor;
      return music.hasMore || items.items.length === 4;
    };

    let pushing = true;
    const writers = Promise.all([pushes(phone), pushes(phone), pushes(laptop)]).finally(() => {
      pushing = false;
      phoneDb.delayCommits(null);
      laptopDb.delayCommits(null);
    });
    while (pushing) await pullOnce();
    await writers;
    while (await pullOnce());

    expect([...sent].filter((id) => !received.has(id))).toEqual([]);
    expect(sent.size).toBe(225);
  }, 20_000);
});
