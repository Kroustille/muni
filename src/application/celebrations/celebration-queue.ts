import type {
  CelebrationClock,
  CelebrationSeenStore,
  Unsubscribe,
} from "@/application/ports/celebrations";
import type { Celebration } from "./celebration";

/** Design spec § 8 Toast: celebrations last 4 s, one at a time. */
export const CELEBRATION_VISIBLE_MS = 4_000;
/** Breath between two queued celebrations, so they never read as one blinking toast. */
export const CELEBRATION_GAP_MS = 300;
/**
 * A new celebration waits this beat before it shows: the change that earned it usually answers
 * with its own « Annuler » toast or closes a sheet a moment later, and the celebration then
 * waits for it instead of flashing first (the « barely seen » rule below stays for later blocks).
 */
export const CELEBRATION_SETTLE_MS = 300;
/** Interrupted sooner than this by an undo toast or a sheet, a celebration comes back later. */
export const CELEBRATION_REQUEUE_WITHIN_MS = 1_000;
/**
 * 024 FR-022: how long a celebration that yields to a réalisation waits before it may show. The
 * réalisations are evaluated 2 s after the last local write (`achievement-triggers.ts`); the rest
 * leaves time for that evaluation to read the stores.
 */
export const CELEBRATION_YIELD_HOLD_MS = 3_500;

/**
 * 028: the réalisations are not evaluated while « Annuler » is offered, only once its toast is
 * gone. A yielding celebration that waited behind it leaves them this long, the same margin.
 */
export const CELEBRATION_YIELD_AFTER_BLOCK_MS = 1_500;

export type CelebrationQueue = {
  /** Queues a celebration; false (and nothing shown) when its key was seen this session. */
  push(celebration: Celebration): boolean;
  /**
   * The change was undone (« Annuler », status changed back, item deleted): a queued celebration
   * is dropped and may come back later; a visible one ends now.
   */
  retract(key: string): void;
  /** Ends the visible celebration now (close button, tap). */
  dismiss(): void;
  /**
   * Another toast or a sheet owns the bottom of the screen: nothing new starts until it is
   * released, and the visible celebration steps aside.
   */
  setBlocked(blocked: boolean): void;
  /** Pointer over or focus inside the toast: its 4 s stop running. */
  pause(): void;
  resume(): void;
  /** The celebration on screen, or null. Stable between changes (useSyncExternalStore). */
  current(): Celebration | null;
  subscribe(listener: () => void): Unsubscribe;
};

export type CelebrationQueueDeps = {
  seen: CelebrationSeenStore;
  clock: CelebrationClock;
  visibleMs?: number;
  gapMs?: number;
  settleMs?: number;
  yieldHoldMs?: number;
};

/** Session queue of discreet celebrations (016 FR-045, research R14). */
export function createCelebrationQueue({
  seen,
  clock,
  visibleMs = CELEBRATION_VISIBLE_MS,
  gapMs = CELEBRATION_GAP_MS,
  settleMs = CELEBRATION_SETTLE_MS,
  yieldHoldMs = CELEBRATION_YIELD_HOLD_MS,
}: CelebrationQueueDeps): CelebrationQueue {
  const listeners = new Set<() => void>();
  let pending: Celebration[] = [];
  let visible: Celebration | null = null;
  let shownAt = 0;
  let remaining = 0;
  let timerStartedAt = 0;
  let timer: unknown = null;
  /** The breath after a celebration, or the beat before a new one: nothing starts meanwhile. */
  let waitTimer: unknown = null;
  /** Until when each yielding celebration is held (024 FR-022), by key. */
  const heldUntil = new Map<string, number>();
  /** Wakes the queue when the first hold ends. */
  let holdTimer: unknown = null;
  let blocked = false;
  let paused = false;

  const notify = () => {
    for (const listener of [...listeners]) listener();
  };

  const clearTimer = () => {
    if (timer === null) return;
    clock.clearTimeout(timer);
    timer = null;
  };

  const startTimer = () => {
    clearTimer();
    if (paused || visible === null) return;
    timerStartedAt = clock.now();
    timer = clock.setTimeout(end, remaining);
  };

  function showNext(): void {
    if (visible !== null || blocked || waitTimer !== null) return;
    const now = clock.now();
    const index = pending.findIndex((celebration) => (heldUntil.get(celebration.key) ?? 0) <= now);
    if (index < 0) {
      wakeAfterHold(now);
      return;
    }
    const [next] = pending.splice(index, 1) as [Celebration];
    heldUntil.delete(next.key);
    visible = next;
    shownAt = clock.now();
    remaining = visibleMs;
    paused = false;
    startTimer();
    notify();
  }

  function end(): void {
    if (visible === null) return;
    clearTimer();
    visible = null;
    paused = false;
    notify();
    if (pending.length === 0) return;
    wait(gapMs);
  }

  function wakeAfterHold(now: number): void {
    if (holdTimer !== null || pending.length === 0) return;
    const until = Math.min(...pending.map((celebration) => heldUntil.get(celebration.key) ?? now));
    holdTimer = clock.setTimeout(
      () => {
        holdTimer = null;
        showNext();
      },
      Math.max(0, until - now),
    );
  }

  /** A réalisation was queued: what yields to it gives way (one celebration per gesture). */
  function giveWay(): void {
    pending = pending.filter((celebration) => {
      if (celebration.yieldToAchievement !== true) return true;
      heldUntil.delete(celebration.key);
      return false;
    });
  }

  function wait(ms: number): void {
    waitTimer = clock.setTimeout(() => {
      waitTimer = null;
      showNext();
    }, ms);
  }

  return {
    push(celebration) {
      if (seen.has(celebration.key)) return false;
      seen.add(celebration.key);
      if (celebration.kind === "achievement_earned") giveWay();
      if (celebration.yieldToAchievement === true) {
        heldUntil.set(celebration.key, clock.now() + yieldHoldMs);
      }
      pending.push(celebration);
      if (settleMs <= 0) showNext();
      else if (visible === null && waitTimer === null) wait(settleMs);
      return true;
    },

    retract(key) {
      if (visible?.key === key) {
        end();
        return;
      }
      const before = pending.length;
      pending = pending.filter((celebration) => celebration.key !== key);
      heldUntil.delete(key);
      if (pending.length !== before) seen.delete(key);
    },

    dismiss: end,

    setBlocked(next) {
      if (next === blocked) return;
      blocked = next;
      if (!blocked) {
        const until = clock.now() + CELEBRATION_YIELD_AFTER_BLOCK_MS;
        for (const [key, held] of heldUntil) heldUntil.set(key, Math.max(held, until));
        showNext();
        return;
      }
      if (visible === null) return;
      if (clock.now() - shownAt < CELEBRATION_REQUEUE_WITHIN_MS) {
        // Barely seen: step aside and come back whole once the screen is free.
        clearTimer();
        pending.unshift(visible);
        visible = null;
        paused = false;
        notify();
        return;
      }
      end();
    },

    pause() {
      if (visible === null || paused) return;
      paused = true;
      if (timer !== null) remaining = Math.max(0, remaining - (clock.now() - timerStartedAt));
      clearTimer();
    },

    resume() {
      if (!paused) return;
      paused = false;
      startTimer();
    },

    current: () => visible,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
