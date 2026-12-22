import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";

import { openMuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbMemoriesGrowthStores } from "@/adapters/indexeddb/memories-growth-repositories";
import { createIndexedDbPeoplePlacesStores } from "@/adapters/indexeddb/people-places-repositories";
import { buildAchievement, buildSouvenir } from "../unit/memories-growth/fixtures";
import { buildPerson } from "../unit/people-places/fixtures";

let counter = 0;
const freshName = () => `muni-memories-${Date.now()}-${counter++}`;

describe("IndexedDB memories & growth stores", () => {
  it("upserts, lists without tombstones, and tracks the outbox", async () => {
    const db = await openMuniDb(freshName());
    const { souvenirs } = createIndexedDbMemoriesGrowthStores(db);
    let notified = 0;
    souvenirs.subscribe(() => notified++);

    const kept = buildSouvenir();
    const deleted = buildSouvenir({
      id: "a2222222-2222-4333-8444-555555555555",
      deletedAt: "2026-11-10T10:00:00.000Z",
    });
    await souvenirs.upsert(kept);
    await souvenirs.upsert(deleted);

    expect(await souvenirs.list()).toEqual([kept]);
    expect(await souvenirs.list(true)).toHaveLength(2);
    expect((await souvenirs.outbox()).sort()).toEqual([kept.id, deleted.id].sort());
    expect(notified).toBe(2);

    await souvenirs.clearOutbox([kept.id]);
    expect(await souvenirs.outbox()).toEqual([deleted.id]);
    db.close();
  });

  it("does not enqueue rows applied from the server", async () => {
    const db = await openMuniDb(freshName());
    const { achievements } = createIndexedDbMemoriesGrowthStores(db);
    const achievement = buildAchievement();
    await achievements.upsert(achievement, { enqueue: false });
    expect(await achievements.get(achievement.id)).toEqual(achievement);
    expect(await achievements.outbox()).toEqual([]);
    db.close();
  });

  it("updates a row in one transaction: two changes started together both stay", async () => {
    const db = await openMuniDb(freshName());
    const { souvenirs } = createIndexedDbMemoriesGrowthStores(db);
    const row = buildSouvenir({ title: "Biarritz", favourite: false });
    await souvenirs.upsert(row, { enqueue: false });
    let notified = 0;
    souvenirs.subscribe(() => notified++);

    const [first, second] = await Promise.all([
      souvenirs.update(row.id, (current) => ({ ...current, title: "La plage" })),
      souvenirs.update(row.id, (current) => ({ ...current, favourite: true })),
    ]);

    const both = { ...row, title: "La plage", favourite: true };
    expect(first).toEqual({ before: row, after: { ...row, title: "La plage" } });
    expect(second).toEqual({ before: first!.after, after: both });
    expect(await souvenirs.get(row.id)).toEqual(both);
    expect(await souvenirs.outbox()).toEqual([row.id]);
    expect(notified).toBe(2);
    db.close();
  });

  it("writes, queues and tells nothing when an update changes nothing or throws", async () => {
    const db = await openMuniDb(freshName());
    const { souvenirs } = createIndexedDbMemoriesGrowthStores(db);
    const { persons } = createIndexedDbPeoplePlacesStores(db);
    const row = buildSouvenir();
    await souvenirs.upsert(row, { enqueue: false });
    let notified = 0;
    souvenirs.subscribe(() => notified++);

    expect(await souvenirs.update(row.id, () => null)).toEqual({ before: row, after: row });
    expect(await souvenirs.update(row.id, (current) => ({ ...current }))).toEqual({
      before: row,
      after: row,
    });
    await expect(
      souvenirs.update(row.id, () => {
        throw new Error("refused");
      }),
    ).rejects.toThrow("refused");
    expect(await souvenirs.update("a2222222-2222-4333-8444-555555555555", (r) => r)).toBe(
      undefined,
    );
    expect(await persons.update(row.id, (current) => current)).toBe(undefined);

    expect(await souvenirs.get(row.id)).toEqual(row);
    expect(await souvenirs.outbox()).toEqual([]);
    expect(notified).toBe(0);
    db.close();
  });

  it("updates and queues a person the same way (017)", async () => {
    const db = await openMuniDb(freshName());
    const { persons } = createIndexedDbPeoplePlacesStores(db);
    const camille = buildPerson({ name: "Camille" });
    await persons.upsert(camille, { enqueue: false });
    let notified = 0;
    persons.subscribe(() => notified++);

    await persons.update(camille.id, (current) => ({ ...current, name: "Camille D." }));
    expect(await persons.get(camille.id)).toEqual({ ...camille, name: "Camille D." });
    expect(await persons.outbox()).toEqual([camille.id]);
    expect(notified).toBe(1);
    db.close();
  });
});
