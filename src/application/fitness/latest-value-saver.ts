/**
 * Saves an edited value (the whole list of a workout's sets, say) one write at a time. A value
 * queued while a write is on its way replaces any older one still waiting, so the last value
 * typed is always the last one written. A failed write is reported, never swallowed, and its
 * value stays ready for `retry`.
 */
export type LatestValueSaver<T> = {
  save(value: T): Promise<void>;
  /** Writes the last value again (after a failure). */
  retry(): Promise<void>;
};

export function createLatestValueSaver<T>(deps: {
  save: (value: T) => Promise<unknown>;
  onError: (error: unknown) => void;
  onSaved?: () => void;
}): LatestValueSaver<T> {
  let queue: Promise<void> = Promise.resolve();
  let latest: { value: T } | null = null;

  const saver: LatestValueSaver<T> = {
    save(value) {
      const mine = { value };
      latest = mine;
      queue = queue.then(async () => {
        if (latest !== mine) return; // a newer value is queued: it carries this edit too
        try {
          await deps.save(value);
          deps.onSaved?.();
        } catch (error) {
          deps.onError(error);
        }
      });
      return queue;
    },

    retry() {
      return latest === null ? Promise.resolve() : saver.save(latest.value);
    },
  };
  return saver;
}
