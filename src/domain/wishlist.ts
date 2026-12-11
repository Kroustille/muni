import { z } from "zod";

import {
  buildBookCoverKey,
  parseCoverIsbn,
  parseOpenLibraryWorkId,
  type BookCoverKey,
  type CoverSize,
} from "./cover-key";
import type { Item } from "./item";

/**
 * « Pas encore chez moi » and the private gift-list link (018). The mention lives on items of the
 * wishlist types; the link is a server-only row whose token is derived, never stored
 * (data-model.md). Everything here is pure: no clock, no randomness, no crypto.
 */

/** Item types that may carry the mention and appear on the shared page (books in v1). */
export const WISHLIST_ITEM_TYPES = ["book"] as const;
export type WishlistItemType = (typeof WISHLIST_ITEM_TYPES)[number];

export const SHARE_LINK_LIFETIME_MONTHS = 3;
export const SHARE_DISPLAY_NAME_MAX = 60;
export const SHARE_PAGE_MAX_ENTRIES = 500;

export function isWishlistItemType(type: string): type is WishlistItemType {
  return (WISHLIST_ITEM_TYPES as readonly string[]).includes(type);
}

// ---------------------------------------------------------------------------------------------
// Token
// ---------------------------------------------------------------------------------------------

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** 43 base64url characters (a 32-byte HMAC-SHA256 output); checked before any lookup. */
export function isShareTokenFormat(raw: string): boolean {
  return TOKEN_PATTERN.test(raw);
}

/** Versioned HMAC input: "muni/wishlist-share/v1" ‖ 0x00 ‖ userId ‖ 0x00 ‖ shareId (UTF-8). */
export const SHARE_TOKEN_CONTEXT = "muni/wishlist-share/v1";

export function shareTokenMessage(userId: string, shareId: string): Uint8Array {
  if (userId.includes("\u0000") || shareId.includes("\u0000")) {
    throw new Error("share token inputs must not contain NUL");
  }
  return new TextEncoder().encode(`${SHARE_TOKEN_CONTEXT}\u0000${userId}\u0000${shareId}`);
}

// ---------------------------------------------------------------------------------------------
// Lifetime
// ---------------------------------------------------------------------------------------------

function daysInMonthUtc(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/** Same UTC time of day, day clamped to the target month's last day. */
export function addCalendarMonthsUtc(instant: Date, months: number): Date {
  const total = instant.getUTCFullYear() * 12 + instant.getUTCMonth() + months;
  const year = Math.floor(total / 12);
  const monthIndex = total - year * 12;
  const day = Math.min(instant.getUTCDate(), daysInMonthUtc(year, monthIndex));
  return new Date(
    Date.UTC(
      year,
      monthIndex,
      day,
      instant.getUTCHours(),
      instant.getUTCMinutes(),
      instant.getUTCSeconds(),
      instant.getUTCMilliseconds(),
    ),
  );
}

export function shareExpiresAt(createdAt: Date): Date {
  return addCalendarMonthsUtc(createdAt, SHARE_LINK_LIFETIME_MONTHS);
}

/** Valid while `now` is strictly before `expiresAt` (server clock). */
export function isShareActive(expiresAt: Date, now: Date): boolean {
  return now.getTime() < expiresAt.getTime();
}

// ---------------------------------------------------------------------------------------------
// Owner answer (`/api/wishlist-share`, contracts/wishlist-share-api.md)
// ---------------------------------------------------------------------------------------------

/**
 * active: before the expiry and made under the current secret; expired: the expiry is reached;
 * invalidated: the server secret changed since (only while sharing is available).
 */
export const SHARE_STATES = ["active", "expired", "invalidated"] as const;
export type ShareState = (typeof SHARE_STATES)[number];

export const shareStatusSchema = z.object({
  displayName: z.string(),
  /** ISO 8601 UTC: creation or last regeneration. */
  createdAt: z.string(),
  /** ISO 8601 UTC: createdAt + 3 calendar months. */
  expiresAt: z.string(),
  state: z.enum(SHARE_STATES),
  /** The link itself: present only when sharing is available and the state is active. */
  url: z.string().optional(),
});
export type ShareStatus = z.infer<typeof shareStatusSchema>;

export const shareAnswerSchema = z.object({
  /** False: the server has no valid SHARE_LINK_SECRET, sharing is off. */
  available: z.boolean(),
  share: shareStatusSchema.nullable(),
});
export type ShareAnswer = z.infer<typeof shareAnswerSchema>;

// ---------------------------------------------------------------------------------------------
// Display name
// ---------------------------------------------------------------------------------------------

/** Control characters (C0 except tab and line breaks, DEL, C1): a display name never holds them. */
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u;

/** Trimmed, inner whitespace runs collapsed, 1–60 characters; null otherwise. */
export function normalizeDisplayName(raw: string): string | null {
  if (CONTROL.test(raw)) return null;
  const name = raw.trim().replace(/\s+/gu, " ");
  const length = [...name].length;
  return length >= 1 && length <= SHARE_DISPLAY_NAME_MAX ? name : null;
}

// ---------------------------------------------------------------------------------------------
// Projection
// ---------------------------------------------------------------------------------------------

/** The only item fields the public projection may read. */
export type WishlistSource = Pick<
  Item,
  "type" | "title" | "author" | "publisher" | "publicationYear" | "isbn" | "workId"
>;

export type WishlistEntry = {
  type: WishlistItemType;
  title: string;
  author: string | null;
  edition: { publisher: string | null; year: number | null };
  isbn: string | null;
  /** Public catalog keys of the cover; null means no request at all. */
  cover: { isbn: string | null; work: string | null } | null;
};

/** On the wishlist: a non-deleted item of a wishlist type carrying the mention. */
export function isOnWishlist(item: Pick<Item, "type" | "notOwned" | "deletedAt">): boolean {
  return item.deletedAt === null && item.notOwned === true && isWishlistItemType(item.type);
}

const clean = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
};

export function toWishlistEntry(source: WishlistSource): WishlistEntry {
  const coverIsbn = parseCoverIsbn(source.isbn) ?? null;
  const coverWork = parseOpenLibraryWorkId(source.workId) ?? null;
  return {
    type: "book",
    title: source.title,
    author: clean(source.author),
    edition: { publisher: clean(source.publisher), year: source.publicationYear ?? null },
    isbn: clean(source.isbn),
    cover: coverIsbn === null && coverWork === null ? null : { isbn: coverIsbn, work: coverWork },
  };
}

/** The cover key an entry's image is requested with; null when it has none. */
export function wishlistCoverKey(entry: WishlistEntry, size: CoverSize): BookCoverKey | null {
  if (entry.cover === null) return null;
  return buildBookCoverKey(
    {
      ...(entry.cover.isbn !== null && { isbn: entry.cover.isbn }),
      ...(entry.cover.work !== null && { work: entry.cover.work }),
    },
    size,
  );
}

const collator = new Intl.Collator("fr", { sensitivity: "base", numeric: true });

/** French collation on title, then author; the input is left as is. */
export function sortWishlistEntries(entries: readonly WishlistEntry[]): WishlistEntry[] {
  return [...entries].sort(
    (a, b) =>
      collator.compare(a.title, b.title) || collator.compare(a.author ?? "", b.author ?? ""),
  );
}
