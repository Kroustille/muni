import type {
  ReadingDaysPush,
  ReadingDaysRemoteStore,
  ReadingDaysServerRepository,
} from "@/application/ports/reading-days-repositories";
import { RemoteStoreError } from "@/application/ports/remote-store";
import { createReadingDaysSyncService } from "@/application/server/reading-days-sync-service";
import { SyncValidationError } from "@/application/server/sync-service";
import type { ReadingDayWire } from "@/domain/reading-day";

/** In-memory twin of the Postgres 026 repository (one user per map key prefix). */
export function inMemoryReadingDaysRepository(): ReadingDaysServerRepository & {
  /** Keyed `${userId}:${id}`. */
  days: Map<string, ReadingDayWire>;
  starts: Map<string, string>;
} {
  const days = new Map<string, ReadingDayWire>();
  const starts = new Map<string, string>();
  const key = (userId: string, id: string) => `${userId}:${id}`;

  return {
    days,
    starts,
    // One process, writes applied at once: no push is ever half way.
    settled: async () => undefined,
    async transaction(_userId, fn) {
      const before = { days: new Map(days), starts: new Map(starts) };
      try {
        return await fn({
          findDays: async (userId, ids) =>
            ids.flatMap((id) => structuredClone(days.get(key(userId, id))) ?? []),
          upsertDay: async (userId, wire) => {
            days.set(key(userId, wire.id), structuredClone(wire));
            return wire;
          },
          keepEarliestStart: async (userId, startedAt) => {
            const stored = starts.get(userId);
            const kept = stored !== undefined && stored <= startedAt ? stored : startedAt;
            starts.set(userId, kept);
            return kept;
          },
          findStart: async (userId) => starts.get(userId) ?? null,
        });
      } catch (error) {
        days.clear();
        starts.clear();
        before.days.forEach((value, k) => days.set(k, value));
        before.starts.forEach((value, k) => starts.set(k, value));
        throw error;
      }
    },
    pullDaysSince: async (userId, since, limit) =>
      [...days.entries()]
        .filter(([k]) => k.startsWith(`${userId}:`))
        .map(([, row]) => row)
        .filter((row) => since === null || new Date(row.server_updated_at!) > since)
        .sort(
          (a, b) =>
            a.server_updated_at!.localeCompare(b.server_updated_at!) || a.id.localeCompare(b.id),
        )
        .slice(0, limit)
        .map((row) => structuredClone(row)),
    findStart: async (userId) => starts.get(userId) ?? null,
  };
}

/**
 * A remote store that talks to the real sync service over the in-memory repository. A refused
 * batch rejects as the HTTP store does (a `validation` error naming the rows).
 */
export function inMemoryReadingDaysRemote(
  options: {
    userId?: string;
    repository?: ReturnType<typeof inMemoryReadingDaysRepository>;
    now?: () => Date;
  } = {},
): ReadingDaysRemoteStore & {
  repository: ReturnType<typeof inMemoryReadingDaysRepository>;
  /** Every push body received, refused ones included. */
  pushes: ReadingDaysPush[];
  pulls: { since: string | null; limit: number }[];
} {
  const { userId = "u1", repository = inMemoryReadingDaysRepository() } = options;
  const service = createReadingDaysSyncService({ repository, now: options.now });
  const pushes: ReadingDaysPush[] = [];
  const pulls: { since: string | null; limit: number }[] = [];
  return {
    repository,
    pushes,
    pulls,
    async push(body) {
      pushes.push(structuredClone(body));
      try {
        return structuredClone(await service.push(userId, structuredClone(body)));
      } catch (error) {
        if (error instanceof SyncValidationError) {
          throw new RemoteStoreError("validation", error.rowErrors);
        }
        throw error;
      }
    },
    async pull(since, limit) {
      pulls.push({ since, limit });
      return structuredClone(await service.pull(userId, since, limit));
    },
  };
}
