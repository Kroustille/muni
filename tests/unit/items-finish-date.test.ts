import { describe, expect, it } from "vitest";

import { createItemUseCases } from "@/application/items";
import { itemToWire } from "@/domain/item";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { InMemoryItemRepository } from "../helpers/in-memory-item-repository";

/** 2026-12-10 12:00 UTC: the same calendar day in every time zone the tests run in. */
const NOW = Date.parse("2026-12-10T12:00:00.000Z");

function setup() {
  return setupWithRepository().items;
}

function setupWithRepository() {
  let counter = 0;
  const repository = new InMemoryItemRepository();
  const items = createItemUseCases({
    repository,
    idGenerator: { newId: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}` },
    now: () => NOW,
  });
  return { items, repository };
}

describe("writing a finish day offline (local validation)", () => {
  it("accepts today and past days", async () => {
    const items = setup();
    const book = await items.createItem("book", "L'Étranger", { status: "read" });
    const today = localCalendarDate(NOW);
    expect((await items.updateItem(book.id, { finishedOn: today })).finishedOn).toBe(today);
    expect((await items.updateItem(book.id, { finishedOn: "2019-03-12" })).finishedOn).toBe(
      "2019-03-12",
    );
  });

  it("refuses a finish day in the future, for books and films", async () => {
    const items = setup();
    const book = await items.createItem("book", "L'Étranger", { status: "read" });
    await expect(items.updateItem(book.id, { finishedOn: "2026-12-25" })).rejects.toThrow(
      /future/,
    );
    const film = await items.createItem("movie", "Le Mépris", {
      status: "watched",
      mediaKind: "film",
    });
    await expect(items.updateItem(film.id, { watchedAt: "2027-01-01" })).rejects.toThrow(/future/);
    await expect(
      items.createItem("book", "Demain", { status: "read", finishedOn: "2027-01-01" }),
    ).rejects.toThrow(/future/);
  });
});

describe("a finish day edited on another device", () => {
  it("reaches this device through sync (per-field LWW), for books and films", async () => {
    const { items, repository } = setupWithRepository();
    await repository.meta.set("deviceId", "device-a");
    const book = await items.createItem("book", "L'Étranger", {
      status: "read",
      finishedOn: "2026-12-10",
    });
    const film = await items.createItem("movie", "Le Mépris", {
      status: "watched",
      mediaKind: "film",
      watchedAt: "2026-12-10",
    });
    await repository.clearOutbox([book.id, film.id]);
    // Edits made here and not pushed yet: the server row is merged field by field, not taken.
    await items.updateItem(book.id, { notes: "Relu cet été" });
    await items.updateItem(film.id, { notes: "Vu au ciné-club" });

    // Device B, a minute later: the book was read in 2019, the film on a day it no longer knows.
    const later = `${NOW + 60_000}-0-device-b`;
    await items.applyRemote([
      itemToWire(
        {
          ...book,
          finishedOn: "2019-03-12",
          fieldsUpdatedAt: { ...book.fieldsUpdatedAt, finishedOn: later },
        },
        "2026-12-10T12:01:00.000Z",
      ),
      itemToWire(
        {
          ...film,
          watchedAt: null,
          finishDateUnknown: true,
          fieldsUpdatedAt: { ...film.fieldsUpdatedAt, watchedAt: later, finishDateUnknown: later },
        },
        "2026-12-10T12:01:00.000Z",
      ),
    ]);

    expect(await items.getItem(book.id)).toMatchObject({
      finishedOn: "2019-03-12",
      finishDateUnknown: false,
      notes: "Relu cet été",
    });
    expect(await items.getItem(film.id)).toMatchObject({
      watchedAt: null,
      finishDateUnknown: true,
      notes: "Vu au ciné-club",
    });
    expect(await repository.outbox()).toEqual(expect.arrayContaining([book.id, film.id]));
  });
});
