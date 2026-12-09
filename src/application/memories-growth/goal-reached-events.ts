import type {
  GoalProgressEvents,
  GoalReached,
  Unsubscribe,
} from "@/application/ports/celebrations";
import type { GoalSummary } from "./goal-use-cases";

/**
 * Goal-reached events for the celebrations (016 US8 port `GoalProgressEvents`, 015 US3).
 *
 * Progress is derived, so « reached » is a transition between two evaluations: a goal that was
 * below its target and now meets it. Every change notification (local write or sync pull)
 * schedules an evaluation; the composition root calls `localWriteHappened()` after each local
 * write, which marks that evaluation `local`. Everything else is `sync` (never celebrated).
 *
 * Never celebrated: goals already reached when watching starts, goals first seen reached
 * (created, restored, reactivated or pulled that way), a target or period edited down to what
 * is already counted, and a goal period that was already announced once in this session.
 */

export type GoalReachedEventsDeps = {
  /** Active stored goals with their progress (annual goals celebrate through 002/003). */
  listActiveProgress(): Promise<GoalSummary[]>;
  /** Every source that can move progress: goals, check-ins, souvenirs, items, plants… */
  subscribe(listener: () => void): Unsubscribe;
  /** Coalesces bursts of writes (a sync pull applies rows one by one). */
  debounceMs?: number;
  timers?: {
    setTimeout(callback: () => void, ms: number): unknown;
    clearTimeout(handle: unknown): void;
  };
};

export type GoalReachedEvents = GoalProgressEvents & {
  /** A local write just landed: the next evaluation speaks for the user's own action. */
  localWriteHappened(): void;
  /** Resolves once the evaluations already started are done. */
  settle(): Promise<void>;
};

const DEFAULT_DEBOUNCE_MS = 150;

/** What a goal must keep for a transition to count: same goal, period and target. */
function definitionKey({ goal, periodKey }: GoalSummary): string {
  return [goal.id, periodKey, goal.targetKind, goal.metric ?? "", goal.targetCount ?? ""].join("|");
}

export function createGoalReachedEvents(deps: GoalReachedEventsDeps): GoalReachedEvents {
  const timers = deps.timers ?? {
    setTimeout: (callback: () => void, ms: number) => globalThis.setTimeout(callback, ms),
    clearTimeout: (handle: unknown) =>
      globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
  };
  const debounceMs = deps.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  const listeners = new Set<(event: GoalReached) => void>();
  /** Completion seen at the last evaluation, per goal definition. */
  const known = new Map<string, boolean>();
  /** `goalId|periodKey` already announced. */
  const announced = new Set<string>();
  let pendingLocal = false;
  let timer: unknown;
  let chain: Promise<void> = Promise.resolve();
  let unsubscribe: Unsubscribe | undefined;

  async function evaluate(): Promise<void> {
    const origin: GoalReached["origin"] = pendingLocal ? "local" : "sync";
    pendingLocal = false;
    const summaries = await deps.listActiveProgress();
    const seen = new Set<string>();
    for (const summary of summaries) {
      const key = definitionKey(summary);
      seen.add(key);
      const before = known.get(key);
      known.set(key, summary.progress.isComplete);
      if (before !== false || !summary.progress.isComplete) continue;
      const period = `${summary.goal.id}|${summary.periodKey}`;
      if (announced.has(period)) continue;
      announced.add(period);
      const event: GoalReached = {
        goalId: summary.goal.id,
        periodKey: summary.periodKey,
        title: summary.goal.title,
        origin,
      };
      for (const listener of [...listeners]) listener(event);
    }
    for (const key of [...known.keys()]) if (!seen.has(key)) known.delete(key);
  }

  const enqueue = (): void => {
    chain = chain.then(evaluate).catch(() => undefined);
  };

  function schedule(): void {
    if (timer !== undefined) timers.clearTimeout(timer);
    timer = timers.setTimeout(() => {
      timer = undefined;
      enqueue();
    }, debounceMs);
  }

  function start(): void {
    if (unsubscribe !== undefined) return;
    unsubscribe = deps.subscribe(schedule);
    enqueue();
  }

  function stop(): void {
    unsubscribe?.();
    unsubscribe = undefined;
    if (timer !== undefined) timers.clearTimeout(timer);
    timer = undefined;
    known.clear();
  }

  return {
    onGoalReached(listener) {
      listeners.add(listener);
      start();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) stop();
      };
    },

    localWriteHappened() {
      if (unsubscribe === undefined) return;
      pendingLocal = true;
      schedule();
    },

    settle: () => chain,
  };
}
