import { describe, expect, it } from "vitest";

import { createItemUseCases } from "@/application/items";
import { SyncValidationError, validatePushItems } from "@/application/server/sync-service";
import { applyRemoteRows } from "@/application/sync/remote-rows";
import {
  ITEM_TYPES,
  itemToWire,
  itemWireSchema,
  newItem,
  updateItem,
  wireToItem,
  type Item,
  type ItemType,
  type ItemWire,
  type NewItemInput,
} from "@/domain/item";
import { holdsUnsyncedChanges, merge } from "@/domain/merge";
import { InMemoryItemRepository } from "../helpers/in-memory-item-repository";
import { memorySyncedStore } from "../helpers/memory-synced-store";

/**
 * 024 release 1 (plan § Release 1): an item row pulled from a later server may carry keys this
 * version does not know (024's `project_id` was the first case; release 2 made it known, so a
 * hypothetical later version's keys stand in for it here). `wireToItem`
 * drops them, and their stamps, before the strict schema, so the row applies and the next push
 * claims no stamp for a value this device does not hold. Local writes and the server's push
 * validation stay strict.
 */

const CREATED = "2026-12-01T10:00:00.000Z";
const SERVER_TIME = "2026-12-17T09:00:01.000Z";
const DEVICE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const DEVICE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PERSON = "9e750000-0000-4000-8000-000000000001";
const PLACE = "91ace000-0000-4000-8000-000000000001";
const PROJECT = "c0de0000-0000-4000-8000-000000000024";
const LATER_OWNER = "c0de0000-0000-4000-8000-000000000025";

/** An HLC stamp `${wallMs}-0-${device}`. */
const hlc = (iso: string, device = DEVICE_A): string => `${Date.parse(iso)}-0-${device}`;
const KNOWN = hlc("2026-12-01T10:00:00.000Z");
const EDITED = hlc("2026-12-10T10:00:00.000Z");
const LATER = hlc("2026-12-16T18:00:00.000Z", DEVICE_B);

let counter = 0;
const nextId = (): string => `17e30000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;

/** Every field a type holds set, each stamped, with the activity stamps of books and films. */
const RICH: Record<ItemType, Omit<NewItemInput, "id" | "type" | "createdAt">> = {
  shopping: { title: "Lait d'avoine", quantity: "2 briques", checked: true },
  book: {
    title: "L'Étranger",
    author: "Albert Camus",
    status: "read",
    recommendedBy: "Camille",
    rating: 5,
    notes: "Relu cet été",
    isbn: "9782070368228",
    synopsis: "Un roman.",
    genres: ["Roman"],
    publicationYear: 1942,
    publisher: "Gallimard",
    pageCount: 186,
    workId: "OL123W",
    tags: ["poche", "classique"],
    seriesName: "Folio",
    seriesPosition: 2,
    pagesRead: 186,
    loanedTo: "Léa",
    loanedAt: "2026-11-08",
    mood: "melancolique",
    pace: "modéré",
    finishedOn: "2026-11-20",
    notOwned: true,
    recommendedByPersonId: PERSON,
    loanedToPersonId: PERSON,
    links: [{ kind: "place", id: PLACE }],
  },
  movie: {
    title: "Twin Peaks",
    status: "watched",
    recommendedBy: "Camille",
    rating: 4,
    notes: "Étrange",
    tags: ["série"],
    franchiseId: "Q2085",
    franchiseName: "Twin Peaks",
    franchiseOrder: 1,
    watchedAt: "2026-11-30",
    episodeProgress: { S1E1: { watchedAt: "2026-11-01" }, S1E2: {} },
    nextEpisodeKey: "S1E3",
    mood: "joyeux",
    pace: "lent",
    streamingProviders: [{ name: "Arte", url: "https://www.arte.tv" }],
    director: "David Lynch",
    cast: ["Kyle MacLachlan"],
    imdbId: "tt0098936",
    synopsis: "Qui a tué Laura Palmer ?",
    releaseYear: 1990,
    catalogRating: 8.8,
    mediaKind: "series",
    recommendedByPersonId: PERSON,
    links: [{ kind: "person", id: PERSON }],
  },
  recipe: {
    title: "Ratatouille",
    notes: "Plus de basilic",
    ingredients: [{ quantity: "2", name: "courgettes" }],
    steps: ["Couper", "Mijoter"],
    cookbookId: "c00cb000-0000-4000-8000-000000000001",
    sourcePage: "42",
    cookedDates: ["2026-11-02", "2026-11-09"],
    links: [{ kind: "place", id: PLACE }],
  },
  music_artist: {
    title: "Nils Frahm",
    recommendedBy: "Camille",
    rating: 5,
    notes: "En concert",
    musicBrainzArtistId: "3d1b8cd0-0c4c-4b4f-9d3f-0d3c2c2b7b0a",
    spotifyUrl: "https://open.spotify.com/artist/x",
    soundcloudUrl: "https://soundcloud.com/nilsfrahm",
    recommendedByPersonId: PERSON,
    links: [{ kind: "person", id: PERSON }],
  },
  music_track: {
    title: "Says",
    artist: "Nils Frahm",
    album: "Spaces",
    releaseYear: 2013,
    status: "listened",
    recommendedBy: "Camille",
    rating: 4,
    notes: "Le crescendo",
    musicBrainzRecordingId: "5f9d2c1e-1b2a-4c3d-8e4f-5a6b7c8d9e0f",
    spotifyUrl: "https://open.spotify.com/track/y",
    soundcloudUrl: "https://soundcloud.com/nilsfrahm/says",
    recommendedByPersonId: PERSON,
    links: [{ kind: "place", id: PLACE }],
  },
  idea: {
    title: "Mode hors ligne",
    notes: "Lire les données locales d'abord",
    status: "realized",
    resurfacedOn: "2026-12-12",
    snoozedUntil: "2026-12-20",
    // 024 release 2: known fields now, and part of the round trip.
    projectId: PROJECT,
    projectRank: "a0",
    realizedOn: "2026-12-15",
  },
};

/** Stamps that are not fields: when a book was read, when a film was watched. */
const ACTIVITY_STAMPS: Partial<Record<ItemType, Record<string, string>>> = {
  book: { read: EDITED },
  movie: { watched: EDITED },
};

function richItem(type: ItemType): Item {
  const { title, ...fields } = RICH[type];
  const item = newItem({ id: nextId(), type, title, createdAt: CREATED, ...fields });
  const stamped = Object.keys(fields).filter((key) => key !== "finishDateUnknown");
  return {
    ...item,
    fieldsUpdatedAt: {
      ...Object.fromEntries(["title", ...stamped].map((key) => [key, KNOWN])),
      ...ACTIVITY_STAMPS[type],
    },
  };
}

/** What a later version may add to a row: three plain keys, a nested one, and their stamps. */
function withLaterKeys(wire: ItemWire): ItemWire {
  return {
    ...wire,
    later_owner_id: LATER_OWNER,
    later_rank: "a0",
    later_on: "2026-12-15",
    future_field: { nested: [1, 2] },
    fields_updated_at: {
      ...wire.fields_updated_at,
      later_owner_id: LATER,
      later_rank: LATER,
      later_on: LATER,
      future_field: LATER,
    },
  } as ItemWire;
}

/** The row as the pull answer carries it: JSON on the wire. */
const overTheWire = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const LATER_KEYS = ["later_owner_id", "later_rank", "later_on", "future_field"];
const LATER_FIELDS = ["laterOwnerId", "laterRank", "laterOn", "futureField", ...LATER_KEYS];

function expectNoLaterKeys(item: Item): void {
  for (const key of LATER_FIELDS) {
    expect(item).not.toHaveProperty(key);
    expect(item.fieldsUpdatedAt).not.toHaveProperty(key);
  }
}

describe("wireToItem reads a row from a later version (024 release 1)", () => {
  it.each(ITEM_TYPES)("%s: an unknown key and its stamp are dropped", (type) => {
    const item = richItem(type);
    const wire = itemToWire(item, SERVER_TIME);

    const read = wireToItem(overTheWire(withLaterKeys(wire)));

    expect(read).toEqual(item);
    expect(read).toEqual(wireToItem(wire));
    expectNoLaterKeys(read);
  });

  it("an idea with a later version's keys reads as the idea it was", () => {
    const idea = richItem("idea");
    const read = wireToItem(withLaterKeys(itemToWire(idea, SERVER_TIME)));

    expect(read.status).toBe("realized");
    expect(read.fieldsUpdatedAt.status).toBe(KNOWN);
    expect(read.notes).toBe("Lire les données locales d'abord");
    expectNoLaterKeys(read);
  });

  it("keeps the activity stamps, which are not fields", () => {
    expect(wireToItem(withLaterKeys(itemToWire(richItem("book")))).fieldsUpdatedAt.read).toBe(
      EDITED,
    );
    expect(wireToItem(withLaterKeys(itemToWire(richItem("movie")))).fieldsUpdatedAt.watched).toBe(
      EDITED,
    );
  });

  it("a known field with a bad value still fails", () => {
    const wire = withLaterKeys(itemToWire(richItem("book")));
    expect(() => wireToItem({ ...wire, id: "not-a-uuid" })).toThrow();
    expect(() => wireToItem({ ...wire, rating: 9 })).toThrow();
    expect(() => wireToItem({ ...wire, quantity: "2" })).toThrow();
  });

  it("does not touch the row it reads", () => {
    const wire = withLaterKeys(itemToWire(richItem("idea")));
    const before = structuredClone(wire);
    wireToItem(wire);
    expect(wire).toEqual(before);
  });
});

describe("every item type's wire round trip is unchanged", () => {
  it.each(ITEM_TYPES)("%s: item → wire → item, and wire → item → wire", (type) => {
    const item = richItem(type);
    const wire = itemToWire(item, null);

    expect(wireToItem(overTheWire(wire))).toEqual(item);
    expect(itemToWire(wireToItem(wire), null)).toEqual(wire);
    expect(itemWireSchema.safeParse(wire).success).toBe(true);
  });

  it.each(ITEM_TYPES)("%s: a blank row keeps its defaults", (type) => {
    const { title } = RICH[type];
    const extra: Partial<NewItemInput> =
      type === "idea"
        ? { notes: "Une idée" }
        : type === "music_track"
          ? { artist: "Nils Frahm" }
          : {};
    const item = newItem({ id: nextId(), type, title, createdAt: CREATED, ...extra });
    expect(wireToItem(overTheWire(itemToWire(item)))).toEqual(item);
  });
});

describe("known fields merge as before", () => {
  /** Device A: a notes edit not pushed yet. The server: a later tags change, and 024's keys. */
  function scenario() {
    const book = richItem("book");
    const local: Item = {
      ...book,
      notes: "Relu à Noël",
      fieldsUpdatedAt: { ...book.fieldsUpdatedAt, notes: LATER },
    };
    const server = {
      ...itemToWire(book, SERVER_TIME),
      tags: ["poche", "à offrir"],
      fields_updated_at: { ...itemToWire(book).fields_updated_at, tags: EDITED },
    };
    return { book, local, server };
  }

  it("the merge of a later row resolves each known field by its stamp, as without the keys", () => {
    const { local, server } = scenario();
    const localWire = itemToWire(local);

    const tolerant = wireToItem(merge(localWire, withLaterKeys(server)));

    expect(tolerant).toEqual(wireToItem(merge(localWire, server)));
    expect(tolerant.notes).toBe("Relu à Noël");
    expect(tolerant.tags).toEqual(["poche", "à offrir"]);
    expect(tolerant.fieldsUpdatedAt).toMatchObject({ notes: LATER, tags: EDITED, read: EDITED });
    expectNoLaterKeys(tolerant);
  });

  it("applyRemote keeps the local edit queued and takes the server's newer field", async () => {
    const { book, local, server } = scenario();
    const repository = new InMemoryItemRepository();
    await repository.put(local, { enqueue: true });
    const items = createItemUseCases({
      repository,
      idGenerator: { newId: nextId },
      now: () => Date.parse(SERVER_TIME),
    });

    await items.applyRemote([overTheWire(withLaterKeys(server))]);

    const stored = (await repository.get(book.id))!;
    expect(stored.notes).toBe("Relu à Noël");
    expect(stored.tags).toEqual(["poche", "à offrir"]);
    expectNoLaterKeys(stored);
    expect(await repository.outbox()).toEqual([book.id]);
  });

  it("applyRemote replaces a row with no local edit, and dequeues it", async () => {
    const idea = richItem("idea");
    const repository = new InMemoryItemRepository();
    await repository.put(idea, { enqueue: false });
    const items = createItemUseCases({
      repository,
      idGenerator: { newId: nextId },
      now: () => Date.parse(SERVER_TIME),
    });
    const server = {
      ...itemToWire(idea, SERVER_TIME),
      status: "open",
      fields_updated_at: { ...itemToWire(idea).fields_updated_at, status: LATER },
    } as ItemWire;

    await items.applyRemote([withLaterKeys(server)]);

    const stored = (await repository.get(idea.id))!;
    expect(stored).toEqual({
      ...idea,
      status: "open",
      fieldsUpdatedAt: { ...idea.fieldsUpdatedAt, status: LATER },
    });
    expectNoLaterKeys(stored);
    expect(await repository.outbox()).toEqual([]);
  });

  it("the next push claims no stamp for a field this device does not hold", async () => {
    const idea = richItem("idea");
    const repository = new InMemoryItemRepository();
    const items = createItemUseCases({
      repository,
      idGenerator: { newId: nextId },
      now: () => Date.parse(SERVER_TIME),
    });
    await items.applyRemote([withLaterKeys(itemToWire(idea, SERVER_TIME))]);

    await items.updateItem(idea.id, { notes: "Lire les données locales, puis synchroniser" });

    const pushed = itemToWire((await repository.get(idea.id))!);
    expect(itemWireSchema.safeParse(pushed).success).toBe(true);
    for (const key of LATER_KEYS) {
      expect(pushed).not.toHaveProperty(key);
      expect(pushed.fields_updated_at).not.toHaveProperty(key);
    }
  });
});

describe("applyRemoteRows with a row from a later version", () => {
  function itemsTable() {
    const store = memorySyncedStore<Item>();
    return {
      store,
      table: {
        ...store,
        toWire: (item: Item) => itemToWire(item),
        fromWire: wireToItem,
        merge,
        holdsUnsynced: holdsUnsyncedChanges,
      },
    };
  }

  it("applies it without throwing, without the later keys", async () => {
    const { store, table } = itemsTable();
    const idea = richItem("idea");
    const book = richItem("book");
    await store.upsert({
      ...book,
      notes: "ici",
      fieldsUpdatedAt: { ...book.fieldsUpdatedAt, notes: LATER },
    });

    await expect(
      applyRemoteRows(table, [
        withLaterKeys(itemToWire(idea, SERVER_TIME)),
        withLaterKeys(itemToWire(book, SERVER_TIME)),
      ]),
    ).resolves.toBeUndefined();

    expect(store.rows.get(idea.id)).toEqual(idea);
    expect(store.rows.get(book.id)!.notes).toBe("ici");
    expectNoLaterKeys(store.rows.get(idea.id)!);
    expectNoLaterKeys(store.rows.get(book.id)!);
  });
});

describe("local writes and the server's push validation stay strict", () => {
  it("updateItem refuses a patch with an unknown key", () => {
    const idea = richItem("idea");
    expect(() => updateItem(idea, { laterOwnerId: LATER_OWNER } as never)).toThrow();
  });

  it("updateItem refuses a row that holds an unknown key", () => {
    const idea = richItem("idea");
    expect(() =>
      updateItem({ ...idea, laterOwnerId: LATER_OWNER } as never, { notes: "x" }),
    ).toThrow();
  });

  it("newItem writes only the fields it knows", () => {
    const idea = newItem({
      id: nextId(),
      type: "idea",
      title: "Une idée",
      notes: "Une idée",
      createdAt: CREATED,
      laterOwnerId: LATER_OWNER,
    } as never);
    expect(idea).not.toHaveProperty("laterOwnerId");
  });

  it("the server refuses a pushed row with an unknown key", () => {
    const wire = withLaterKeys(itemToWire(richItem("idea")));
    expect(itemWireSchema.safeParse(wire).success).toBe(false);
    expect(() => validatePushItems([wire])).toThrow(SyncValidationError);
  });
});
