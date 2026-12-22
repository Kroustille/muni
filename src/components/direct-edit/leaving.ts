import type { LeaveOutcome } from "@/application/direct-edit/text-session";

/** `key`: Return, Échap or « OK », so the focus goes back to the field's button. */
export type LeftBy = "key" | "elsewhere";

export type Leaving = {
  /** The field opens (again). */
  opened(): void;
  /** Left for good, until it opens again. */
  readonly over: boolean;
  /** Saves at once; `left` waits for the tap in progress to land. */
  leave(by: LeftBy, landed?: Promise<void> | null): Promise<LeaveOutcome>;
};

/**
 * One tap can leave a field three times: the finger up, the focus going out, the field unmounted.
 * It is saved once. When the words were kept in the field, the next way out tries again.
 */
export function createLeaving(deps: {
  save(): Promise<LeaveOutcome>;
  left(outcome: LeaveOutcome, by: LeftBy): void;
}): Leaving {
  let promise: Promise<LeaveOutcome> | null = null;
  let over = false;
  return {
    opened() {
      if (over) promise = null;
      over = false;
    },
    get over() {
      return over;
    },
    leave(by, landed = null) {
      if (promise !== null) return promise;
      const saved = deps.save();
      promise = saved;
      void Promise.all([saved, landed]).then(([outcome]) => {
        over = outcome.kind !== "kept";
        if (!over) promise = null;
        deps.left(outcome, by);
      });
      return saved;
    },
  };
}
