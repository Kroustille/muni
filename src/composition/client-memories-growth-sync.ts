import { createHttpMemoriesGrowthRemoteStore } from "../adapters/http/memories-growth-remote-store";
import type { MuniDb } from "../adapters/indexeddb/db";
import { createIndexedDbMemoriesGrowthStores } from "../adapters/indexeddb/memories-growth-repositories";
import {
  resolveSouvenirLinks,
  type ResolvedSouvenirLink,
  type SouvenirLinkTargets,
} from "../application/memories-growth/souvenir-links";
import {
  createSouvenirUseCases,
  type SouvenirUseCases,
} from "../application/memories-growth/souvenir-use-cases";
import type { IdGenerator } from "../application/ports/id-generator";
import type { ItemRepository } from "../application/ports/item-repository";
import type { MemoriesGrowthLocalStores } from "../application/ports/memories-growth-repositories";
import { createMemoriesGrowthSyncEngine } from "../application/sync/memories-growth-sync-engine";
import type { SouvenirLink } from "../domain/souvenir";
import type { PausableSyncEngine } from "./sync-run";

export type ClientMemoriesGrowthBundle = {
  memoriesGrowthEngine: PausableSyncEngine;
  /** Local stores for 015 use cases; writes must call `onLocalWrite`. */
  memoriesGrowthStores: MemoriesGrowthLocalStores;
  /** Souvenir use cases (015 US1); every write schedules a background sync. */
  souvenirUseCases: SouvenirUseCases;
  /** Titles and domains of a souvenir's link targets (« Élément supprimé » when dangling). */
  resolveSouvenirLinks(links: readonly SouvenirLink[]): Promise<ResolvedSouvenirLink[]>;
};

const SOUVENIR_WRITES = [
  "createSouvenir",
  "updateSouvenir",
  "editSouvenir",
  "deleteSouvenir",
  "restoreSouvenir",
  "addSouvenirLink",
  "removeSouvenirLink",
] as const satisfies readonly (keyof SouvenirUseCases)[];

/** Calls `onLocalWrite` after each successful write, so sync runs in the background. */
function afterWrites(useCases: SouvenirUseCases, onLocalWrite: () => void): SouvenirUseCases {
  const wrapped: SouvenirUseCases = { ...useCases };
  for (const key of SOUVENIR_WRITES) {
    const write = useCases[key] as (...args: unknown[]) => Promise<unknown>;
    (wrapped as Record<string, unknown>)[key] = async (...args: unknown[]) => {
      const result = await write(...args);
      onLocalWrite();
      return result;
    };
  }
  return wrapped;
}

export function wireClientMemoriesGrowthSync(deps: {
  db: MuniDb;
  items: ItemRepository;
  pullLimit: number;
  onLocalWrite: () => void;
  idGenerator: IdGenerator;
  now: () => number;
  linkTargets: SouvenirLinkTargets;
  fetch?: typeof fetch;
  baseUrl?: string;
}): ClientMemoriesGrowthBundle {
  const fetchFn = deps.fetch ?? globalThis.fetch.bind(globalThis);
  const stores = createIndexedDbMemoriesGrowthStores(deps.db);
  const memoriesGrowthEngine = createMemoriesGrowthSyncEngine({
    meta: deps.items.meta,
    remote: createHttpMemoriesGrowthRemoteStore({ fetch: fetchFn, baseUrl: deps.baseUrl ?? "" }),
    stores,
    pullLimit: deps.pullLimit,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });
  const souvenirUseCases = createSouvenirUseCases({
    souvenirs: stores.souvenirs,
    meta: deps.items.meta,
    idGenerator: deps.idGenerator,
    now: deps.now,
    linkTargets: deps.linkTargets,
  });
  return {
    memoriesGrowthEngine,
    memoriesGrowthStores: stores,
    souvenirUseCases: afterWrites(souvenirUseCases, deps.onLocalWrite),
    resolveSouvenirLinks: (links) => resolveSouvenirLinks(links, deps.linkTargets),
  };
}
