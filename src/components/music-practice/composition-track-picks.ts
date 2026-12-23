import { compositionEdit } from "@/application/direct-edit/composition-edits";
import type { FieldEdit, UndoPlan } from "@/application/direct-edit/types";
import { mergeUndo } from "@/application/direct-edit/undo-plan";
import { t, tPlural } from "@/i18n";

export type TrackPicks = {
  /** Saves at once. */
  pick(trackId: string, linked: boolean): Promise<void>;
  /** The sheet closed: one toast for all of it, none when the tracks are as they were. */
  closed(): Promise<void>;
};

/** « Piste ajoutée », « 2 pistes retirées »: what the whole sheet did. */
function trackMessage(before: readonly string[], after: readonly string[]): string {
  const added = after.filter((id) => !before.includes(id)).length;
  const removed = before.filter((id) => !after.includes(id)).length;
  if (removed === 0) return tPlural("musicPractice.composition.edit.added.tracks", added);
  if (added === 0) return tPlural("musicPractice.composition.edit.removed.tracks", removed);
  return t("musicPractice.composition.edit.saved.tracks");
}

/**
 * What one opening of « Pistes liées » changes (028 FR-015): each pick is saved at once, and undone
 * with the others.
 */
export function createTrackPicks(deps: {
  compositionId: string;
  apply(edit: FieldEdit): Promise<UndoPlan | null>;
  show(undo: UndoPlan, message: string): void;
}): TrackPicks {
  let undo: UndoPlan = [];
  let before: readonly string[] | null = null;
  let after: readonly string[] = [];
  /** One write at a time, and the toast after the last one. */
  let writes: Promise<unknown> = Promise.resolve();

  const write = async (trackId: string, linked: boolean) => {
    let seen: readonly string[] = [];
    let next: readonly string[] = [];
    const plan = await deps.apply(
      compositionEdit(deps.compositionId, ({ linkedTrackIds }) => {
        seen = linkedTrackIds ?? [];
        next = seen;
        if (seen.includes(trackId) === linked) return {};
        const written = linked ? [...seen, trackId] : seen.filter((id) => id !== trackId);
        next = written;
        return { linkedTrackIds: written };
      }),
    );
    before ??= seen;
    after = next;
    undo = mergeUndo(undo, plan ?? []);
  };

  return {
    pick(trackId, linked) {
      const done = writes.then(() => write(trackId, linked));
      writes = done.catch(() => undefined);
      return done;
    },
    async closed() {
      await writes;
      const [first, last, plan] = [before ?? [], after, undo];
      before = null;
      undo = [];
      const same = first.length === last.length && first.every((id) => last.includes(id));
      if (plan.length > 0 && !same) deps.show(plan, trackMessage(first, last));
    },
  };
}
