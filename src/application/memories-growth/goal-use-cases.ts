import { createFitnessHlc } from "@/application/fitness/hlc";
import type { IdGenerator } from "@/application/ports/id-generator";
import type { MetaStore } from "@/application/ports/item-repository";
import type {
  GoalCheckinStore,
  GoalStore,
  SouvenirStore,
  Unsubscribe,
} from "@/application/ports/memories-growth-repositories";
import { DEFAULT_ACTIVITY_TIMEZONE } from "@/application/shared/activity-days";
import {
  goalCheckinSchema,
  goalSchema,
  periodForPreset,
  validateGoal,
  type Goal,
  type GoalCheckin,
  type GoalMetric,
  type GoalPeriodKind,
  type GoalTargetKind,
} from "@/domain/goal";
import type { RecapAchievement } from "@/domain/recap";
import type { Souvenir } from "@/domain/souvenir";
import type { DomainEventsQuery } from "./domain-events";
import {
  computeGoalsProgress,
  goalPeriodKey,
  goalPeriodPhase,
  type GoalPeriodPhase,
  type GoalProgress,
  type GoalProgressDeps,
} from "./goal-progress";
import { souvenirCalendarDay } from "./souvenir-use-cases";
import type { CompletedGoal } from "./timeline";
import { virtualGoalsFrom, type AnnualGoalRow, type VirtualGoal } from "./virtual-goals";

/**
 * Objectifs use cases (015 US3, T1541): create, edit (period recomputes progress), archive /
 * reactivate, soft delete with undo, dated check-ins, end-of-period reflection, plus the
 * annual goals of 002/003 read through. IndexedDB is the source of truth; the composition root
 * wraps the writes so each one schedules a background sync (`onLocalWrite`).
 */

const TITLE_MAX = 200;
const TARGET_MAX = 9_999;
const NOTE_MAX = 1_000;
const REFLECTION_MAX = 5_000;
const MAX_SPAN_DAYS = 3 * 366;
const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export type GoalErrorCode =
  | "title_required"
  | "title_too_long"
  | "invalid_period"
  | "period_too_long"
  | "metric_required"
  | "target_required"
  | "target_too_large"
  | "invalid_date"
  | "future_date"
  | "outside_period"
  | "checkin_not_allowed"
  | "note_too_long"
  | "reflection_too_long"
  | "not_found";

/** Thrown by every goal write that cannot be saved; `code` maps to a French message in the UI. */
export class GoalError extends Error {
  constructor(readonly code: GoalErrorCode) {
    super(`goal: ${code}`);
    this.name = "GoalError";
  }
}

export type GoalInput = {
  /** Required; trimmed, 1–200 characters. */
  title: string;
  /** Presets compute their dates around today; `custom` needs `startDate` and `endDate`. */
  periodKind: GoalPeriodKind;
  startDate?: string;
  endDate?: string;
  targetKind: GoalTargetKind;
  /** Required for `domain_count`, dropped otherwise. */
  metric?: GoalMetric | null;
  /** 1–9 999 for `domain_count` and `checkin_count`, dropped for `done`. */
  targetCount?: number | null;
};

/** Fields to change; omitted fields are left as they are. */
export type GoalPatch = Partial<GoalInput>;

export type CheckinInput = {
  /** Defaults to today, or to the period's last day once it is over. */
  occurredOn?: string;
  note?: string | null;
};

export type GoalSummary = {
  source: "goal";
  goal: Goal;
  progress: GoalProgress;
  phase: GoalPeriodPhase;
  /** One celebration per goal period (« 2026-11 »…). */
  periodKey: string;
  /** Period over, no reflection yet, prompt not dismissed: « Un mot sur cette période ? » (FR-016). */
  reflectionDue: boolean;
};

/** A 002/003 year goal shown read-only with an « Objectif annuel » badge (R6). */
export type AnnualGoalSummary = {
  source: "annual";
  goal: VirtualGoal;
  progress: GoalProgress;
  phase: GoalPeriodPhase;
};

export type GoalListEntry = GoalSummary | AnnualGoalSummary;

/** The Objectifs tab (contract ui-routes § Routes): sections in reading order. */
export type GoalOverview = {
  /** Not reached yet, period running or upcoming; soonest end first. */
  active: GoalListEntry[];
  /** Reached this year (or still running); latest first. */
  completed: GoalListEntry[];
  /** Period over, target not reached this year; told neutrally. Latest end first. */
  ended: GoalSummary[];
  /** Archived by the user (collapsed in the UI). */
  archived: GoalSummary[];
};

export type GoalDetail = GoalSummary & {
  /** Live check-ins of the goal, newest first (all of them, even outside the period). */
  checkins: GoalCheckin[];
};

export type AnnualGoalsPort = {
  listReadingGoals(): Promise<AnnualGoalRow[]>;
  listWatchGoals(): Promise<AnnualGoalRow[]>;
};

export type GoalUseCasesDeps = {
  goals: GoalStore;
  checkins: GoalCheckinStore;
  souvenirs: Pick<SouvenirStore, "list" | "subscribe">;
  domainEvents: DomainEventsQuery;
  /** Year goals of 002/003; without them Objectifs lists stored goals only. */
  annualGoals?: AnnualGoalsPort;
  meta: MetaStore;
  idGenerator: IdGenerator;
  now: () => number;
  /** Calendar days follow récap (011): Europe/Paris unless told otherwise. */
  timeZone?: string;
  /** Other change notifications that move progress (items, plants…). */
  subscriptions?: readonly ((listener: () => void) => Unsubscribe)[];
};

/** Every event and souvenir up to today: a partial list would move the days goals were reached. */
export type CompletedGoalSources = {
  domainEvents?: readonly RecapAchievement[];
  souvenirs?: readonly Souvenir[];
};

export type GoalUseCases = {
  /** Today's calendar day (`YYYY-MM-DD`). */
  today(): string;
  listGoals(): Promise<GoalOverview>;
  /** `undefined` when unknown or soft-deleted, unless `includeDeleted` (undo window). */
  getGoal(id: string, options?: { includeDeleted?: boolean }): Promise<GoalDetail | undefined>;
  createGoal(input: GoalInput): Promise<Goal>;
  updateGoal(id: string, patch: GoalPatch): Promise<Goal>;
  archiveGoal(id: string): Promise<Goal>;
  reactivateGoal(id: string): Promise<Goal>;
  /** Soft delete; pair with `restoreGoal` for the undo toast. */
  deleteGoal(id: string): Promise<Goal>;
  restoreGoal(id: string): Promise<Goal>;
  /** Only for `checkin_count` and `done` goals; the day must fall in the period, ≤ today. */
  addCheckin(goalId: string, input?: CheckinInput): Promise<GoalCheckin>;
  deleteCheckin(id: string): Promise<GoalCheckin>;
  restoreCheckin(id: string): Promise<GoalCheckin>;
  /** Trimmed; blank clears it. Allowed at any time (FR-016). */
  saveReflection(id: string, text: string | null): Promise<Goal>;
  dismissReflectionPrompt(id: string): Promise<Goal>;
  /**
   * Stored goals (archived included) whose target was reached in `range` (Fil de vie). What the
   * caller already holds in `sources` is not read again.
   */
  listCompleted(
    range: { startDate: string; endDate: string },
    sources?: CompletedGoalSources,
  ): Promise<CompletedGoal[]>;
  /** Active stored goals with their progress (goal-reached celebrations). */
  listActiveProgress(): Promise<GoalSummary[]>;
  subscribe(listener: () => void): Unsubscribe;
};

function isCalendarDate(value: string | undefined): value is string {
  const match = CALENDAR_DATE.exec(value ?? "");
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function dayNumber(date: string): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

function cleanTitle(title: string): string {
  const trimmed = title.trim();
  if (trimmed.length === 0) throw new GoalError("title_required");
  if (trimmed.length > TITLE_MAX) throw new GoalError("title_too_long");
  return trimmed;
}

function cleanOptionalText(
  value: string | null | undefined,
  max: number,
  code: GoalErrorCode,
): string | null {
  const trimmed = value?.trim() ?? "";
  if (trimmed.length === 0) return null;
  if (trimmed.length > max) throw new GoalError(code);
  return trimmed;
}

function cleanPeriod(startDate: string | undefined, endDate: string | undefined) {
  if (!isCalendarDate(startDate) || !isCalendarDate(endDate) || startDate > endDate) {
    throw new GoalError("invalid_period");
  }
  if (dayNumber(endDate) - dayNumber(startDate) > MAX_SPAN_DAYS) {
    throw new GoalError("period_too_long");
  }
  return { startDate, endDate };
}

type Target = Pick<Goal, "targetKind" | "metric" | "targetCount">;

function cleanTarget(
  targetKind: GoalTargetKind,
  metric: GoalMetric | null | undefined,
  targetCount: number | null | undefined,
): Target {
  if (targetKind === "done") return { targetKind, metric: null, targetCount: null };
  if (targetKind === "domain_count" && (metric === null || metric === undefined)) {
    throw new GoalError("metric_required");
  }
  if (
    targetCount === null ||
    targetCount === undefined ||
    !Number.isInteger(targetCount) ||
    targetCount < 1
  ) {
    throw new GoalError("target_required");
  }
  if (targetCount > TARGET_MAX) throw new GoalError("target_too_large");
  return {
    targetKind,
    metric: targetKind === "domain_count" ? (metric as GoalMetric) : null,
    targetCount,
  };
}

/** Newest first: by day, then creation instant. */
function compareCheckinsNewestFirst(a: GoalCheckin, b: GoalCheckin): number {
  if (a.occurredOn !== b.occurredOn) return a.occurredOn < b.occurredOn ? 1 : -1;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  return a.id < b.id ? 1 : -1;
}

const byEndAsc = (a: GoalListEntry, b: GoalListEntry): number =>
  a.goal.endDate !== b.goal.endDate
    ? a.goal.endDate < b.goal.endDate
      ? -1
      : 1
    : a.goal.startDate !== b.goal.startDate
      ? a.goal.startDate < b.goal.startDate
        ? -1
        : 1
      : a.goal.id < b.goal.id
        ? -1
        : 1;

const byEndDesc = (a: GoalListEntry, b: GoalListEntry): number => byEndAsc(b, a);

const byCompletedDesc = (a: GoalListEntry, b: GoalListEntry): number => {
  const [x, y] = [a.progress.completedOn ?? "", b.progress.completedOn ?? ""];
  return x !== y ? (x < y ? 1 : -1) : byEndDesc(a, b);
};

type GoalField = Exclude<keyof Goal, "id" | "createdAt" | "fieldsUpdatedAt">;

export function createGoalUseCases(deps: GoalUseCasesDeps): GoalUseCases {
  const hlc = createFitnessHlc(deps.meta, deps.idGenerator, deps.now);
  const timeZone = deps.timeZone ?? DEFAULT_ACTIVITY_TIMEZONE;

  const today = (): string => souvenirCalendarDay(deps.now(), timeZone);
  const nowIso = (): string => new Date(deps.now()).toISOString();

  const progressDeps = (day: string): GoalProgressDeps => ({
    domainEvents: deps.domainEvents,
    souvenirs: deps.souvenirs,
    checkins: deps.checkins,
    today: day,
    timeZone,
  });

  async function summarize(
    goals: readonly Goal[],
    day: string,
    held: Partial<GoalProgressDeps> = {},
  ): Promise<GoalSummary[]> {
    const progress = await computeGoalsProgress(goals, { ...progressDeps(day), ...held });
    return goals.map((goal) => {
      const phase = goalPeriodPhase(goal, day);
      return {
        source: "goal",
        goal,
        progress: progress.get(goal.id)!,
        phase,
        periodKey: goalPeriodKey(goal),
        reflectionDue:
          phase === "ended" &&
          goal.status === "active" &&
          goal.reflection === null &&
          goal.reflectionPromptDismissedAt === null,
      };
    });
  }

  async function annualSummaries(day: string): Promise<AnnualGoalSummary[]> {
    if (deps.annualGoals === undefined) return [];
    const [readingGoals, watchGoals] = await Promise.all([
      deps.annualGoals.listReadingGoals(),
      deps.annualGoals.listWatchGoals(),
    ]);
    const goals = virtualGoalsFrom({ readingGoals, watchGoals, fromYear: Number(day.slice(0, 4)) });
    if (goals.length === 0) return [];
    const progress = await computeGoalsProgress(goals, progressDeps(day));
    return goals.map((goal) => ({
      source: "annual",
      goal,
      progress: progress.get(goal.id)!,
      phase: goalPeriodPhase(goal, day),
    }));
  }

  async function liveGoals(): Promise<Goal[]> {
    return (await deps.goals.list()).filter((goal) => goal.deletedAt === null);
  }

  async function requireLive(id: string): Promise<Goal> {
    const current = await deps.goals.get(id);
    if (current === undefined || current.deletedAt !== null) throw new GoalError("not_found");
    return current;
  }

  /** Writes only the fields whose value changed, each with a fresh HLC stamp. */
  async function applyChanges(
    current: Goal,
    changes: Partial<Pick<Goal, GoalField>>,
  ): Promise<Goal> {
    const changed = (Object.keys(changes) as GoalField[]).filter(
      (field) => changes[field] !== current[field],
    );
    if (changed.length === 0) return current;
    const stamp = await hlc.nextFieldStamp();
    const next: Goal = {
      ...current,
      ...Object.fromEntries(changed.map((field) => [field, changes[field]])),
      fieldsUpdatedAt: {
        ...current.fieldsUpdatedAt,
        ...Object.fromEntries(changed.map((field) => [field, stamp])),
      },
    };
    const parsed = goalSchema.parse(next);
    if (validateGoal(parsed) !== null) throw new GoalError("invalid_period");
    return deps.goals.upsert(parsed);
  }

  async function applyCheckinChanges(
    current: GoalCheckin,
    changes: Partial<Pick<GoalCheckin, "deletedAt">>,
  ): Promise<GoalCheckin> {
    if (changes.deletedAt === current.deletedAt) return current;
    const stamp = await hlc.nextFieldStamp();
    return deps.checkins.upsert(
      goalCheckinSchema.parse({
        ...current,
        ...changes,
        fieldsUpdatedAt: { ...current.fieldsUpdatedAt, deletedAt: stamp },
      }),
    );
  }

  /** The preset period containing today, or the old start once today is past the old period. */
  function presetPeriod(kind: Exclude<GoalPeriodKind, "custom">, current?: Goal) {
    const day = today();
    if (current === undefined) return periodForPreset(kind, day);
    const inside = day >= current.startDate && day <= current.endDate;
    return periodForPreset(kind, inside ? day : current.startDate);
  }

  function periodOf(
    input: Pick<GoalInput, "periodKind" | "startDate" | "endDate">,
    current?: Goal,
  ): Pick<Goal, "periodKind" | "startDate" | "endDate"> {
    const { periodKind } = input;
    if (periodKind === "custom") {
      return {
        periodKind,
        ...cleanPeriod(input.startDate ?? current?.startDate, input.endDate ?? current?.endDate),
      };
    }
    if (current !== undefined && current.periodKind === periodKind) {
      return { periodKind, startDate: current.startDate, endDate: current.endDate };
    }
    return { periodKind, ...presetPeriod(periodKind, current) };
  }

  async function checkinGoal(goalId: string): Promise<Goal> {
    const goal = await requireLive(goalId);
    if (goal.targetKind === "domain_count") throw new GoalError("checkin_not_allowed");
    return goal;
  }

  async function requireCheckin(id: string): Promise<GoalCheckin> {
    const current = await deps.checkins.get(id);
    if (current === undefined) throw new GoalError("not_found");
    return current;
  }

  return {
    today,

    async listGoals() {
      const day = today();
      const year = `${day.slice(0, 4)}-01-01`;
      const [summaries, annual] = await Promise.all([
        liveGoals().then((goals) => summarize(goals, day)),
        annualSummaries(day),
      ]);
      const overview: GoalOverview = { active: [], completed: [], ended: [], archived: [] };
      for (const entry of [...summaries, ...annual]) {
        if (entry.source === "goal" && entry.goal.status === "archived") {
          overview.archived.push(entry);
          continue;
        }
        const reachedRecently =
          entry.progress.isComplete &&
          (entry.phase !== "ended" || (entry.progress.completedOn ?? "") >= year);
        if (reachedRecently) overview.completed.push(entry);
        else if (entry.phase !== "ended" && !entry.progress.isComplete) overview.active.push(entry);
        else if (entry.source === "goal") overview.ended.push(entry);
      }
      overview.active.sort(byEndAsc);
      overview.completed.sort(byCompletedDesc);
      overview.ended.sort(byEndDesc);
      overview.archived.sort(byEndDesc);
      return overview;
    },

    async getGoal(id, options = {}) {
      const goal = await deps.goals.get(id);
      if (goal === undefined || (goal.deletedAt !== null && !options.includeDeleted)) {
        return undefined;
      }
      const [[summary], checkins] = await Promise.all([
        summarize([goal], today()),
        deps.checkins.list(),
      ]);
      return {
        ...summary!,
        checkins: checkins
          .filter((row) => row.goalId === id && row.deletedAt === null)
          .sort(compareCheckinsNewestFirst),
      };
    },

    async createGoal(input) {
      const title = cleanTitle(input.title ?? "");
      const period = periodOf(input);
      const target = cleanTarget(input.targetKind, input.metric, input.targetCount);
      const stamp = await hlc.nextFieldStamp();
      const goal = goalSchema.parse({
        id: deps.idGenerator.newId(),
        title,
        ...period,
        ...target,
        status: "active",
        reflection: null,
        reflectionPromptDismissedAt: null,
        createdAt: nowIso(),
        deletedAt: null,
        fieldsUpdatedAt: Object.fromEntries(
          [
            "title",
            "periodKind",
            "startDate",
            "endDate",
            "targetKind",
            "metric",
            "targetCount",
            "status",
            "reflection",
            "reflectionPromptDismissedAt",
          ].map((field) => [field, stamp]),
        ),
      });
      if (validateGoal(goal) !== null) throw new GoalError("invalid_period");
      return deps.goals.upsert(goal);
    },

    async updateGoal(id, patch) {
      const current = await requireLive(id);
      const changes: Partial<Pick<Goal, GoalField>> = {};
      if (patch.title !== undefined) changes.title = cleanTitle(patch.title);
      if (
        patch.periodKind !== undefined ||
        patch.startDate !== undefined ||
        patch.endDate !== undefined
      ) {
        Object.assign(
          changes,
          periodOf(
            {
              periodKind: patch.periodKind ?? current.periodKind,
              startDate: patch.startDate,
              endDate: patch.endDate,
            },
            current,
          ),
        );
      }
      if (
        patch.targetKind !== undefined ||
        patch.metric !== undefined ||
        patch.targetCount !== undefined
      ) {
        Object.assign(
          changes,
          cleanTarget(
            patch.targetKind ?? current.targetKind,
            patch.metric !== undefined ? patch.metric : current.metric,
            patch.targetCount !== undefined ? patch.targetCount : current.targetCount,
          ),
        );
      }
      return applyChanges(current, changes);
    },

    async archiveGoal(id) {
      return applyChanges(await requireLive(id), { status: "archived" });
    },

    async reactivateGoal(id) {
      return applyChanges(await requireLive(id), { status: "active" });
    },

    async deleteGoal(id) {
      const current = await deps.goals.get(id);
      if (current === undefined) throw new GoalError("not_found");
      if (current.deletedAt !== null) return current;
      return applyChanges(current, { deletedAt: nowIso() });
    },

    async restoreGoal(id) {
      const current = await deps.goals.get(id);
      if (current === undefined) throw new GoalError("not_found");
      return applyChanges(current, { deletedAt: null });
    },

    async addCheckin(goalId, input = {}) {
      const goal = await checkinGoal(goalId);
      const day = today();
      const occurredOn = input.occurredOn ?? (goal.endDate < day ? goal.endDate : day);
      if (!isCalendarDate(occurredOn)) throw new GoalError("invalid_date");
      if (occurredOn > day) throw new GoalError("future_date");
      if (occurredOn < goal.startDate || occurredOn > goal.endDate) {
        throw new GoalError("outside_period");
      }
      const note = cleanOptionalText(input.note, NOTE_MAX, "note_too_long");
      const stamp = await hlc.nextFieldStamp();
      return deps.checkins.upsert(
        goalCheckinSchema.parse({
          id: deps.idGenerator.newId(),
          goalId,
          occurredOn,
          note,
          createdAt: nowIso(),
          deletedAt: null,
          fieldsUpdatedAt: { occurredOn: stamp, note: stamp },
        }),
      );
    },

    async deleteCheckin(id) {
      const current = await requireCheckin(id);
      if (current.deletedAt !== null) return current;
      return applyCheckinChanges(current, { deletedAt: nowIso() });
    },

    async restoreCheckin(id) {
      return applyCheckinChanges(await requireCheckin(id), { deletedAt: null });
    },

    async saveReflection(id, text) {
      const reflection = cleanOptionalText(text, REFLECTION_MAX, "reflection_too_long");
      return applyChanges(await requireLive(id), { reflection });
    },

    async dismissReflectionPrompt(id) {
      const current = await requireLive(id);
      if (current.reflectionPromptDismissedAt !== null) return current;
      return applyChanges(current, { reflectionPromptDismissedAt: nowIso() });
    },

    async listCompleted(range, { domainEvents, souvenirs } = {}) {
      const summaries = await summarize(await liveGoals(), today(), {
        ...(domainEvents ? { domainEvents: { list: async () => [...domainEvents] } } : {}),
        ...(souvenirs ? { souvenirs: { list: async () => [...souvenirs] } } : {}),
      });
      return summaries
        .filter(
          ({ progress }) =>
            progress.completedOn !== null &&
            progress.completedOn >= range.startDate &&
            progress.completedOn <= range.endDate,
        )
        .map(({ goal, progress }) => ({
          goalId: goal.id,
          title: goal.title,
          completedOn: progress.completedOn!,
        }))
        .sort((a, b) =>
          a.completedOn < b.completedOn ? -1 : a.completedOn > b.completedOn ? 1 : 0,
        );
    },

    async listActiveProgress() {
      const goals = (await liveGoals()).filter((goal) => goal.status === "active");
      return goals.length === 0 ? [] : summarize(goals, today());
    },

    subscribe(listener) {
      const unsubscribes = [
        deps.goals.subscribe(listener),
        deps.checkins.subscribe(listener),
        deps.souvenirs.subscribe(listener),
        ...(deps.subscriptions ?? []).map((subscribe) => subscribe(listener)),
      ];
      return () => {
        for (const unsubscribe of unsubscribes) unsubscribe();
      };
    },
  };
}
