import type { BookQuote } from "@/domain/book-quote";
import type { Item } from "@/domain/item";
import type { MovieQuote } from "@/domain/movie-quote";

/** One saved quote with where it comes from (016 US8 « Une citation »). */
export type DailyQuote = {
  id: string;
  text: string;
  itemId: string;
  itemType: "book" | "movie";
  itemTitle: string;
  /** Book page, when noted. */
  page: number | null;
  /** Film scene or character, when noted. */
  context: string | null;
};

const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

/** FNV-1a: a small stable hash, so the daily order does not follow creation order. */
function stableHash(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function dayNumber(dateKey: string): number {
  const match = CALENDAR_DATE.exec(dateKey);
  if (!match) return stableHash(dateKey);
  return Math.floor(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / DAY_MS);
}

/**
 * The quote for `dateKey`: the same all day, a different one the next day as soon as there
 * are two, and every quote comes back within as many days as there are quotes. Null without
 * quotes (the block is hidden).
 */
export function pickDailyQuote<T extends { id: string }>(
  quotes: readonly T[],
  dateKey: string,
): T | null {
  if (quotes.length === 0) return null;
  const order = [...quotes].sort(
    (a, b) => stableHash(a.id) - stableHash(b.id) || a.id.localeCompare(b.id),
  );
  const day = dayNumber(dateKey);
  return order[((day % order.length) + order.length) % order.length]!;
}

/**
 * Book and film quotes whose title is still in the library, from already-loaded items (one
 * map lookup per quote, no read per quote).
 */
export function quoteCandidates(
  bookQuotes: readonly BookQuote[],
  movieQuotes: readonly MovieQuote[],
  items: readonly Item[],
): DailyQuote[] {
  const live = new Map<string, Item>();
  for (const item of items) {
    if (item.deletedAt === null && (item.type === "book" || item.type === "movie")) {
      live.set(item.id, item);
    }
  }
  const candidates: DailyQuote[] = [];
  for (const quote of bookQuotes) {
    const item = live.get(quote.bookItemId);
    if (quote.deletedAt !== null || item?.type !== "book") continue;
    candidates.push({
      id: quote.id,
      text: quote.text,
      itemId: item.id,
      itemType: "book",
      itemTitle: item.title,
      page: quote.page,
      context: null,
    });
  }
  for (const quote of movieQuotes) {
    const item = live.get(quote.movieItemId);
    if (quote.deletedAt !== null || item?.type !== "movie") continue;
    candidates.push({
      id: quote.id,
      text: quote.text,
      itemId: item.id,
      itemType: "movie",
      itemTitle: item.title,
      page: null,
      context: quote.context,
    });
  }
  return candidates;
}
