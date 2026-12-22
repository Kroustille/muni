import type {
  CodeProgressStore,
  CodeProjectsSyncStores,
  Unsubscribe,
} from "@/application/ports/code-projects-repositories";
import type { RemoteRowResolution } from "@/application/ports/remote-row-store";
import type { CodeProgress } from "@/domain/code-progress";
import type { CodeProject } from "@/domain/code-project";
import type { MuniDb } from "./db";
import { localRowUpdate, resolveRemoteRow } from "./remote-row";

type RowStore = "codeProjects" | "codeProgress";
type OutboxStore = "codeProjectOutbox" | "codeProgressOutbox";

/** One IndexedDB store + its outbox for a synced 020 entity (same shape as 015's stores). */
function createStore<T extends { id: string; deletedAt: string | null }>(
  db: MuniDb,
  store: RowStore,
  outbox: OutboxStore,
) {
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of [...listeners]) listener();
  };

  return {
    get: async (id: string) => (await db.get(store, id)) as T | undefined,

    async list(includeDeleted = false) {
      const rows = (await db.getAll(store)) as unknown as T[];
      return includeDeleted ? rows : rows.filter((row) => row.deletedAt === null);
    },

    async upsert(row: T, options: { enqueue?: boolean } = {}) {
      const tx = db.transaction([store, outbox], "readwrite");
      await tx.objectStore(store).put(row as never);
      if (options.enqueue !== false) await tx.objectStore(outbox).put({ id: row.id });
      await tx.done;
      notify();
      return row;
    },

    update: localRowUpdate<T>(db, store, notify),

    subscribe(listener: () => void): Unsubscribe {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async outbox() {
      return (await db.getAllKeys(outbox)) as string[];
    },

    async clearOutbox(ids: string[]) {
      const tx = db.transaction(outbox, "readwrite");
      await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done]);
    },

    async resolveRemote(id: string, resolve: (local: T | undefined) => RemoteRowResolution<T>) {
      // The row type of `store` is T: paired in createIndexedDbCodeProjectsStores.
      const { written } = await resolveRemoteRow(db, store, id, resolve as never);
      if (written) notify();
    },
  };
}

export function createIndexedDbCodeProjectsStores(db: MuniDb): CodeProjectsSyncStores {
  const projects = createStore<CodeProject>(db, "codeProjects", "codeProjectOutbox");
  const progressBase = createStore<CodeProgress>(db, "codeProgress", "codeProgressOutbox");
  const progress: CodeProgressStore & CodeProjectsSyncStores["progress"] = {
    ...progressBase,
    async listByProject(projectId, includeDeleted = false) {
      const rows = await db.getAllFromIndex("codeProgress", "projectId", projectId);
      return includeDeleted ? rows : rows.filter((row) => row.deletedAt === null);
    },
  };
  return { projects, progress };
}
