import type { LinkCandidate } from "@/application/links/link-search";
import type { EntityRef } from "@/application/links/link-view";

const sameRef = (a: EntityRef, b: EntityRef) => a.kind === b.kind && a.id === b.id;
const holds = (selection: readonly LinkCandidate[], { ref }: LinkCandidate) =>
  selection.some((entry) => sameRef(entry.ref, ref));

/** A selection with, or without, `candidate`: the same one when that changes nothing. */
export function withCandidate(
  selection: readonly LinkCandidate[],
  candidate: LinkCandidate,
  picked: boolean,
): readonly LinkCandidate[] {
  if (holds(selection, candidate) === picked) return selection;
  return picked
    ? [...selection, candidate]
    : selection.filter((entry) => !sameRef(entry.ref, candidate.ref));
}

export type LivePicks = {
  add(candidate: LinkCandidate): Promise<void>;
  remove(candidate: LinkCandidate): Promise<void>;
  /** « Nouvelle personne « … » »: `isNew` is false for someone found by that name. */
  create(make: () => Promise<{ candidate: LinkCandidate; isNew: boolean }>): Promise<void>;
  /** Tells `onClosed` once, after the last pick is saved. */
  close(): Promise<void>;
};

/**
 * One opening of a live picker (028 FR-006): each pick is saved at once, one after the other. One
 * that fails is left out of the next ones.
 */
export function createLivePicks(deps: {
  initial: readonly LinkCandidate[];
  onPick(selection: readonly LinkCandidate[], created: LinkCandidate | null): Promise<void>;
  onClosed(): void;
  /** The picks in progress have ended: what is stored now. */
  onSettled(saved: readonly LinkCandidate[], failed: boolean): void;
}): LivePicks {
  let saved = deps.initial;
  let last: Promise<void> = Promise.resolve();
  let waiting = 0;
  let failed = false;
  let closed: Promise<void> | null = null;

  type Step = { next: readonly LinkCandidate[]; created: LinkCandidate | null };
  function enqueue(step: () => Step | Promise<Step>): Promise<void> {
    if (waiting === 0) failed = false;
    waiting += 1;
    last = last.then(async () => {
      try {
        const { next, created } = await step();
        if (next !== saved) await deps.onPick(next, created);
        saved = next;
      } catch {
        failed = true;
      }
      waiting -= 1;
      if (waiting === 0) deps.onSettled(saved, failed);
    });
    return last;
  }

  const put = (candidate: LinkCandidate, picked: boolean) =>
    enqueue(() => ({ next: withCandidate(saved, candidate, picked), created: null }));

  return {
    add: (candidate) => put(candidate, true),
    remove: (candidate) => put(candidate, false),
    create: (make) =>
      enqueue(async () => {
        const { candidate, isNew } = await make();
        return {
          next: withCandidate(saved, candidate, true),
          created: isNew ? candidate : null,
        };
      }),
    close: () => (closed ??= last.then(() => deps.onClosed())),
  };
}
