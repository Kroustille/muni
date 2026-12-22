import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";

import { formatHlc } from "../../src/domain/clock";
import { itemToWire, newItem, type Item, type NewItemInput } from "../../src/domain/item";
import { readingDayId, readingDayToWire } from "../../src/domain/reading-day";
import { t } from "./list-helpers";

/**
 * 026 e2e seeding: books and reading days pushed through the sync API, as another device would.
 * The device pulls them on its next page load, and the open screen follows.
 */

const OTHER_DEVICE = "e2e00000-0000-4000-8000-000000000026";
export const SYNC_WITHIN_MS = 20_000;

/** The stamp of a gesture made on another device on `day`, at `time` UTC. */
export function stampOn(day: string, time = "19:00"): string {
  const wallMs = Date.parse(`${day}T${time}:00.000Z`);
  return formatHlc({ wallMs, counter: 0, deviceId: OTHER_DEVICE });
}

/** A book as its device holds it; `stamps` say when each field was last written. */
export function seedBook(
  input: Omit<NewItemInput, "id" | "type" | "createdAt"> & { id?: string },
  stamps: Record<string, string> = {},
): Item {
  const book = newItem({
    id: randomUUID(),
    createdAt: "2026-01-05T10:00:00.000Z",
    ...input,
    type: "book",
  });
  return { ...book, fieldsUpdatedAt: stamps };
}

async function post(page: Page, path: string, data: unknown): Promise<void> {
  const response = await page.request.post(path, {
    headers: { origin: new URL(page.url()).origin },
    data,
  });
  expect(response.ok(), await response.text()).toBe(true);
}

export function pushBooks(page: Page, books: readonly Item[]): Promise<void> {
  return post(page, "/api/sync/push", { items: books.map((book) => itemToWire(book)) });
}

export type SeedDay = {
  bookId: string;
  day: string;
  page?: number;
  /** Removed on the other device, at this stamp. */
  removedAt?: string;
};

export async function pushReadingDays(page: Page, seeds: readonly SeedDay[]): Promise<void> {
  const days = await Promise.all(
    seeds.map(async ({ bookId, day, page: reached, removedAt }) => {
      const stamp = removedAt ?? stampOn(day);
      const at = new Date(Number(stamp.split("-")[0])).toISOString();
      return readingDayToWire({
        id: await readingDayId(bookId, day),
        bookId,
        readOn: day,
        page: reached ?? null,
        insightsOnly: false,
        createdAt: at,
        deletedAt: removedAt === undefined ? null : at,
        fieldsUpdatedAt: {
          deletedAt: stamp,
          ...(reached === undefined ? {} : { page: stamp }),
        },
      });
    }),
  );
  await post(page, "/api/sync/reading-days/push", { days });
}

/** Words no screen may use about a day without reading or a streak that ended (026 SC-008). */
export async function expectNoBlame(page: Page): Promise<void> {
  const text = await page.getByRole("main").innerText();
  expect(text).not.toMatch(
    /\b0 jours?\b|pas lu|sans lecture|sans lire|pas de lecture|aucune? (jour|lecture)|série (perdue|terminée|interrompue)|depuis ta dernière/i,
  );
}

/** « Série actuelle », when there is one. */
export const currentStreakLine = (page: Page) =>
  page.getByText(t("books.insights.streak_one").split(" {")[0]!);

/** The days lit on `/books/insights`, oldest first. */
export function litDays(page: Page): Promise<string[]> {
  return page
    .getByTestId("reading-heatmap")
    .locator("[data-active=true]")
    .evaluateAll((cells) => cells.map((cell) => cell.getAttribute("data-date") ?? ""));
}

/** Opens `/books/insights` once and waits for the sync to light exactly `days`. */
export async function expectLitDays(page: Page, days: readonly string[]): Promise<void> {
  await expect(page.getByTestId("reading-heatmap")).toBeVisible();
  await expect.poll(() => litDays(page), { timeout: SYNC_WITHIN_MS }).toEqual([...days].sort());
}
