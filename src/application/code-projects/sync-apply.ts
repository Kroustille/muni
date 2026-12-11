import type {
  CodeProjectsPayload,
  CodeProjectsSyncStores,
} from "@/application/ports/code-projects-repositories";
import type { RemoteRowStore } from "@/application/ports/remote-row-store";
import {
  applyPushedRows,
  applyRemoteRows,
  collectQueuedRows,
  type SyncedTable,
  type SyncedWire,
} from "@/application/sync/remote-rows";
import { codeProjectToWire, mergeCodeProject, wireToCodeProject } from "@/domain/code-project";
import { codeProgressToWire, mergeCodeProgress, wireToCodeProgress } from "@/domain/code-progress";

export type CodeProjectsSyncApply = {
  /**
   * Writes server rows locally, projects before progress. A row edited here since it was last
   * pushed keeps those edits: merged field by field and still queued (`resolveRemoteRow`).
   */
  applyRemote(payload: CodeProjectsPayload): Promise<void>;
  /** Writes a push answer and dequeues the rows the server now holds in full. */
  applyPushed(sent: CodeProjectsPayload, answer: CodeProjectsPayload): Promise<void>;
  collectPushPayload(): Promise<CodeProjectsPayload>;
};

function table<T, W extends SyncedWire>(
  store: RemoteRowStore<T> & { get(id: string): Promise<T | undefined> },
  codec: Pick<SyncedTable<T, W>, "toWire" | "fromWire" | "merge">,
): SyncedTable<T, W> {
  return {
    get: (id) => store.get(id),
    resolveRemote: (id, resolve) => store.resolveRemote(id, resolve),
    ...codec,
  };
}

export function createCodeProjectsSyncApply(stores: CodeProjectsSyncStores): CodeProjectsSyncApply {
  const projects = table(stores.projects, {
    toWire: (row) => codeProjectToWire(row),
    fromWire: wireToCodeProject,
    merge: mergeCodeProject,
  });
  const progress = table(stores.progress, {
    toWire: (row) => codeProgressToWire(row),
    fromWire: wireToCodeProgress,
    merge: mergeCodeProgress,
  });

  return {
    async applyRemote(payload) {
      await applyRemoteRows(projects, payload.projects);
      await applyRemoteRows(progress, payload.progress);
    },

    async applyPushed(sent, answer) {
      await applyPushedRows(projects, sent.projects, answer.projects);
      await applyPushedRows(progress, sent.progress, answer.progress);
    },

    async collectPushPayload() {
      const [projectRows, progressRows] = await Promise.all([
        collectQueuedRows(projects, () => stores.projects.outbox()),
        collectQueuedRows(progress, () => stores.progress.outbox()),
      ]);
      return { projects: projectRows, progress: progressRows };
    },
  };
}
