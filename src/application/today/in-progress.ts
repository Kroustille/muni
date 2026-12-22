import { resolveTodayScheduledSessions } from "@/application/fitness/today";
import { computeNextEpisode } from "@/application/movies/episode-progress";
import { fieldStampToEpochMs } from "@/application/shared/activity-days";
import type { FitnessScheduledSession } from "@/domain/fitness/scheduled-session";
import type { FitnessSessionTemplate } from "@/domain/fitness/session-template";
import type { FitnessSkipRecord, FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import type { Item } from "@/domain/item";
import type { ReadingDay } from "@/domain/reading-day";

/** At most four « En cours » cards (016 US7 scenario 2). */
export const IN_PROGRESS_LIMIT = 4;

export type InProgressBookCard = {
  kind: "book";
  item: Item;
  /** « p. 212 sur 580 »: both null when no page was noted. */
  pagesRead: number | null;
  pageCount: number | null;
  /** Gauge fill, 0–100, when both the page read and the page count are known. */
  percent: number | null;
  /** 026: today is recorded for this book (« Lu aujourd'hui »). */
  readToday: boolean;
  /** The page noted for today, when there is one. */
  todayPage: number | null;
};

export type InProgressSeriesCard = {
  kind: "series";
  item: Item;
  /** Next episode to watch (« S2 · épisode 3 »), null when it cannot be told. */
  next: { season: number; episode: number } | null;
};

export type InProgressCard = InProgressBookCard | InProgressSeriesCard;

/** Reading days (026) of the books « En cours », by book id. */
export type InProgressReading = {
  /** Europe/Paris calendar day. */
  today: string;
  rows: ReadonlyMap<string, readonly ReadingDay[]>;
};

const EPISODE_KEY = /^S(\d+)E(\d+)$/i;

/** Removed days and those kept for `/books/insights` alone (026 D8) say nothing here. */
function readRows(reading: InProgressReading | undefined, bookId: string): ReadingDay[] {
  const rows = reading?.rows.get(bookId) ?? [];
  return rows.filter((row) => row.deletedAt === null && !row.insightsOnly);
}

/**
 * Last time anything on the item changed: its newest field stamp, else its creation. Marking a
 * reading day touches the book too (026 FR-010), whatever the day marked.
 */
export function lastTouchedMs(item: Item, readingDays: readonly ReadingDay[] = []): number {
  let latest = Date.parse(item.createdAt);
  if (!Number.isFinite(latest)) latest = 0;
  for (const { fieldsUpdatedAt } of [item, ...readingDays]) {
    for (const stamp of Object.values(fieldsUpdatedAt)) {
      const ms = fieldStampToEpochMs(stamp);
      if (ms !== null && ms > latest) latest = ms;
    }
  }
  return latest;
}

function bookCard(item: Item, todayRow: ReadingDay | undefined): InProgressBookCard {
  const pagesRead = item.pagesRead;
  const pageCount = item.pageCount !== null && item.pageCount > 0 ? item.pageCount : null;
  const percent =
    pagesRead !== null && pageCount !== null
      ? Math.min(100, Math.max(0, Math.round((pagesRead / pageCount) * 100)))
      : null;
  return {
    kind: "book",
    item,
    pagesRead,
    pageCount: pagesRead === null ? null : pageCount,
    percent,
    readToday: todayRow !== undefined,
    todayPage: todayRow?.page ?? null,
  };
}

function seriesCard(item: Item): InProgressSeriesCard {
  const key = item.nextEpisodeKey ?? computeNextEpisode(item.episodeProgress);
  const match = key === null ? null : EPISODE_KEY.exec(key);
  return {
    kind: "series",
    item,
    next: match ? { season: Number(match[1]), episode: Number(match[2]) } : null,
  };
}

function cardFor(item: Item, todayRow: ReadingDay | undefined): InProgressCard | null {
  if (item.deletedAt !== null) return null;
  if (item.type === "book" && item.status === "reading") return bookCard(item, todayRow);
  // 003: films never sit in « En cours »; only series in progress do.
  if (item.type === "movie" && item.mediaKind === "series" && item.status === "in_progress") {
    return seriesCard(item);
  }
  return null;
}

/**
 * « En cours »: books being read and series in progress, most recently touched first, at
 * most `limit`. One pass over the already-loaded items; no extra reads. Without `reading` (026)
 * no tile is marked and the items alone order them.
 */
export function selectInProgress(
  items: readonly Item[],
  limit: number = IN_PROGRESS_LIMIT,
  reading?: InProgressReading,
): InProgressCard[] {
  const cards: { card: InProgressCard; touched: number }[] = [];
  for (const item of items) {
    const rows = readRows(reading, item.id);
    const card = cardFor(
      item,
      rows.find((row) => row.readOn === reading?.today),
    );
    if (card !== null) cards.push({ card, touched: lastTouchedMs(item, rows) });
  }
  return cards
    .sort(
      (a, b) => b.touched - a.touched || a.card.item.title.localeCompare(b.card.item.title, "fr"),
    )
    .slice(0, Math.max(0, limit))
    .map(({ card }) => card);
}

/**
 * `cards` with the tiles already on screen left where they are, so none moves under the finger
 * that marks it (026 FR-010). A new tile takes the place of one that left, else comes last. The
 * new order shows at the next opening, or the next day, when the caller passes no shown id.
 */
export function keepShownOrder(
  shownIds: readonly string[],
  cards: readonly InProgressCard[],
): InProgressCard[] {
  const byId = new Map(cards.map((card) => [card.item.id, card]));
  const added = cards.filter((card) => !shownIds.includes(card.item.id));
  const kept = shownIds.flatMap((id) => byId.get(id) ?? added.shift() ?? []);
  return [...kept, ...added];
}

/**
 * The Sport tile of « En cours » (019 FR-064): a workout in progress (**Reprendre**), else the
 * first séance planned today that is still to do (**Commencer**).
 */
export type InProgressWorkoutCard =
  | { kind: "workout"; status: "live"; workoutId: string; title: string }
  | {
      kind: "workout";
      status: "planned";
      title: string;
      template: FitnessSessionTemplate;
      scheduled: FitnessScheduledSession;
    };

export function selectTodayWorkout(input: {
  workouts: readonly FitnessWorkoutLog[];
  /** Planned séances of `dateKey` (deleted ones are left out here). */
  plannedToday: readonly FitnessScheduledSession[];
  templates: readonly FitnessSessionTemplate[];
  skips: readonly FitnessSkipRecord[];
  dateKey: string;
}): InProgressWorkoutCard | null {
  const live = input.workouts.find((log) => log.deletedAt === null && log.status === "in_progress");
  if (live !== undefined) {
    return { kind: "workout", status: "live", workoutId: live.id, title: live.title };
  }
  const todo = resolveTodayScheduledSessions(
    [...input.plannedToday],
    [...input.templates],
    [...input.workouts],
    [...input.skips],
    input.dateKey,
    input.dateKey,
  ).find((session) => session.status === "todo" && session.template !== null);
  if (todo === undefined || todo.template === null) return null;
  return {
    kind: "workout",
    status: "planned",
    title: todo.title,
    template: todo.template,
    scheduled: todo.scheduled,
  };
}
