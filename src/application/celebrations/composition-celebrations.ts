import type { MusicCompositionUseCases } from "@/application/music-practice/composition";
import type { MetaStore } from "@/application/ports/item-repository";
import type { MusicComposition } from "@/domain/music-composition";
import { compositionDayKey, daysBetween } from "@/domain/music-practice/composition-day";
import type { Celebration } from "./celebration";
import type { CelebrationQueue } from "./celebration-queue";

/** A scheduled release is still celebrated up to this many days after its day (FR-007a). */
export const RELEASE_CELEBRATION_WINDOW_DAYS = 7;

export type CompositionCelebrations = {
  /**
   * The composition use cases handed to the UI, with celebrations on single actions: « Terminée »
   * queues `composition_finished`; « Sorti » on or before today queues only
   * `composition_released`; leaving either state (« Annuler », reopening, another stage,
   * deleting) retracts it. Sync never goes through them.
   */
  wrap(compositions: MusicCompositionUseCases): MusicCompositionUseCases;
  /**
   * At start-up: a release set ahead on this device whose day has come queues its celebration
   * once, unless the day is more than 7 days past (FR-007a).
   */
  appStarted(source: Pick<MusicCompositionUseCases, "getComposition">): Promise<void>;
};

export type CompositionCelebrationsDeps = {
  queue: Pick<CelebrationQueue, "push" | "retract">;
  /** Device-local list of the releases set ahead (`scheduledReleases`). */
  meta: MetaStore;
  now: () => number;
};

const finishedKey = (id: string) => `composition_finished:${id}`;
const releasedKey = (id: string) => `composition_released:${id}`;

const isFinished = (row: MusicComposition | undefined): row is MusicComposition =>
  row !== undefined && row.deletedAt === null && row.status === "finished";

const isReleased = (row: MusicComposition | undefined, today: string): row is MusicComposition =>
  row !== undefined &&
  row.deletedAt === null &&
  row.stage === "released" &&
  row.releasedOn !== null &&
  row.releasedOn <= today;

const isScheduled = (row: MusicComposition | undefined, today: string): boolean =>
  row !== undefined &&
  row.deletedAt === null &&
  row.stage === "released" &&
  row.releasedOn !== null &&
  row.releasedOn > today;

function celebration(kind: Celebration["kind"], row: MusicComposition): Celebration {
  return {
    key: kind === "composition_finished" ? finishedKey(row.id) : releasedKey(row.id),
    kind,
    title: row.title,
    target: { kind: "composition", id: row.id },
    line: null,
  };
}

export function createCompositionCelebrations(
  deps: CompositionCelebrationsDeps,
): CompositionCelebrations {
  const today = () => compositionDayKey(deps.now());
  // Each write reads the row before and after; one at a time keeps those reads honest.
  let writes: Promise<unknown> = Promise.resolve();
  const oneAtATime = <T>(task: () => Promise<T>): Promise<T> => {
    const run = writes.then(task, task);
    writes = run.catch(() => undefined);
    return run;
  };

  async function setScheduled(id: string, scheduled: boolean): Promise<void> {
    const ids = (await deps.meta.get("scheduledReleases")) ?? [];
    if (ids.includes(id) === scheduled) return;
    await deps.meta.set(
      "scheduledReleases",
      scheduled ? [...ids, id] : ids.filter((other) => other !== id),
    );
  }

  return {
    wrap(compositions) {
      type Celebrates = "finished" | "released" | null;
      const tracked = <T>(
        id: string,
        action: Celebrates | ((before: MusicComposition, after: MusicComposition) => Celebrates),
        run: () => Promise<T>,
      ) =>
        oneAtATime(async () => {
          const day = today();
          const before = await compositions.getComposition(id);
          const result = await run();
          const after = await compositions.getComposition(id);
          const celebrates =
            typeof action !== "function"
              ? action
              : before === undefined || after === undefined
                ? null
                : action(before, after);
          if (isFinished(before) && !isFinished(after)) deps.queue.retract(finishedKey(id));
          if (isReleased(before, day) && !isReleased(after, day)) {
            deps.queue.retract(releasedKey(id));
          }
          if (celebrates === "finished" && !isFinished(before) && isFinished(after)) {
            deps.queue.push(celebration("composition_finished", after));
          }
          if (celebrates === "released" && !isReleased(before, day) && isReleased(after, day)) {
            deps.queue.push(celebration("composition_released", after));
          }
          if (isScheduled(before, day) !== isScheduled(after, day)) {
            await setScheduled(id, isScheduled(after, day));
          }
          return result;
        });

      return {
        ...compositions,
        setStatus: (id, status, options) =>
          tracked(id, status === "finished" ? "finished" : null, () =>
            compositions.setStatus(id, status, options),
          ),
        updateComposition: (id, patch) =>
          tracked(id, patch.status === "finished" ? "finished" : null, () =>
            compositions.updateComposition(id, patch),
          ),
        // « Sorti » finishes the piece too: one gesture, one celebration.
        editComposition: (id, change, options) =>
          tracked(
            id,
            options?.restoring === true
              ? null
              : (before, after) =>
                  before.stage !== after.stage || before.releasedOn !== after.releasedOn
                    ? "released"
                    : "finished",
            () => compositions.editComposition(id, change, options),
          ),
        release: (id, input) => tracked(id, "released", () => compositions.release(id, input)),
        setStage: (id, stage) => tracked(id, null, () => compositions.setStage(id, stage)),
        restoreFields: (id, fields) =>
          tracked(id, null, () => compositions.restoreFields(id, fields)),
        deleteComposition: (id) => tracked(id, null, () => compositions.deleteComposition(id)),
        upsertComposition: (row) =>
          tracked(row.id, null, () => compositions.upsertComposition(row)),
      };
    },

    async appStarted(source) {
      const ids = (await deps.meta.get("scheduledReleases")) ?? [];
      if (ids.length === 0) return;
      const day = today();
      const keep: string[] = [];
      for (const id of ids) {
        const row = await source.getComposition(id);
        if (isScheduled(row, day)) {
          keep.push(id);
          continue;
        }
        if (
          isReleased(row, day) &&
          daysBetween(row.releasedOn!, day) <= RELEASE_CELEBRATION_WINDOW_DAYS
        ) {
          deps.queue.push(celebration("composition_released", row));
        }
      }
      if (keep.length !== ids.length) await deps.meta.set("scheduledReleases", keep);
    },
  };
}
