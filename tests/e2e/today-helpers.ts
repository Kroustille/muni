import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";

import { newItem, type Item, type NewItemInput } from "../../src/domain/item";
import type { BookQuote } from "../../src/domain/book-quote";
import { readingDayId, type ReadingDay } from "../../src/domain/reading-day";
import type { Souvenir } from "../../src/domain/souvenir";

/** Calendar day in Paris, `YYYY-MM-DD`, `offsetDays` from today. */
export function parisDateKey(offsetDays = 0): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(Date.now() + offsetDays * 86_400_000));
}

/** A valid local item record (built by the domain), with optional field stamps. */
export function buildItem(
  input: Omit<NewItemInput, "id" | "createdAt"> & { createdAt?: string },
  fieldsUpdatedAt: Record<string, string> = {},
): Item {
  const item = newItem({ id: randomUUID(), createdAt: new Date().toISOString(), ...input });
  return { ...item, fieldsUpdatedAt };
}

export function buildBookQuote(bookItemId: string, text: string, page: number | null): BookQuote {
  return {
    id: randomUUID(),
    bookItemId,
    text,
    page,
    createdAt: new Date().toISOString(),
    deletedAt: null,
    fieldsUpdatedAt: {},
  };
}

export function buildSouvenir(title: string, occurredOn: string): Souvenir {
  return {
    id: randomUUID(),
    title,
    occurredOn,
    body: null,
    mood: null,
    place: null,
    favourite: false,
    links: [],
    createdAt: new Date().toISOString(),
    deletedAt: null,
    fieldsUpdatedAt: {},
  };
}

type LocalStore =
  | "items"
  | "bookQuotes"
  | "movieQuotes"
  | "souvenirs"
  | "activity_suggestion_snapshot"
  // 022: compositions and their sessions (SC-010 extended).
  | "musicPracticeCompositions"
  | "musicPracticeCompositionSessions"
  // 027: what the Fil de vie gathers (fil-de-vie-helpers.ts).
  | "musicPracticeDjSets"
  // 028: a piece being learned (direct-edit-helpers.ts).
  | "musicPracticeLearningPieces"
  | "musicPracticeExercises"
  | "musicPracticeInstruments"
  | "musicPracticeLogs"
  | "fitnessWorkoutLogs"
  | "fitnessSessionTemplates"
  | "fitnessScheduledSessions"
  | "plants"
  | "plantCareEvents"
  | "vegetableCultures"
  | "vegetableMilestones"
  | "goals"
  | "goalCheckins"
  | "achievements"
  | "codeProjects"
  | "codeProgress"
  | "readingDays"
  // 028: who and where a full souvenir or book points to (direct-edit-helpers.ts).
  | "persons"
  | "places"
  // 028: the ouvrage of a full recipe.
  | "cookbooks";

/** A book and a day, as the owner sees them. */
export type StoredDay = { day: string; page: number | null };

/** A book's reading days as IndexedDB stores them, for `seedLocal`. */
export function buildReadingDays(
  bookId: string,
  days: readonly StoredDay[],
): Promise<ReadingDay[]> {
  return Promise.all(
    days.map(async ({ day, page }) => ({
      id: await readingDayId(bookId, day),
      bookId,
      readOn: day,
      page,
      insightsOnly: false,
      createdAt: `${day}T20:00:00.000Z`,
      deletedAt: null,
      fieldsUpdatedAt: {},
    })),
  );
}

/** The reading days this device holds for a book, without those kept for the statistics alone. */
export function storedDays(page: Page, bookId: string): Promise<StoredDay[]> {
  return page.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("muni");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const request = db.transaction("readingDays").objectStore("readingDays").getAll();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    db.close();
    return rows
      .filter((row) => row.bookId === id && row.deletedAt === null && !row.insightsOnly)
      .map((row) => ({ day: row.readOn as string, page: row.page as number | null }))
      .sort((a, b) => a.day.localeCompare(b.day));
  }, bookId);
}

/** Waits until Aujourd'hui has done its first local reads (and stored today's 014 snapshot). */
export async function waitForTodayReady(page: Page): Promise<void> {
  await page.waitForFunction(() => performance.getEntriesByName("muni:today-ready").length > 0);
}

/**
 * Writes rows straight into this device's IndexedDB (no outbox: they never sync) and drops
 * today's 014 suggestion snapshot so the next visit recomputes it with the new rows.
 */
export async function seedLocal(
  page: Page,
  rows: Partial<Record<Exclude<LocalStore, "activity_suggestion_snapshot">, unknown[]>>,
): Promise<void> {
  // On Aujourd'hui, let the first visit store its (empty) snapshot before it is dropped.
  if (new URL(page.url()).pathname === "/") await waitForTodayReady(page);
  await page.evaluate(async (byStore) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("muni");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    const stores = [...Object.keys(byStore), "activity_suggestion_snapshot"];
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(stores, "readwrite");
      for (const [store, list] of Object.entries(byStore)) {
        for (const row of list as unknown[]) tx.objectStore(store).put(row);
      }
      tx.objectStore("activity_suggestion_snapshot").clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, rows);
}

/** Old enough for 014 to suggest it again (« Commencer à lire », « Cuisiner »). */
export const STALE_ISO = "2025-06-01T10:00:00.000Z";

/**
 * A full Aujourd'hui: a book being read (p. 212 sur 580) with a saved quote, a series in
 * progress (S2 · épisode 3), three activities this week (2 films, 1 book) and two stale
 * titles for « Une idée ».
 */
export function todayFixtures() {
  const now = new Date().toISOString();
  const reading = buildItem({
    type: "book",
    title: "Veiller sur elle",
    author: "Jean-Baptiste Andrea",
    status: "reading",
    pagesRead: 212,
    pageCount: 580,
  });
  const series = buildItem({
    type: "movie",
    title: "Dix pour cent",
    status: "in_progress",
    mediaKind: "series",
    nextEpisodeKey: "S2E3",
  });
  const watched = ["Anatomie d'une chute", "Le Règne animal"].map((title) =>
    buildItem({
      type: "movie",
      title,
      status: "watched",
      mediaKind: "film",
      watchedAt: parisDateKey(),
    }),
  );
  const finished = buildItem(
    { type: "book", title: "L'Anomalie", status: "read" },
    { status: now },
  );
  const staleBook = buildItem(
    { type: "book", title: "Livre qui attend", status: "to_read", createdAt: STALE_ISO },
    { status: STALE_ISO },
  );
  const staleRecipe = buildItem({ type: "recipe", title: "Tarte tatin", createdAt: STALE_ISO });
  const quote = buildBookQuote(reading.id, "Il faut savoir veiller sur ce qui compte.", 42);
  return {
    items: [reading, series, ...watched, finished, staleBook, staleRecipe],
    quote,
    reading,
    series,
    staleTitles: [staleBook.title, staleRecipe.title],
  };
}
