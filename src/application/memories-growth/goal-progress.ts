import type {
  GoalCheckinStore,
  SouvenirStore,
} from "@/application/ports/memories-growth-repositories";
import type { Goal, GoalMetric, GoalPeriodKind } from "@/domain/goal";
import type { RecapAchievement, RecapDomainId } from "@/domain/recap";
import type { DomainEventsQuery } from "./domain-events";

/**
 * Goal progress (015 US3, contract timeline-and-progress § Goal progress): derived on every read
 * from what the user already logs — récap (011) domain events, souvenirs, or the goal's own
 * check-ins — never stored, so marking a book read (or unread) moves the goal at once.
 */

/** What progress needs from a goal; stored goals and the annual goals of 002/003 both fit. */
export type ProgressGoal = Pick<
  Goal,
  "id" | "startDate" | "endDate" | "targetKind" | "metric" | "targetCount"
> & {
  /** Annual watch goals (003) count finished films and series, not each episode. */
  excludeEpisodes?: boolean;
};

export type GoalCountedEvent =
  | { kind: "domain"; occurredOn: string; sortInstant: string; achievement: RecapAchievement }
  | { kind: "souvenir"; occurredOn: string; sortInstant: string; souvenirId: string; title: string }
  | {
      kind: "checkin";
      occurredOn: string;
      sortInstant: string;
      checkinId: string;
      note: string | null;
    };

export type GoalProgress = {
  count: number;
  /** Null only for an invalid goal without a target. `done` goals have a target of 1. */
  target: number | null;
  isComplete: boolean;
  /** Calendar day the target was reached: the day of the target-th counted event. */
  completedOn: string | null;
  /** What was counted, newest first. */
  countedEvents: GoalCountedEvent[];
};

export type GoalProgressDeps = {
  domainEvents: DomainEventsQuery;
  souvenirs: Pick<SouvenirStore, "list">;
  checkins: Pick<GoalCheckinStore, "list">;
  /** Today's calendar day (`YYYY-MM-DD`): nothing after it counts. */
  today: string;
  /** Calendar days follow récap (011). */
  timeZone: string;
};

export type GoalPeriodPhase = "upcoming" | "current" | "ended";

/** Goal metrics read from the récap contributors (souvenirs come from their own store). */
export const METRIC_DOMAIN: Record<Exclude<GoalMetric, "souvenirs">, RecapDomainId> = {
  books: "book",
  movies: "movie",
  recipes: "recipe",
  fitness: "fitness",
  music_practice: "music_track",
  plants: "plants",
};

/**
 * Practice logs, composition sessions (022), finished compositions and performed sets — not
 * tracks listened to (R5).
 */
const PRACTICE_LINES = new Set([
  "practice_session",
  "improvisation",
  "composition_session",
  "composition_finished",
  "dj_performed",
]);

/** Days counted for `goal`: its period up to today; null while the period has not started. */
export function goalProgressRange(
  goal: Pick<Goal, "startDate" | "endDate">,
  today: string,
): { startDate: string; endDate: string } | null {
  if (goal.startDate > today) return null;
  return { startDate: goal.startDate, endDate: goal.endDate < today ? goal.endDate : today };
}

/** Upcoming before its first day, current through its last day, ended after. */
export function goalPeriodPhase(
  goal: Pick<Goal, "startDate" | "endDate">,
  today: string,
): GoalPeriodPhase {
  if (goal.startDate > today) return "upcoming";
  return goal.endDate < today ? "ended" : "current";
}

/** « 2026 », « 2026-11 », else « start..end »: one celebration per goal period. */
export function goalPeriodKey(goal: Pick<Goal, "periodKind" | "startDate" | "endDate">): string {
  const kind: GoalPeriodKind = goal.periodKind;
  if (kind === "year") return goal.startDate.slice(0, 4);
  if (kind === "month") return goal.startDate.slice(0, 7);
  return `${goal.startDate}..${goal.endDate}`;
}

function matchesMetric(goal: ProgressGoal, event: RecapAchievement): boolean {
  if (goal.metric === null || goal.metric === "souvenirs") return false;
  if (event.domainId !== METRIC_DOMAIN[goal.metric]) return false;
  if (goal.metric === "music_practice") {
    return event.musicLineKind !== undefined && PRACTICE_LINES.has(event.musicLineKind);
  }
  if (goal.metric === "movies" && goal.excludeEpisodes) return event.subtitle === undefined;
  return true;
}

function compareOldestFirst(a: GoalCountedEvent, b: GoalCountedEvent): number {
  if (a.occurredOn !== b.occurredOn) return a.occurredOn < b.occurredOn ? -1 : 1;
  if (a.sortInstant !== b.sortInstant) return a.sortInstant < b.sortInstant ? -1 : 1;
  return 0;
}

function targetOf(goal: ProgressGoal): number | null {
  if (goal.targetKind === "done") return 1;
  return goal.targetCount !== null && goal.targetCount >= 1 ? goal.targetCount : null;
}

/** Progress from the events already filtered to the goal and its period. */
function progressFrom(goal: ProgressGoal, events: GoalCountedEvent[]): GoalProgress {
  const oldestFirst = [...events].sort(compareOldestFirst);
  const target = targetOf(goal);
  const count = goal.targetKind === "done" ? Math.min(1, oldestFirst.length) : oldestFirst.length;
  const reaching = target === null ? undefined : oldestFirst[target - 1];
  return {
    count,
    target,
    isComplete: reaching !== undefined,
    completedOn: reaching?.occurredOn ?? null,
    countedEvents: oldestFirst.reverse(),
  };
}

type Sources = {
  events: RecapAchievement[];
  souvenirs: Awaited<ReturnType<SouvenirStore["list"]>>;
  checkins: Awaited<ReturnType<GoalCheckinStore["list"]>>;
};

function countedFor(goal: ProgressGoal, sources: Sources, today: string): GoalCountedEvent[] {
  const range = goalProgressRange(goal, today);
  if (range === null) return [];
  const inRange = (day: string) => day >= range.startDate && day <= range.endDate;
  if (goal.targetKind !== "domain_count") {
    return sources.checkins
      .filter((row) => row.goalId === goal.id && row.deletedAt === null && inRange(row.occurredOn))
      .map((row) => ({
        kind: "checkin",
        occurredOn: row.occurredOn,
        sortInstant: row.createdAt,
        checkinId: row.id,
        note: row.note,
      }));
  }
  if (goal.metric === "souvenirs") {
    return sources.souvenirs
      .filter((row) => row.deletedAt === null && inRange(row.occurredOn))
      .map((row) => ({
        kind: "souvenir",
        occurredOn: row.occurredOn,
        sortInstant: row.createdAt,
        souvenirId: row.id,
        title: row.title,
      }));
  }
  return sources.events
    .filter((event) => inRange(event.occurredOn) && matchesMetric(goal, event))
    .map((event) => ({
      kind: "domain",
      occurredOn: event.occurredOn,
      sortInstant: event.sortInstant,
      achievement: event,
    }));
}

/**
 * Progress of many goals with one read of each source: the domain events of the metrics in use
 * over the union of the periods, the souvenirs and the check-ins.
 */
export async function computeGoalsProgress(
  goals: readonly ProgressGoal[],
  deps: GoalProgressDeps,
): Promise<Map<string, GoalProgress>> {
  const started = goals.filter((goal) => goalProgressRange(goal, deps.today) !== null);
  const domainGoals = started.filter(
    (goal) =>
      goal.targetKind === "domain_count" && goal.metric !== null && goal.metric !== "souvenirs",
  );
  const needsSouvenirs = started.some(
    (goal) => goal.targetKind === "domain_count" && goal.metric === "souvenirs",
  );
  const needsCheckins = started.some((goal) => goal.targetKind !== "domain_count");

  const readEvents = async (): Promise<RecapAchievement[]> => {
    if (domainGoals.length === 0) return [];
    const ranges = domainGoals.map((goal) => goalProgressRange(goal, deps.today)!);
    const startDate = ranges.reduce(
      (min, range) => (range.startDate < min ? range.startDate : min),
      ranges[0]!.startDate,
    );
    const endDate = ranges.reduce(
      (max, range) => (range.endDate > max ? range.endDate : max),
      ranges[0]!.endDate,
    );
    const domains = [
      ...new Set(
        domainGoals.map((goal) => METRIC_DOMAIN[goal.metric as Exclude<GoalMetric, "souvenirs">]),
      ),
    ];
    return deps.domainEvents.list({ startDate, endDate, timeZone: deps.timeZone }, domains);
  };

  const [events, souvenirs, checkins] = await Promise.all([
    readEvents(),
    needsSouvenirs ? deps.souvenirs.list() : Promise.resolve([]),
    needsCheckins ? deps.checkins.list() : Promise.resolve([]),
  ]);
  const sources: Sources = { events, souvenirs, checkins };
  return new Map(
    goals.map((goal) => [goal.id, progressFrom(goal, countedFor(goal, sources, deps.today))]),
  );
}

/** One goal's progress (contract `computeGoalProgress`). */
export async function computeGoalProgress(
  goal: ProgressGoal,
  deps: GoalProgressDeps,
): Promise<GoalProgress> {
  return (await computeGoalsProgress([goal], deps)).get(goal.id)!;
}
