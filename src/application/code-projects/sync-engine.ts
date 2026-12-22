import type {
  CodeProjectsRemoteStore,
  CodeProjectsSyncStores,
} from "@/application/ports/code-projects-repositories";
import type { ItemRepository } from "@/application/ports/item-repository";
import { RemoteStoreError, RequestTimeoutError } from "@/application/ports/remote-store";
import { advanceClockPast } from "@/application/sync/advance-clock";
import { createCodeProjectsSyncApply } from "./sync-apply";

const PUSH_ATTEMPTS = 2;
const BACKOFF_MS = 1_000;
const MAX_PULL_PAGES = 20;
const CURSOR_KEY = "codeProjectsPullCursor";

export type CodeProjectsSyncEngine = {
  run(): Promise<{ quarantined: { id: string; message: string }[] }>;
  readonly paused: boolean;
  resume(): void;
};

/**
 * `/api/sync/code-projects/*` (020): push the outboxes (2 attempts, 1 s apart; row errors are
 * quarantined, not retried), then pull page after page from `codeProjectsPullCursor`. A session
 * that expired pauses the engine until `resume()`.
 */
export function createCodeProjectsSyncEngine(deps: {
  meta: ItemRepository["meta"];
  remote: CodeProjectsRemoteStore;
  stores: CodeProjectsSyncStores;
  pullLimit: number;
  sleep: (ms: number) => Promise<void>;
}): CodeProjectsSyncEngine {
  const sync = createCodeProjectsSyncApply(deps.stores);
  let paused = false;
  let running = false;

  const unauthenticated = (error: unknown) =>
    error instanceof RemoteStoreError && error.kind === "unauthenticated";

  return {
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
        const payload = await sync.collectPushPayload();
        if (payload.projects.length + payload.progress.length > 0) {
          for (let attempt = 0; attempt < PUSH_ATTEMPTS; attempt++) {
            try {
              const answer = await deps.remote.push(payload);
              await advanceClockPast(deps.meta, answer);
              await sync.applyPushed(payload, answer);
              break;
            } catch (error) {
              // 023 FR-011: out of time, the connection stalled; the next run retries.
              if (error instanceof RequestTimeoutError) throw error;
              if (unauthenticated(error)) {
                paused = true;
                return { quarantined };
              }
              if (error instanceof RemoteStoreError && error.kind === "validation") {
                for (const row of error.rowErrors) {
                  quarantined.push({ id: row.id ?? String(row.index), message: row.message });
                }
                break;
              }
              if (attempt < PUSH_ATTEMPTS - 1) await deps.sleep(BACKOFF_MS);
              else throw error;
            }
          }
        }

        for (let page = 0; page < MAX_PULL_PAGES; page++) {
          const since = (await deps.meta.get(CURSOR_KEY)) ?? null;
          let pulled;
          try {
            pulled = await deps.remote.pull(since, deps.pullLimit);
          } catch (error) {
            if (unauthenticated(error)) {
              paused = true;
              return { quarantined };
            }
            throw error;
          }
          await advanceClockPast(deps.meta, pulled);
          await sync.applyRemote(pulled);
          if (pulled.cursor) await deps.meta.set(CURSOR_KEY, pulled.cursor);
          if (!pulled.hasMore) break;
        }
      } finally {
        running = false;
      }
      return { quarantined };
    },
  };
}
