import type { Celebration } from "@/application/celebrations/celebration";
import type { CelebrationQueue } from "@/application/celebrations/celebration-queue";
import type { Unsubscribe } from "@/application/ports/celebrations";
import type { Achievement } from "@/domain/achievement";
import { achievementsToCelebrate } from "./evaluate-achievements";

/**
 * When réalisations are evaluated (015 T1562) and which ones celebrate (T1564): at app start,
 * 2 s after the last local write, and after a sync pull. Only what this device just earned
 * celebrates; a sync pull never does, so a réalisation received from another device (or earned
 * from data it sent) stays silent here (016 FR-045).
 *
 * While « Annuler » is offered, nothing is evaluated (028 D7): a réalisation is never deleted to
 * be earned again, so an undone change must not have earned one. What waited is only in memory;
 * closed meanwhile, the app evaluates at its next start.
 */

/** Same quiet period as the sync scheduler (contract § Evaluator: debounced 2 s). */
export const ACHIEVEMENT_EVALUATION_DEBOUNCE_MS = 2_000;

/** How long a starting page keeps its evaluation for the toast the previous page handed over. */
export const UNDO_HANDOVER_GRACE_MS = 5_000;

export function achievementCelebrationKey(id: string): string {
  return `achievement:${id}`;
}

/** « Nouvelle réalisation : 10 livres lus. »; a tap opens the réalisation. */
export function achievementCelebration(achievement: Achievement): Celebration {
  return {
    key: achievementCelebrationKey(achievement.id),
    kind: "achievement_earned",
    title: achievement.title,
    target: { kind: "achievement", id: achievement.id },
    line: null,
  };
}

export type AchievementTimers = {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
};

export type AchievementTriggersDeps = {
  /**
   * Inserts newly earned réalisations and returns them (`evaluateAchievements`). It stops once
   * `superseded`: a local write came meanwhile, whose own evaluation is due.
   */
  evaluate: (superseded: () => boolean) => Promise<Achievement[]>;
  queue: Pick<CelebrationQueue, "push">;
  /** Today's calendar day, for the 7-day celebration window. */
  today: () => string;
  timers: AchievementTimers;
  debounceMs?: number;
};

export type AchievementTriggers = {
  /**
   * App start: evaluates now, held or not; what it earns celebrates when recent (backfill stays
   * silent). `undoOffered`: the previous page handed its « Annuler » over, so the evaluation
   * leaves that toast the time to show and hold it.
   */
  appStarted(options?: { undoOffered?: boolean }): Promise<void>;
  /** A local write that may cross a threshold: evaluates after a quiet period, celebrating. */
  localWrite(): void;
  /** A sync pull applied rows: evaluates silently, unless a local evaluation is pending. */
  syncPulled(): Promise<void>;
  /**
   * « Annuler » is offered: local writes and sync pulls wait for every returned release, then
   * one evaluation covers them all.
   */
  hold(): () => void;
  /** Resolves once every evaluation started so far has run. */
  settled(): Promise<void>;
  /** Cancels the pending local evaluation. */
  dispose(): void;
};

export function createAchievementTriggers(deps: AchievementTriggersDeps): AchievementTriggers {
  const debounceMs = deps.debounceMs ?? ACHIEVEMENT_EVALUATION_DEBOUNCE_MS;
  let chain: Promise<void> = Promise.resolve();
  let timer: unknown = null;
  let holds = 0;
  /** Counts the local writes: an evaluation that one overtakes stops, and celebrates what it read. */
  let localWrites = 0;
  /** What waits for the last release, and whether what it earns celebrates. */
  let due: { celebrate: boolean } | null = null;

  function markDue(celebrate: boolean): void {
    due = { celebrate: celebrate || due?.celebrate === true };
  }

  /** One evaluation at a time: two runs would race on the same deterministic rows. */
  function run(celebrate: boolean, options: { holdable: boolean }): Promise<void> {
    const next = chain.then(async () => {
      if (options.holdable && holds > 0) {
        markDue(celebrate);
        return;
      }
      // The local evaluation about to run covers the pulled rows too, and must still celebrate.
      if (!celebrate && timer !== null) return;
      const before = localWrites;
      const created = await deps.evaluate(() => localWrites !== before);
      if (!celebrate && localWrites === before) return;
      for (const achievement of achievementsToCelebrate(created, deps.today())) {
        deps.queue.push(achievementCelebration(achievement));
      }
    });
    // Evaluation is best effort: a failure must never break the write that triggered it.
    chain = next.catch(() => undefined);
    return chain;
  }

  function clearTimer(): void {
    if (timer === null) return;
    deps.timers.clearTimeout(timer);
    timer = null;
  }

  function hold(): () => void {
    holds += 1;
    if (timer !== null) {
      clearTimer();
      markDue(true);
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      holds -= 1;
      if (holds > 0 || due === null) return;
      const { celebrate } = due;
      due = null;
      void run(celebrate, { holdable: true });
    };
  }

  return {
    appStarted(options) {
      if (options?.undoOffered !== true) return run(true, { holdable: false });
      const release = hold();
      markDue(true);
      deps.timers.setTimeout(release, UNDO_HANDOVER_GRACE_MS);
      return chain;
    },

    localWrite() {
      localWrites += 1;
      if (holds > 0) {
        markDue(true);
        return;
      }
      clearTimer();
      timer = deps.timers.setTimeout(() => {
        timer = null;
        void run(true, { holdable: true });
      }, debounceMs);
    },

    syncPulled: () => run(false, { holdable: true }),

    hold,

    settled: () => chain,

    dispose: clearTimer,
  };
}

/**
 * Sets `celebratedAt` as soon as a réalisation's toast shows (FR-023): a reload or another
 * device never celebrates it again.
 */
export function markShownAchievementCelebrations(
  queue: Pick<CelebrationQueue, "current" | "subscribe">,
  markCelebrated: (id: string) => Promise<unknown>,
): Unsubscribe {
  const marked = new Set<string>();
  return queue.subscribe(() => {
    const shown = queue.current();
    if (shown === null || shown.target.kind !== "achievement") return;
    const { id } = shown.target;
    if (marked.has(id)) return;
    marked.add(id);
    markCelebrated(id).catch(() => undefined);
  });
}
