import type { ReadingDaysRemoteStore } from "@/application/ports/reading-days-repositories";
import {
  RemoteStoreError,
  RequestTimeoutError,
  type RowError,
} from "@/application/ports/remote-store";
import type { ReadingDayWire } from "@/domain/reading-day";
import { createReadingDaysSyncApply, type ReadingDaysSyncApplyDeps } from "./sync-apply";

const PUSH_ATTEMPTS = 2;
const BACKOFF_MS = 1_000;
/** The first pass can queue one row per book or more (plan § Sync). */
const PUSH_ROWS = 200;
const MAX_PULL_PAGES = 20;
const CURSOR_KEY = "readingDaysPullCursor";

export type ReadingDaysSyncEngine = {
  run(): Promise<{ quarantined: { id: string; message: string }[] }>;
  readonly paused: boolean;
  resume(): void;
};

/** The rows of `sent` a 422 names, by id or by their place in the batch. */
function refusedRows(sent: readonly ReadingDayWire[], errors: readonly RowError[]) {
  const refused = new Map<string, string>();
  for (const error of errors) {
    const id = error.id ?? sent[error.index ?? -1]?.id;
    if (id !== undefined && sent.some((row) => row.id === id)) refused.set(id, error.message);
  }
  return refused;
}

const isRemoteError = (error: unknown, kind: RemoteStoreError["kind"]): error is RemoteStoreError =>
  error instanceof RemoteStoreError && error.kind === kind;

/**
 * `/api/sync/reading-days/*` (026): push the outbox, 200 rows a request (2 attempts each, 1 s
 * apart), then pull page after page from `readingDaysPullCursor`. A row the server refuses stays
 * queued and out of this run, and never holds the others back. The push also carries this
 * device's first opening until the server has answered the account's (D7). A session that expired
 * pauses the engine until `resume()`.
 */
export function createReadingDaysSyncEngine(
  deps: ReadingDaysSyncApplyDeps & {
    remote: ReadingDaysRemoteStore;
    pullLimit: number;
    sleep: (ms: number) => Promise<void>;
  },
): ReadingDaysSyncEngine {
  const { meta, remote, days } = deps;
  const sync = createReadingDaysSyncApply(deps);
  let paused = false;
  let running = false;

  /** This device's first opening, while the server has not answered the account's. */
  async function unansweredStart(): Promise<string | undefined> {
    if ((await meta.get("readingDaysStart")) !== undefined) return undefined;
    return meta.get("readingDaysFirstOpen");
  }

  async function keepAnsweredStart(answered: string | null): Promise<void> {
    if (answered === null || answered === (await meta.get("readingDaysStart"))) return;
    await meta.set("readingDaysStart", answered);
  }

  /** One request, tried again once after a failure that is not an answer about its content. */
  async function send(rows: ReadingDayWire[], startedAt: string | undefined) {
    const body = { days: rows, ...(startedAt === undefined ? {} : { started_at: startedAt }) };
    for (let attempt = 1; ; attempt++) {
      try {
        return await remote.push(body);
      } catch (error) {
        const final =
          // 023 FR-011: out of time, the connection stalled; the next run retries.
          error instanceof RequestTimeoutError ||
          isRemoteError(error, "unauthenticated") ||
          isRemoteError(error, "validation");
        if (final || attempt >= PUSH_ATTEMPTS) throw error;
        await deps.sleep(BACKOFF_MS);
      }
    }
  }

  /** Sends the rows, without the ones the server refuses. Returns what it refused. */
  async function pushRows(ids: string[]): Promise<Map<string, string>> {
    const refused = new Map<string, string>();
    for (;;) {
      // Read again before each request, so it carries the latest edits.
      const rows = await sync.collect(ids.filter((id) => !refused.has(id)));
      const startedAt = await unansweredStart();
      if (rows.length === 0 && startedAt === undefined) return refused;
      try {
        const answer = await send(rows, startedAt);
        await keepAnsweredStart(answer.started_at);
        await sync.applyPushed(rows, answer.days);
        return refused;
      } catch (error) {
        if (!isRemoteError(error, "validation")) throw error;
        const named = refusedRows(rows, error.rowErrors);
        // Nothing to set aside: these rows wait for the next run.
        if (named.size === 0) return refused;
        named.forEach((message, id) => refused.set(id, message));
      }
    }
  }

  async function pushOutbox(quarantined: { id: string; message: string }[]): Promise<void> {
    const queued = await days.outbox();
    // At least one request, for the start date alone when no row waits.
    for (let from = 0; from === 0 || from < queued.length; from += PUSH_ROWS) {
      const refused = await pushRows(queued.slice(from, from + PUSH_ROWS));
      refused.forEach((message, id) => quarantined.push({ id, message }));
    }
  }

  async function pullPages(): Promise<void> {
    for (let page = 0; page < MAX_PULL_PAGES; page++) {
      const since = (await meta.get(CURSOR_KEY)) ?? null;
      const pulled = await remote.pull(since, deps.pullLimit);
      await keepAnsweredStart(pulled.started_at);
      await sync.applyRemote(pulled.days);
      if (pulled.cursor) await meta.set(CURSOR_KEY, pulled.cursor);
      if (!pulled.hasMore) return;
    }
  }

  return {
    get paused() {
      return paused;
    },

    resume() {
      paused = false;
    },

    async run() {
      const quarantined: { id: string; message: string }[] = [];
      if (paused || running) return { quarantined };
      running = true;
      try {
        await pushOutbox(quarantined);
        await pullPages();
      } catch (error) {
        if (!isRemoteError(error, "unauthenticated")) throw error;
        paused = true;
      } finally {
        running = false;
      }
      return { quarantined };
    },
  };
}
