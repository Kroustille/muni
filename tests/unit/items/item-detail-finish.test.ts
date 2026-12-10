import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";

import {
  bookValuesToPatch,
  itemToBookValues,
  itemToMovieValues,
  movieValuesToPatch,
} from "@/components/items/item-detail-shared";
import { newItem, type Item, type NewItemInput } from "@/domain/item";

function make(input: Partial<NewItemInput> & Pick<NewItemInput, "type">): Item {
  return newItem({
    id: "00000000-0000-4000-8000-000000000001",
    title: "Titre",
    createdAt: "2026-01-02T10:00:00.000Z",
    ...input,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 10, 12));
});
afterEach(() => vi.useRealTimers());

describe("edit form « Terminé quand ? »", () => {
  it("round-trips a book's finish day and « Je ne sais plus »", () => {
    const old = make({ type: "book", status: "read", finishedOn: "2019-03-12" });
    expect(itemToBookValues(old).finish).toEqual({ kind: "date", date: "2019-03-12" });
    expect(bookValuesToPatch(itemToBookValues(old))).toMatchObject({
      finishedOn: "2019-03-12",
      finishDateUnknown: false,
    });
    const values = { ...itemToBookValues(old), finish: { kind: "unknown" as const } };
    expect(bookValuesToPatch(values)).toMatchObject({ finishedOn: null, finishDateUnknown: true });
  });

  it("leaves a book read before the question untouched, and clears the day off Lu", () => {
    const legacy = make({ type: "book", status: "read" });
    const patch = bookValuesToPatch(itemToBookValues(legacy));
    expect(patch).not.toHaveProperty("finishedOn");
    expect(patch).not.toHaveProperty("finishDateUnknown");
    const reading = { ...itemToBookValues(legacy), status: "reading" as const, finish: null };
    expect(bookValuesToPatch(reading)).toMatchObject({
      finishedOn: null,
      finishDateUnknown: false,
    });
  });

  it("films: « Vu quand ? » replaces the watch day, and saving never redates an old film", () => {
    const someday = make({
      type: "movie",
      mediaKind: "film",
      status: "watched",
      finishDateUnknown: true,
    });
    expect(itemToMovieValues(someday).finish).toEqual({ kind: "unknown" });
    expect(movieValuesToPatch(itemToMovieValues(someday))).toMatchObject({
      watchedAt: null,
      finishDateUnknown: true,
    });
    const legacy = make({ type: "movie", mediaKind: "film", status: "watched" });
    const patch = movieValuesToPatch(itemToMovieValues(legacy));
    expect(patch).not.toHaveProperty("watchedAt");
    const today = { ...itemToMovieValues(legacy), finish: { kind: "today" as const } };
    expect(movieValuesToPatch(today)).toMatchObject({
      watchedAt: "2026-12-10",
      finishDateUnknown: false,
    });
    const toWatch = { ...itemToMovieValues(someday), status: "to_watch" as const, finish: null };
    expect(movieValuesToPatch(toWatch)).toMatchObject({
      watchedAt: null,
      finishDateUnknown: false,
    });
  });
});
