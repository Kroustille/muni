import { ideaRecapEntry } from "@/application/ideas/ideas-recap-query";
import type { ItemQuery, ItemRepository } from "@/application/ports/item-repository";
import type {
  AchievementStore,
  SouvenirStore,
  Unsubscribe,
} from "@/application/ports/memories-growth-repositories";
import type { MusicPracticeRecapRepository } from "@/application/ports/music-practice-recap-repository";
import type {
  ReadingDayLine,
  ReadingDaysQuery,
} from "@/application/reading-days/reading-days-query";
import type { RecapDeps } from "@/application/recap/contributor-types";
import { DEFAULT_ACTIVITY_TIMEZONE } from "@/application/shared/activity-days";
import type { Achievement } from "@/domain/achievement";
import type { IdeaRecapEntry } from "@/domain/ideas/ideas-recap";
import { isFreeIdea } from "@/domain/ideas/project-ideas";
import type { Item } from "@/domain/item";
import type {
  CompositionSessionRecapRow,
  MusicCompositionRecapRow,
} from "@/domain/music-practice/recap-types";
import { RECAP_DOMAIN_IDS, recapAchievementKey, type RecapAchievement } from "@/domain/recap";
import type { Souvenir } from "@/domain/souvenir";
import { createDomainEventsQuery } from "./domain-events";
import type { CompletedGoalSources } from "./goal-use-cases";
import { souvenirCalendarDay } from "./souvenir-use-cases";
import {
  groupTimelineDays,
  type CompletedGoal,
  type TimelineDay,
  type TimelineEntry,
} from "./timeline";

/**
 * The life ledger (027 FR-005 to FR-007): every dated line of the device's history up to today,
 * from one read. The squares, the period's summary and the thread are pure functions of it, so a
 * day's number always equals the counted lines the thread shows for it.
 */
export type LifeLedger = {
  /** Europe/Paris calendar day; nothing after it is in the ledger. */
  today: string;
  /** Every line up to today: newest day first, each day in reading order. */
  days: readonly TimelineDay[];
  /** Counted lines per day; days without any are absent. */
  counts: ReadonlyMap<string, number>;
  /** The récap contributors' lines, the days of code held only by ideas included. */
  domainEvents: readonly RecapAchievement[];
  /** Free ideas noted or realised, deleted ones left out. */
  freeIdeas: readonly IdeaRecapEntry[];
  souvenirs: readonly Souvenir[];
  achievements: readonly Achievement[];
  goals: readonly CompletedGoal[];
  compositionSessions: readonly CompositionSessionRecapRow[];
  /** As stored: `compositionRecapSummary` checks their days and deletions. */
  compositions: readonly MusicCompositionRecapRow[];
  /** Finish days included, though the thread shows « Livre terminé » instead. */
  readingDays: readonly ReadingDayLine[];
  /** False when a source could not be read: what is missing here may exist all the same. */
  complete: boolean;
};

type DayRange = { startDate: string; endDate: string };
type ItemsQuery = Pick<ItemRepository, "query">;

export type LifeLedgerDeps = {
  /** The récap ports over the given items, built at each load. */
  recap: (items: ItemsQuery) => RecapDeps;
  items: ItemsQuery;
  souvenirs: Pick<SouvenirStore, "list" | "subscribe">;
  achievements: Pick<AchievementStore, "list" | "subscribe">;
  /** Goals reached in a range, from the events and souvenirs already read. */
  completedGoals: (range: DayRange, sources: CompletedGoalSources) => Promise<CompletedGoal[]>;
  /** Reading days (026) over the given items; without it there is no « Lecture » line. */
  readingDays?: (items: ItemsQuery) => ReadingDaysQuery;
  /** Other change notifications that must refresh the page (items, plants, goals…). */
  subscriptions?: readonly ((listener: () => void) => Unsubscribe)[];
  now: () => number;
};

export type LifeLedgerUseCases = {
  /** Reads the history once. A source that fails is logged and left out; the others stay. */
  load(): Promise<LifeLedger>;
  /** Fires when any source changes (local write or sync pull). */
  subscribe(listener: () => void): Unsubscribe;
};

const BEGINNING = "0001-01-01";

/**
 * Whether a line counts in its day's number: everything lived, but not what it adds up to
 * (réalisations and goals reached). The only place that decides it (FR-005).
 */
export function isCountedEntry(entry: TimelineEntry): boolean {
  return entry.kind !== "achievement" && entry.kind !== "goal_completed";
}

/** Tells an entry from every other one, the same at each load (React key, scroll anchor). */
export function timelineEntryKey(entry: TimelineEntry): string {
  switch (entry.kind) {
    case "souvenir":
      return `souvenir:${entry.souvenirId}`;
    case "achievement":
      return `achievement:${entry.achievementId}`;
    case "goal_completed":
      return `goal:${entry.goalId}`;
    case "domain":
      return `domain:${recapAchievementKey(entry.achievement)}`;
    case "idea_realized":
      return `idea:${entry.ideaId}`;
    case "reading":
      return `reading:${entry.bookId}:${entry.occurredOn}`;
  }
}

/** The sources of one load: one that cannot be read gives no rows, and the others stay (027 D5). */
function sourceReader() {
  let complete = true;
  return {
    async rowsOrNone<T>(source: string, read: () => Promise<readonly T[]>): Promise<T[]> {
      try {
        return [...(await read())];
      } catch (error) {
        complete = false;
        console.error(`Fil de vie: ${source} could not be read`, error);
        return [];
      }
    },
    /** Every source was read, so far. */
    isComplete: () => complete,
  };
}

/** Runs `read` at the first call only; the others share its answer. */
function once<T>(read: () => Promise<T>): () => Promise<T> {
  let answer: Promise<T> | undefined;
  return () => (answer ??= read());
}

/** The items of one load, each type read once, whoever asks for it. */
function sharedItems(items: ItemsQuery) {
  const byType = new Map<string, Promise<Item[]>>();
  return {
    query(query: ItemQuery = {}) {
      const { type, ...rest } = query;
      if (type === undefined || Object.keys(rest).length > 0) return items.query(query);
      const read = byType.get(type) ?? items.query(query);
      byType.set(type, read);
      return read;
    },
    /** Every item read so far, by id. */
    async byId(): Promise<ReadonlyMap<string, Item>> {
      const reads = await Promise.allSettled(byType.values());
      return new Map(
        reads.flatMap((read) =>
          read.status === "fulfilled" ? read.value.map((item) => [item.id, item] as const) : [],
        ),
      );
    },
  };
}

/** The lists that the « Musique » lines and the composition summary both need, read once. */
function sharedMusic(music: MusicPracticeRecapRepository) {
  return {
    listCompositions: once(() => music.listCompositions()),
    listCompositionSessions: once(async () => (await music.listCompositionSessions?.()) ?? []),
    listDjSets: () => music.listDjSets(),
    listPracticeLogs: () => music.listPracticeLogs(),
  };
}

function souvenirEntry(souvenir: Souvenir): TimelineEntry {
  const { occurredOn, title, favourite, mood, body, place, links, createdAt } = souvenir;
  const souvenirId = souvenir.id;
  return {
    kind: "souvenir",
    occurredOn,
    souvenirId,
    title,
    favourite,
    mood,
    body,
    place,
    links,
    createdAt,
  };
}

type IdeaEntry = Extract<TimelineEntry, { kind: "idea_realized" }>;

function ideaEntry(
  idea: { id: string; title: string },
  occurredOn: string,
  project: IdeaEntry["project"],
): IdeaEntry {
  return {
    kind: "idea_realized",
    occurredOn,
    // A day, not an instant: like the récap's other day-only lines.
    sortInstant: `${occurredOn}T12:00:00.000Z`,
    ideaId: idea.id,
    title: idea.title,
    project,
  };
}

/** The lines of one récap event: the event itself, then the ideas a day of code realised. */
function domainEntries(event: RecapAchievement, items: ReadonlyMap<string, Item>): TimelineEntry[] {
  const { occurredOn, sortInstant, sourceItemId, sourceCodeProjectId } = event;
  const item = sourceItemId === undefined ? undefined : items.get(sourceItemId);
  const project =
    sourceCodeProjectId === undefined ? null : { id: sourceCodeProjectId, name: event.title };
  const ideas = (event.codeIdeas ?? []).map((idea) => ideaEntry(idea, occurredOn, project));
  // Nobody recorded the day: its ideas tell it (FR-006).
  if (event.codeDayRecorded === false) return ideas;
  return [
    { kind: "domain", occurredOn, sortInstant, achievement: event, item: item ?? null },
    ...ideas,
  ];
}

type LedgerSources = Omit<LifeLedger, "days" | "counts">;

function entriesOf(sources: LedgerSources, items: ReadonlyMap<string, Item>): TimelineEntry[] {
  return [
    ...sources.souvenirs.map(souvenirEntry),
    ...sources.achievements.map(({ id, earnedOn, title }): TimelineEntry => ({
      kind: "achievement",
      occurredOn: earnedOn,
      achievementId: id,
      title,
    })),
    ...sources.goals.map(({ goalId, title, completedOn }): TimelineEntry => ({
      kind: "goal_completed",
      occurredOn: completedOn,
      goalId,
      title,
    })),
    ...sources.domainEvents.flatMap((event) => domainEntries(event, items)),
    ...sources.freeIdeas.flatMap((idea) =>
      idea.realizedOn === null ? [] : ideaEntry(idea, idea.realizedOn, null),
    ),
    // « Livre terminé » already tells the finish day (026 FR-013).
    ...sources.readingDays
      .filter((line) => !line.finished)
      .map(({ bookId, title, day, page }): TimelineEntry => ({
        kind: "reading",
        occurredOn: day,
        bookId,
        title,
        page,
      })),
  ];
}

function countDays(days: readonly TimelineDay[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { date, entries } of days) {
    const count = entries.filter(isCountedEntry).length;
    if (count > 0) counts.set(date, count);
  }
  return counts;
}

export function createLifeLedger(deps: LifeLedgerDeps): LifeLedgerUseCases {
  const timeZone = DEFAULT_ACTIVITY_TIMEZONE;

  /** Null when the projects cannot be read: only an idea without one is then surely free. */
  async function readLiveProjects(
    codeProjects: RecapDeps["codeProjects"],
  ): Promise<ReadonlySet<string> | null> {
    try {
      return (await codeProjects?.liveProjectIds?.()) ?? new Set();
    } catch (error) {
      console.error("Fil de vie: projects could not be read", error);
      return null;
    }
  }

  async function readFreeIdeas(
    items: ItemsQuery,
    codeProjects: RecapDeps["codeProjects"],
    today: string,
  ): Promise<IdeaRecapEntry[]> {
    const [ideas, liveProjects] = await Promise.all([
      items.query({ type: "idea" }),
      readLiveProjects(codeProjects),
    ]);
    const isFree = (idea: Item) =>
      liveProjects === null ? (idea.projectId ?? null) === null : isFreeIdea(idea, liveProjects);
    return ideas.flatMap((item) => {
      if (item.deletedAt !== null || !isFree(item)) return [];
      const entry = ideaRecapEntry(item, timeZone);
      if (entry === null) return [];
      const realizedOn =
        entry.realizedOn !== null && entry.realizedOn <= today ? entry.realizedOn : null;
      return realizedOn === null && entry.notedOn > today ? [] : [{ ...entry, realizedOn }];
    });
  }

  return {
    async load() {
      const today = souvenirCalendarDay(deps.now(), timeZone);
      const range = { startDate: BEGINNING, endDate: today };
      const items = sharedItems(deps.items);
      const ports = deps.recap(items);
      const recap: RecapDeps = { ...ports, musicPractice: sharedMusic(ports.musicPractice) };
      const { listCompositions, listCompositionSessions } = recap.musicPractice;
      const events = createDomainEventsQuery(recap);
      const { rowsOrNone, isComplete } = sourceReader();

      const eventsAndSouvenirs = Promise.all([
        Promise.all(
          RECAP_DOMAIN_IDS.map((domain) =>
            rowsOrNone(domain, () => events.list({ ...range, timeZone }, [domain])),
          ),
        ).then((byDomain) => byDomain.flat()),
        rowsOrNone("souvenirs", async () =>
          (await deps.souvenirs.list()).filter(
            (row) => row.deletedAt === null && row.occurredOn <= today,
          ),
        ),
      ]);
      const [
        [domainEvents, souvenirs],
        goals,
        achievements,
        freeIdeas,
        readingDays,
        compositions,
        compositionSessions,
      ] = await Promise.all([
        eventsAndSouvenirs,
        rowsOrNone("goals", async () => {
          const [held, moments] = await eventsAndSouvenirs;
          return deps.completedGoals(range, { domainEvents: held, souvenirs: moments });
        }),
        rowsOrNone("achievements", async () =>
          (await deps.achievements.list()).filter(
            (row) => row.deletedAt === null && row.earnedOn <= today,
          ),
        ),
        rowsOrNone("ideas", () => readFreeIdeas(items, recap.codeProjects, today)),
        rowsOrNone("reading days", async () => (await deps.readingDays?.(items).list(range)) ?? []),
        rowsOrNone("compositions", listCompositions),
        rowsOrNone("composition sessions", async () =>
          ((await listCompositionSessions?.()) ?? []).filter((row) => row.date <= today),
        ),
      ]);

      const sources: LedgerSources = {
        today,
        domainEvents,
        freeIdeas,
        souvenirs,
        achievements,
        goals,
        compositionSessions,
        compositions,
        readingDays,
        complete: isComplete(),
      };
      const days = groupTimelineDays(entriesOf(sources, await items.byId()));
      return { ...sources, days, counts: countDays(days) };
    },

    subscribe(listener) {
      const stops = [
        deps.souvenirs.subscribe(listener),
        deps.achievements.subscribe(listener),
        ...(deps.subscriptions ?? []).map((subscribe) => subscribe(listener)),
      ];
      return () => stops.forEach((stop) => stop());
    },
  };
}
