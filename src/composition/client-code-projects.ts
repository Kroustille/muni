import { createHttpCodeProjectsRemoteStore } from "../adapters/http/code-projects-remote-store";
import { createIndexedDbCodeProjectsStores } from "../adapters/indexeddb/code-projects-repositories";
import type { MuniDb } from "../adapters/indexeddb/db";
import {
  createCodeProgressUseCases,
  type CodeProgressUseCases,
} from "../application/code-projects/progress-use-cases";
import {
  createCodeProjectUseCases,
  type CodeProjectUseCases,
} from "../application/code-projects/project-use-cases";
import { createCodeProjectsSyncEngine } from "../application/code-projects/sync-engine";
import type { CodeProjectsLocalStores } from "../application/ports/code-projects-repositories";
import type { IdGenerator } from "../application/ports/id-generator";
import type { ItemRepository } from "../application/ports/item-repository";
import { wrapUseCasesAfterLocalWrite, type PausableSyncEngine } from "./sync-run";

export type ClientCodeProjectsBundle = {
  codeProjectsEngine: PausableSyncEngine;
  /** Local stores (read-only consumers: récap, Aujourd'hui, links, search). */
  codeProjectsStores: CodeProjectsLocalStores;
  /** Every write schedules a background sync (`onLocalWrite`). */
  codeProjectUseCases: CodeProjectUseCases;
  codeProgressUseCases: CodeProgressUseCases;
};

const PROJECT_WRITES = [
  "createProject",
  "editProject",
  "updateProject",
  "setProjectLinks",
  "archiveProject",
  "unarchiveProject",
  "deleteProject",
  "restoreProject",
] as const satisfies readonly (keyof CodeProjectUseCases)[];

const PROGRESS_WRITES = [
  "recordProgress",
  "undoRecord",
  "removeProgress",
  "restoreProgress",
  "setNote",
  "editDay",
] as const satisfies readonly (keyof CodeProgressUseCases)[];

/** 020 Projets de code: IndexedDB stores, use cases and the `/api/sync/code-projects` engine. */
export function wireClientCodeProjects(deps: {
  db: MuniDb;
  items: ItemRepository;
  pullLimit: number;
  onLocalWrite: () => void;
  idGenerator: IdGenerator;
  now: () => number;
  fetch?: typeof fetch;
  baseUrl?: string;
}): ClientCodeProjectsBundle {
  const stores = createIndexedDbCodeProjectsStores(deps.db);
  const codeProjectsEngine = createCodeProjectsSyncEngine({
    meta: deps.items.meta,
    remote: createHttpCodeProjectsRemoteStore({
      fetch: deps.fetch ?? globalThis.fetch.bind(globalThis),
      baseUrl: deps.baseUrl ?? "",
    }),
    stores,
    pullLimit: deps.pullLimit,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });
  const useCaseDeps = {
    stores,
    meta: deps.items.meta,
    idGenerator: deps.idGenerator,
    now: deps.now,
  };
  return {
    codeProjectsEngine,
    codeProjectsStores: stores,
    codeProjectUseCases: wrapUseCasesAfterLocalWrite(
      createCodeProjectUseCases(useCaseDeps),
      PROJECT_WRITES,
      deps.onLocalWrite,
    ),
    codeProgressUseCases: wrapUseCasesAfterLocalWrite(
      createCodeProgressUseCases({
        ...useCaseDeps,
        ideas: { list: () => deps.items.query({ type: "idea" }) },
      }),
      PROGRESS_WRITES,
      deps.onLocalWrite,
    ),
  };
}
