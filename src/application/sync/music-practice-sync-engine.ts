import type { ItemRepository, MetaKey } from "../ports/item-repository";
import { RemoteStoreError, RequestTimeoutError } from "../ports/remote-store";
import { advanceClockPast } from "./advance-clock";
import type { MusicPracticeSyncApply } from "../music-practice-sync";
import type { MusicPracticeRemoteStore } from "../ports/music-practice-remote-store";

const PUSH_ATTEMPTS = 2;
const BACKOFF_MS = 1_000;
/** Pulls per run while the server has more (022 release 1, as fitness). */
const MAX_PULL_PAGES = 20;

export type MusicPracticeSyncEngine = {
  run(): Promise<{ quarantined: { id: string; message: string }[] }>;
  readonly paused: boolean;
  resume(): void;
};

export function createMusicPracticeSyncEngine(deps: {
  meta: ItemRepository["meta"];
  remote: MusicPracticeRemoteStore;
  sync: MusicPracticeSyncApply;
  pullLimit: number;
  sleep: (ms: number) => Promise<void>;
}): MusicPracticeSyncEngine {
  let paused = false;
  let running = false;

  const engine: MusicPracticeSyncEngine = {
    get paused() {
      return paused;
    },

    resume() {
      paused = false;
    },

    async run() {
      if (paused || running) return { quarantined: [] };
      running = true;
      const quarantined: { id: string; message: string }[] = [];
      try {
        const payload = await deps.sync.collectPushPayload();
        const hasPush =
          payload.compositions.length +
            payload.djSets.length +
            payload.instruments.length +
            payload.exercises.length +
            payload.plans.length +
            payload.logs.length +
            payload.learningPieces.length +
            payload.compositionSessions.length >
          0;

        if (hasPush) {
          for (let attempt = 0; attempt < PUSH_ATTEMPTS; attempt++) {
            try {
              const merged = await deps.remote.push(payload);
              await advanceClockPast(deps.meta, merged);
              await deps.sync.applyPushed(payload, merged);
              break;
            } catch (error) {
              // 023 FR-011: out of time, the connection stalled; the next run retries.
              if (error instanceof RequestTimeoutError) throw error;
              if (error instanceof RemoteStoreError && error.kind === "validation") {
                for (const row of error.rowErrors) {
                  quarantined.push({ id: row.id ?? String(row.index), message: row.message });
                }
                break;
              }
              if (attempt < PUSH_ATTEMPTS - 1) await deps.sleep(BACKOFF_MS);
            }
          }
        }

        // Page after page while a table filled its page; the cursor is stored after each one, so
        // a failed page starts the next run where this one stopped. A pre-022 server sends no
        // `hasMore`: one page, as before.
        const cursorKey: MetaKey = "musicPracticePullCursor";
        for (let page = 0; page < MAX_PULL_PAGES; page++) {
          const since = (await deps.meta.get(cursorKey)) ?? null;
          const pulled = await deps.remote.pull(since, deps.pullLimit);
          await advanceClockPast(deps.meta, pulled);
          await deps.sync.applyRemote(pulled);
          if (pulled.cursor) await deps.meta.set(cursorKey, pulled.cursor);
          if (pulled.hasMore !== true) break;
        }
      } finally {
        running = false;
      }
      return { quarantined };
    },
  };

  return engine;
}
