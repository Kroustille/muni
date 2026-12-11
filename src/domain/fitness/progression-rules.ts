import type { LoadType, Measure } from "./catalog";
import { roundLoad, sameTarget, TARGET_LIMITS, type ExerciseTarget } from "./exercise-target";
import { rowExerciseIn } from "./last-performance";
import { targetFromWorkSets } from "./target-from-sets";
import { workSets, type FitnessWorkoutLog, type SetRow } from "./workout-log";

/**
 * Gentle nudges to progress (019 FR-030, contracts/progression-rules.md): at most one suggestion
 * per séance row, from the target snapshots and the work sets of its completed history. Pure:
 * no clock, no I/O.
 */

export type SessionResult = {
  workoutId: string;
  calendarDate: string;
  /** The target as it stood when the séance started; null for a legacy séance. */
  target: ExerciseTarget | null;
  workSets: SetRow[];
};

export type ProgressionInput = {
  templateExerciseKey: string;
  exerciseId: string;
  target: ExerciseTarget;
  loadType: LoadType;
  measure: Measure;
  stepKg: number;
  harderVariantId: string | null;
  /** Newest first. */
  history: SessionResult[];
  dismissedKey: string | null;
  /** The row's switch and the global one. */
  enabled: boolean;
};

export type SuggestionKind =
  "set_target" | "load_up" | "reps_up" | "variant" | "assist_down" | "time_up" | "deload";

export type SuggestedTarget = ExerciseTarget & { exerciseId: string };

export type ProgressionSuggestion = {
  kind: SuggestionKind;
  templateExerciseKey: string;
  from: SuggestedTarget;
  to: SuggestedTarget;
  /** The newest séance of the history. */
  basisWorkoutId: string;
  key: string;
  /** For a plateau: the séances since the target last changed. */
  stalledFor?: number;
};

const REPS_CEILING = 25;
const PLATEAU_SESSIONS = 4;
const BODYWEIGHT_STEP_KG = 2.5;

/** Completed séances of one template row, newest first (free workouts never count). */
export function historyForRow(input: {
  logs: FitnessWorkoutLog[];
  templateId: string;
  row: { exerciseId: string; key?: string | null };
}): SessionResult[] {
  return input.logs
    .filter(
      (log) =>
        log.status === "completed" &&
        log.deletedAt === null &&
        log.sessionTemplateId === input.templateId,
    )
    .sort(
      (a, b) =>
        b.calendarDate.localeCompare(a.calendarDate) ||
        (b.completedAt ?? b.startedAt).localeCompare(a.completedAt ?? a.startedAt),
    )
    .flatMap((log) => {
      const exercise = rowExerciseIn(log, input.row, input.templateId);
      if (exercise === undefined) return [];
      return [
        {
          workoutId: log.id,
          calendarDate: log.calendarDate,
          target: exercise.target ?? null,
          workSets: workSets(exercise),
        },
      ];
    });
}

/** Epley: w × (1 + r / 30) for 1 to 12 reps (w at 1 rep); nothing past 12 reps. */
export function estimatedMax(chargeKg: number, reps: number): number | null {
  if (chargeKg <= 0 || reps < 1 || reps > 12) return null;
  return reps === 1 ? chargeKg : chargeKg * (1 + reps / 30);
}

type Kind = { loadType: LoadType; measure: Measure };

/** Every one of the first `sets` work sets meets the goal of the séance's target. */
export function sessionSucceeds(
  result: SessionResult,
  current: ExerciseTarget,
  kind: Kind,
): boolean {
  const target = result.target ?? current;
  const count = target.sets;
  if (count === undefined || count < 1 || result.workSets.length < count) return false;
  const counted = result.workSets.slice(0, count);
  if (kind.measure === "time") {
    const goal = target.durationSeconds;
    return goal !== undefined && counted.every((set) => (set.durationSeconds ?? 0) >= goal);
  }
  const goal = target.repsMax ?? target.reps;
  if (goal === undefined) return false;
  return counted.every((set) => {
    if ((set.reps ?? 0) < goal) return false;
    const load = set.chargeKg ?? 0;
    switch (kind.loadType) {
      case "external":
        return target.loadKg === undefined ? set.chargeKg !== undefined : load >= target.loadKg;
      case "bodyweight":
        return load >= (target.loadKg ?? 0);
      case "assisted":
        return target.loadKg === undefined || load <= target.loadKg;
      default:
        return true;
    }
  });
}

/** The weight a séance was done at when the target has none: its lightest counted set. */
function referenceLoad(target: ExerciseTarget, result: SessionResult): number | undefined {
  if (target.loadKg !== undefined) return target.loadKg;
  const loads = result.workSets
    .slice(0, target.sets)
    .map((set) => set.chargeKg)
    .filter((load): load is number => load !== undefined);
  return loads.length === 0 ? undefined : Math.min(...loads);
}

const withoutLoad = (target: ExerciseTarget): ExerciseTarget => {
  const next = { ...target };
  delete next.loadKg;
  return next;
};

/** The harder variant's target: 8 reps (6–10 for a range), no weight (R3b, R4). */
function variantTarget(target: ExerciseTarget, range: boolean): ExerciseTarget {
  const next = withoutLoad(target);
  if (range) return { ...next, reps: 6, repsMax: 10 };
  delete next.repsMax;
  return { ...next, reps: 8 };
}

type Proposal = {
  kind: SuggestionKind;
  to: ExerciseTarget;
  exerciseId?: string;
  stalledFor?: number;
};

function progressionRule(
  input: ProgressionInput,
  succeeded: (index: number) => boolean,
): Proposal | null {
  const { target, history } = input;
  const range = target.repsMax !== undefined;
  const last = history[0]!;
  const lastTwo = succeeded(0) && succeeded(1);

  if (input.measure === "time") {
    if (!lastTwo || target.durationSeconds === undefined) return null;
    const current = target.durationSeconds;
    const next = Math.min(current + (current < 60 ? 5 : 10), TARGET_LIMITS.durationMaxSeconds);
    return next > current ? { kind: "time_up", to: { ...target, durationSeconds: next } } : null;
  }

  switch (input.loadType) {
    case "external": {
      if (!(range ? succeeded(0) : lastTwo)) return null;
      const reference = referenceLoad(target, last);
      if (reference === undefined) return null;
      const loadKg = Math.min(roundLoad(reference + input.stepKg), TARGET_LIMITS.loadMaxKg);
      return { kind: "load_up", to: { ...target, loadKg } };
    }
    case "bodyweight": {
      if (!(range ? succeeded(0) : lastTwo) || target.reps === undefined) return null;
      const reps = target.reps;
      const within = range
        ? target.repsMax! + 2 <= REPS_CEILING
        : reps + (reps < 10 ? 1 : 2) <= REPS_CEILING;
      if (within) {
        return range
          ? { kind: "reps_up", to: { ...target, reps: reps + 2, repsMax: target.repsMax! + 2 } }
          : { kind: "reps_up", to: { ...target, reps: reps + (reps < 10 ? 1 : 2) } };
      }
      if (input.harderVariantId !== null) {
        return {
          kind: "variant",
          exerciseId: input.harderVariantId,
          to: variantTarget(target, range),
        };
      }
      const loadKg = roundLoad((target.loadKg ?? 0) + BODYWEIGHT_STEP_KG);
      return {
        kind: "load_up",
        to: range ? { ...target, reps: 8, repsMax: 12, loadKg } : { ...target, reps: 12, loadKg },
      };
    }
    case "assisted": {
      if (!(range ? succeeded(0) : lastTwo)) return null;
      const reference = referenceLoad(target, last) ?? 0;
      if (reference > 0) {
        return {
          kind: "assist_down",
          to: { ...target, loadKg: Math.max(0, roundLoad(reference - input.stepKg)) },
        };
      }
      return input.harderVariantId === null
        ? null
        : { kind: "variant", exerciseId: input.harderVariantId, to: variantTarget(target, range) };
    }
    default:
      return null;
  }
}

/** The best set of a séance for the plateau rule; higher is better (assistance is negated). */
function bestMetric(result: SessionResult, kind: Kind): number {
  const values = result.workSets.map((set) => {
    if (kind.measure === "time") return set.durationSeconds ?? -Infinity;
    switch (kind.loadType) {
      case "external":
        return estimatedMax(set.chargeKg ?? 0, set.reps ?? 0) ?? -Infinity;
      case "assisted":
        return set.reps === undefined ? -Infinity : -(set.chargeKg ?? 0);
      default:
        return set.reps ?? -Infinity;
    }
  });
  return values.length === 0 ? -Infinity : Math.max(...values);
}

/** Séances since the target last changed: the newest ones sharing the newest snapshot. */
function sessionsSinceChange(history: SessionResult[]): number {
  let count = 1;
  for (let index = 0; index + 1 < history.length; index += 1) {
    const newer = history[index]!.target;
    const older = history[index + 1]!.target;
    const same = newer === null || older === null ? newer === older : sameTarget(newer, older);
    if (!same) break;
    count += 1;
  }
  return count;
}

/** P1: a lighter séance after 4 with no success and no progress. */
function plateauRule(
  input: ProgressionInput,
  succeeded: (index: number) => boolean,
): Proposal | null {
  const { target, history } = input;
  const since = sessionsSinceChange(history);
  if (since < PLATEAU_SESSIONS) return null;
  for (let index = 0; index < since; index += 1) if (succeeded(index)) return null;
  const best = (results: SessionResult[]) => Math.max(...results.map((r) => bestMetric(r, input)));
  const recent = history.slice(0, PLATEAU_SESSIONS);
  const before = history.slice(PLATEAU_SESSIONS, PLATEAU_SESSIONS * 2);
  if (before.length === PLATEAU_SESSIONS && best(recent) > best(before)) return null;

  const stalledFor = since;
  if (input.measure === "time") {
    if (target.durationSeconds === undefined) return null;
    const durationSeconds = Math.max(1, Math.floor(target.durationSeconds * 0.8));
    return { kind: "deload", to: { ...target, durationSeconds }, stalledFor };
  }
  switch (input.loadType) {
    case "external": {
      if (target.loadKg === undefined) return null;
      const loadKg = roundLoad(Math.floor((target.loadKg * 0.9) / input.stepKg) * input.stepKg);
      return loadKg < input.stepKg
        ? null
        : { kind: "deload", to: { ...target, loadKg }, stalledFor };
    }
    case "bodyweight": {
      if (target.reps === undefined) return null;
      const reps = Math.max(1, Math.floor(target.reps * 0.8));
      const to: ExerciseTarget = { ...target, reps };
      if (target.repsMax !== undefined) {
        const repsMax = Math.floor(target.repsMax * 0.8);
        if (repsMax > reps) to.repsMax = repsMax;
        else delete to.repsMax;
      }
      return { kind: "deload", to, stalledFor };
    }
    case "assisted": {
      const loadKg = Math.min(
        roundLoad((target.loadKg ?? 0) + input.stepKg),
        TARGET_LIMITS.loadMaxKg,
      );
      return { kind: "deload", to: { ...target, loadKg }, stalledFor };
    }
    default:
      return null;
  }
}

/** Sets, reps, weight and duration: what a séance is measured against (rest and note are not). */
const GOAL_KEYS = ["sets", "reps", "repsMax", "loadKg", "durationSeconds"] as const;

function sameGoal(a: ExerciseTarget, b: ExerciseTarget): boolean {
  return GOAL_KEYS.every((key) => a[key] === b[key]);
}

/** At most one suggestion for a séance row (rules R0 to R5, R3r, R3b, R3c, P1). */
export function suggestProgression(input: ProgressionInput): ProgressionSuggestion | null {
  if (!input.enabled || input.loadType === "none") return null;
  const last = input.history[0];
  if (last === undefined) return null;
  // The goal moved since the last séance (a suggestion applied, an edit): the next séance is the
  // first one to say how the new goal went.
  if (last.target !== null && !sameGoal(last.target, input.target)) return null;

  let proposal: Proposal | null;
  if (input.target.sets === undefined || input.target.sets < 1) {
    proposal =
      last.workSets.length === 0
        ? null
        : {
            kind: "set_target",
            to: {
              ...input.target,
              ...targetFromWorkSets(last.workSets, input.loadType, input.measure),
            },
          };
  } else {
    const results = new Map<number, boolean>();
    const succeeded = (index: number) => {
      const result = input.history[index];
      if (result === undefined) return false;
      if (!results.has(index)) results.set(index, sessionSucceeds(result, input.target, input));
      return results.get(index)!;
    };
    proposal = progressionRule(input, succeeded) ?? plateauRule(input, succeeded);
  }
  if (proposal === null) return null;

  const key = `${input.templateExerciseKey}:${proposal.kind}:${last.workoutId}`;
  if (key === input.dismissedKey) return null;
  const suggestion: ProgressionSuggestion = {
    kind: proposal.kind,
    templateExerciseKey: input.templateExerciseKey,
    from: { ...input.target, exerciseId: input.exerciseId },
    to: { ...proposal.to, exerciseId: proposal.exerciseId ?? input.exerciseId },
    basisWorkoutId: last.workoutId,
    key,
  };
  if (proposal.stalledFor !== undefined) suggestion.stalledFor = proposal.stalledFor;
  return suggestion;
}
