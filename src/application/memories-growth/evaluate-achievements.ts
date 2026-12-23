import type { ItemRepository } from "@/application/ports/item-repository";
import type {
  AchievementStore,
  SouvenirStore,
} from "@/application/ports/memories-growth-repositories";
import { DEFAULT_ACTIVITY_TIMEZONE } from "@/application/shared/activity-days";
import { achievementSchema, type Achievement } from "@/domain/achievement";
import { deterministicUuid, MEMORIES_NAMESPACE } from "@/domain/deterministic-uuid";
import {
  ACHIEVEMENT_EVENT_DOMAINS,
  ACHIEVEMENT_RULES,
  type AchievementRule,
  type AchievementRuleInputs,
} from "./achievement-rules";
import type { DomainEventsQuery } from "./domain-events";
import { souvenirCalendarDay } from "./souvenir-use-cases";
import type { CompletedGoal } from "./timeline";

/**
 * Réalisations engine (015 US5, contract achievements-and-resurfacing § Evaluator). Insert-only:
 * an earned réalisation is never taken away (FR-021), and one the user deleted is never earned
 * again — its tombstone keeps the deterministic id (FR-020, research R7).
 */

/** First calendar day the sources are asked about: "everything before". */
const BEGINNING = "0001-01-01";

/** Réalisations earned longer ago than this are recorded silently (backfill, research R7). */
export const ACHIEVEMENT_CELEBRATION_WINDOW_DAYS = 7;

export type EvaluateAchievementsDeps = {
  achievements: Pick<AchievementStore, "get" | "list" | "upsert">;
  domainEvents: DomainEventsQuery;
  /** Movie items, to tell films from series; réalisée ideas (021). */
  items: Pick<ItemRepository, "query">;
  souvenirs: Pick<SouvenirStore, "list">;
  /** Goals completed in a range (015 US3); without it the goal rule earns nothing. */
  completedGoals?: (range: { startDate: string; endDate: string }) => Promise<CompletedGoal[]>;
  /** Projets de code (020 FR-028); without it « Premier projet de code noté » is never earned. */
  codeProjects?: {
    listProjects(): Promise<readonly { id: string; createdAt: string; deletedAt: string | null }[]>;
  };
  /** 022: compositions, for « Premier morceau sorti »; without it that rule earns nothing. */
  compositions?: {
    listCompositions(): Promise<
      readonly { id: string; releasedOn?: string | null; deletedAt: string | null }[]
    >;
  };
  /** Renders a rule's title for one threshold: « Premier livre lu », « 10 livres lus ». */
  formatTitle: (rule: AchievementRule, threshold: number) => string;
  now: () => number;
  /**
   * Something changed since the inputs were read, and another evaluation will come: nothing more is
   * inserted. An earned réalisation is never taken away, so one read off a « Lu » about to be
   * undone must not be written (028 FR-018).
   */
  superseded?: () => boolean;
  /** Calendar days follow récap (011): Europe/Paris unless told otherwise. */
  timeZone?: string;
  rules?: readonly AchievementRule[];
};

/** Deterministic id of an auto réalisation: the same on every device (research R7). */
export function achievementId(ruleId: string, threshold: number): Promise<string> {
  return deterministicUuid(MEMORIES_NAMESPACE, `${ruleId}:${threshold}`);
}

async function loadInputs(
  deps: EvaluateAchievementsDeps,
  today: string,
  timeZone: string,
): Promise<AchievementRuleInputs> {
  const range = { startDate: BEGINNING, endDate: today };
  const [
    domainEvents,
    movies,
    realizedIdeas,
    souvenirs,
    completedGoals,
    codeProjects,
    releasedCompositions,
  ] = await Promise.all([
    deps.domainEvents.list({ ...range, timeZone }, ACHIEVEMENT_EVENT_DOMAINS),
    deps.items.query({ type: "movie" }),
    deps.items.query({ type: "idea", status: "realized" }),
    deps.souvenirs.list(),
    // Goal progress belongs to another story: if it fails, the other rules still count.
    deps.completedGoals ? deps.completedGoals(range).catch(() => []) : Promise.resolve([]),
    deps.codeProjects ? deps.codeProjects.listProjects() : Promise.resolve([]),
    deps.compositions ? deps.compositions.listCompositions() : Promise.resolve([]),
  ]);
  return {
    domainEvents,
    seriesIds: new Set(movies.filter((m) => m.mediaKind === "series").map((m) => m.id)),
    souvenirs,
    completedGoals,
    realizedIdeas,
    codeProjects,
    releasedCompositions,
    timeZone,
  };
}

/**
 * Evaluates every rule and inserts the réalisations newly earned; returns them. Idempotent and
 * safe to rerun: existing rows (soft-deleted ones included) are skipped, and two devices produce
 * the same row for the same achievement.
 */
export async function evaluateAchievements(deps: EvaluateAchievementsDeps): Promise<Achievement[]> {
  const timeZone = deps.timeZone ?? DEFAULT_ACTIVITY_TIMEZONE;
  const today = souvenirCalendarDay(deps.now(), timeZone);
  const [inputs, existing] = await Promise.all([
    loadInputs(deps, today, timeZone),
    deps.achievements.list(true),
  ]);
  const known = new Set(existing.map((row) => row.id));
  const created: Achievement[] = [];

  for (const rule of deps.rules ?? ACHIEVEMENT_RULES) {
    const events = rule.countEvents(inputs).filter((event) => event.occurredOn <= today);
    for (const threshold of rule.thresholds) {
      const crossing = events[threshold - 1];
      if (crossing === undefined) break;
      const id = await achievementId(rule.ruleId, threshold);
      if (known.has(id)) continue;
      // Another tab or a sync pull may have written it meanwhile: never overwrite a row.
      if ((await deps.achievements.get(id)) !== undefined) continue;
      if (deps.superseded?.() === true) return created;
      const row = achievementSchema.parse({
        id,
        origin: "auto",
        ruleId: rule.ruleId,
        ruleVersion: rule.version,
        threshold,
        title: deps.formatTitle(rule, threshold),
        earnedOn: crossing.occurredOn,
        body: null,
        links: crossing.link ? [crossing.link] : [],
        celebratedAt: null,
        createdAt: new Date(deps.now()).toISOString(),
        deletedAt: null,
        // No field stamps: a row another device already synced — or its tombstone — always
        // wins the merge over this local creation.
        fieldsUpdatedAt: {},
      } satisfies Achievement);
      known.add(id);
      created.push(await deps.achievements.upsert(row));
    }
  }
  return created;
}

function daysBefore(day: string, days: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! - days)).toISOString().slice(0, 10);
}

/**
 * Which newly earned réalisations deserve a celebration (FR-023): auto ones earned in the last
 * 7 days, not yet celebrated anywhere, and only the highest threshold of each rule — marking
 * 25 books read at once says « 25 livres lus », once.
 */
export function achievementsToCelebrate(
  created: readonly Achievement[],
  today: string,
): Achievement[] {
  const since = daysBefore(today, ACHIEVEMENT_CELEBRATION_WINDOW_DAYS);
  const bestPerRule = new Map<string, Achievement>();
  for (const row of created) {
    if (row.origin !== "auto" || row.ruleId === null) continue;
    if (row.celebratedAt !== null || row.deletedAt !== null || row.earnedOn < since) continue;
    const best = bestPerRule.get(row.ruleId);
    if (best === undefined || (row.threshold ?? 0) > (best.threshold ?? 0)) {
      bestPerRule.set(row.ruleId, row);
    }
  }
  return [...bestPerRule.values()].sort(
    (a, b) =>
      a.earnedOn.localeCompare(b.earnedOn) ||
      (a.threshold ?? 0) - (b.threshold ?? 0) ||
      a.id.localeCompare(b.id),
  );
}
