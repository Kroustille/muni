import { describe, expect, it } from "vitest";

import { createMissBudget } from "@/application/covers/miss-budget";
import { createResolveCover, type ResolveCover } from "@/application/covers/resolve-cover";
import type { BookCoverFetcher, MoviePosterFetcher } from "@/application/ports/cover-fetchers";
import type { CoverKey } from "@/domain/cover-key";
import {
  fakeBookFetcher,
  fakeImage,
  fakeMovieFetcher,
  upstreamDown,
} from "../../helpers/fake-cover-fetchers";
import { InMemoryCoverStore } from "../../helpers/in-memory-cover-store";

const NOW = new Date("2026-12-09T12:00:00.000Z");

function resolver(fetchers: { books?: BookCoverFetcher; movies?: MoviePosterFetcher }): {
  resolve: ResolveCover;
  store: InMemoryCoverStore;
} {
  const store = new InMemoryCoverStore();
  const resolve = createResolveCover({
    store,
    books: fetchers.books ?? fakeBookFetcher({}),
    movies: fetchers.movies ?? fakeMovieFetcher({}),
    missBudget: createMissBudget({ now: () => NOW.getTime() }),
    hash: (bytes) => `hash-${bytes.join(".")}`,
    now: () => NOW,
  });
  return { resolve, store };
}

const book = (parts: Omit<Extract<CoverKey, { kind: "book" }>, "kind" | "size">): CoverKey => ({
  kind: "book",
  size: "s",
  ...parts,
});
const movie = (parts: Omit<Extract<CoverKey, { kind: "movie" }>, "kind" | "size">): CoverKey => ({
  kind: "movie",
  size: "s",
  ...parts,
});

describe("resolveCover — books", () => {
  it("serves the olcover image first, without any lookup", async () => {
    const books = fakeBookFetcher({ images: { 7: fakeImage(7) } });
    const { resolve } = resolver({ books });
    const result = await resolve(book({ olcover: 7, isbn: "9782070612758", work: "OL1W" }), "u1");
    expect(result).toMatchObject({
      status: "ok",
      contentType: "image/jpeg",
      etag: "hash-255.216.255.224.7",
    });
    expect(books.calls).toEqual(["image:7:s"]);
  });

  it("goes olcover → ISBN edition → work, taking the first cover id of each", async () => {
    const books = fakeBookFetcher({
      isbn: { "9782070612758": [11, 12] },
      work: { OL1W: [21] },
      images: { 21: fakeImage(21) },
    });
    const { resolve } = resolver({ books });
    const result = await resolve(book({ olcover: 7, isbn: "9782070612758", work: "OL1W" }), "u1");
    expect(result).toMatchObject({ status: "ok", bytes: fakeImage(21).bytes });
    expect(books.calls).toEqual([
      "image:7:s",
      "isbn:9782070612758",
      "image:11:s",
      "work:OL1W",
      "image:21:s",
    ]);
  });

  it("does not fetch the same cover id twice", async () => {
    const books = fakeBookFetcher({ isbn: { "9782070612758": [7] }, work: { OL1W: [7] } });
    const { resolve } = resolver({ books });
    await resolve(book({ olcover: 7, isbn: "9782070612758", work: "OL1W" }), "u1");
    expect(books.calls.filter((call) => call.startsWith("image:"))).toEqual(["image:7:s"]);
  });

  it("asks Open Library for the size requested", async () => {
    const books = fakeBookFetcher({ images: { 7: fakeImage(7) } });
    const { resolve } = resolver({ books });
    await resolve({ kind: "book", olcover: 7, size: "m" }, "u1");
    expect(books.calls).toEqual(["image:7:m"]);
  });

  it("answers none when no step finds an image", async () => {
    const { resolve } = resolver({ books: fakeBookFetcher({ isbn: { "9782070612758": [] } }) });
    await expect(resolve(book({ isbn: "9782070612758", work: "OL1W" }), "u1")).resolves.toEqual({
      status: "none",
    });
  });

  it("skips a failing step when a later one finds an image", async () => {
    const books = fakeBookFetcher({
      isbn: { "9782070612758": upstreamDown() },
      work: { OL1W: [21] },
      images: { 21: fakeImage(21) },
    });
    const { resolve } = resolver({ books });
    await expect(
      resolve(book({ isbn: "9782070612758", work: "OL1W" }), "u1"),
    ).resolves.toMatchObject({ status: "ok" });
  });

  it("reports a provider error rather than none when a step failed and nothing was found", async () => {
    const books = fakeBookFetcher({ isbn: { "9782070612758": upstreamDown() } });
    const { resolve } = resolver({ books });
    await expect(resolve(book({ isbn: "9782070612758", work: "OL1W" }), "u1")).resolves.toEqual({
      status: "provider_error",
    });
  });

  it("lets programming errors through", async () => {
    const books = fakeBookFetcher({});
    books.coverImage = () => Promise.reject(new TypeError("bug"));
    const { resolve } = resolver({ books });
    await expect(resolve(book({ olcover: 1 }), "u1")).rejects.toThrow("bug");
  });
});

describe("resolveCover — movies", () => {
  it("prefers the P3383 poster over the P18 image", async () => {
    const movies = fakeMovieFetcher({
      files: { Q1: { poster: "Poster.jpg", image: "Still.jpg" } },
      images: { "Poster.jpg": fakeImage(1), "Still.jpg": fakeImage(2) },
    });
    const { resolve } = resolver({ movies });
    await expect(resolve(movie({ qid: "Q1" }), "u1")).resolves.toMatchObject({
      bytes: fakeImage(1).bytes,
    });
    expect(movies.calls).toEqual(["files:Q1", "image:Poster.jpg:s"]);
  });

  it("falls back to P18 when there is no poster", async () => {
    const movies = fakeMovieFetcher({
      files: { Q1: { poster: null, image: "Still.jpg" } },
      images: { "Still.jpg": fakeImage(2) },
    });
    const { resolve } = resolver({ movies });
    await expect(resolve(movie({ qid: "Q1" }), "u1")).resolves.toMatchObject({
      bytes: fakeImage(2).bytes,
    });
  });

  it("finds the entity from the IMDb id when no qid is given or it has no image", async () => {
    const movies = fakeMovieFetcher({
      imdb: { tt0034583: "Q132689" },
      files: { Q132689: { poster: "CasablancaPoster-Gold.jpg", image: null } },
      images: { "CasablancaPoster-Gold.jpg": fakeImage(3) },
    });
    const { resolve } = resolver({ movies });
    await expect(resolve(movie({ qid: "Q9", imdb: "tt0034583" }), "u1")).resolves.toMatchObject({
      status: "ok",
    });
    expect(movies.calls).toEqual([
      "files:Q9",
      "imdb:tt0034583",
      "files:Q132689",
      "image:CasablancaPoster-Gold.jpg:s",
    ]);
  });

  it("answers none for a film without any poster (most recent films)", async () => {
    const movies = fakeMovieFetcher({ imdb: { tt3783958: "Q20856802" } });
    const { resolve } = resolver({ movies });
    await expect(resolve(movie({ imdb: "tt3783958" }), "u1")).resolves.toEqual({
      status: "none",
    });
  });

  it("reports a provider error when Wikidata fails", async () => {
    const movies = fakeMovieFetcher({ files: { Q1: upstreamDown() } });
    const { resolve } = resolver({ movies });
    await expect(resolve(movie({ qid: "Q1" }), "u1")).resolves.toEqual({
      status: "provider_error",
    });
  });
});

describe("resolveCover — in-flight sharing", () => {
  it("shares one upstream resolution between concurrent requests for the same key", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const books = fakeBookFetcher({});
    books.coverImage = async (coverId) => {
      books.calls.push(`image:${coverId}`);
      await gate;
      return fakeImage(coverId);
    };
    const { resolve } = resolver({ books });
    const first = resolve(book({ olcover: 5 }), "u1");
    const second = resolve(book({ olcover: 5 }), "u2");
    await Promise.resolve();
    release();
    const [a, b] = await Promise.all([first, second]);
    expect(a).toEqual(b);
    expect(books.calls).toEqual(["image:5"]);
  });
});
