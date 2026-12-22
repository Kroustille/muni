import type { ItemRepository } from "@/application/ports/item-repository";
import type { MemoriesDeviceStore } from "@/application/ports/memories-device-store";
import type {
  AchievementStore,
  SouvenirStore,
  Unsubscribe,
} from "@/application/ports/memories-growth-repositories";
import type { ReadingDaysQuery } from "@/application/reading-days/reading-days-query";
import { DEFAULT_ACTIVITY_TIMEZONE } from "@/application/shared/activity-days";
import type { BookMood } from "@/domain/item-book";
import type { Item } from "@/domain/item";
import { RECAP_DOMAIN_IDS, type RecapAchievement, type RecapDomainId } from "@/domain/recap";
import type { SouvenirLink } from "@/domain/souvenir";
import type { DomainEventsQuery } from "./domain-events";
import { souvenirCalendarDay } from "./souvenir-use-cases";

/**
 * Fil de vie (015 US2, contract timeline-and-progress): one month of the user's life, derived
 * on every read from souvenirs, réalisations, completed goals and the récap (011) domain events
 * — never a stored copy, so an edit, a deletion or a book marked unread shows at once (FR-008).
 */

/** What the timeline shows. `domains` are récap domains; the three flags are 015 sources. */
export type TimelineFilter = {
  souvenirs: boolean;
  achievements: boolean;
  goals: boolean;
  domains: RecapDomainId[];
};

export const ALL_TIMELINE_FILTER: TimelineFilter = {
  souvenirs: true,
  achievements: true,
  goals: true,
  domains: [...RECAP_DOMAIN_IDS],
};

export type TimelineEntry =
  | {
      kind: "souvenir";
      occurredOn: string;
      souvenirId: string;
      title: string;
      favourite: boolean;
      mood: BookMood | null;
      /** The user's own words (shown in the voice font). */
      body: string | null;
      place: string | null;
      links: SouvenirLink[];
      createdAt: string;
    }
  | {
      kind: "domain";
      occurredOn: string;
      sortInstant: string;
      achievement: RecapAchievement;
      /** The item behind the line (cover, rating), when it is one and still exists. */
      item: Item | null;
    }
  | { kind: "achievement"; occurredOn: string; achievementId: string; title: string }
  | { kind: "goal_completed"; occurredOn: string; goalId: string; title: string }
  /** A day a book was read (026 FR-015); its finish day is a `domain` line instead. */
  | { kind: "reading"; occurredOn: string; bookId: string; title: string; page: number | null }
  /** An idea realised that day (027 FR-005); `project` is null for a free idea. */
  | {
      kind: "idea_realized";
      occurredOn: string;
      sortInstant: string;
      ideaId: string;
      title: string;
      project: { id: string; name: string } | null;
    };

export type TimelineDay = { date: string; entries: TimelineEntry[] };

export type TimelineMonthKey = { year: number; month: number };

export type TimelineMonth = TimelineMonthKey & {
  /** Days with at least one entry, newest first. */
  days: TimelineDay[];
  /** Whether anything (filter applied) happened before this month. */
  hasEarlier: boolean;
  /** Latest earlier month with entries, so scrolling skips empty months; null when none. */
  earlierMonth: TimelineMonthKey | null;
  /** Earliest day with an entry up to this month (filter applied); bounds the month/year jump. */
  earliestDate: string | null;
};

/** A goal that reached its target on `completedOn` (derived by 015 US3 goal progress). */
export type CompletedGoal = { goalId: string; title: string; completedOn: string };

export type TimelineDeps = {
  souvenirs: Pick<SouvenirStore, "list" | "subscribe">;
  achievements: Pick<AchievementStore, "list" | "subscribe">;
  domainEvents: DomainEventsQuery;
  /** Looks up the items behind domain lines (covers, ratings); without it `item` is null. */
  items?: Pick<ItemRepository, "get">;
  /** Reading days (026), under the « Livres » chip; without it there is no « Lecture » line. */
  readingDays?: ReadingDaysQuery;
  /** Goals completed in a range (015 US3); until goal progress exists there are none. */
  completedGoals?: (range: { startDate: string; endDate: string }) => Promise<CompletedGoal[]>;
  /** Where the chosen filter is remembered on this device (spec US2 AS2). */
  device?: Pick<MemoriesDeviceStore, "getTimelineFilter" | "setTimelineFilter">;
  /** Other change notifications that must refresh the visible months (items, plants…). */
  subscriptions?: readonly ((listener: () => void) => Unsubscribe)[];
  now: () => number;
  /** Calendar days follow récap (011): Europe/Paris unless told otherwise. */
  timeZone?: string;
};

export type ListTimelineMonthInput = TimelineMonthKey & {
  filter: TimelineFilter;
  timeZone?: string;
};

export type TimelineUseCases = {
  /** Today's calendar day (`YYYY-MM-DD`); months after it are empty. */
  today(): string;
  listTimelineMonth(input: ListTimelineMonthInput): Promise<TimelineMonth>;
  /** The filter remembered on this device, « Tout » by default. */
  loadFilter(): Promise<TimelineFilter>;
  saveFilter(filter: TimelineFilter): Promise<void>;
  /** Fires when any source changes (local write or sync pull). */
  subscribe(listener: () => void): Unsubscribe;
};

/** First calendar day the récap contributors are asked about: "everything before". */
const BEGINNING = "0001-01-01";

const pad = (value: number): string => String(value).padStart(2, "0");

/** `{ year: 2026, month: 3 }` → "2026-03". */
export function monthKey({ year, month }: TimelineMonthKey): string {
  return `${year}-${pad(month)}`;
}

/** "2026-03" or "2026-03-14" → `{ year: 2026, month: 3 }`; null when malformed. */
export function parseMonthKey(value: string | null | undefined): TimelineMonthKey | null {
  const match = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(value ?? "");
  if (!match) return null;
  const [year, month] = [Number(match[1]), Number(match[2])];
  return month >= 1 && month <= 12 && year >= 1 ? { year, month } : null;
}

/** The month before `key` (January → December of the previous year). */
export function previousMonth({ year, month }: TimelineMonthKey): TimelineMonthKey {
  return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}

function lastDayOfMonth({ year, month }: TimelineMonthKey): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Validates a stored filter; anything unusable falls back to « Tout ». */
export function parseTimelineFilter(value: unknown): TimelineFilter {
  if (typeof value !== "object" || value === null) return ALL_TIMELINE_FILTER;
  const raw = value as Record<string, unknown>;
  const flag = (key: string): boolean | null =>
    typeof raw[key] === "boolean" ? (raw[key] as boolean) : null;
  const [souvenirs, achievements, goals] = [flag("souvenirs"), flag("achievements"), flag("goals")];
  if (
    souvenirs === null ||
    achievements === null ||
    goals === null ||
    !Array.isArray(raw.domains)
  ) {
    return ALL_TIMELINE_FILTER;
  }
  const stored = raw.domains as unknown[];
  const domains = RECAP_DOMAIN_IDS.filter((id) => stored.includes(id));
  // Every domain of an earlier version: the domains added since are in too (020 « Code »).
  if (EARLIER_FULL_DOMAIN_LISTS.some((list) => sameDomains(list, domains))) {
    return { souvenirs, achievements, goals, domains: [...RECAP_DOMAIN_IDS] };
  }
  return { souvenirs, achievements, goals, domains };
}

/** `RECAP_DOMAIN_IDS` as earlier versions stored it with every domain chosen. */
const EARLIER_FULL_DOMAIN_LISTS: readonly (readonly RecapDomainId[])[] = [
  ["book", "movie", "music_track", "recipe", "fitness", "plants"],
];

function sameDomains(a: readonly RecapDomainId[], b: readonly RecapDomainId[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}

/** True when the filter shows everything (the « Tout » chip). */
export function isAllTimelineFilter(filter: TimelineFilter): boolean {
  return (
    filter.souvenirs &&
    filter.achievements &&
    filter.goals &&
    RECAP_DOMAIN_IDS.every((id) => filter.domains.includes(id))
  );
}

/**
 * Within a day: souvenirs, réalisations, goals, domain lines (data-model), realised ideas (027),
 * then reading (026).
 */
const KIND_RANK: Record<TimelineEntry["kind"], number> = {
  souvenir: 0,
  achievement: 1,
  goal_completed: 2,
  domain: 3,
  idea_realized: 4,
  reading: 5,
};

function compareWithinDay(a: TimelineEntry, b: TimelineEntry): number {
  if (a.kind !== b.kind) return KIND_RANK[a.kind] - KIND_RANK[b.kind];
  if (a.kind === "souvenir" && b.kind === "souvenir") {
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
    return a.souvenirId < b.souvenirId ? -1 : 1;
  }
  if (
    (a.kind === "domain" && b.kind === "domain") ||
    (a.kind === "idea_realized" && b.kind === "idea_realized")
  ) {
    if (a.sortInstant !== b.sortInstant) return a.sortInstant < b.sortInstant ? 1 : -1;
  }
  const titleA = "title" in a ? a.title : "";
  const titleB = "title" in b ? b.title : "";
  return titleA.localeCompare(titleB, "fr");
}

/** Groups entries by calendar day, newest day first, each day in reading order. */
export function groupTimelineDays(entries: readonly TimelineEntry[]): TimelineDay[] {
  const byDay = new Map<string, TimelineEntry[]>();
  for (const entry of entries) {
    const day = byDay.get(entry.occurredOn);
    if (day) day.push(entry);
    else byDay.set(entry.occurredOn, [entry]);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([date, dayEntries]) => ({ date, entries: [...dayEntries].sort(compareWithinDay) }));
}

export function createTimelineUseCases(deps: TimelineDeps): TimelineUseCases {
  const defaultTimeZone = deps.timeZone ?? DEFAULT_ACTIVITY_TIMEZONE;

  async function attachItems(events: readonly RecapAchievement[]): Promise<Map<string, Item>> {
    const found = new Map<string, Item>();
    const lookup = deps.items;
    if (lookup === undefined) return found;
    const ids = [...new Set(events.flatMap((event) => event.sourceItemId ?? []))];
    const items = await Promise.all(ids.map((id) => lookup.get(id)));
    for (const item of items) {
      if (item !== undefined && item.deletedAt === null) found.set(item.id, item);
    }
    return found;
  }

  return {
    today: () => souvenirCalendarDay(deps.now(), defaultTimeZone),

    async listTimelineMonth(input) {
      const timeZone = input.timeZone ?? defaultTimeZone;
      const { filter } = input;
      const today = souvenirCalendarDay(deps.now(), timeZone);
      const key = { year: input.year, month: input.month };
      const monthStart = `${monthKey(key)}-01`;
      const lastDay = `${monthKey(key)}-${pad(lastDayOfMonth(key))}`;
      const monthEnd = lastDay < today ? lastDay : today;

      // One read of each source up to the month's end, split into "this month" and "before".
      const [souvenirs, achievements, goals, events, readingDays] = await Promise.all([
        filter.souvenirs ? deps.souvenirs.list() : Promise.resolve([]),
        filter.achievements ? deps.achievements.list() : Promise.resolve([]),
        filter.goals && deps.completedGoals
          ? deps.completedGoals({ startDate: BEGINNING, endDate: monthEnd })
          : Promise.resolve([]),
        filter.domains.length > 0
          ? deps.domainEvents.list(
              { startDate: BEGINNING, endDate: monthEnd, timeZone },
              filter.domains,
            )
          : Promise.resolve([]),
        filter.domains.includes("book") && deps.readingDays
          ? deps.readingDays.list({ startDate: BEGINNING, endDate: monthEnd })
          : Promise.resolve([]),
      ]);

      const entries: TimelineEntry[] = [];
      const domainEventsInMonth: RecapAchievement[] = [];
      const bounds: { latestBefore: string | null; earliest: string | null } = {
        latestBefore: null,
        earliest: null,
      };

      /** Files `date` as before / in the month; returns whether it belongs to the month. */
      const place = (date: string): boolean => {
        if (date > monthEnd) return false;
        if (bounds.earliest === null || date < bounds.earliest) bounds.earliest = date;
        if (date >= monthStart) return true;
        if (bounds.latestBefore === null || date > bounds.latestBefore) bounds.latestBefore = date;
        return false;
      };

      for (const souvenir of souvenirs) {
        if (souvenir.deletedAt !== null || !place(souvenir.occurredOn)) continue;
        entries.push({
          kind: "souvenir",
          occurredOn: souvenir.occurredOn,
          souvenirId: souvenir.id,
          title: souvenir.title,
          favourite: souvenir.favourite,
          mood: souvenir.mood,
          body: souvenir.body,
          place: souvenir.place,
          links: souvenir.links,
          createdAt: souvenir.createdAt,
        });
      }
      for (const achievement of achievements) {
        if (achievement.deletedAt !== null || !place(achievement.earnedOn)) continue;
        entries.push({
          kind: "achievement",
          occurredOn: achievement.earnedOn,
          achievementId: achievement.id,
          title: achievement.title,
        });
      }
      for (const goal of goals) {
        if (!place(goal.completedOn)) continue;
        entries.push({
          kind: "goal_completed",
          occurredOn: goal.completedOn,
          goalId: goal.goalId,
          title: goal.title,
        });
      }
      for (const { finished, day, bookId, title, page } of readingDays) {
        // « Livre terminé » already tells the finish day (026 FR-013).
        if (finished || !place(day)) continue;
        entries.push({ kind: "reading", occurredOn: day, bookId, title, page });
      }
      for (const event of events) {
        if (place(event.occurredOn)) domainEventsInMonth.push(event);
      }

      const items = await attachItems(domainEventsInMonth);
      for (const event of domainEventsInMonth) {
        entries.push({
          kind: "domain",
          occurredOn: event.occurredOn,
          sortInstant: event.sortInstant,
          achievement: event,
          item: event.sourceItemId ? (items.get(event.sourceItemId) ?? null) : null,
        });
      }

      return {
        ...key,
        days: groupTimelineDays(entries),
        hasEarlier: bounds.latestBefore !== null,
        earlierMonth: parseMonthKey(bounds.latestBefore),
        earliestDate: bounds.earliest,
      };
    },

    async loadFilter() {
      return parseTimelineFilter(await deps.device?.getTimelineFilter());
    },

    async saveFilter(filter) {
      await deps.device?.setTimelineFilter(parseTimelineFilter(filter));
    },

    subscribe(listener) {
      const unsubscribes = [
        deps.souvenirs.subscribe(listener),
        deps.achievements.subscribe(listener),
        ...(deps.readingDays ? [deps.readingDays.subscribe(listener)] : []),
        ...(deps.subscriptions ?? []).map((subscribe) => subscribe(listener)),
      ];
      return () => {
        for (const unsubscribe of unsubscribes) unsubscribe();
      };
    },
  };
}
