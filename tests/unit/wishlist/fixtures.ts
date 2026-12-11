import { newItem, type BookStatus, type Item, type NewItemInput } from "@/domain/item";

/**
 * 018 builders: books with and without the « Pas encore chez moi » mention, a wishlisted book
 * whose private fields all hold markers (they must never reach the public page), other types,
 * share rows, a fake clock and two fixed HMAC keys.
 */

export const OWNER_ID = "10000000-0000-4000-8000-000000000018";
export const OTHER_USER_ID = "10000000-0000-4000-8000-000000000081";

let counter = 0;

export function fixtureId(): string {
  counter += 1;
  return `18000000-0000-4000-8000-${counter.toString(16).padStart(12, "0")}`;
}

export function book(input: Partial<NewItemInput> = {}, extra: Partial<Item> = {}): Item {
  const created = newItem({
    id: fixtureId(),
    type: "book",
    title: `Livre ${counter}`,
    createdAt: `2026-11-${String((counter % 28) + 1).padStart(2, "0")}T10:00:00.000Z`,
    ...input,
  });
  return { ...created, ...extra };
}

export function wishlisted(input: Partial<NewItemInput> = {}, extra: Partial<Item> = {}): Item {
  return book({ notOwned: true, ...input }, extra);
}

export const BOOK_STATUSES_ALL: readonly BookStatus[] = ["to_read", "reading", "read", "paused"];

/** One wishlisted and one owned book per status. */
export function booksInEveryStatus(): { wished: Item[]; owned: Item[] } {
  return {
    wished: BOOK_STATUSES_ALL.map((status) => wishlisted({ status, title: `Envie ${status}` })),
    owned: BOOK_STATUSES_ALL.map((status) => book({ status, title: `Chez moi ${status}` })),
  };
}

/** Markers that must never appear on the public page or in its projection. */
export const PRIVATE_MARKERS = {
  recommendedBy: "MARQUEUR-CONSEIL-7f3a",
  notes: "MARQUEUR-NOTES-91bc",
  tags: "MARQUEUR-TAG-55d0",
  loanedTo: "MARQUEUR-PRET-c2e8",
  seriesName: "MARQUEUR-SERIE-0a4f",
  synopsis: "MARQUEUR-SYNOPSIS-6e21",
} as const;

/** A wishlisted book whose every private field holds a distinctive marker. */
export function wishlistedWithPrivateMarkers(): Item {
  return wishlisted(
    {
      title: "Veiller sur elle",
      author: "Jean-Baptiste Andrea",
      publisher: "L'Iconoclaste",
      publicationYear: 2023,
      isbn: "9782378803759",
      workId: "OL123W",
      status: "read",
      rating: 5,
      recommendedBy: PRIVATE_MARKERS.recommendedBy,
      notes: PRIVATE_MARKERS.notes,
      tags: [PRIVATE_MARKERS.tags],
      loanedTo: PRIVATE_MARKERS.loanedTo,
      loanedAt: "2026-11-02",
      seriesName: PRIVATE_MARKERS.seriesName,
      seriesPosition: 2,
      synopsis: PRIVATE_MARKERS.synopsis,
      mood: "intense",
      pace: "lent",
      pageCount: 400,
      finishedOn: "2026-11-20",
    },
    { createdAt: "2026-11-01T08:00:00.000Z" },
  );
}

export function movie(input: Partial<NewItemInput> = {}): Item {
  return newItem({
    id: fixtureId(),
    type: "movie",
    title: `Film ${counter}`,
    createdAt: "2026-11-05T10:00:00.000Z",
    mediaKind: "film",
    ...input,
  });
}

export function shopping(input: Partial<NewItemInput> = {}): Item {
  return newItem({
    id: fixtureId(),
    type: "shopping",
    title: `Course ${counter}`,
    createdAt: "2026-11-05T10:00:00.000Z",
    ...input,
  });
}

/** Server row of a share link (same shape as `WishlistShareRow`). */
export type ShareRowFixture = {
  userId: string;
  id: string;
  tokenHash: string;
  displayName: string;
  createdAt: Date;
  expiresAt: Date;
};

export function shareRow(overrides: Partial<ShareRowFixture> = {}): ShareRowFixture {
  return {
    userId: OWNER_ID,
    id: "20000000-0000-4000-8000-000000000001",
    tokenHash: "0".repeat(64),
    displayName: "Mes envies de lecture",
    createdAt: new Date("2026-12-10T10:00:00.000Z"),
    expiresAt: new Date("2027-03-10T10:00:00.000Z"),
    ...overrides,
  };
}

/** A controllable server clock. */
export function fakeClock(start = "2026-12-10T10:00:00.000Z") {
  let current = Date.parse(start);
  return {
    now: (): Date => new Date(current),
    set(iso: string | Date) {
      current = typeof iso === "string" ? Date.parse(iso) : iso.getTime();
    },
    advance(ms: number) {
      current += ms;
    },
  };
}

/** Two fixed 32-byte HMAC keys for the real deriver (test only). */
export const TEST_KEY_A = Uint8Array.from({ length: 32 }, (_, index) => index + 1);
export const TEST_KEY_B = Uint8Array.from({ length: 32 }, (_, index) => 200 - index);
