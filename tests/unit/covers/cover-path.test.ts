import { describe, expect, it } from "vitest";

import { coverPathFor } from "@/application/covers/cover-path";
import { newItem } from "@/domain/item";

const book = (fields: { isbn?: string | null; workId?: string | null }) => ({
  type: "book" as const,
  isbn: fields.isbn ?? null,
  workId: fields.workId ?? null,
  imdbId: null,
});

describe("coverPathFor — items", () => {
  it("builds a book path from work and ISBN in a fixed order", () => {
    expect(coverPathFor(book({ isbn: "9782070612758", workId: "OL45804W" }))).toBe(
      "/api/covers/book?isbn=9782070612758&work=OL45804W&size=s",
    );
    expect(coverPathFor(book({ isbn: "2-07-061275-9" }), "m")).toBe(
      "/api/covers/book?isbn=9782070612758&size=m",
    );
    expect(coverPathFor(book({ workId: "/works/OL45804W" }))).toBe(
      "/api/covers/book?work=OL45804W&size=s",
    );
  });

  it("builds a film or series path from the IMDb id", () => {
    expect(coverPathFor({ type: "movie", imdbId: "tt3783958" })).toBe(
      "/api/covers/movie?imdb=tt3783958&size=s",
    );
  });

  it("returns null when there is nothing to look up", () => {
    expect(coverPathFor(book({}))).toBeNull();
    expect(coverPathFor(book({ isbn: "123", workId: "nope" }))).toBeNull();
    expect(coverPathFor({ type: "movie", imdbId: null })).toBeNull();
    expect(coverPathFor({ type: "recipe" })).toBeNull();
    expect(coverPathFor({ type: "shopping", isbn: "9782070612758" })).toBeNull();
    expect(coverPathFor({ type: "music_track", imdbId: "tt3783958" })).toBeNull();
  });

  it("accepts a whole Item", () => {
    const item = newItem({
      id: "6f1c1e2a-1d2b-4c3d-8e4f-5a6b7c8d9e0f",
      type: "book",
      title: "Le Petit Prince",
      createdAt: "2026-12-09T10:00:00.000Z",
      isbn: "9782070612758",
    });
    expect(coverPathFor(item)).toBe("/api/covers/book?isbn=9782070612758&size=s");
    const recipe = newItem({
      id: "7a2d2f3b-2e3c-4d4e-9f50-6b7c8d9e0f1a",
      type: "recipe",
      title: "Tarte tatin",
      createdAt: "2026-12-09T10:00:00.000Z",
    });
    expect(coverPathFor(recipe)).toBeNull();
  });
});

describe("coverPathFor — catalog hits", () => {
  it("uses the hit's coverKey", () => {
    expect(coverPathFor({ coverKey: "olcover:2137711", isbn: "9782070612758" })).toBe(
      "/api/covers/book?olcover=2137711&size=s",
    );
    expect(coverPathFor({ coverKey: "qid:Q20856802", imdbId: "tt3783958" }, "m")).toBe(
      "/api/covers/movie?qid=Q20856802&size=m",
    );
  });

  it("falls back to the item rules when a typed hit has no usable coverKey", () => {
    expect(coverPathFor({ type: "book", isbn: "9782070612758", workId: "OL1W" })).toBe(
      "/api/covers/book?isbn=9782070612758&work=OL1W&size=s",
    );
    expect(coverPathFor({ type: "movie", coverKey: "bogus", imdbId: "tt3783958" })).toBe(
      "/api/covers/movie?imdb=tt3783958&size=s",
    );
    expect(coverPathFor({ isbn: "9782070612758" })).toBeNull();
  });
});
