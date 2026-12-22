import type { CodeProject, CodeProjectWire } from "@/domain/code-project";
import type { CodeProgress, CodeProgressWire } from "@/domain/code-progress";
import type { SyncedLocalStore } from "./memories-growth-repositories";
import type { RemoteRowStore } from "./remote-row-store";
import type { PushTransactions } from "./push-transactions";

export type { Unsubscribe } from "./memories-growth-repositories";

/** Local (IndexedDB) projects, with their outbox (020). */
export type CodeProjectStore = SyncedLocalStore<CodeProject>;

/** Local (IndexedDB) progress rows, with their outbox; read per project through an index. */
export type CodeProgressStore = SyncedLocalStore<CodeProgress> & {
  listByProject(projectId: string, includeDeleted?: boolean): Promise<CodeProgress[]>;
};

export type CodeProjectsLocalStores = {
  projects: CodeProjectStore;
  progress: CodeProgressStore;
};

/** The local stores as the sync engine needs them: each also resolves server rows. */
export type CodeProjectsSyncStores = {
  projects: CodeProjectStore & RemoteRowStore<CodeProject>;
  progress: CodeProgressStore & RemoteRowStore<CodeProgress>;
};

/** One server transaction over both tables; reads lock their rows (FOR UPDATE). */
export interface CodeProjectsServerTransaction {
  findProjects(userId: string, ids: string[]): Promise<CodeProjectWire[]>;
  findProgress(userId: string, ids: string[]): Promise<CodeProgressWire[]>;
  /** Ids among `projectIds` that exist for `userId` (tombstones included). */
  existingProjectIds(userId: string, projectIds: string[]): Promise<Set<string>>;
  /** `wire.server_updated_at` is persisted. */
  upsertProject(userId: string, wire: CodeProjectWire): Promise<CodeProjectWire>;
  upsertProgress(userId: string, wire: CodeProgressWire): Promise<CodeProgressWire>;
}

/** Server (Postgres) side of `/api/sync/code-projects/*`; every call is scoped to `userId`. */
export interface CodeProjectsServerRepository extends PushTransactions<CodeProjectsServerTransaction> {
  pullProjectsSince(userId: string, since: Date | null, limit: number): Promise<CodeProjectWire[]>;
  pullProgressSince(userId: string, since: Date | null, limit: number): Promise<CodeProgressWire[]>;
}

export type CodeProjectsPayload = {
  projects: CodeProjectWire[];
  progress: CodeProgressWire[];
};

export type CodeProjectsPullResult = CodeProjectsPayload & { cursor: string; hasMore: boolean };

export type CodeProjectsRemoteStore = {
  push(body: CodeProjectsPayload): Promise<CodeProjectsPayload>;
  pull(since: string | null, limit: number): Promise<CodeProjectsPullResult>;
};
