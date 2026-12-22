/** How long « Annuler » stays offered, not counting the time it is paused (028 FR-021). */
export const UNDO_VISIBLE_MS = 5_000;

/** What stops the 5 s: a finger or pointer on the toast, the focus in it, a sheet over it. */
export type UndoPause = "pointer" | "focus" | "sheet";

export type UndoSlotTimers = {
  now(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
};

/** `key` changes with every toast, so the same words twice are still announced twice. */
export type ShownUndo<T> = { readonly key: number; readonly value: T };

/** The app's one « Annuler » toast: a newer change takes the older one's place. */
export type UndoSlot<T> = {
  show(value: T): void;
  end(): void;
  setPaused(reason: UndoPause, paused: boolean): void;
  /**
   * Undoes the change once, then ends its toast; one shown meanwhile stays. When `task` fails,
   * the change is offered again for a whole 5 s and the error goes to the caller.
   */
  undo(task: (value: T) => Promise<void> | void): Promise<void>;
  /** Stable between changes (useSyncExternalStore). */
  current(): ShownUndo<T> | null;
  /** What can still be undone: null while it is being undone. */
  offered(): T | null;
  subscribe(listener: () => void): () => void;
};

export function createUndoSlot<T>(
  timers: UndoSlotTimers,
  visibleMs: number = UNDO_VISIBLE_MS,
): UndoSlot<T> {
  const listeners = new Set<() => void>();
  const pauses = new Set<UndoPause>();
  let shown: ShownUndo<T> | null = null;
  let keys = 0;
  let undoing = false;
  let remaining = 0;
  let startedAt = 0;
  let timer: unknown = null;

  function set(next: ShownUndo<T> | null): void {
    shown = next;
    for (const listener of [...listeners]) listener();
  }

  function stopTimer(): void {
    if (timer === null) return;
    timers.clearTimeout(timer);
    timer = null;
    remaining = Math.max(0, remaining - (timers.now() - startedAt));
  }

  function startTimer(): void {
    if (timer !== null || shown === null || undoing || pauses.size > 0) return;
    startedAt = timers.now();
    timer = timers.setTimeout(end, remaining);
  }

  function restart(): void {
    stopTimer();
    remaining = visibleMs;
    startTimer();
  }

  function end(): void {
    stopTimer();
    // The toast goes from under the pointer, and takes the focus away: no event says so.
    pauses.delete("pointer");
    pauses.delete("focus");
    undoing = false;
    if (shown !== null) set(null);
  }

  return {
    show(value) {
      undoing = false;
      set({ key: (keys += 1), value });
      restart();
    },

    end,

    setPaused(reason, paused) {
      if (paused) {
        pauses.add(reason);
        stopTimer();
      } else if (pauses.delete(reason)) {
        startTimer();
      }
    },

    async undo(task) {
      if (shown === null || undoing) return;
      const pressed = shown;
      undoing = true;
      stopTimer();
      try {
        await task(pressed.value);
      } catch (error) {
        if (shown === pressed) {
          undoing = false;
          restart();
        }
        throw error;
      }
      if (shown === pressed) end();
    },

    current: () => shown,

    offered: () => (undoing ? null : (shown?.value ?? null)),

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
