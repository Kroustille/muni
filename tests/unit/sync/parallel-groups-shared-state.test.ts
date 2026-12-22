import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";

import { createIndexedDbBookQuoteRepository } from "@/adapters/indexeddb/book-quote-repository";
import { createIndexedDbCodeProjectsStores } from "@/adapters/indexeddb/code-projects-repositories";
import { createIndexedDbCookbookRepository } from "@/adapters/indexeddb/cookbook-repository";
import { openMuniDb, type MuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbItemRepository } from "@/adapters/indexeddb/item-repository";
import { createIndexedDbMemoriesGrowthStores } from "@/adapters/indexeddb/memories-growth-repositories";
import { createIndexedDbMovieQuoteRepository } from "@/adapters/indexeddb/movie-quote-repository";
import { createIndexedDbPeoplePlacesStores } from "@/adapters/indexeddb/people-places-repositories";
import { createIndexedDbReadingDayStore } from "@/adapters/indexeddb/reading-days-repository";
import { createBookQuoteUseCases } from "@/application/books/book-quotes";
import { createCodeProjectsSyncEngine } from "@/application/code-projects/sync-engine";
import { createCookbookSyncEngine } from "@/application/cookbook-sync";
import { createItemUseCases } from "@/application/items";
import type { MetaKey, MetaStore } from "@/application/ports/item-repository";
import { RemoteStoreError } from "@/application/ports/remote-store";
import { recordDay } from "@/application/reading-days/reading-day-changes";
import { createReadingDaysSyncEngine } from "@/application/reading-days/sync-engine";
import { createBookQuotesSyncEngine } from "@/application/sync/book-quotes-engine";
import { createSyncEngine } from "@/application/sync/engine";
import { createFitnessSyncEngine } from "@/application/sync/fitness-sync-engine";
import { createMemoriesGrowthSyncEngine } from "@/application/sync/memories-growth-sync-engine";
import { createMovieQuotesSyncEngine } from "@/application/sync/movie-quotes-engine";
import { createMusicPracticeSyncEngine } from "@/application/sync/music-practice-sync-engine";
import { createPeoplePlacesSyncEngine } from "@/application/sync/people-places-sync-engine";
import { createPlantsGardenSyncEngine } from "@/application/sync/plants-garden-sync-engine";
import { createQuoteSyncEngine } from "@/application/sync/quote-sync-engine";
import {
  crossGroupReferences,
  outboxHasWrites,
  runSyncEngines,
  type PausableSyncEngine,
} from "@/composition/sync-run";
import { compareHlc, parseHlc } from "@/domain/clock";
import { itemToWire, type ItemWire } from "@/domain/item";
import { readingDayToWire } from "@/domain/reading-day";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { makeItem } from "../../helpers/item-repository.contract";

/**
 * 023 T2316: what the sync groups share once they run at the same time (plan § Parallel groups).
 * Each test pins one finding.
 */

const NOW = Date.parse("2026-12-17T08:00:00.000Z");
let counter = 0;
const freshDb = (): Promise<MuniDb> => openMuniDb(`muni-parallel-${Date.now()}-${counter++}`);
const ids = () => {
  let n = 0;
  return { newId: () => `c0000000-0000-4000-8000-${String(++n).padStart(12, "0")}` };
};
const online = { isOnline: () => true, onChange: () => () => undefined } as never;

describe("the HLC clock (meta « hlcState »), shared by every group that applies pulled rows", () => {
  it("keeps the latest stamp when two groups apply pulled rows at once", async () => {
    const db = await freshDb();
    const repository = createIndexedDbItemRepository(db);
    const items = createItemUseCases({ repository, idGenerator: ids(), now: () => NOW });
    const quotes = createBookQuoteUseCases({
      quotes: createIndexedDbBookQuoteRepository(db),
      items: repository,
      idGenerator: ids(),
      now: () => NOW,
    });
    // Another device whose clock runs far ahead edited a book; quotes arrive in the same run.
    const farAhead = `${NOW + 86_400_000}-0-device-b`;
    const book = makeItem({ type: "book", title: "Dune" });
    const bookWire: ItemWire = { ...itemToWire(book), fields_updated_at: { title: farAhead } };
    const quoteWires = [1, 2, 3, 4, 5].map((n) => ({
      id: `d0000000-0000-4000-8000-00000000000${n}`,
      book_item_id: book.id,
      text: `Citation ${n}`,
      page: null,
      created_at: new Date(NOW).toISOString(),
      deleted_at: null,
      fields_updated_at: { text: `${NOW - 1_000}-0-device-c` },
      server_updated_at: new Date(NOW).toISOString(),
    }));

    await Promise.all([items.applyRemote([bookWire]), quotes.applyRemote(quoteWires)]);

    const clock = await repository.meta.get("hlcState");
    expect(clock).toBeDefined();
    // A later local edit must stamp past every field it may overwrite.
    expect(compareHlc(clock!, farAhead)).toBeGreaterThan(0);
  });

  it("keeps the latest stamp when reading days and items arrive at once (026)", async () => {
    const db = await freshDb();
    const repository = createIndexedDbItemRepository(db);
    const items = createItemUseCases({ repository, idGenerator: ids(), now: () => NOW });
    const day = await recordDay({
      bookId: "d0000000-0000-4000-8000-000000000001",
      readOn: "2026-12-17",
      stamp: `${NOW + 86_400_000}-0-device-b`,
    });
    const engine = createReadingDaysSyncEngine({
      meta: repository.meta,
      remote: {
        push: vi.fn(),
        pull: async () => ({
          days: [readingDayToWire(day.apply(undefined)!)],
          cursor: "",
          hasMore: false,
          started_at: null,
        }),
      },
      days: createIndexedDbReadingDayStore(db),
      idGenerator: ids(),
      pullLimit: 500,
      now: () => NOW,
      sleep: async () => undefined,
    });
    const book: ItemWire = {
      ...itemToWire(makeItem({ type: "book" })),
      fields_updated_at: { title: `${NOW - 1_000}-0-device-c` },
    };

    await Promise.all([engine.run(), items.applyRemote([book])]);

    const clock = await repository.meta.get("hlcState");
    expect(compareHlc(clock!, `${NOW + 86_400_000}-0-device-b`)).toBeGreaterThan(0);
  });

  it("never moves back when an older clock is written after a newer one", async () => {
    const { meta } = createIndexedDbItemRepository(await freshDb());
    await meta.set("hlcState", `${NOW + 5_000}-3-device-a`);
    await meta.set("hlcState", `${NOW}-0-device-a`);
    expect(await meta.get("hlcState")).toBe(`${NOW + 5_000}-3-device-a`);

    await meta.set("hlcState", `${NOW + 5_000}-4-device-a`);
    expect(parseHlc((await meta.get("hlcState"))!).counter).toBe(4);
  });

  it("keeps every advance when many writes race", async () => {
    const { meta } = createIndexedDbItemRepository(await freshDb());
    const stamps = Array.from({ length: 20 }, (_, n) => `${NOW + n}-0-device-a`);
    await Promise.all([...stamps].reverse().map((stamp) => meta.set("hlcState", stamp)));
    expect(await meta.get("hlcState")).toBe(stamps.at(-1));
  });
});

describe("the device id (meta « deviceId »), created by whichever group needs it first", () => {
  it("is written once: a second id created at the same time never replaces it", async () => {
    const { meta } = createIndexedDbItemRepository(await freshDb());
    await Promise.all([
      meta.set("deviceId", "device-first"),
      meta.set("deviceId", "device-second"),
    ]);
    const kept = await meta.get("deviceId");
    expect(["device-first", "device-second"]).toContain(kept);

    await meta.set("deviceId", "device-later");
    expect(await meta.get("deviceId")).toBe(kept);
  });
});

describe("pull cursors: one meta key per group", () => {
  it("lets eleven groups pulling at once each keep its own cursor", async () => {
    const db = await freshDb();
    const realMeta = createIndexedDbItemRepository(db).meta;
    const written = new Map<MetaKey, unknown[]>();
    const meta: MetaStore = {
      get: (key) => realMeta.get(key),
      set: async (key, value) => {
        written.set(key, [...(written.get(key) ?? []), value]);
        await realMeta.set(key, value);
      },
    };
    const sleep = async () => undefined;
    const page = <T extends object>(group: string, extra: T) =>
      vi.fn(async () => ({ ...extra, cursor: `${group}-cursor`, hasMore: false }));
    const noPush = vi.fn();
    const emptySync = (payload: object) => ({
      collectPushPayload: async () => payload,
      applyPushed: async () => undefined,
      applyRemote: async () => undefined,
    });
    const itemRepository = { ...createIndexedDbItemRepository(db), meta };

    const engines: PausableSyncEngine[] = [
      createSyncEngine({
        repository: itemRepository,
        remote: { push: noPush, pull: page("items", { items: [] }) },
        items: { applyRemote: async () => undefined },
        pullLimit: 50,
        now: () => NOW,
        sleep,
      }),
      createCookbookSyncEngine({
        repository: createIndexedDbCookbookRepository(db),
        meta,
        remote: { push: noPush, pull: page("cookbooks", { cookbooks: [] }) },
        cookbooks: { applyRemote: async () => undefined },
        pullLimit: 50,
        sleep,
      }),
      createBookQuotesSyncEngine({
        repository: createIndexedDbBookQuoteRepository(db),
        meta,
        remote: { push: noPush, pull: page("book-quotes", { quotes: [] }) },
        quotes: { applyRemote: async () => undefined },
        pullLimit: 50,
        sleep,
      }),
      createMovieQuotesSyncEngine({
        repository: createIndexedDbMovieQuoteRepository(db),
        meta,
        remote: { push: noPush, pull: page("movie-quotes", { quotes: [] }) },
        quotes: { applyRemote: async () => undefined },
        pullLimit: 50,
        sleep,
      }),
      createFitnessSyncEngine({
        meta,
        remote: { push: noPush, pull: page("fitness", {}) } as never,
        sync: emptySync({
          sessionTemplates: [],
          scheduledSessions: [],
          workoutLogs: [],
          skipRecords: [],
          settings: [],
        }) as never,
        pullLimit: 50,
        sleep,
      }),
      createMusicPracticeSyncEngine({
        meta,
        remote: { push: noPush, pull: page("music-practice", {}) } as never,
        sync: emptySync({
          compositions: [],
          djSets: [],
          instruments: [],
          exercises: [],
          plans: [],
          logs: [],
          learningPieces: [],
          compositionSessions: [],
        }) as never,
        pullLimit: 50,
        sleep,
      }),
      createPlantsGardenSyncEngine({
        meta,
        remote: { push: noPush, pull: page("plants", {}) } as never,
        sync: emptySync({
          plants: [],
          careEvents: [],
          careProfiles: [],
          cultures: [],
          milestones: [],
        }) as never,
        pullLimit: 50,
        sleep,
      }),
      createMemoriesGrowthSyncEngine({
        meta,
        remote: {
          push: noPush,
          pull: page("memories", { souvenirs: [], goals: [], goalCheckins: [], achievements: [] }),
        },
        stores: createIndexedDbMemoriesGrowthStores(db),
        pullLimit: 50,
        sleep,
      }),
      createCodeProjectsSyncEngine({
        meta,
        remote: { push: noPush, pull: page("code-projects", { projects: [], progress: [] }) },
        stores: createIndexedDbCodeProjectsStores(db),
        pullLimit: 50,
        sleep,
      }),
      createPeoplePlacesSyncEngine({
        meta,
        remote: { push: noPush, pull: page("people-places", { persons: [], places: [] }) },
        stores: createIndexedDbPeoplePlacesStores(db),
        pullLimit: 50,
        sleep,
      }),
      createReadingDaysSyncEngine({
        meta,
        remote: { push: noPush, pull: page("reading-days", { days: [], started_at: null }) },
        days: createIndexedDbReadingDayStore(db),
        idGenerator: ids(),
        pullLimit: 500,
        now: () => NOW,
        sleep,
      }),
    ];

    await runSyncEngines({
      engines,
      connectivity: online,
      onStatus: vi.fn(),
      onPauseScheduler: vi.fn(),
    });

    expect(noPush).not.toHaveBeenCalled();
    // Eleven keys, one per group, each written only with its own group's cursor.
    expect(Object.fromEntries(written)).toEqual({
      pullCursor: ["items-cursor"],
      cookbookPullCursor: ["cookbooks-cursor"],
      quotePullCursor: ["book-quotes-cursor"],
      movieQuotePullCursor: ["movie-quotes-cursor"],
      fitnessPullCursor: ["fitness-cursor"],
      musicPracticePullCursor: ["music-practice-cursor"],
      plantsGardenPullCursor: ["plants-cursor"],
      memoriesGrowthPullCursor: ["memories-cursor"],
      codeProjectsPullCursor: ["code-projects-cursor"],
      peoplePlacesPullCursor: ["people-places-cursor"],
      readingDaysPullCursor: ["reading-days-cursor"],
    });
    expect(await realMeta.get("quotePullCursor")).toBe("book-quotes-cursor");
  });
});

/**
 * The server checks three references across groups (023 plan § Parallel groups): a recipe's
 * cookbook (items → cookbooks), a book quote's book and a movie quote's film (→ items). It answers
 * 422 when the parent row is missing, so the child group waits while both have writes waiting.
 */
describe("references between groups on the server", () => {
  function engines() {
    const make = () => ({ run: vi.fn(async () => undefined), paused: false, resume: vi.fn() });
    return { cookbooks: make(), items: make(), bookQuotes: make(), movieQuotes: make() };
  }

  it("orders items after cookbooks, and both quote groups after items", () => {
    const groups = engines();
    const references = crossGroupReferences(groups, () => async () => false);
    expect(references.map(({ child, parent }) => [child, parent])).toEqual([
      [groups.items, groups.cookbooks],
      [groups.bookQuotes, groups.items],
      [groups.movieQuotes, groups.items],
    ]);
  });

  it("reads each group's own outbox to tell whether it has writes waiting", async () => {
    const db = await freshDb();
    const groups = engines();
    const references = crossGroupReferences(groups, outboxHasWrites(db));
    const [itemsAfterCookbooks, quotesAfterItems, movieQuotesAfterItems] = references;

    expect(await itemsAfterCookbooks!.childHasWrites()).toBe(false);
    await db.put("quoteOutbox", { id: "q1" });
    expect(await quotesAfterItems!.childHasWrites()).toBe(true);
    expect(await movieQuotesAfterItems!.childHasWrites()).toBe(false);
    expect(await quotesAfterItems!.parentHasWrites()).toBe(false);

    await db.put("outbox", { id: "i1" });
    await db.put("cookbookOutbox", { id: "c1" });
    await db.put("movieQuoteOutbox", { id: "m1" });
    expect(await itemsAfterCookbooks!.childHasWrites()).toBe(true);
    expect(await itemsAfterCookbooks!.parentHasWrites()).toBe(true);
    expect(await movieQuotesAfterItems!.childHasWrites()).toBe(true);
    expect(await movieQuotesAfterItems!.parentHasWrites()).toBe(true);
  });

  it("sends a recipe only once its new cookbook has left, in the same run", async () => {
    const db = await freshDb();
    const order: string[] = [];
    const group = (
      name: string,
      outbox: "outbox" | "cookbookOutbox" | "quoteOutbox" | "movieQuoteOutbox",
    ) => ({
      paused: false,
      resume: vi.fn(),
      run: vi.fn(async () => {
        order.push(`${name} start`);
        await new Promise((resolve) => setTimeout(resolve, 5));
        await db.clear(outbox);
        order.push(`${name} end`);
      }),
    });
    const groups = {
      cookbooks: group("cookbooks", "cookbookOutbox"),
      items: group("items", "outbox"),
      bookQuotes: group("quotes", "quoteOutbox"),
      movieQuotes: group("movie quotes", "movieQuoteOutbox"),
    };
    await db.put("cookbookOutbox", { id: "c1" });
    await db.put("outbox", { id: "recipe" });

    await runSyncEngines({
      engines: Object.values(groups),
      dependencies: crossGroupReferences(groups, outboxHasWrites(db)),
      connectivity: online,
      onStatus: vi.fn(),
      onPauseScheduler: vi.fn(),
    });

    expect(order.indexOf("items start")).toBeGreaterThan(order.indexOf("cookbooks end"));
    // Quotes had nothing waiting: they ran alongside, without waiting for items.
    expect(order.indexOf("quotes start")).toBeLessThan(order.indexOf("items end"));
  });
});

/**
 * A server row error that names none of the rows sent points at another group's row (the book of
 * a quote, the cookbook of a recipe). There is nothing to set aside here: the group stops for
 * this run and keeps its rows queued, instead of pushing again and again.
 */
describe("a refused parent row", () => {
  it("ends the quote push for this run, the quotes still queued", async () => {
    const outbox = new Set(["q1"]);
    const push = vi.fn(async () => {
      throw new RemoteStoreError("validation", [
        { id: "book-1", message: "book_item_id must reference an active book item" },
      ]);
    });
    const engine = createQuoteSyncEngine<{ id: string }, { id: string }>({
      repository: {
        get: async (id) => ({ id }),
        outbox: async () => [...outbox],
        clearOutbox: async (cleared) => cleared.forEach((id) => outbox.delete(id)),
      },
      meta: new InMemoryItemRepository().meta,
      remote: { push, pull: vi.fn(async () => ({ quotes: [], cursor: "" })) },
      quotes: { applyRemote: vi.fn(async () => undefined) },
      pullLimit: 50,
      sleep: async () => undefined,
      pullCursorMetaKey: "quotePullCursor",
      toWire: (quote) => quote,
      safeParseWire: (wire) => ({ success: true, data: wire }),
    });

    const result = await engine.run();

    expect(push).toHaveBeenCalledTimes(1);
    expect([...outbox]).toEqual(["q1"]);
    expect(result.quarantined).toEqual([]);
  });

  it("ends the items push for this run, the items still queued", async () => {
    const repository = new InMemoryItemRepository();
    await repository.put(makeItem({ title: "Gratin" }), { enqueue: true });
    const push = vi.fn(async () => {
      throw new RemoteStoreError("validation", [{ id: "cookbook-1", message: "unknown parent" }]);
    });
    const engine = createSyncEngine({
      repository,
      remote: { push, pull: vi.fn(async () => ({ items: [], cursor: "" })) },
      items: { applyRemote: vi.fn(async () => undefined) },
      pullLimit: 50,
      now: () => NOW,
      sleep: async () => undefined,
    });

    const result = await engine.run();

    expect(push).toHaveBeenCalledTimes(1);
    expect(await repository.outbox()).toHaveLength(1);
    expect(result.quarantined).toEqual([]);
  });
});
