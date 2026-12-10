import { describe, expect, it } from "vitest";

import { updateItem } from "@/domain/item";
import { booksRecapContributor } from "@/application/recap/contributors/books-contributor";
import { makeItem } from "../../helpers/item-repository.contract";
import { createRecapTestDeps } from "./recap-fixtures";

const THIS_WEEK = { startDate: "2026-12-07", endDate: "2026-12-13", timeZone: "Europe/Paris" };
/** Added (and marked read) today: what used to date an old book as finished today. */
const ADDED_TODAY = { status: "2026-12-10T10:00:00.000Z", read: "2026-12-10T10:00:00.000Z" };

describe("booksRecapContributor", () => {
  it("emits read books in range", async () => {
    const deps = createRecapTestDeps();
    const book = updateItem(makeItem({ type: "book", status: "read" }), {
      fieldsUpdatedAt: { read: "2026-03-10T10:00:00.000Z" },
    });
    await deps.items.put(book, { enqueue: false });
    const rows = await booksRecapContributor.collectAchievements(deps, {
      startDate: "2026-03-01",
      endDate: "2026-03-31",
      timeZone: "Europe/Paris",
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].occurredOn).toBe("2026-03-10");
  });

  it("skips soft-deleted books", async () => {
    const deps = createRecapTestDeps();
    const book = updateItem(makeItem({ type: "book", status: "read" }), {
      deletedAt: "2026-03-01T00:00:00.000Z",
      fieldsUpdatedAt: { read: "2026-03-10T10:00:00.000Z" },
    });
    await deps.items.put(book, { enqueue: false });
    const rows = await booksRecapContributor.collectAchievements(deps, {
      startDate: "2026-03-01",
      endDate: "2026-03-31",
      timeZone: "Europe/Paris",
    });
    expect(rows).toHaveLength(0);
  });

  it("dates a book on its explicit finish day, not on the day it was added", async () => {
    const deps = createRecapTestDeps();
    const book = updateItem(makeItem({ type: "book", status: "read" }), {
      finishedOn: "2019-03-12",
      fieldsUpdatedAt: ADDED_TODAY,
    });
    await deps.items.put(book, { enqueue: false });
    expect(await booksRecapContributor.collectAchievements(deps, THIS_WEEK)).toHaveLength(0);
    const rows = await booksRecapContributor.collectAchievements(deps, {
      startDate: "2019-01-01",
      endDate: "2019-12-31",
      timeZone: "Europe/Paris",
    });
    expect(rows.map((row) => row.occurredOn)).toEqual(["2019-03-12"]);
  });

  it("never dates a book read on an unknown day", async () => {
    const deps = createRecapTestDeps();
    const book = updateItem(makeItem({ type: "book", status: "read" }), {
      finishDateUnknown: true,
      fieldsUpdatedAt: ADDED_TODAY,
    });
    await deps.items.put(book, { enqueue: false });
    expect(await booksRecapContributor.collectAchievements(deps, THIS_WEEK)).toHaveLength(0);
    const allTime = { startDate: "0001-01-01", endDate: "2026-12-31", timeZone: "Europe/Paris" };
    expect(await booksRecapContributor.collectAchievements(deps, allTime)).toHaveLength(0);
  });

  it("maps HLC read stamps to calendar days", async () => {
    const deps = createRecapTestDeps();
    const wallMs = Date.UTC(2026, 2, 10, 12, 0, 0);
    const book = updateItem(makeItem({ type: "book", status: "read" }), {
      fieldsUpdatedAt: { read: `${wallMs}-0-device` },
    });
    await deps.items.put(book, { enqueue: false });
    const rows = await booksRecapContributor.collectAchievements(deps, {
      startDate: "2026-03-01",
      endDate: "2026-03-31",
      timeZone: "Europe/Paris",
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].occurredOn).toBe("2026-03-10");
  });
});
