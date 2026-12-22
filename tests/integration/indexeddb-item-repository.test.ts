import { describe, expect, it } from "vitest";

import { openMuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbItemRepository } from "@/adapters/indexeddb/item-repository";
import { STORED_ITEM_FIELDS, type Item, type StoredItemFields } from "@/domain/item";
import { makeItem, runItemRepositoryContract } from "../helpers/item-repository.contract";

let counter = 0;
const freshName = (): string => `muni-test-${(counter += 1)}`;

runItemRepositoryContract("IndexedDbItemRepository", async () =>
  createIndexedDbItemRepository(await openMuniDb(freshName())),
);

describe("IndexedDB schema", () => {
  it("creates the items, outbox and meta stores", async () => {
    const db = await openMuniDb(freshName());
    expect([...db.objectStoreNames].sort()).toEqual(
      [
        "achievementOutbox",
        "achievements",
        "activity_suggestion_snapshot",
        "bookQuotes",
        "codeProgress",
        "codeProgressOutbox",
        "codeProjectOutbox",
        "codeProjects",
        "cookbookOutbox",
        "cookbooks",
        "fitnessExerciseCatalog",
        "fitnessScheduledSessionOutbox",
        "fitnessScheduledSessions",
        "fitnessSessionTemplateOutbox",
        "fitnessSessionTemplates",
        "fitnessSettingsOutbox",
        "fitnessSkipOutbox",
        "fitnessSkipRecords",
        "fitnessUserSettings",
        "fitnessWorkoutLogs",
        "fitnessWorkoutOutbox",
        "goalCheckinOutbox",
        "goalCheckins",
        "goalOutbox",
        "goals",
        "items",
        "memoriesPrefs",
        "meta",
        "movieQuoteOutbox",
        "movieQuotes",
        "musicPracticeCompositionOutbox",
        "musicPracticeCompositions",
        "musicPracticeCompositionSessionOutbox",
        "musicPracticeCompositionSessions",
        "musicPracticeDjSetOutbox",
        "musicPracticeDjSets",
        "musicPracticeExerciseOutbox",
        "musicPracticeExercises",
        "musicPracticeInstrumentOutbox",
        "musicPracticeInstruments",
        "musicPracticeLearningPieceOutbox",
        "musicPracticeLearningPieces",
        "musicPracticeLogOutbox",
        "musicPracticeLogs",
        "musicPracticePlanOutbox",
        "musicPracticePlans",
        "onThisDayDismissal",
        "outbox",
        "personOutbox",
        "persons",
        "placeOutbox",
        "places",
        "plantCareEventOutbox",
        "plantCareEvents",
        "plantCareProfileOutbox",
        "plantCareProfiles",
        "plants",
        "plantsOutbox",
        "quoteOutbox",
        "readingDayOutbox",
        "readingDays",
        "souvenirOutbox",
        "souvenirs",
        "vegetableCultureOutbox",
        "vegetableCultures",
        "vegetableMilestoneOutbox",
        "vegetableMilestones",
      ].sort(),
    );
    db.close();
  });

  it("indexes items on type, updatedAt and deletedAt", async () => {
    const db = await openMuniDb(freshName());
    const store = db.transaction("items").store;
    expect([...store.indexNames].sort()).toEqual(["deletedAt", "type", "updatedAt"]);
    db.close();
  });
});

describe("IndexedDB persistence and atomicity", () => {
  it("keeps items, outbox and meta across reopening the database", async () => {
    const name = freshName();
    const first = createIndexedDbItemRepository(await openMuniDb(name));
    const item = makeItem({ title: "Persisted" });
    await first.put(item, { enqueue: true });
    await first.meta.set("deviceId", "device-1");

    const db = await openMuniDb(name);
    const second = createIndexedDbItemRepository(db);
    expect(await second.get(item.id)).toEqual(item);
    expect(await second.outbox()).toEqual([item.id]);
    expect(await second.meta.get("deviceId")).toBe("device-1");
    db.close();
  });

  it("writes the item and its outbox entry in one transaction", async () => {
    const repo = createIndexedDbItemRepository(await openMuniDb(freshName()));
    const bad = { ...makeItem(), title: () => "not cloneable" } as unknown as Item;

    await expect(repo.put(bad, { enqueue: true })).rejects.toThrow();

    expect(await repo.outbox()).toEqual([]);
    expect(await repo.get(bad.id)).toBeUndefined();
  });

  it("leaves an existing item and the outbox untouched when a put fails", async () => {
    const repo = createIndexedDbItemRepository(await openMuniDb(freshName()));
    const item = makeItem();
    await repo.put(item, { enqueue: false });
    const bad = { ...item, title: () => "x" } as unknown as Item;

    await expect(repo.put(bad, { enqueue: true })).rejects.toThrow();

    expect(await repo.get(item.id)).toEqual(item);
    expect(await repo.outbox()).toEqual([]);
  });
});

/**
 * 025 release 1: two tabs of one device share the database. The « older » one is built with a
 * narrower known-field set (here, before 024's `realizedOn`), the newer one with today's.
 */
describe("IndexedDB carry-over between an older and a newer build", () => {
  const STAMP = "2026-12-18T09:00:00.000Z_0000_device-new";
  const without = (set: ReadonlySet<string>, key: string) =>
    new Set([...set].filter((entry) => entry !== key));
  const OLDER: StoredItemFields = {
    keys: without(STORED_ITEM_FIELDS.keys, "realizedOn"),
    stamps: without(STORED_ITEM_FIELDS.stamps, "realizedOn"),
  };

  async function twoTabs() {
    const db = await openMuniDb(freshName());
    return {
      db,
      newer: createIndexedDbItemRepository(db),
      older: createIndexedDbItemRepository(db, OLDER),
    };
  }

  const realizedIdea = (): Item => ({
    ...makeItem({ type: "idea", notes: "Un banc au jardin", status: "realized" }),
    realizedOn: "2026-12-17",
    fieldsUpdatedAt: { status: STAMP, realizedOn: STAMP },
  });

  it("the older tab reads the row without the field and its stamp", async () => {
    const { newer, older } = await twoTabs();
    const idea = realizedIdea();
    await newer.put(idea, { enqueue: false });

    const read = await older.get(idea.id);
    expect(read?.realizedOn).toBeNull();
    expect(read?.fieldsUpdatedAt).toEqual({ status: STAMP });
    expect((await older.query({ type: "idea" }))[0]?.fieldsUpdatedAt).toEqual({ status: STAMP });
  });

  it("the older tab's put keeps what the newer tab wrote", async () => {
    const { newer, older } = await twoTabs();
    const idea = realizedIdea();
    await newer.put(idea, { enqueue: false });

    const read = (await older.get(idea.id))!;
    const olderStamp = "2026-12-18T10:00:00.000Z_0000_device-old";
    await older.put(
      { ...read, title: "Banc", fieldsUpdatedAt: { ...read.fieldsUpdatedAt, title: olderStamp } },
      { enqueue: true },
    );

    expect(await newer.get(idea.id)).toEqual({
      ...idea,
      title: "Banc",
      fieldsUpdatedAt: { ...idea.fieldsUpdatedAt, title: olderStamp },
    });
    expect(await older.holdsUnknownChanges?.(idea.id)).toBe(true);
    expect(await newer.holdsUnknownChanges?.(idea.id)).toBe(false);
  });

  it("the older tab's resolveRemote keeps what the newer tab wrote, and its queue", async () => {
    const { newer, older } = await twoTabs();
    const idea = realizedIdea();
    await newer.put(idea, { enqueue: true });

    await older.resolveRemote(idea.id, (local) => ({
      row: { ...local!, title: "Banc du serveur" },
      queued: false,
    }));

    expect(await newer.get(idea.id)).toEqual({ ...idea, title: "Banc du serveur" });
    expect(await newer.outbox()).toEqual([idea.id]);
  });

  it("a row holding only unstamped defaults the older tab lacks leaves the queue as resolved", async () => {
    const { newer, older } = await twoTabs();
    const item = makeItem({ title: "Dune" });
    await newer.put(item, { enqueue: true });

    await older.resolveRemote(item.id, (local) => ({ row: local!, queued: false }));

    expect(await newer.get(item.id)).toEqual(item);
    expect(await newer.outbox()).toEqual([]);
  });
});
