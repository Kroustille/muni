import { normalizePagesReadForStatus } from "@/application/books/book-pause-lending";
import {
  allowedMovieStatuses,
  defaultWatchedAtForStatus,
} from "@/application/movies/movie-status-rules";
import { fieldStampToLocalDateKey } from "@/application/shared/activity-days";
import { statusesFor, type Item, type ItemPatch, type ItemStatus } from "@/domain/item";
import type { DomainId } from "@/components/list-type-visual";
import { LIST_TYPE_VISUAL } from "@/components/list-type-visual";
import { formatCalendarDateFr } from "@/i18n/format";
import { t, type MessageKey } from "@/i18n";

/** Pure helpers behind the item read view (016 US6, FR-032/FR-033). */

export type ReadContext = { todayKey: string; timeZone: string };

const fill = (template: string, params: Record<string, string | number>): string =>
  Object.entries(params).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    template,
  );

export function itemDomain(item: Pick<Item, "type">): DomainId {
  return LIST_TYPE_VISUAL[item.type].domain;
}

/**
 * Cover / poster URL for the detail hero. Covers (016 US5) land separately: replace the body
 * with `return coverPathForItem(item, "m");` from `@/application/covers/cover-path` once merged.
 */
export function itemCoverSrc(item: Item): string | null {
  void item;
  return null;
}

/** « Hervé Le Tellier · 2020 », « Justine Triet · 2023 », « Daft Punk · Discovery · 2001 ». */
export function creatorLine(item: Item): string | null {
  const parts: (string | number | null)[] = (() => {
    switch (item.type) {
      case "book":
        return [item.author, item.publicationYear];
      case "movie":
        return [item.director, item.releaseYear];
      case "music_track":
        return [item.artist, item.album, item.releaseYear];
      case "shopping":
        return [item.quantity];
      default:
        return [];
    }
  })();
  const present = parts.filter((part) => part !== null && String(part).trim() !== "");
  return present.length === 0 ? null : present.join(" · ");
}

const monthYear = new Intl.DateTimeFormat("fr-FR", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** "2026-11-08" → « nov. 2026 ». */
export function shortMonthYear(dateKey: string): string {
  const match = /^(\d{4})-(\d{2})/.exec(dateKey);
  if (!match) return dateKey;
  return monthYear.format(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1)));
}

function finishedDateKey(item: Item, timeZone: string): string | null {
  if (item.type === "movie" && item.watchedAt) return item.watchedAt;
  const stamp =
    item.type === "book"
      ? (item.fieldsUpdatedAt.read ?? item.fieldsUpdatedAt.status)
      : (item.fieldsUpdatedAt.watched ?? item.fieldsUpdatedAt.status);
  return stamp ? fieldStampToLocalDateKey(stamp, timeZone) : null;
}

const statusLabel = (status: ItemStatus): string => t(`status.${status}` as MessageKey);

/** Status chip of the hero: « Lu en nov. 2026 », « En cours · p. 212 », « En cours · S2E3 ». */
export function statusChipLabel(item: Item, ctx: ReadContext): string | null {
  if (item.type === "shopping") {
    return item.checked ? t("detail.status.inCart") : t("detail.status.toBuy");
  }
  if (item.type === "recipe") {
    const last = [...(item.cookedDates ?? [])].sort().at(-1);
    return last
      ? fill(t("detail.status.cookedOn"), { date: formatCalendarDateFr(last, ctx.todayKey) })
      : null;
  }
  if (item.status === null) return null;
  const finished =
    (item.type === "book" && item.status === "read") ||
    (item.type === "movie" && item.status === "watched");
  if (finished) {
    const day = finishedDateKey(item, ctx.timeZone);
    if (day === null) return statusLabel(item.status);
    const template = item.type === "book" ? "detail.status.readIn" : "detail.status.watchedIn";
    return fill(t(template), { date: shortMonthYear(day) });
  }
  if (item.type === "book" && item.pagesRead != null && item.status !== "to_read") {
    return fill(t("detail.status.withPage"), {
      status: statusLabel(item.status),
      page: item.pagesRead,
    });
  }
  if (item.type === "movie" && item.status === "in_progress" && item.nextEpisodeKey) {
    return fill(t("detail.status.withEpisode"), {
      status: statusLabel(item.status),
      episode: item.nextEpisodeKey,
    });
  }
  return statusLabel(item.status);
}

export type StatusOption = { value: ItemStatus; label: string };

/** Choices of the read-mode status SegmentedTabs; empty when the type has no status. */
export function quickStatusOptions(item: Item): StatusOption[] {
  const values: readonly string[] =
    item.type === "movie" ? allowedMovieStatuses(item.mediaKind) : statusesFor(item.type);
  return values.map((value) => ({
    value: value as ItemStatus,
    label: statusLabel(value as ItemStatus),
  }));
}

/** Single-field status write from read mode, with the same side effects as the edit form. */
export function statusChangePatch(item: Item, status: ItemStatus, todayKey: string): ItemPatch {
  if (item.type === "book") {
    return {
      status,
      pagesRead: normalizePagesReadForStatus(status as never, item.pagesRead),
    };
  }
  if (item.type === "movie") {
    return {
      status,
      watchedAt:
        status === "watched" ? (item.watchedAt ?? defaultWatchedAtForStatus(status, todayKey)) : null,
    };
  }
  return { status };
}

/** Stars are shown (and editable) once the work is finished, or always for artists. */
export function ratingApplies(item: Item): boolean {
  switch (item.type) {
    case "book":
      return item.status === "read";
    case "movie":
      return item.status === "watched";
    case "music_track":
      return item.status === "listened";
    case "music_artist":
      return true;
    default:
      return false;
  }
}

/** Pages read stepper applies while reading or paused. */
export function pagesStepperApplies(item: Item): boolean {
  return item.type === "book" && (item.status === "reading" || item.status === "paused");
}

export function clampPagesRead(value: number, pageCount: number | null): number {
  const floor = Math.max(0, Math.round(value));
  return pageCount != null ? Math.min(floor, pageCount) : floor;
}

export type InformationRow = { key: string; label: string; value: string };

const row = (key: string, labelKey: MessageKey, value: string | number | null | undefined) =>
  value === null || value === undefined || String(value).trim() === ""
    ? null
    : { key, label: t(labelKey), value: String(value) };

const list = (values: readonly string[] | null): string | null =>
  values && values.length > 0 ? values.join(", ") : null;

const moodLabel = (mood: string | null) => (mood ? t(`books.mood.${mood}` as MessageKey) : null);
const paceLabel = (pace: string | null) => (pace ? t(`books.pace.${pace}` as MessageKey) : null);

/** Informations block: the facts that are not already in the hero. */
export function informationRows(
  item: Item,
  ctx: ReadContext,
  extra: { cookbookTitle?: string | null } = {},
): InformationRow[] {
  const rows: (InformationRow | null)[] = [];
  if (item.type === "book") {
    rows.push(
      row("publisher", "field.publisher", item.publisher),
      row("pageCount", "field.pageCount", item.pageCount),
      row("isbn", "field.isbn", item.isbn),
      row("genres", "field.genres", list(item.genres)),
      row(
        "series",
        "books.series.name",
        item.seriesName
          ? item.seriesPosition != null
            ? fill(t("detail.series"), { name: item.seriesName, position: item.seriesPosition })
            : item.seriesName
          : null,
      ),
      row(
        "loan",
        "books.loan.to",
        item.loanedTo
          ? item.loanedAt
            ? fill(t("detail.loan"), {
                name: item.loanedTo,
                date: formatCalendarDateFr(item.loanedAt, ctx.todayKey),
              })
            : item.loanedTo
          : null,
      ),
    );
  }
  if (item.type === "movie") {
    rows.push(
      row(
        "mediaKind",
        "field.mediaKind",
        item.mediaKind ? t(`movies.mediaKind.${item.mediaKind}` as MessageKey) : null,
      ),
      row("cast", "field.cast", list(item.cast)),
      row(
        "saga",
        "movies.franchise.name",
        item.franchiseName
          ? item.franchiseOrder != null
            ? fill(t("detail.saga"), { name: item.franchiseName, order: item.franchiseOrder })
            : item.franchiseName
          : null,
      ),
      row(
        "watchedAt",
        "movies.watchedAt",
        item.watchedAt ? formatCalendarDateFr(item.watchedAt, ctx.todayKey) : null,
      ),
      row("catalogRating", "field.catalogRating", item.catalogRating),
      row("imdb", "field.imdbId", item.imdbId),
    );
  }
  if (item.type === "recipe") {
    rows.push(
      row(
        "source",
        "recipe.source.section",
        extra.cookbookTitle
          ? item.sourcePage
            ? fill(t("detail.recipeSource"), { title: extra.cookbookTitle, page: item.sourcePage })
            : extra.cookbookTitle
          : null,
      ),
    );
  }
  if (item.type === "music_track") {
    rows.push(row("album", "field.album", item.album));
  }
  if (item.type === "book" || item.type === "movie") {
    rows.push(
      row("tags", "books.tags", list(item.tags)),
      row("mood", "books.discovery.mood", moodLabel(item.mood)),
      row("pace", "books.discovery.pace", paceLabel(item.pace)),
    );
  }
  rows.push(row("recommendedBy", "field.recommendedBy", item.recommendedBy));
  return rows.filter((entry): entry is InformationRow => entry !== null);
}

/** Heading of the user's own words: « Tes notes de cuisine » for recipes, else « Tes impressions ». */
export function impressionsKeys(item: Pick<Item, "type">): {
  title: MessageKey;
  add: MessageKey;
} | null {
  if (item.type === "shopping") return null;
  return item.type === "recipe"
    ? { title: "detail.cookingNotes", add: "detail.addCookingNotes" }
    : { title: "detail.impressions", add: "detail.addImpressions" };
}
