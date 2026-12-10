import { describe, expect, it } from "vitest";

import { createItemUseCases } from "@/application/items";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { InMemoryItemRepository } from "../helpers/in-memory-item-repository";

/** 2026-12-10 12:00 UTC: the same calendar day in every time zone the tests run in. */
const NOW = Date.parse("2026-12-10T12:00:00.000Z");

function setup() {
  let counter = 0;
  return createItemUseCases({
    repository: new InMemoryItemRepository(),
    idGenerator: { newId: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}` },
    now: () => NOW,
  });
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
