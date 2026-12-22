import { countBooksFinishedInYear } from "@/application/books/reading-insights";
import { countMoviesFinishedInYear } from "@/application/movies/watch-insights";
import type {
  GoalProgressEvents,
  GoalReached,
  GoalUndone,
  Unsubscribe,
} from "@/application/ports/celebrations";
import { DEFAULT_ACTIVITY_TIMEZONE, toLocalDateKey } from "@/application/shared/activity-days";
import { ideaDisplayTitle } from "@/domain/ideas/idea-text";
import type { Item } from "@/domain/item";
import { recordedFinishDate } from "@/domain/item-finish";
import { localCalendarDate } from "@/domain/music-practice-dates";
import type { Celebration, CelebrationKind, CelebrationLine } from "./celebration";
import type { CelebrationQueue } from "./celebration-queue";

export type ItemCelebrationKind = Exclude<CelebrationKind, "goal_reached" | "achievement_earned">;

/**
 * Where a write comes from. Only a local, single-item action celebrates; a bulk action (007)
 * or a change received through sync never does (016 FR-045).
 */
export type WriteOrigin = "local" | "bulk" | "sync";

/** The celebrated « done » state an item is in: book read, film watched, series finished, idea realised. */
export function doneKindOf(item: Item | undefined): ItemCelebrationKind | null {
  if (item === undefined || item.deletedAt !== null) return null;
  if (item.type === "book" && item.status === "read") return "book_read";
  if (item.type === "idea" && item.status === "realized") return "idea_realized";
  if (item.type === "movie" && item.status === "watched") {
    return item.mediaKind === "series" ? "series_finished" : "film_watched";
  }
  return null;
}

export function itemCelebrationKey(kind: ItemCelebrationKind, itemId: string): string {
  return `${kind}:${itemId}`;
}

export type ItemChange =
  | { type: "celebrate"; kind: ItemCelebrationKind; key: string; item: Item }
  | { type: "retract"; key: string };

/**
 * The finish counts as today's: « Aujourd'hui », or a status just set before « Terminé quand ? »
 * existed. A past day or « Je ne sais plus » is cataloguing, never celebrated.
 */
function finishedToday(item: Item, todayKeys: readonly string[]): boolean {
  const recorded = recordedFinishDate(item);
  if (recorded === null || recorded.kind === "unknown") return false;
  return recorded.kind === "unrecorded" || todayKeys.includes(recorded.date);
}

/** The done state an item celebrates: done, and finished today. */
function celebratedKindOf(
  item: Item | undefined,
  todayKeys: readonly string[],
): ItemCelebrationKind | null {
  const kind = doneKindOf(item);
  // An idea has no « Terminé quand ? »: realising it is always today's (021 FR-046).
  if (kind === "idea_realized") return kind;
  return kind !== null && finishedToday(item!, todayKeys) ? kind : null;
}

/**
 * What one write means for celebrations: the item entered a done state finished today
 * (celebrate), left it (undo, status changed back, finish moved to another day, deletion:
 * retract), or neither. `todayKeys`: the user's calendar day (device and récap time zones).
 */
export function itemChange(
  before: Item | undefined,
  after: Item | undefined,
  todayKeys: readonly string[],
): ItemChange | null {
  const was = celebratedKindOf(before, todayKeys);
  const now = celebratedKindOf(after, todayKeys);
  if (after !== undefined && now !== null && now !== was) {
    return { type: "celebrate", kind: now, key: itemCelebrationKey(now, after.id), item: after };
  }
  if (before !== undefined && was !== null && now !== was) {
    return { type: "retract", key: itemCelebrationKey(was, before.id) };
  }
  return null;
}

/** Year goals of 002 (reading) and 003 (watching), read from the device store. */
export type YearGoalsPort = {
  /** Target of the year's goal for this domain, or null when none is set. */
  targetFor(domain: "book" | "movie", year: number): Promise<number | null>;
  listItems(type: "book" | "movie"): Promise<Item[]>;
};

/**
 * The extra line under a book/film/series celebration when the year has a goal: « Ton 18e livre
 * de l'année. », or « Objectif atteint : 20 livres en 2026. » on the very item that reaches it.
 * Null without a goal, or when the item's finish date does not fall in this year.
 */
export async function yearLineFor(
  kind: ItemCelebrationKind,
  item: Item,
  goals: YearGoalsPort,
  nowMs: number,
  timeZone: string = DEFAULT_ACTIVITY_TIMEZONE,
): Promise<CelebrationLine | null> {
  if (!Number.isFinite(nowMs)) return null;
  const dateKey = toLocalDateKey(new Date(nowMs).toISOString(), timeZone);
  if (dateKey === null) return null;
  const year = Number(dateKey.slice(0, 4));
  const domain = kind === "book_read" ? "book" : "movie";
  const count = domain === "book" ? countBooksFinishedInYear : countMoviesFinishedInYear;
  if (count([item], year, timeZone) === 0) return null;

  const target = await goals.targetFor(domain, year);
  if (target === null) return null;
  const items = [...(await goals.listItems(domain)).filter((other) => other.id !== item.id), item];
  const total = count(items, year, timeZone);
  if (total === target) return { kind: "year_goal_reached", domain, target, year };
  if (domain === "book") return { kind: "year_count", domain: "book", count: total };

  const series = item.mediaKind === "series";
  const sameKind = items.filter((other) => (other.mediaKind === "series") === series);
  return {
    kind: "year_count",
    domain: series ? "series" : "film",
    count: count(sameKind, year, timeZone),
  };
}

export function goalCelebrationKey({ goalId, periodKey }: GoalUndone): string {
  return `goal_reached:${goalId}:${periodKey}`;
}

/** A 015 goal reached through a local action (one celebration per goal period). */
export function goalCelebration(event: GoalReached): Celebration {
  return {
    key: goalCelebrationKey(event),
    kind: "goal_reached",
    title: event.title,
    target: { kind: "goal", id: event.goalId },
    line: null,
  };
}

export type CelebrationTriggers = {
  /** A write changed one item from `before` to `after` (undefined once deleted). */
  itemWritten(
    before: Item | undefined,
    after: Item | undefined,
    origin: WriteOrigin,
  ): Promise<void>;
  /** 015 goal progress (US3): a goal target was reached. */
  goalReached(event: GoalReached): Promise<void>;
  /** « Annuler » left a goal below its target: its waiting celebration goes (028 FR-018). */
  goalUndone(event: GoalUndone): Promise<void>;
};

export type CelebrationTriggersDeps = {
  queue: CelebrationQueue;
  /** Year goals for the extra line; without them celebrations have one line. */
  yearGoals?: YearGoalsPort;
  now: () => number;
  timeZone?: string;
};

/**
 * Turns local single-item transitions into queued celebrations (research R14). Triggers run in
 * the order they arrive, so an undo always lands after the celebration it retracts.
 */
export function createCelebrationTriggers({
  queue,
  yearGoals,
  now,
  timeZone = DEFAULT_ACTIVITY_TIMEZONE,
}: CelebrationTriggersDeps): CelebrationTriggers {
  let chain: Promise<void> = Promise.resolve();
  const inOrder = (task: () => Promise<void> | void): Promise<void> => {
    const run = chain.then(task).catch(() => undefined);
    chain = run;
    return run;
  };

  async function lineFor(kind: ItemCelebrationKind, item: Item): Promise<CelebrationLine | null> {
    // 021 FR-047: « Idée réalisée » has no second line.
    if (yearGoals === undefined || kind === "idea_realized") return null;
    try {
      return await yearLineFor(kind, item, yearGoals, now(), timeZone);
    } catch {
      return null;
    }
  }

  /** Today in the récap time zone and on the device (« Aujourd'hui » uses the device's day). */
  function todayKeys(): string[] {
    const nowMs = now();
    const keys = [localCalendarDate(nowMs)];
    const zoned = Number.isFinite(nowMs)
      ? toLocalDateKey(new Date(nowMs).toISOString(), timeZone)
      : null;
    if (zoned !== null) keys.push(zoned);
    return keys;
  }

  return {
    itemWritten(before, after, origin) {
      const change = itemChange(before, after, todayKeys());
      if (change === null) return Promise.resolve();
      if (change.type === "retract") return inOrder(() => queue.retract(change.key));
      if (origin !== "local") return Promise.resolve();
      return inOrder(async () => {
        const line = await lineFor(change.kind, change.item);
        queue.push({
          key: change.key,
          kind: change.kind,
          title: ideaDisplayTitle(change.item),
          target: { kind: "item", id: change.item.id },
          line,
          // 024 FR-022: a project idea's day may reach a code milestone, which then wins.
          ...(change.kind === "idea_realized" && (change.item.projectId ?? null) !== null
            ? { yieldToAchievement: true }
            : {}),
        });
      });
    },

    goalReached(event) {
      if (event.origin !== "local") return Promise.resolve();
      return inOrder(() => {
        queue.push(goalCelebration(event));
      });
    },

    goalUndone: (event) => inOrder(() => queue.retract(goalCelebrationKey(event))),
  };
}

/**
 * Connects 015 goal progress (US3, `createGoalReachedEvents`) to the celebrations; wired in
 * `client-celebrations.ts`.
 */
export function connectGoalCelebrations(
  events: GoalProgressEvents,
  triggers: CelebrationTriggers,
): Unsubscribe {
  const stops = [
    events.onGoalReached((event) => void triggers.goalReached(event)),
    events.onGoalUndone((event) => void triggers.goalUndone(event)),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
