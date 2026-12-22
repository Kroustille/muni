import type {
  CodeProjectsPayload,
  CodeProjectsRemoteStore,
  CodeProjectsServerRepository,
} from "@/application/ports/code-projects-repositories";
import { createCodeProjectsSyncService } from "@/application/server/code-projects-sync-service";
import type { CodeProjectWire } from "@/domain/code-project";
import type { CodeProgressWire } from "@/domain/code-progress";

/** In-memory twin of the Postgres 020 repository (one user per map key prefix). */
export function inMemoryCodeProjectsRepository(): CodeProjectsServerRepository & {
  projects: Map<string, CodeProjectWire>;
  progress: Map<string, CodeProgressWire>;
} {
  const projects = new Map<string, CodeProjectWire>();
  const progress = new Map<string, CodeProgressWire>();
  const key = (userId: string, id: string) => `${userId}:${id}`;
  const ofUser = <W>(rows: Map<string, W>, userId: string) =>
    [...rows.entries()].filter(([k]) => k.startsWith(`${userId}:`)).map(([, row]) => row);
  const page = <W extends { id: string; server_updated_at?: string | null }>(
    rows: W[],
    since: Date | null,
    limit: number,
  ) =>
    rows
      .filter((row) => since === null || new Date(row.server_updated_at!) > since)
      .sort(
        (a, b) =>
          a.server_updated_at!.localeCompare(b.server_updated_at!) || a.id.localeCompare(b.id),
      )
      .slice(0, limit)
      .map((row) => structuredClone(row));

  return {
    projects,
    progress,
    // One process, writes applied at once: no push is ever half way.
    settled: async () => undefined,
    async transaction(_userId, fn) {
      const snapshot = { projects: new Map(projects), progress: new Map(progress) };
      try {
        return await fn({
          findProjects: async (userId, ids) =>
            ids.flatMap((id) => projects.get(key(userId, id)) ?? []).map((r) => structuredClone(r)),
          findProgress: async (userId, ids) =>
            ids.flatMap((id) => progress.get(key(userId, id)) ?? []).map((r) => structuredClone(r)),
          existingProjectIds: async (userId, ids) =>
            new Set(ids.filter((id) => projects.has(key(userId, id)))),
          upsertProject: async (userId, wire) => {
            projects.set(key(userId, wire.id), structuredClone(wire));
            return wire;
          },
          upsertProgress: async (userId, wire) => {
            progress.set(key(userId, wire.id), structuredClone(wire));
            return wire;
          },
        });
      } catch (error) {
        projects.clear();
        progress.clear();
        snapshot.projects.forEach((value, k) => projects.set(k, value));
        snapshot.progress.forEach((value, k) => progress.set(k, value));
        throw error;
      }
    },
    pullProjectsSince: async (userId, since, limit) => page(ofUser(projects, userId), since, limit),
    pullProgressSince: async (userId, since, limit) => page(ofUser(progress, userId), since, limit),
  };
}

/** A remote store that talks to the real sync service over the in-memory repository. */
export function inMemoryCodeProjectsRemote(
  userId = "u1",
  repository = inMemoryCodeProjectsRepository(),
  now: () => Date = () => new Date(),
): CodeProjectsRemoteStore & {
  repository: ReturnType<typeof inMemoryCodeProjectsRepository>;
  pushes: CodeProjectsPayload[];
  /** Another device of the same account, on the same server. */
  forUser(other: string): CodeProjectsRemoteStore;
} {
  const service = createCodeProjectsSyncService({ repository, now });
  const pushes: CodeProjectsPayload[] = [];
  const remoteFor = (user: string): CodeProjectsRemoteStore => ({
    push: async (body) => {
      pushes.push(structuredClone(body));
      return service.push(user, structuredClone(body));
    },
    pull: (since, limit) => service.pull(user, since, limit),
  });
  return { ...remoteFor(userId), repository, pushes, forUser: remoteFor };
}
