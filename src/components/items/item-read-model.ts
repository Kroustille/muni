import { normalizePagesReadForStatus } from "@/application/books/book-pause-lending";
import { coverPathFor } from "@/application/covers/cover-path";
import { allowedMovieStatuses } from "@/application/movies/movie-status-rules";
import { finishDayOf } from "@/application/shared/finish-day";
import { statusesFor, type Item, type ItemPatch, type ItemStatus } from "@/domain/item";
import { finishDateForStatus, recordedFinishDate } from "@/domain/item-finish";
import { recommendedByLabel, recommenderLabel } from "@/components/fields/labels";
import type { DomainId } from "@/components/list-type-visual";
import { LIST_TYPE_VISUAL } from "@/components/list-type-visual";
import { formatCalendarDateFr } from "@/i18n/format";
import { t, type MessageKey } from "@/i18n";

/** Pure helpers behind the item read view (016 US6, FR-032/FR-033). */

export type ReadContext = { todayKey: string; timeZone: string };

export function itemDomain(item: Pick<Item, "type">): DomainId {
  return LIST_TYPE_VISUAL[item.type].domain;
}

/** Cover / poster URL for the detail hero (016 US5); null keeps the placeholder, no request. */
export function itemCoverSrc(item: Item): string | null {
  return coverPathFor(item, "m");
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
      // 025: a shopping item's quantity has its own control right below the hero.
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

const statusLabel = (status: ItemStatus): string => t(`status.${status}` as MessageKey);

/** Status chip of the hero: « Lu en nov. 2026 », « En cours · p. 212 », « En cours · S2E3 ». */
export function statusChipLabel(item: Item, ctx: ReadContext): string | null {
  if (item.type === "shopping") {
    return item.checked ? t("detail.status.inCart") : t("detail.status.toBuy");
  }
  if (item.type === "recipe") {
    const last = [...(item.cookedDates ?? [])].sort().at(-1);
    return last
      ? t("detail.status.cookedOn", { date: formatCalendarDateFr(last, ctx.todayKey) })
      : null;
  }
  if (item.status === null) return null;
  const finished =
    (item.type === "book" && item.status === "read") ||
    (item.type === "movie" && item.status === "watched");
  if (finished) {
    const book = item.type === "book";
    const recorded = recordedFinishDate(item);
    if (recorded?.kind === "unknown") {
      return t(book ? "detail.status.readUnknown" : "detail.status.watchedUnknown");
    }
    if (recorded?.kind === "date") {
      const template = book ? "detail.status.readOn" : "detail.status.watchedOn";
      return t(template, { date: formatCalendarDateFr(recorded.date, ctx.todayKey) });
    }
    // Finished before « Terminé quand ? »: the month of the status change.
    const finish = finishDayOf(item, ctx.timeZone);
    if (finish?.kind !== "dated") return statusLabel(item.status);
    const template = book ? "detail.status.readIn" : "detail.status.watchedIn";
    return t(template, { date: shortMonthYear(finish.day) });
  }
  if (item.type === "book" && item.pagesRead != null && item.status !== "to_read") {
    return t("detail.status.withPage", {
      status: statusLabel(item.status),
      page: item.pagesRead,
    });
  }
  if (item.type === "movie" && item.status === "in_progress" && item.nextEpisodeKey) {
    return t("detail.status.withEpisode", {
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

/**
 * Single-field status write from read mode, with the same side effects as the edit form: Lu / Vu
 * is dated today (« Terminé quand ? » then offers another day), any other status clears it.
 */
export function statusChangePatch(item: Item, status: ItemStatus, todayKey: string): ItemPatch {
  const finish = finishDateForStatus(item.type, status, todayKey);
  if (item.type === "book") {
    return {
      status,
      pagesRead: normalizePagesReadForStatus(status as never, item.pagesRead),
      ...finish,
    };
  }
  return { status, ...finish };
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

/**
 * What the page stepper saves for `value` (null = an emptied field), or null when nothing
 * changes. No page counts as 0, so leaving the empty field saves nothing; and an emptied field
 * clears the page instead of writing 0, which would record a reading day (026 FR-003).
 */
export function pagesReadPatch(
  item: Pick<Item, "pagesRead" | "pageCount">,
  value: number | null,
): { pagesRead: number | null } | null {
  const next = value === null ? null : clampPagesRead(value, item.pageCount);
  return (next ?? 0) === (item.pagesRead ?? 0) ? null : { pagesRead: next };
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

/** What the catalog says of an item, beyond the hero: « Informations » (028 FR-041). */
export function catalogRows(item: Item): InformationRow[] {
  switch (item.type) {
    case "book":
      return filled([
        row("publisher", "field.publisher", item.publisher),
        row("pageCount", "field.pageCount", item.pageCount),
        row("isbn", "field.isbn", item.isbn),
        row("genres", "field.genres", list(item.genres)),
      ]);
    case "movie":
      return filled([
        row(
          "mediaKind",
          "field.mediaKind",
          item.mediaKind ? t(`movies.mediaKind.${item.mediaKind}` as MessageKey) : null,
        ),
        row("cast", "field.cast", list(item.cast)),
        row("catalogRating", "field.catalogRating", item.catalogRating),
        row("imdb", "field.imdbId", item.imdbId),
      ]);
    case "music_track":
      return filled([row("album", "field.album", item.album)]);
    default:
      return [];
  }
}

/**
 * The owner's own settings that have a value, in the order of « Rangement » (028 FR-041).
 * « Conseillé par » isn't one of them: its line is under the title.
 */
export function settingRows(
  item: Item,
  ctx: ReadContext,
  extra: { cookbookTitle?: string | null } = {},
): InformationRow[] {
  if (item.type === "recipe") {
    return filled([
      row(
        "source",
        "recipe.source.section",
        extra.cookbookTitle
          ? item.sourcePage
            ? t("detail.recipeSource", { title: extra.cookbookTitle, page: item.sourcePage })
            : extra.cookbookTitle
          : null,
      ),
    ]);
  }
  if (item.type !== "book" && item.type !== "movie") return [];
  return filled([
    row("tags", "books.tags", list(item.tags)),
    item.type === "book" ? seriesRow(item) : sagaRow(item),
    row("mood", "books.discovery.mood", moodLabel(item.mood)),
    row("pace", "books.discovery.pace", paceLabel(item.pace)),
    item.type === "book" ? loanRow(item, ctx) : null,
  ]);
}

const filled = (rows: (InformationRow | null)[]): InformationRow[] =>
  rows.filter((entry): entry is InformationRow => entry !== null);

const seriesRow = (item: Item) =>
  row(
    "series",
    "books.series.name",
    item.seriesName
      ? item.seriesPosition != null
        ? t("detail.series", { name: item.seriesName, position: item.seriesPosition })
        : item.seriesName
      : null,
  );

const sagaRow = (item: Item) =>
  row(
    "saga",
    "movies.franchise.name",
    item.franchiseName
      ? item.franchiseOrder != null
        ? t("detail.saga", { name: item.franchiseName, order: item.franchiseOrder })
        : item.franchiseName
      : null,
  );

const loanRow = (item: Item, ctx: ReadContext) =>
  row(
    "loan",
    "books.loan.to",
    item.loanedTo
      ? item.loanedAt
        ? t("detail.loan", {
            name: item.loanedTo,
            date: formatCalendarDateFr(item.loanedAt, ctx.todayKey),
          })
        : item.loanedTo
      : null,
  );

/** The one list of the pages that don't have « Rangement » yet, in its usual order. */
const JOINED_ORDER = [
  "publisher",
  "pageCount",
  "isbn",
  "genres",
  "series",
  "loan",
  "mediaKind",
  "cast",
  "saga",
  "catalogRating",
  "imdb",
  "source",
  "album",
  "tags",
  "mood",
  "pace",
  "recommendedBy",
];

/** Informations block of today's page: catalog facts and settings together (028: until stage 3). */
export function informationRows(
  item: Item,
  ctx: ReadContext,
  extra: { cookbookTitle?: string | null } = {},
): InformationRow[] {
  const rows = [...catalogRows(item), ...settingRows(item, ctx, extra)];
  // Books show the recommender in the hero (018); other types keep it here.
  const recommender = item.recommendedBy?.trim() ?? "";
  if (item.type !== "book" && recommender !== "") {
    rows.push({ key: "recommendedBy", label: recommendedByLabel(), value: recommender });
  }
  return rows.sort((a, b) => JOINED_ORDER.indexOf(a.key) - JOINED_ORDER.indexOf(b.key));
}

/** « Conseillé par Camille » under the author line of a book's hero (018); null otherwise. */
export function heroRecommenderLine(item: Item): string | null {
  if (item.type !== "book") return null;
  const name = item.recommendedBy?.trim() ?? "";
  return name === "" ? null : recommenderLabel(name);
}

/** The neutral « Pas encore chez moi » chip next to the status chip. */
export function showsNotOwnedChip(item: Item): boolean {
  return item.notOwned === true;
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
