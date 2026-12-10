import { describe, expect, it } from "vitest";

import { computeBookStats } from "@/application/books/book-stats";
import { deriveReadingActivityDays } from "@/application/books/reading-activity";
import { countBooksFinishedInYear } from "@/application/books/reading-insights";
import { computeMovieStats } from "@/application/movies/movie-stats";
import { deriveWatchActivityDays } from "@/application/movies/watch-activity";
import { countMoviesFinishedInYear } from "@/application/movies/watch-insights";
import { updateItem, type Item } from "@/domain/item";
import { makeItem } from "../helpers/item-repository.contract";

const TZ = "Europe/Paris";
/** Added and marked finished on 2026-12-10: the stamp that used to date old books. */
const ADDED = `${Date.UTC(2026, 11, 10, 10)}-0-device-a`;

const book = (patch: Partial<Item>): Item =>
  updateItem(makeItem({ type: "book", status: "read" }), {
    ...patch,
    fieldsUpdatedAt: { status: ADDED, read: ADDED },
  });

const film = (patch: Partial<Item>): Item =>
  updateItem(makeItem({ type: "movie", status: "watched", mediaKind: "film" }), {
    ...patch,
    fieldsUpdatedAt: { status: ADDED, watched: ADDED },
  });

const old = book({ finishedOn: "2019-03-12" });
const unknown = book({ finishDateUnknown: true });
const legacy = book({});
const oldFilm = film({ watchedAt: "2019-03-12" });
const unknownFilm = film({ finishDateUnknown: true });
const legacyFilm = film({});

describe("year goals and stats follow the finish day", () => {
  it("counts books in the year they were read, never on an unknown day", () => {
    expect(countBooksFinishedInYear([old, unknown, legacy], 2026, TZ)).toBe(1);
    expect(countBooksFinishedInYear([old, unknown, legacy], 2019, TZ)).toBe(1);
  });

  it("counts films the same way (watchedAt was ignored before)", () => {
    expect(countMoviesFinishedInYear([oldFilm, unknownFilm, legacyFilm], 2026, TZ)).toBe(1);
    expect(countMoviesFinishedInYear([oldFilm, unknownFilm, legacyFilm], 2019, TZ)).toBe(1);
  });

  it("puts each book in its month", () => {
    const stats2019 = computeBookStats([old, unknown, legacy], 2019, TZ);
    expect(stats2019.finishedByMonth[2]?.count).toBe(1);
    const stats2026 = computeBookStats([old, unknown, legacy], 2026, TZ);
    expect(stats2026.finishedByMonth.reduce((sum, row) => sum + row.count, 0)).toBe(1);
    expect(stats2026.finishedByMonth[11]?.count).toBe(1);
  });

  it("puts each film in its month", () => {
    const stats2026 = computeMovieStats([oldFilm, unknownFilm, legacyFilm], 2026, TZ);
    expect(stats2026.finishedByMonth.reduce((sum, row) => sum + row.count, 0)).toBe(1);
    expect(computeMovieStats([oldFilm], 2019, TZ).finishedByMonth[2]?.count).toBe(1);
  });
});

describe("activity heatmaps follow the finish day", () => {
  it("marks the day a book was read, not the day an old one was added", () => {
    expect([...deriveReadingActivityDays([old], TZ)]).toEqual(["2019-03-12"]);
    expect([...deriveReadingActivityDays([unknown], TZ)]).toEqual([]);
    expect([...deriveReadingActivityDays([legacy], TZ)]).toEqual(["2026-12-10"]);
  });

  it("marks the day a film was watched, not the day an old one was added", () => {
    expect([...deriveWatchActivityDays([oldFilm], TZ)]).toEqual(["2019-03-12"]);
    expect([...deriveWatchActivityDays([unknownFilm], TZ)]).toEqual([]);
    expect([...deriveWatchActivityDays([legacyFilm], TZ)]).toEqual(["2026-12-10"]);
  });
});
