import { describe, expect, it } from "vitest";

import { pickDailyQuote, quoteCandidates } from "@/application/today/daily-quote";
import type { BookQuote } from "@/domain/book-quote";
import { updateItem } from "@/domain/item";
import type { MovieQuote } from "@/domain/movie-quote";
import { makeItem } from "../../helpers/item-repository.contract";

const quote = (n: number) => ({ id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}` });
const quotes = Array.from({ length: 5 }, (_, index) => quote(index + 1));

function days(from: string, count: number): string[] {
  const start = Date.parse(`${from}T00:00:00Z`);
  return Array.from({ length: count }, (_, index) =>
    new Date(start + index * 86_400_000).toISOString().slice(0, 10),
  );
}

describe("pickDailyQuote (016 US8 scenario 5, FR-046)", () => {
  it("is null without quotes (the block is hidden)", () => {
    expect(pickDailyQuote([], "2026-12-09")).toBeNull();
  });

  it("is stable for a calendar day, whatever order the quotes come in", () => {
    const first = pickDailyQuote(quotes, "2026-12-09");
    expect(pickDailyQuote(quotes, "2026-12-09")).toBe(first);
    expect(pickDailyQuote([...quotes].reverse(), "2026-12-09")).toEqual(first);
  });

  it("rotates across days: never the same two days running, all back within five days", () => {
    const picked = days("2026-12-09", 10).map((day) => pickDailyQuote(quotes, day)!.id);
    for (let index = 1; index < picked.length; index += 1) {
      expect(picked[index]).not.toBe(picked[index - 1]);
    }
    expect(new Set(picked.slice(0, 5)).size).toBe(5);
  });

  it("rotates across a month and a year boundary", () => {
    const picked = days("2026-12-30", 4).map((day) => pickDailyQuote(quotes, day)!.id);
    expect(new Set(picked).size).toBe(4);
  });

  it("always shows the only quote", () => {
    expect(days("2026-12-09", 3).map((day) => pickDailyQuote([quote(1)], day))).toEqual([
      quote(1),
      quote(1),
      quote(1),
    ]);
  });
});

describe("quoteCandidates", () => {
  const book = makeItem({ type: "book", title: "Le Petit Prince" });
  const film = makeItem({ type: "movie", title: "Amélie", mediaKind: "film" });
  const deletedBook = updateItem(makeItem({ type: "book", title: "Supprimé" }), {
    deletedAt: "2026-12-01T10:00:00.000Z",
  });

  const bookQuote = (
    id: string,
    bookItemId: string,
    extra: Partial<BookQuote> = {},
  ): BookQuote => ({
    id,
    bookItemId,
    text: "On ne voit bien qu'avec le cœur.",
    page: 72,
    createdAt: "2026-12-01T10:00:00.000Z",
    deletedAt: null,
    fieldsUpdatedAt: {},
    ...extra,
  });
  const movieQuote: MovieQuote = {
    id: "00000000-0000-4000-8000-0000000000f1",
    movieItemId: film.id,
    text: "Les temps sont durs pour les rêveurs.",
    context: "Amélie",
    createdAt: "2026-12-01T10:00:00.000Z",
    deletedAt: null,
    fieldsUpdatedAt: {},
  };

  it("pairs each quote with its book or film title", () => {
    const candidates = quoteCandidates(
      [bookQuote("00000000-0000-4000-8000-0000000000b1", book.id)],
      [movieQuote],
      [book, film],
    );
    expect(candidates).toEqual([
      {
        id: "00000000-0000-4000-8000-0000000000b1",
        text: "On ne voit bien qu'avec le cœur.",
        itemId: book.id,
        itemType: "book",
        itemTitle: "Le Petit Prince",
        page: 72,
        context: null,
      },
      {
        id: movieQuote.id,
        text: "Les temps sont durs pour les rêveurs.",
        itemId: film.id,
        itemType: "movie",
        itemTitle: "Amélie",
        page: null,
        context: "Amélie",
      },
    ]);
  });

  it("drops deleted quotes and quotes whose title left the library", () => {
    const candidates = quoteCandidates(
      [
        bookQuote("00000000-0000-4000-8000-0000000000b2", deletedBook.id),
        bookQuote("00000000-0000-4000-8000-0000000000b3", book.id, {
          deletedAt: "2026-12-02T10:00:00.000Z",
        }),
        bookQuote("00000000-0000-4000-8000-0000000000b4", "00000000-0000-4000-8000-00000000dead"),
        // A book quote pointing at a film is not a book quote.
        bookQuote("00000000-0000-4000-8000-0000000000b5", film.id),
      ],
      [],
      [book, film, deletedBook],
    );
    expect(candidates).toEqual([]);
  });
});
