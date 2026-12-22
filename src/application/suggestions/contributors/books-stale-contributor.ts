import type { SuggestionsDeps } from "@/application/suggestions/build-daily-suggestions";
import type {
  ContributorContext,
  DomainStaleContributor,
} from "@/application/suggestions/contributors/shared";
import { bookActivityAnchor, makeCandidate } from "@/application/suggestions/contributors/shared";
import { fieldStampToLocalDateKey, toLocalDateKey } from "@/application/shared/activity-days";
import type { Item } from "@/domain/item";

const isStarted = (item: Item): boolean => item.status === "reading" || item.status === "paused";

/** Each book's last reading day (026), up to today; undefined without the reading days. */
async function lastReadingDays(
  { readingDays }: SuggestionsDeps,
  { calendarDay }: ContributorContext,
  books: readonly Item[],
): Promise<Map<string, string> | undefined> {
  if (readingDays === undefined || !books.some(isStarted)) return undefined;
  const lines = await readingDays.list({ startDate: "0001-01-01", endDate: calendarDay });
  // Oldest first: the last line of a book wins.
  return new Map(lines.map((line) => [line.bookId, line.day]));
}

export const booksStaleContributor: DomainStaleContributor = {
  domainId: "book",
  async listStaleCandidates(deps, ctx) {
    const items = await deps.items.query({ type: "book" });
    const lastDays = await lastReadingDays(deps, ctx, items);
    const candidates = [];

    for (const item of items) {
      if (item.deletedAt !== null || !item.title.trim()) continue;

      if (isStarted(item)) {
        const lastDay = lastDays && (lastDays.get(item.id) ?? null);
        const anchor = bookActivityAnchor(item, ctx.timeZone, lastDay);
        if (!anchor) continue;
        const candidate = makeCandidate(
          {
            domainId: "book",
            itemId: item.id,
            kind: "resume_reading",
            title: item.title,
            subtitle: null,
            staleAnchorDate: anchor,
            deepLink: `/items/${item.id}`,
            primaryActionKey: "suggestions.action.open",
            minStaleDays: 14,
          },
          ctx.calendarDay,
        );
        if (candidate) candidates.push(candidate);
        continue;
      }

      if (item.status === "to_read") {
        const statusAt = item.fieldsUpdatedAt.status;
        const anchor = statusAt
          ? fieldStampToLocalDateKey(statusAt, ctx.timeZone)
          : toLocalDateKey(item.createdAt, ctx.timeZone);
        if (!anchor) continue;
        const candidate = makeCandidate(
          {
            domainId: "book",
            itemId: item.id,
            kind: "start_to_read",
            title: item.title,
            subtitle: null,
            staleAnchorDate: anchor,
            deepLink: `/items/${item.id}`,
            primaryActionKey: "suggestions.action.start",
            minStaleDays: 30,
          },
          ctx.calendarDay,
        );
        if (candidate) candidates.push(candidate);
      }
    }

    return candidates;
  },
};
