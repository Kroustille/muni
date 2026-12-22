import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Celebration } from "@/application/celebrations/celebration";
import { createCelebrationQueue } from "@/application/celebrations/celebration-queue";
import { createItemCelebrations } from "@/application/celebrations/item-celebrations";
import {
  connectGoalCelebrations,
  createCelebrationTriggers,
  doneKindOf,
  goalCelebration,
  itemChange,
  yearLineFor,
  type CelebrationTriggers,
  type YearGoalsPort,
} from "@/application/celebrations/triggers";
import { createItemUseCases, type ItemUseCases } from "@/application/items";
import type { GoalReached, GoalUndone } from "@/application/ports/celebrations";
import type { Item, ItemType } from "@/domain/item";

import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { makeBookLibraryItem, makeMovieLibraryItem } from "../../helpers/item-fixtures";
import { createFakeClock, createMemorySeenStore } from "./fake-clock";

/** 2026-12-09 10:00 in Paris. */
const NOW = Date.parse("2026-12-09T09:00:00.000Z");
const TODAY = ["2026-12-09"];

function setup(options: { goals?: Partial<Record<"book" | "movie", number>> } = {}) {
  const repository = new InMemoryItemRepository();
  let counter = 0;
  let now = NOW;
  const raw = createItemUseCases({
    repository,
    idGenerator: { newId: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}` },
    now: () => now,
  });
  const time = createFakeClock(NOW);
  const seen = createMemorySeenStore();
  // Timing belongs to celebration-queue.test.ts: here a celebration shows once pushed.
  const queue = createCelebrationQueue({ seen: seen.store, clock: time.clock, settleMs: 0 });
  const shown: Celebration[] = [];
  queue.subscribe(() => {
    const current = queue.current();
    if (current !== null) shown.push(current);
  });
  const yearGoals: YearGoalsPort = {
    targetFor: async (domain) => options.goals?.[domain] ?? null,
    listItems: (type) => raw.listItems(type as ItemType),
  };
  const triggers = createCelebrationTriggers({ queue, yearGoals, now: () => now });
  const celebrations = createItemCelebrations(triggers);
  const items = celebrations.wrap(raw);
  /** Lets fire-and-forget triggers reach the queue. */
  const settle = async () => {
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return {
    repository,
    raw,
    items,
    celebrations,
    queue,
    seen,
    shown,
    settle,
    advance: time.advance,
    setNow: (ms: number) => {
      now = ms;
    },
  };
}

type Ctx = ReturnType<typeof setup>;

async function addBook(items: ItemUseCases, title: string): Promise<Item> {
  return items.createItem("book", title);
}

async function addMovie(
  items: ItemUseCases,
  title: string,
  mediaKind: "film" | "series" = "film",
): Promise<Item> {
  return items.createItem("movie", title, { mediaKind });
}

let ctx: Ctx;

beforeEach(async () => {
  ctx = setup();
  await ctx.repository.meta.set("deviceId", "device-a");
});

describe("doneKindOf / itemChange", () => {
  it("names the done state of books, films and series only", () => {
    expect(doneKindOf(makeBookLibraryItem({ status: "read" }))).toBe("book_read");
    expect(doneKindOf(makeBookLibraryItem({ status: "reading" }))).toBeNull();
    expect(doneKindOf(makeMovieLibraryItem({ status: "watched" }))).toBe("film_watched");
    expect(doneKindOf(makeMovieLibraryItem({ status: "watched", mediaKind: "series" }))).toBe(
      "series_finished",
    );
    expect(
      doneKindOf({ ...makeBookLibraryItem({ status: "read" }), deletedAt: "2026-12-09T09:00:00Z" }),
    ).toBeNull();
    expect(doneKindOf(undefined)).toBeNull();
  });

  it("celebrates entering a done state, retracts leaving it, ignores the rest", () => {
    const reading = makeBookLibraryItem({ status: "reading" });
    const read = { ...reading, status: "read" as const };
    expect(itemChange(reading, read, TODAY)).toMatchObject({
      type: "celebrate",
      kind: "book_read",
      key: `book_read:${reading.id}`,
    });
    expect(itemChange(read, reading, TODAY)).toEqual({
      type: "retract",
      key: `book_read:${reading.id}`,
    });
    expect(itemChange(read, undefined, TODAY)).toEqual({
      type: "retract",
      key: `book_read:${read.id}`,
    });
    expect(itemChange(read, { ...read, title: "Autre" }, TODAY)).toBeNull();
    expect(itemChange(reading, { ...reading, pagesRead: 12 }, TODAY)).toBeNull();
  });

  it("only celebrates a finish dated today (« Terminé quand ? »)", () => {
    const reading = makeBookLibraryItem({ status: "reading" });
    const readToday = { ...reading, status: "read" as const, finishedOn: "2026-12-09" };
    const readLongAgo = { ...readToday, finishedOn: "2019-03-12" };
    const readSomeday = { ...readToday, finishedOn: null, finishDateUnknown: true };
    expect(itemChange(reading, readToday, TODAY)?.type).toBe("celebrate");
    expect(itemChange(reading, readLongAgo, TODAY)).toBeNull();
    expect(itemChange(reading, readSomeday, TODAY)).toBeNull();
    // « Aujourd'hui » then « Je ne sais plus » in the same sheet: the queued one goes.
    expect(itemChange(readToday, readSomeday, TODAY)).toEqual({
      type: "retract",
      key: `book_read:${reading.id}`,
    });
    const film = makeMovieLibraryItem({ status: "to_watch" });
    const filmLongAgo = { ...film, status: "watched" as const, watchedAt: "2001-05-04" };
    expect(itemChange(film, filmLongAgo, TODAY)).toBeNull();
  });
});

describe("local single-item triggers", () => {
  it("book marked read → one celebration with the book as target", async () => {
    const book = await addBook(ctx.items, "L'Anomalie");
    await ctx.items.updateItem(book.id, { status: "read" });
    await ctx.settle();

    expect(ctx.queue.current()).toEqual({
      key: `book_read:${book.id}`,
      kind: "book_read",
      title: "L'Anomalie",
      target: { kind: "item", id: book.id },
      line: null,
    });
  });

  it("film watched and series finished celebrate; a series episode alone does not", async () => {
    const film = await addMovie(ctx.items, "Anatomie d'une chute");
    const series = await addMovie(ctx.items, "Dix pour cent", "series");
    await ctx.items.updateItem(series.id, {
      episodeProgress: { S1E1: { watchedAt: "2026-12-09" } },
      nextEpisodeKey: "S1E2",
    });
    await ctx.items.updateItem(film.id, { status: "watched", watchedAt: "2026-12-09" });
    await ctx.items.updateItem(series.id, { status: "watched" });
    await ctx.settle();

    expect(ctx.shown.map((c) => c.kind)).toEqual(["film_watched"]);
    ctx.advance(10_000);
    expect(ctx.shown.map((c) => [c.kind, c.title])).toEqual([
      ["film_watched", "Anatomie d'une chute"],
      ["series_finished", "Dix pour cent"],
    ]);
  });

  it("moving between other statuses, or saving the same status again, does not celebrate", async () => {
    const book = await addBook(ctx.items, "Veiller sur elle");
    await ctx.items.updateItem(book.id, { status: "reading" });
    await ctx.items.updateItem(book.id, { status: "paused" });
    await ctx.items.updateItem(book.id, { title: "Veiller sur elle (poche)" });
    await ctx.settle();
    expect(ctx.shown).toEqual([]);

    await ctx.items.updateItem(book.id, { status: "read" });
    await ctx.items.updateItem(book.id, { status: "read" });
    await ctx.settle();
    expect(ctx.shown).toHaveLength(1);
  });

  it("un-marking (undo) before it shows retracts it; marking again celebrates", async () => {
    const book = await addBook(ctx.items, "Jacaranda");
    ctx.queue.setBlocked(true);
    await ctx.items.updateItem(book.id, { status: "read" });
    await ctx.items.updateItem(book.id, { status: "to_read" });
    await ctx.settle();
    ctx.queue.setBlocked(false);
    expect(ctx.queue.current()).toBeNull();

    await ctx.items.updateItem(book.id, { status: "read" });
    await ctx.settle();
    expect(ctx.queue.current()?.title).toBe("Jacaranda");
  });

  it("racing taps (« Lu » then « En cours ») never leave a celebration for the undone state", async () => {
    const book = await addBook(ctx.items, "Kiffe kiffe demain");
    ctx.queue.setBlocked(true);
    const first = ctx.items.updateItem(book.id, { status: "read" });
    const second = ctx.items.updateItem(book.id, { status: "reading" });
    await Promise.all([first, second]);
    await ctx.settle();
    ctx.queue.setBlocked(false);
    expect(ctx.queue.current()).toBeNull();
  });

  it("editItem celebrates and retracts from its own before and after (028)", async () => {
    const book = await addBook(ctx.items, "Son odeur après la pluie");
    ctx.queue.setBlocked(true);
    const { before, after } = await ctx.items.editItem(book.id, () => ({ status: "read" }));
    expect([before.status, after.status]).toEqual(["to_read", "read"]);
    await ctx.settle();
    ctx.queue.setBlocked(false);
    expect(ctx.queue.current()?.key).toBe(`book_read:${book.id}`);

    await ctx.items.editItem(book.id, () => ({ rating: 5 }));
    await ctx.items.editItem(book.id, () => ({ status: "read" }));
    await ctx.settle();
    expect(ctx.shown.filter((c) => c.kind === "book_read")).toHaveLength(1);

    await ctx.items.editItem(book.id, () => ({ status: "reading" }), { reading: { kind: "undo" } });
    await ctx.settle();
    expect(ctx.queue.current()).toBeNull();
  });

  it("editItem never celebrates in a bulk action, nor for a state undone by a racing tap", async () => {
    const book = await addBook(ctx.items, "Triste tigre");
    await ctx.celebrations.withoutCelebrations(() =>
      ctx.items.editItem(book.id, () => ({ status: "read" })),
    );
    await ctx.items.updateItem(book.id, { status: "to_read" });
    ctx.queue.setBlocked(true);
    await Promise.all([
      ctx.items.updateItem(book.id, { status: "read" }),
      ctx.items.editItem(book.id, () => ({ status: "reading" })),
    ]);
    await ctx.settle();
    ctx.queue.setBlocked(false);
    expect(ctx.shown).toEqual([]);
  });

  it("deleting the item retracts its celebration", async () => {
    const book = await addBook(ctx.items, "Chanson douce");
    ctx.queue.setBlocked(true);
    await ctx.items.updateItem(book.id, { status: "read" });
    await ctx.items.deleteItem(book.id);
    await ctx.settle();
    ctx.queue.setBlocked(false);
    expect(ctx.queue.current()).toBeNull();
  });

  it("a book marked read on another day, or on an unknown day, never celebrates", async () => {
    const old = await addBook(ctx.items, "L'Étranger");
    const someday = await addBook(ctx.items, "La Peste");
    await ctx.items.updateItem(old.id, { status: "read", finishedOn: "2019-03-12" });
    await ctx.items.updateItem(someday.id, { status: "read", finishDateUnknown: true });
    await ctx.settle();
    expect(ctx.shown).toEqual([]);
  });

  it("changing the day of a book just marked read retracts its celebration", async () => {
    const book = await addBook(ctx.items, "Le Mage du Kremlin");
    ctx.queue.setBlocked(true);
    await ctx.items.updateItem(book.id, { status: "read", finishedOn: "2026-12-09" });
    await ctx.items.updateItem(book.id, { finishedOn: "2019-03-12" });
    await ctx.settle();
    ctx.queue.setBlocked(false);
    expect(ctx.queue.current()).toBeNull();
  });

  it("re-marking the same book in the session never celebrates twice", async () => {
    const book = await addBook(ctx.items, "Le Consentement");
    await ctx.items.updateItem(book.id, { status: "read" });
    await ctx.settle();
    ctx.advance(10_000);
    await ctx.items.updateItem(book.id, { status: "reading" });
    await ctx.items.updateItem(book.id, { status: "read" });
    await ctx.settle();
    expect(ctx.queue.current()).toBeNull();
    expect(ctx.shown).toHaveLength(1);
  });
});

describe("no celebration for bulk actions or sync", () => {
  it("writes made inside withoutCelebrations never celebrate (bulk mark)", async () => {
    const books = await Promise.all(
      ["Un", "Deux", "Trois", "Quatre", "Cinq"].map((title) => addBook(ctx.items, title)),
    );
    await ctx.celebrations.withoutCelebrations(async () => {
      for (const book of books) await ctx.items.updateItem(book.id, { status: "read" });
    });
    await ctx.settle();
    ctx.advance(60_000);
    expect(ctx.shown).toEqual([]);

    // Bulk done: a later single-item finish celebrates again.
    const more = await addBook(ctx.items, "Six");
    await ctx.items.updateItem(more.id, { status: "read" });
    await ctx.settle();
    expect(ctx.queue.current()?.title).toBe("Six");
  });

  it("a status received through sync (applyRemote on the raw use cases) never celebrates", async () => {
    const book = await addBook(ctx.items, "Dune");
    const remote = await ctx.raw.getItem(book.id);
    const { itemToWire } = await import("@/domain/item");
    await ctx.items.applyRemote([
      itemToWire(
        {
          ...remote!,
          status: "read",
          fieldsUpdatedAt: { ...remote!.fieldsUpdatedAt, status: "9999999999999-0000-zzzz" },
        },
        "2026-12-09T09:00:00.000Z",
      ),
    ]);
    await ctx.settle();
    expect((await ctx.raw.getItem(book.id))?.status).toBe("read");
    expect(ctx.shown).toEqual([]);
  });

  it("the trigger API ignores celebrate events from sync or bulk, but still retracts", async () => {
    const queue = { push: vi.fn(), retract: vi.fn() };
    const triggers = createCelebrationTriggers({
      queue: queue as unknown as Parameters<typeof createCelebrationTriggers>[0]["queue"],
      now: () => NOW,
    });
    const reading = makeBookLibraryItem({ status: "reading" });
    const read = { ...reading, status: "read" as const };
    await triggers.itemWritten(reading, read, "sync");
    await triggers.itemWritten(reading, read, "bulk");
    expect(queue.push).not.toHaveBeenCalled();
    await triggers.itemWritten(read, reading, "bulk");
    expect(queue.retract).toHaveBeenCalledWith(`book_read:${read.id}`);
    await triggers.itemWritten(reading, read, "local");
    expect(queue.push).toHaveBeenCalledWith(expect.objectContaining({ line: null }));
  });
});

describe("year-goal line", () => {
  it("« Ton 18e livre de l'année » when a reading goal exists", async () => {
    ctx = setup({ goals: { book: 20 } });
    for (let i = 1; i <= 17; i += 1) {
      const book = await addBook(ctx.raw, `Lu ${i}`);
      await ctx.raw.updateItem(book.id, { status: "read" });
    }
    const book = await addBook(ctx.items, "L'Anomalie");
    await ctx.items.updateItem(book.id, { status: "read" });
    await ctx.settle();
    expect(ctx.queue.current()?.line).toEqual({ kind: "year_count", domain: "book", count: 18 });
  });

  it("« Objectif atteint » on the book that reaches the goal", async () => {
    ctx = setup({ goals: { book: 2 } });
    const first = await addBook(ctx.raw, "Premier");
    await ctx.raw.updateItem(first.id, { status: "read" });
    const book = await addBook(ctx.items, "Second");
    await ctx.items.updateItem(book.id, { status: "read" });
    await ctx.settle();
    expect(ctx.queue.current()?.line).toEqual({
      kind: "year_goal_reached",
      domain: "book",
      target: 2,
      year: 2026,
    });
  });

  it("no line without a goal for the year", async () => {
    const book = await addBook(ctx.items, "Sans objectif");
    await ctx.items.updateItem(book.id, { status: "read" });
    await ctx.settle();
    expect(ctx.queue.current()?.line).toBeNull();
  });

  it("films and series count separately; the watch goal counts both", async () => {
    ctx = setup({ goals: { movie: 10 } });
    const seen = await addMovie(ctx.raw, "Déjà vu");
    await ctx.raw.updateItem(seen.id, { status: "watched" });
    const series = await addMovie(ctx.items, "Dix pour cent", "series");
    await ctx.items.updateItem(series.id, { status: "watched" });
    await ctx.settle();
    expect(ctx.queue.current()?.line).toEqual({ kind: "year_count", domain: "series", count: 1 });

    ctx.queue.dismiss();
    ctx.advance(1_000);
    const film = await addMovie(ctx.items, "Perfect Days");
    await ctx.items.updateItem(film.id, { status: "watched" });
    await ctx.settle();
    expect(ctx.queue.current()?.line).toEqual({ kind: "year_count", domain: "film", count: 2 });
  });

  it("« Objectif atteint » for the watch goal counts films and series together", async () => {
    ctx = setup({ goals: { movie: 2 } });
    const series = await addMovie(ctx.raw, "Fleabag", "series");
    await ctx.raw.updateItem(series.id, { status: "watched" });
    const film = await addMovie(ctx.items, "Aftersun");
    await ctx.items.updateItem(film.id, { status: "watched" });
    await ctx.settle();
    expect(ctx.queue.current()?.line).toEqual({
      kind: "year_goal_reached",
      domain: "movie",
      target: 2,
      year: 2026,
    });
  });

  it("no line when the finish does not fall in this year, or the year is unknown", async () => {
    const goals: YearGoalsPort = { targetFor: async () => 5, listItems: async () => [] };
    const book = {
      ...makeBookLibraryItem({ status: "read" }),
      // Read on 2025-01-01: last year.
      fieldsUpdatedAt: { status: "1735689600000-0-device-a" },
    };
    expect(await yearLineFor("book_read", book, goals, NOW)).toBeNull();
    expect(await yearLineFor("book_read", book, goals, Number.NaN)).toBeNull();
  });

  it("a failing goal lookup still celebrates, without the line", async () => {
    const queue = { push: vi.fn(), retract: vi.fn() };
    const triggers = createCelebrationTriggers({
      queue: queue as unknown as Parameters<typeof createCelebrationTriggers>[0]["queue"],
      yearGoals: {
        targetFor: async () => {
          throw new Error("idb closed");
        },
        listItems: async () => [],
      },
      now: () => NOW,
    });
    const items = createItemUseCases({
      repository: new InMemoryItemRepository(),
      idGenerator: { newId: () => "00000000-0000-4000-8000-000000000001" },
      now: () => NOW,
    });
    const before = await items.createItem("book", "Résilient");
    const after = await items.updateItem(before.id, { status: "read" });
    await triggers.itemWritten(before, after, "local");
    expect(queue.push).toHaveBeenCalledWith(expect.objectContaining({ line: null }));
  });
});

describe("goal reached (015 Objectifs, behind a port)", () => {
  const event = (origin: GoalReached["origin"]): GoalReached => ({
    goalId: "goal-1",
    periodKey: "2026",
    title: "20 livres en 2026",
    origin,
  });

  it("maps a goal to one celebration per period", () => {
    expect(goalCelebration(event("local"))).toEqual({
      key: "goal_reached:goal-1:2026",
      kind: "goal_reached",
      title: "20 livres en 2026",
      target: { kind: "goal", id: "goal-1" },
      line: null,
    });
  });

  it("celebrates local progress only, through the connected port", async () => {
    let emit: ((e: GoalReached) => void) | undefined;
    let emitUndone: ((e: GoalUndone) => void) | undefined;
    const unsubscribe = vi.fn();
    const triggers: CelebrationTriggers = createCelebrationTriggers({
      queue: ctx.queue,
      now: () => NOW,
    });
    const off = connectGoalCelebrations(
      {
        onGoalReached(listener) {
          emit = listener;
          return unsubscribe;
        },
        onGoalUndone(listener) {
          emitUndone = listener;
          return unsubscribe;
        },
      },
      triggers,
    );
    emit!(event("sync"));
    emit!(event("bulk"));
    await ctx.settle();
    expect(ctx.queue.current()).toBeNull();

    emit!(event("local"));
    await ctx.settle();
    expect(ctx.queue.current()?.kind).toBe("goal_reached");
    ctx.queue.dismiss();

    // « Annuler » while the celebration waits behind the toast (028 FR-018).
    const december = { ...event("local"), periodKey: "2026-12" };
    ctx.queue.setBlocked(true);
    emit!(december);
    emitUndone!({ goalId: "goal-1", periodKey: "2026-12" });
    await ctx.settle();
    ctx.queue.setBlocked(false);
    ctx.advance(1_000);
    expect(ctx.queue.current()).toBeNull();

    // Reached again later, it is celebrated.
    emit!(december);
    await ctx.settle();
    expect(ctx.queue.current()?.key).toBe("goal_reached:goal-1:2026-12");
    off();
    expect(unsubscribe).toHaveBeenCalledTimes(2);
  });
});
