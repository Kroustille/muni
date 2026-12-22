import { describe, expect, it, vi } from "vitest";

import { booksStaleContributor } from "@/application/suggestions/contributors/books-stale-contributor";
import { createReadingDaysQuery } from "@/application/reading-days/reading-days-query";
import type { Item } from "@/domain/item";
import { buildReadingDay, memoryReadingDayStore } from "../reading-days/fixtures";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { CALENDAR_DAY, TZ, dateOnlyDaysAgo } from "./fixtures";

function book(overrides: Partial<Item> = {}): Item {
  return {
    id: "11111111-1111-4111-8111-111111111101",
    type: "book",
    title: "Test book",
    createdAt: dateOnlyDaysAgo(90) + "T10:00:00.000Z",
    author: null,
    status: "to_read",
    recommendedBy: null,
    rating: null,
    notes: null,
    quantity: null,
    checked: false,
    ingredients: null,
    steps: null,
    deletedAt: null,
    fieldsUpdatedAt: {},
    isbn: null,
    synopsis: null,
    genres: null,
    publicationYear: null,
    publisher: null,
    pageCount: null,
    workId: null,
    tags: null,
    seriesName: null,
    seriesPosition: null,
    pagesRead: null,
    loanedTo: null,
    loanedAt: null,
    mood: null,
    pace: null,
    franchiseId: null,
    franchiseName: null,
    franchiseOrder: null,
    watchedAt: null,
    episodeProgress: null,
    nextEpisodeKey: null,
    streamingProviders: null,
    director: null,
    cast: null,
    imdbId: null,
    releaseYear: null,
    catalogRating: null,
    mediaKind: null,
    artist: null,
    album: null,
    musicBrainzArtistId: null,
    musicBrainzRecordingId: null,
    spotifyUrl: null,
    soundcloudUrl: null,
    cookbookId: null,
    sourcePage: null,
    cookedDates: null,
    finishedOn: null,
    finishDateUnknown: false,
    notOwned: false,
    resurfacedOn: null,
    snoozedUntil: null,
    recommendedByPersonId: null,
    loanedToPersonId: null,
    links: null,
    projectId: null,
    projectRank: null,
    realizedOn: null,
    quantityHundredths: null,
    quantityUnit: null,
    quantityNote: null,
    ...overrides,
  };
}

describe("booksStaleContributor", () => {
  const ctx = { calendarDay: CALENDAR_DAY, timeZone: TZ };

  it("emits start_to_read when to_read and stale at least 30 days", async () => {
    const items = new InMemoryItemRepository();
    await items.put(
      book({
        fieldsUpdatedAt: { status: dateOnlyDaysAgo(31) + "T10:00:00.000Z" },
      }),
      { enqueue: false },
    );

    const candidates = await booksStaleContributor.listStaleCandidates({ items } as never, ctx);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.kind).toBe("start_to_read");
    expect(candidates[0]?.score).toBeGreaterThanOrEqual(30);
  });

  it("emits resume_reading for reading status after 14 inactive days", async () => {
    const items = new InMemoryItemRepository();
    await items.put(
      book({
        status: "reading",
        fieldsUpdatedAt: { status: dateOnlyDaysAgo(20) + "T10:00:00.000Z" },
      }),
      { enqueue: false },
    );

    const candidates = await booksStaleContributor.listStaleCandidates({ items } as never, ctx);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.kind).toBe("resume_reading");
    expect(candidates[0]?.score).toBeGreaterThanOrEqual(14);
  });

  it("excludes read books and soft-deleted rows", async () => {
    const items = new InMemoryItemRepository();
    await items.put(
      book({
        status: "read",
        fieldsUpdatedAt: { status: dateOnlyDaysAgo(100) + "T10:00:00.000Z" },
      }),
      { enqueue: false },
    );
    await items.put(
      book({
        id: "22222222-2222-4222-8222-222222222202",
        deletedAt: dateOnlyDaysAgo(1) + "T10:00:00.000Z",
        fieldsUpdatedAt: { status: dateOnlyDaysAgo(40) + "T10:00:00.000Z" },
      }),
      { enqueue: false },
    );

    const candidates = await booksStaleContributor.listStaleCandidates({ items } as never, ctx);
    expect(candidates).toHaveLength(0);
  });
});

describe("booksStaleContributor: from the last reading day (026 FR-023)", () => {
  const ctx = { calendarDay: CALENDAR_DAY, timeZone: TZ };
  const at = (days: number) => dateOnlyDaysAgo(days) + "T10:00:00.000Z";
  const reading = (overrides: Partial<Item> = {}) =>
    book({ status: "reading", fieldsUpdatedAt: { status: at(40) }, ...overrides });

  async function candidates(item: Item, readOn: string[]) {
    const items = new InMemoryItemRepository();
    await items.put(item, { enqueue: false });
    const rows = await Promise.all(
      readOn.map((day) => buildReadingDay({ bookId: item.id, readOn: day })),
    );
    const readingDays = createReadingDaysQuery({ items, days: memoryReadingDayStore(rows) });
    return booksStaleContributor.listStaleCandidates({ items, readingDays } as never, ctx);
  }

  it("says nothing 13 days after the last reading day, and suggests after 14", async () => {
    expect(await candidates(reading(), [dateOnlyDaysAgo(30), dateOnlyDaysAgo(13)])).toEqual([]);

    const [candidate] = await candidates(reading(), [dateOnlyDaysAgo(30), dateOnlyDaysAgo(14)]);
    expect(candidate).toMatchObject({
      kind: "resume_reading",
      staleAnchorDate: dateOnlyDaysAgo(14),
      score: 14,
    });
  });

  it("measures from the reading day, not from a later change of status", async () => {
    const paused = reading({ status: "paused", fieldsUpdatedAt: { status: at(2) } });
    expect(await candidates(paused, [dateOnlyDaysAgo(20)])).toMatchObject([
      { staleAnchorDate: dateOnlyDaysAgo(20) },
    ]);
  });

  it("falls back to the status stamp, then to the creation day, without any reading day", async () => {
    // A page stamp alone is no longer a reading day: the day itself is recorded.
    const stamped = reading({ fieldsUpdatedAt: { status: at(20), pagesRead: at(3) } });
    expect(await candidates(stamped, [])).toMatchObject([{ staleAnchorDate: dateOnlyDaysAgo(20) }]);
    expect(await candidates(reading({ fieldsUpdatedAt: { status: at(10) } }), [])).toEqual([]);
    expect(await candidates(reading({ fieldsUpdatedAt: {} }), [])).toMatchObject([
      { staleAnchorDate: dateOnlyDaysAgo(90) },
    ]);
  });

  it("counts a finish day as a reading day", async () => {
    const items = new InMemoryItemRepository();
    const item = reading();
    await items.put(item, { enqueue: false });
    const line = (day: string, finished: boolean) => ({
      bookId: item.id,
      title: item.title,
      day,
      page: null,
      finished,
    });
    const readingDays = {
      list: async () => [line(dateOnlyDaysAgo(20), false), line(dateOnlyDaysAgo(5), true)],
      subscribe: () => () => {},
    };
    expect(
      await booksStaleContributor.listStaleCandidates({ items, readingDays } as never, ctx),
    ).toEqual([]);
  });

  it("does not read the days when no book is being read", async () => {
    const items = new InMemoryItemRepository();
    await items.put(book({ fieldsUpdatedAt: { status: at(31) } }), { enqueue: false });
    const list = vi.fn(async () => []);
    const readingDays = { list, subscribe: () => () => {} };
    expect(
      await booksStaleContributor.listStaleCandidates({ items, readingDays } as never, ctx),
    ).toHaveLength(1);
    expect(list).not.toHaveBeenCalled();
  });
});
