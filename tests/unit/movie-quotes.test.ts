import { describe, expect, it } from "vitest";

import { createMovieQuoteUseCases } from "@/application/movies/movie-quotes";
import { compareHlc } from "@/domain/clock";
import { InMemoryMovieQuoteRepository } from "../helpers/in-memory-movie-quote-repository";
import type { Item } from "@/domain/item";

const MOVIE_ID = "6f1c1d52-7a53-4a3e-9a47-0d8f6b6f2a10";

function movieItem(): Item {
  return {
    id: MOVIE_ID,
    type: "movie",
    title: "Film",
    createdAt: "2026-01-01T10:00:00.000Z",
    author: null,
    status: "to_watch",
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
    mediaKind: "film",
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
  };
}

function harness() {
  const quotes = new InMemoryMovieQuoteRepository();
  const meta = new Map<string, string>();
  const useCases = createMovieQuoteUseCases({
    quotes,
    items: {
      get: async (id: string) => (id === MOVIE_ID ? movieItem() : undefined),
      meta: {
        get: async (key: string) => meta.get(key) as never,
        set: async (key: string, value: unknown) => void meta.set(key, value as string),
      },
    },
    idGenerator: { newId: () => "7f1c1d52-7a53-4a3e-9a47-0d8f6b6f2a11" },
    now: () => 1_700_000_000_000,
  });
  return { quotes, useCases };
}

describe("movie quotes use cases", () => {
  it("adds and lists quotes", async () => {
    const quotes = new InMemoryMovieQuoteRepository();
    const items = {
      get: async (id: string) => (id === MOVIE_ID ? movieItem() : undefined),
      meta: {
        get: async () => undefined,
        set: async () => undefined,
      },
    };
    const uc = createMovieQuoteUseCases({
      quotes,
      items,
      idGenerator: { newId: () => "7f1c1d52-7a53-4a3e-9a47-0d8f6b6f2a11" },
      now: () => 1_700_000_000_000,
    });
    const created = await uc.addQuote(MOVIE_ID, { text: "Hello", context: "scène" });
    expect(created.text).toBe("Hello");
    expect(await uc.listQuotes(MOVIE_ID)).toHaveLength(1);
  });

  it("edits the text and the context together, and returns what it replaced (028)", async () => {
    const { quotes, useCases } = harness();
    const created = await useCases.addQuote(MOVIE_ID, { text: "Hello", context: "scène" });
    const { before, after } = await useCases.editQuote(created.id, (current) => ({
      text: `${current.text} !`,
      context: "La gare",
    }));
    expect(before).toEqual(created);
    expect(after).toMatchObject({ text: "Hello !", context: "La gare" });
    expect(after.fieldsUpdatedAt.text).toBe(after.fieldsUpdatedAt.context);
    expect(after.fieldsUpdatedAt.text).not.toBe(created.fieldsUpdatedAt.text);
    expect(await quotes.get(created.id)).toEqual(after);
  });

  it("keeps two edits started together", async () => {
    const { quotes, useCases } = harness();
    const created = await useCases.addQuote(MOVIE_ID, { text: "Hello", context: "scène" });
    const [, second] = await Promise.all([
      useCases.editQuote(created.id, () => ({ text: "Bonjour" })),
      useCases.editQuote(created.id, () => ({ context: null })),
    ]);
    expect(second.before.text).toBe("Bonjour");
    expect(await quotes.get(created.id)).toMatchObject({ text: "Bonjour", context: null });
  });

  it("writes and queues nothing when nothing changed: `after` is `before`", async () => {
    const { quotes, useCases } = harness();
    const created = await useCases.addQuote(MOVIE_ID, { text: "Hello", context: "scène" });
    await quotes.clearOutbox([created.id]);
    const { before, after } = await useCases.editQuote(created.id, () => ({
      text: " Hello ",
      context: "scène",
    }));
    expect(after).toBe(before);
    expect(await quotes.get(created.id)).toEqual(created);
    expect(await quotes.outbox()).toEqual([]);
  });

  it("refuses an empty text, a value out of bounds and a deleted quote", async () => {
    const { quotes, useCases } = harness();
    const created = await useCases.addQuote(MOVIE_ID, { text: "Hello", context: "scène" });
    await expect(useCases.editQuote(created.id, () => ({ text: "  " }))).rejects.toThrow();
    await expect(
      useCases.editQuote(created.id, () => ({ context: "x".repeat(501) })),
    ).rejects.toThrow();
    expect(await quotes.get(created.id)).toEqual(created);
    await useCases.deleteQuote(created.id);
    await expect(useCases.editQuote(created.id, () => ({ text: "Bonjour" }))).rejects.toThrow();
  });

  it("brings a deleted quote back with its words, and queues it", async () => {
    const { quotes, useCases } = harness();
    const created = await useCases.addQuote(MOVIE_ID, { text: "Hello", context: "scène" });
    await useCases.deleteQuote(created.id);
    const deletion = (await quotes.get(created.id))!.fieldsUpdatedAt.deletedAt!;
    await quotes.clearOutbox([created.id]);

    await useCases.restoreQuote(created.id);
    const [back] = await useCases.listQuotes(MOVIE_ID);
    expect(back).toMatchObject({ text: "Hello", context: "scène", deletedAt: null });
    expect(back!.fieldsUpdatedAt.text).toBe(created.fieldsUpdatedAt.text);
    expect(compareHlc(back!.fieldsUpdatedAt.deletedAt!, deletion)).toBeGreaterThan(0);
    expect(await quotes.outbox()).toEqual([created.id]);

    await quotes.clearOutbox([created.id]);
    await useCases.restoreQuote(created.id); // already there: nothing to write
    expect(await quotes.outbox()).toEqual([]);
    await expect(useCases.restoreQuote("unknown")).rejects.toThrow();
  });
});
