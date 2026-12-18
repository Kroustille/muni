import { expect, type Locator, type Page } from "@playwright/test";
import fr from "../../src/i18n/fr.json";

/** Calm-list helpers (016 US4): seed the device store, find rows, swipe, open the menus. */

type SeedItem = {
  type: "book" | "movie" | "shopping" | "recipe" | "music_artist" | "music_track";
  title: string;
} & Record<string, unknown>;

const ITEM_DEFAULTS = {
  author: null,
  status: null,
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
};

/**
 * Writes items straight into the device store (IndexedDB "muni"), faster than adding them one
 * by one and independent of the quick-add UI. Call after signIn (the app has created the DB);
 * the next navigation reads them. Items stay on this device unless a later edit syncs them.
 */
export async function seedItems(page: Page, items: SeedItem[]): Promise<void> {
  const base = Date.parse("2026-01-01T09:00:00.000Z");
  const rows = items.map((item, index) => ({
    ...ITEM_DEFAULTS,
    createdAt: new Date(base + index * 60_000).toISOString(),
    ...item,
  }));
  await page.evaluate(async (rowsToWrite) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("muni");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      for (const row of rowsToWrite)
        tx.objectStore("items").put({ id: crypto.randomUUID(), ...row });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, rows);
}

/**
 * Keeps the device store's items busy for `ms`, as a sync writing a pulled page does: one
 * readwrite transaction stays open, so every item read or write the app issues meanwhile waits
 * for it. Returns once the hold is in place; reloading the page drops it.
 */
export async function holdItemStore(page: Page, ms: number): Promise<void> {
  await page.evaluate(
    (holdMs) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("muni");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction(["items", "outbox"], "readwrite");
          const items = tx.objectStore("items");
          const until = performance.now() + holdMs;
          const keepBusy = () => {
            if (performance.now() < until) items.count().onsuccess = keepBusy;
          };
          keepBusy();
          tx.oncomplete = () => db.close();
          resolve();
        };
      }),
    ms,
  );
}

export const rows = (page: Page): Locator => page.getByTestId("list-row");

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/**
 * The row titled `title`. Its link is named after the title, or the title then more after « , »
 * (025: « Pommes, quantité : 2 kilogrammes »).
 */
export const row = (page: Page, title: string): Locator =>
  rows(page).filter({
    has: page.getByRole("link", { name: new RegExp(`^${escapeRegExp(title)}(, |$)`, "u") }),
  });

export async function openListTab(page: Page, tab: string): Promise<void> {
  await page.getByTestId(`list-tab-${tab}`).click();
  await expect(page.getByTestId(`list-tab-${tab}`)).toHaveAttribute("aria-selected", "true");
}

/** Drags a row horizontally with the mouse (Pointer Events), past the commit threshold. */
export async function swipeRow(target: Locator, direction: "right" | "left"): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error("row not visible");
  const page = target.page();
  const y = box.y + box.height / 2;
  const startX = box.x + box.width / 2;
  const distance = box.width * 0.45 * (direction === "right" ? 1 : -1);
  await page.mouse.move(startX, y);
  await page.mouse.down();
  for (let step = 1; step <= 8; step += 1) {
    await page.mouse.move(startX + (distance * step) / 8, y);
  }
  await page.mouse.up();
}

/** Bulk selection (007) lives in the list header « ⋯ » menu. */
export async function startListSelection(page: Page): Promise<void> {
  await page.getByTestId("list-menu").click();
  await page.getByTestId("list-menu-select").click();
  await expect(page.getByRole("button", { name: fr["list.selection.done"] })).toBeVisible();
}

/** Opens the « Filtres » sheet and returns it. */
export async function openFilters(page: Page): Promise<Locator> {
  await page.getByTestId("list-filters").click();
  const sheet = page.getByTestId("list-filters-sheet");
  await expect(sheet).toBeVisible();
  return sheet;
}

/** Opens a row's « Actions » sheet (the button shows on hover or focus). */
export async function openRowActions(page: Page, title: string): Promise<Locator> {
  const target = row(page, title);
  await target.hover();
  await target.getByTestId("list-row-actions").click();
  const sheet = page.getByTestId("list-row-actions-sheet");
  await expect(sheet).toBeVisible();
  return sheet;
}

/** Status change through the row « Actions » sheet (keyboard / screen-reader path). */
export async function setRowStatus(page: Page, title: string, status: string): Promise<void> {
  const sheet = await openRowActions(page, title);
  await sheet.getByTestId(`list-row-action-status-${status}`).click();
  await expect(sheet).toHaveCount(0);
}

/** Deletes a row through its « Actions » sheet (the 001 undo toast follows). */
export async function deleteRow(page: Page, title: string): Promise<void> {
  const sheet = await openRowActions(page, title);
  await sheet.getByTestId("list-row-action-delete").click();
  await expect(sheet).toHaveCount(0);
}
