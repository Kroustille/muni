import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import * as migration from "../../db/migrations/0029_people_places";
import { createPostgresItemRepository } from "@/adapters/postgres/item-repository";
import { createPostgresMemoriesGrowthRepositories } from "@/adapters/postgres/memories-growth-repositories";
import { createPostgresPeoplePlacesRepository } from "@/adapters/postgres/people-places-repositories";
import { createPostgresUserRepository } from "@/adapters/postgres/user-repository";
import { createMemoriesGrowthSyncService } from "@/application/server/memories-growth-sync-service";
import {
  createPeoplePlacesSyncService,
  type PeoplePlacesSyncService,
} from "@/application/server/people-places-sync-service";
import {
  SyncValidationError,
  createSyncService,
  type RowError,
  type SyncService,
} from "@/application/server/sync-service";
import { achievementToWire } from "@/domain/achievement";
import { itemToWire } from "@/domain/item";
import { GENESIS_STAMP, personIdForName } from "@/domain/named-entity";
import { personToWire } from "@/domain/person";
import { placeToWire } from "@/domain/place";
import { souvenirToWire } from "@/domain/souvenir";
import { createTestDatabase, type TestDatabase } from "../helpers/postgres-test-db";
import { runningClock } from "../helpers/running-clock";
import {
  DEVICE_A,
  DEVICE_B,
  achievementWith,
  buildItem,
  buildPerson,
  buildPlace,
  nextId,
  souvenirWith,
  stamp,
} from "../unit/people-places/fixtures";

/** 017 contracts/people-places-sync-api.md § Tests. */

const NOW = new Date("2026-12-13T12:00:00.000Z");
const T = Date.parse("2026-12-13T10:00:00.000Z");
const EMPTY = { persons: [], places: [] };

let testDb: TestDatabase | undefined;
let sync: PeoplePlacesSyncService;
let items: SyncService;
let userA: string;
let userB: string;

async function rejection(run: Promise<unknown>): Promise<RowError[]> {
  try {
    await run;
  } catch (error) {
    if (error instanceof SyncValidationError) return error.rowErrors;
    throw error;
  }
  throw new Error("expected a SyncValidationError");
}

async function countRows(table: "person" | "place", userId: string) {
  const row = await testDb!.db
    .selectFrom(table)
    .select(sql<string>`count(*)`.as("count"))
    .where("user_id", "=", userId)
    .executeTakeFirstOrThrow();
  return Number(row.count);
}

describe("people-places sync (017)", () => {
  beforeAll(async () => {
    testDb = await createTestDatabase();
    const users = createPostgresUserRepository(testDb.db);
    userA = (
      await users.create({
        id: "20000000-0000-4000-8000-000000000170",
        email: "people-a@test.local",
        googleSub: null,
        createdAt: NOW,
      })
    ).id;
    userB = (
      await users.create({
        id: "20000000-0000-4000-8000-000000000171",
        email: "people-b@test.local",
        googleSub: null,
        createdAt: NOW,
      })
    ).id;
    sync = createPeoplePlacesSyncService({
      repository: createPostgresPeoplePlacesRepository(testDb.db),
      now: runningClock(NOW),
    });
    let clock = NOW.getTime();
    items = createSyncService({
      repository: createPostgresItemRepository(testDb.db),
      now: () => new Date((clock += 1000)),
    });
  });

  afterAll(async () => {
    await testDb?.destroy();
  });

  it("round-trips a person and a place, then pulls nothing new from the cursor", async () => {
    const person = personToWire(
      buildPerson({ note: "Ma sœur", fieldsUpdatedAt: { name: stamp(T), note: stamp(T + 1) } }),
    );
    const place = placeToWire(buildPlace({ fieldsUpdatedAt: { name: stamp(T) } }));

    const pushed = await sync.push(userA, { persons: [person], places: [place] });
    expect(pushed.persons).toHaveLength(1);
    expect(pushed.places).toHaveLength(1);

    const pulled = await sync.pull(userA, null, 100);
    expect(pulled.persons).toContainEqual({
      ...person,
      server_updated_at: pushed.persons[0]!.server_updated_at,
    });
    expect(pulled.places).toContainEqual({
      ...place,
      server_updated_at: pushed.places[0]!.server_updated_at,
    });
    expect(pulled.hasMore).toBe(false);

    const again = await sync.pull(userA, pulled.cursor, 100);
    expect(again.persons).toEqual([]);
    expect(again.places).toEqual([]);
  });

  it("isolates users: reads, and an id reused by another user", async () => {
    const person = personToWire(buildPerson({ name: "Personne de A" }));
    await sync.push(userA, { ...EMPTY, persons: [person] });

    const pulledByB = await sync.pull(userB, null, 100);
    expect(pulledByB.persons.map((row) => row.id)).not.toContain(person.id);

    await sync.push(userB, { ...EMPTY, persons: [{ ...person, name: "Personne de B" }] });
    const pulledByA = await sync.pull(userA, null, 500);
    expect(pulledByA.persons.find((row) => row.id === person.id)?.name).toBe("Personne de A");
    const againB = await sync.pull(userB, null, 500);
    expect(againB.persons.find((row) => row.id === person.id)?.name).toBe("Personne de B");

    // Places too (SC-005).
    const place = placeToWire(buildPlace({ name: "Lieu de A" }));
    await sync.push(userA, { ...EMPTY, places: [place] });
    expect((await sync.pull(userB, null, 500)).places.map((row) => row.id)).not.toContain(place.id);
    await sync.push(userB, { ...EMPTY, places: [{ ...place, name: "Lieu de B" }] });
    const placesOfA = (await sync.pull(userA, null, 500)).places;
    expect(placesOfA.find((row) => row.id === place.id)?.name).toBe("Lieu de A");
  });

  it("refuses the batch on a bad row, writing nothing", async () => {
    const before = await countRows("person", userA);
    const good = personToWire(buildPerson());
    const errors = await rejection(
      sync.push(userA, {
        persons: [good, { ...personToWire(buildPerson()), name: "x".repeat(101) }],
        places: [],
      }),
    );
    expect(errors[0]).toMatchObject({ index: 1 });
    expect(
      await rejection(
        sync.push(userA, {
          ...EMPTY,
          places: [{ ...placeToWire(buildPlace()), user_id: userB } as never],
        }),
      ),
    ).toEqual([expect.objectContaining({ message: "user_id must not be present" })]);
    const self = personToWire(buildPerson());
    await rejection(
      sync.push(userA, { ...EMPTY, persons: [{ ...self, merged_into_id: self.id }] }),
    );
    expect(await countRows("person", userA)).toBe(before);
  });

  it("a tombstone wins over an older rename", async () => {
    const base = buildPerson({ name: "Cam", fieldsUpdatedAt: { name: stamp(T) } });
    await sync.push(userA, { ...EMPTY, persons: [personToWire(base)] });
    const survivor = buildPerson().id;
    const merged = personToWire({
      ...base,
      mergedIntoId: survivor,
      deletedAt: "2026-12-13T11:00:00.000Z",
      fieldsUpdatedAt: {
        ...base.fieldsUpdatedAt,
        mergedIntoId: stamp(T + 20),
        deletedAt: stamp(T + 20),
      },
    });
    const renamed = personToWire({
      ...base,
      name: "Camille",
      fieldsUpdatedAt: { name: stamp(T + 10, DEVICE_B) },
    });
    await sync.push(userA, { ...EMPTY, persons: [merged] });
    const [saved] = (await sync.push(userA, { ...EMPTY, persons: [renamed] })).persons;
    expect(saved).toMatchObject({
      name: "Camille",
      merged_into_id: survivor,
      deleted_at: "2026-12-13T11:00:00.000Z",
    });
  });

  it("two devices creating the same name from legacy text make one row; a rename wins", async () => {
    const id = await personIdForName("Papa");
    const genesis = {
      name: GENESIS_STAMP,
      note: GENESIS_STAMP,
      merged_into_id: GENESIS_STAMP,
      deleted_at: GENESIS_STAMP,
    };
    const fromA = {
      ...personToWire(buildPerson({ id, name: "Papa" })),
      fields_updated_at: genesis,
    };
    const fromB = {
      ...personToWire(buildPerson({ id, name: "papa" })),
      fields_updated_at: genesis,
    };
    await sync.push(userA, { ...EMPTY, persons: [fromA] });
    await sync.push(userA, { ...EMPTY, persons: [fromB] });
    const rows = await testDb!.db
      .selectFrom("person")
      .select(["id", "name"])
      .where("user_id", "=", userA)
      .where("id", "=", id)
      .execute();
    expect(rows).toHaveLength(1);

    const renamed = {
      ...fromA,
      name: "Papa (Jean)",
      fields_updated_at: { ...genesis, name: stamp(T + 5, DEVICE_A) },
    };
    await sync.push(userA, { ...EMPTY, persons: [renamed] });
    // A late re-creation by a third device does not undo the rename.
    const [late] = (await sync.push(userA, { ...EMPTY, persons: [fromB] })).persons;
    expect(late!.name).toBe("Papa (Jean)");
  });

  it("the items channel carries the three fields, and leaves them out while null", async () => {
    const person = buildPerson().id;
    const place = buildPlace().id;
    const book = itemToWire(
      buildItem({
        type: "book",
        recommendedByPersonId: person,
        loanedToPersonId: person,
        loanedAt: "2026-11-08",
        links: [{ kind: "place", id: place }],
      }),
    );
    const plain = itemToWire(buildItem({ type: "movie" }));
    await items.push(userA, [book, plain]);
    const { items: pulled } = await items.pull(userA, null, 100);
    expect(pulled.find((row) => row.id === book.id)).toMatchObject({
      recommended_by_person_id: person,
      loaned_to_person_id: person,
      loaned_at: "2026-11-08",
      loaned_to: null,
      links: [{ kind: "place", id: place }],
    });
    const plainRow = pulled.find((row) => row.id === plain.id)!;
    expect(plainRow).not.toHaveProperty("recommended_by_person_id");
    expect(plainRow).not.toHaveProperty("loaned_to_person_id");
    expect(plainRow).not.toHaveProperty("links");
  });

  it("the items channel refuses people where the type does not hold them", async () => {
    const shopping = itemToWire(buildItem({ type: "shopping" }));
    await expect(
      items.push(userA, [{ ...shopping, links: [{ kind: "person", id: nextId() }] }]),
    ).rejects.toBeInstanceOf(SyncValidationError);
  });

  it("the memories channel accepts person and place links, and refuses 21", async () => {
    const memories = createMemoriesGrowthSyncService({
      ...createPostgresMemoriesGrowthRepositories(testDb!.db),
      now: () => NOW,
    });
    const links = [
      { kind: "person" as const, id: buildPerson().id },
      { kind: "place" as const, id: buildPlace().id },
    ];
    const souvenir = souvenirToWire(souvenirWith({ links }));
    const achievement = achievementToWire(
      achievementWith({ ruleId: null, ruleVersion: null, threshold: null, links }),
    );
    const pushed = await memories.push(userA, {
      souvenirs: [souvenir],
      goals: [],
      goalCheckins: [],
      achievements: [achievement],
    });
    expect(pushed.souvenirs[0]!.links).toEqual(links);
    expect(pushed.achievements[0]!.links).toEqual(links);

    const many = Array.from({ length: 21 }, () => ({ kind: "person" as const, id: nextId() }));
    await expect(
      memories.push(userA, {
        souvenirs: [souvenirToWire(souvenirWith({ links: many }))],
        goals: [],
        goalCheckins: [],
        achievements: [],
      }),
    ).rejects.toBeInstanceOf(SyncValidationError);
  });

  it("goes down and up again", { timeout: 30_000 }, async () => {
    const lent = itemToWire(
      buildItem({ type: "book", loanedToPersonId: buildPerson().id, loanedAt: "2026-11-08" }),
    );
    await items.push(userA, [lent]);
    // `down` refuses while a book is lent to a person only (the restored check would reject it).
    await expect(testDb!.underSchemaLock(() => migration.down(testDb!.db))).rejects.toThrow(
      /roll forward/,
    );
    await testDb!.db.deleteFrom("items").where("loaned_to_person_id", "is not", null).execute();
    await testDb!.underSchemaLock(() => migration.down(testDb!.db));
    await testDb!.underSchemaLock(() => migration.up(testDb!.db));
    expect(await countRows("person", userA)).toBe(0);
  });
});
