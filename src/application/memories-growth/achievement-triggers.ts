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
 */

/** Same quiet period as the sync scheduler (contract § Evaluator: debounced 2 s). */
export const ACHIEVEMENT_EVALUATION_DEBOUNCE_MS = 2_000;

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
  /** Inserts newly earned réalisations and returns them (`evaluateAchievements`). */
  evaluate: () => Promise<Achievement[]>;
  queue: Pick<CelebrationQueue, "push">;
  /** Today's calendar day, for the 7-day celebration window. */
  today: () => string;
  timers: AchievementTimers;
  debounceMs?: number;
};

export type AchievementTriggers = {
  /** App start: evaluates now; what it earns celebrates when recent (backfill stays silent). */
  appStarted(): Promise<void>;
  /** A local write that may cross a threshold: evaluates after a quiet period, celebrating. */
  localWrite(): void;
  /** A sync pull applied rows: evaluates silently, unless a local evaluation is pending. */
  syncPulled(): Promise<void>;
  /** Resolves once every evaluation started so far has run. */
  settled(): Promise<void>;
  /** Cancels the pending local evaluation. */
  dispose(): void;
};

export function createAchievementTriggers(deps: AchievementTriggersDeps): AchievementTriggers {
  const debounceMs = deps.debounceMs ?? ACHIEVEMENT_EVALUATION_DEBOUNCE_MS;
  let chain: Promise<void> = Promise.resolve();
  let timer: unknown = null;

  /** One evaluation at a time: two runs would race on the same deterministic rows. */
  function run(celebrate: boolean): Promise<void> {
    const next = chain.then(async () => {
      const created = await deps.evaluate();
      if (!celebrate) return;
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

  return {
    appStarted: () => run(true),

    localWrite() {
      clearTimer();
      timer = deps.timers.setTimeout(() => {
        timer = null;
        void run(true);
      }, debounceMs);
    },

    syncPulled() {
      // The local evaluation about to run covers the pulled rows too, and must still celebrate.
      if (timer !== null) return chain;
      return run(false);
    },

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
