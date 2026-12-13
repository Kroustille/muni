import { createHttpPeoplePlacesRemoteStore } from "../adapters/http/people-places-remote-store";
import type { MuniDb } from "../adapters/indexeddb/db";
import { createIndexedDbPeoplePlacesStores } from "../adapters/indexeddb/people-places-repositories";
import type { ItemUseCases } from "../application/items";
import type { SouvenirLinkActions } from "../application/links/souvenir-link-actions";
import { createAchievementUseCases } from "../application/memories-growth/achievement-use-cases";
import {
  createSouvenirUseCases,
  souvenirCalendarDay,
} from "../application/memories-growth/souvenir-use-cases";
import { createMergeActions, type MergeActions } from "../application/people-places/merge";
import {
  createPeopleLinkActions,
  type PeopleLinkActions,
} from "../application/people-places/link-actions";
import {
  createPeoplePlacesUseCases,
  type NamedEntityUseCases,
  type PeoplePlacesUseCases,
} from "../application/people-places/people-places-use-cases";
import {
  reconcileLegacyText,
  type ReconcileDeps,
} from "../application/people-places/reconcile-legacy-text";
import type { IdGenerator } from "../application/ports/id-generator";
import type { ItemRepository } from "../application/ports/item-repository";
import type {
  AchievementStore,
  SouvenirStore,
} from "../application/ports/memories-growth-repositories";
import type { PeoplePlacesLocalStores } from "../application/ports/people-places-repositories";
import { createPeoplePlacesSyncEngine } from "../application/sync/people-places-sync-engine";
import type { NamedEntity } from "../domain/named-entity";
import { wrapUseCasesAfterLocalWrite, type PausableSyncEngine } from "./sync-run";

export type ClientPeoplePlacesBundle = {
  peoplePlacesEngine: PausableSyncEngine;
  /** Local stores (read-only consumers: links, search, souvenir chips). */
  peoplePlacesStores: PeoplePlacesLocalStores;
  /** Every write schedules a background sync (`onLocalWrite`). */
  peoplePlacesUseCases: PeoplePlacesUseCases;
  peopleLinkActions: PeopleLinkActions;
  /** « Fusionner » (FR-015): writes locally, then schedules a sync. */
  peopleMergeActions: Pick<MergeActions, "merge">;
  /**
   * Converts legacy « Conseillé par », « Prêté à » and souvenir place text (FR-018), then repairs
   * references to merged people and places: after each sync run and on start, one run at a
   * time, never blocking. Schedules a sync when it wrote.
   */
  maintain(): Promise<void>;
  /** Settles once the pass in progress (if any) is done; starts none. */
  idle(): Promise<void>;
};

const ENTITY_WRITES = [
  "create",
  "findOrCreate",
  "rename",
  "setNote",
  "remove",
  "restore",
  "markMerged",
  "unmerge",
] as const satisfies readonly (keyof NamedEntityUseCases<NamedEntity>)[];

/** 017 Personnes & lieux: stores, use cases, `/api/sync/people-places` engine, reconcile. */
export function wireClientPeoplePlaces(deps: {
  db: MuniDb;
  items: ItemRepository;
  pullLimit: number;
  onLocalWrite: () => void;
  idGenerator: IdGenerator;
  now: () => number;
  /** Item writes for the picker (the composition's local-write-wrapped item use cases). */
  itemUseCases: () => Pick<ItemUseCases, "getItem" | "updateItem">;
  /** Souvenir link writes (015 use cases). */
  souvenirLinks: () => SouvenirLinkActions;
  /** The reconcile's raw item writes: never celebrated, never counted as the user's own. */
  reconcileItems: () => ReconcileDeps["items"];
  souvenirs: SouvenirStore;
  /** Manual réalisations link people and places too (merge and repair rewrite them). */
  achievements: AchievementStore;
  /** Schedules one background sync after a reconcile that wrote. */
  scheduleSync: () => void;
  fetch?: typeof fetch;
  baseUrl?: string;
}): ClientPeoplePlacesBundle {
  const stores = createIndexedDbPeoplePlacesStores(deps.db);
  const peoplePlacesEngine = createPeoplePlacesSyncEngine({
    meta: deps.items.meta,
    remote: createHttpPeoplePlacesRemoteStore({
      fetch: deps.fetch ?? globalThis.fetch.bind(globalThis),
      baseUrl: deps.baseUrl ?? "",
    }),
    stores,
    pullLimit: deps.pullLimit,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });
  const raw = createPeoplePlacesUseCases({
    stores,
    meta: deps.items.meta,
    idGenerator: deps.idGenerator,
    now: deps.now,
  });
  const peoplePlacesUseCases: PeoplePlacesUseCases = {
    people: wrapUseCasesAfterLocalWrite(raw.people, ENTITY_WRITES, deps.onLocalWrite),
    places: wrapUseCasesAfterLocalWrite(raw.places, ENTITY_WRITES, deps.onLocalWrite),
  };
  const peopleLinkActions = createPeopleLinkActions({
    items: {
      getItem: (id) => deps.itemUseCases().getItem(id),
      updateItem: (id, patch) => deps.itemUseCases().updateItem(id, patch),
    },
    souvenirs: {
      linkSouvenir: (id, link) => deps.souvenirLinks().linkSouvenir(id, link),
      unlinkSouvenir: (id, link) => deps.souvenirLinks().unlinkSouvenir(id, link),
    },
    today: () => souvenirCalendarDay(deps.now()),
  });

  // Raw souvenir writes for the reconcile (no celebration, no goal evaluation).
  const reconcileSouvenirs = createSouvenirUseCases({
    souvenirs: deps.souvenirs,
    meta: deps.items.meta,
    idGenerator: deps.idGenerator,
    now: deps.now,
  });

  // Raw réalisation writes for merge and repair (only manual ones hold people and places).
  const repairAchievements = createAchievementUseCases({
    achievements: deps.achievements,
    meta: deps.items.meta,
    idGenerator: deps.idGenerator,
    now: deps.now,
  });
  const mergeActions = createMergeActions({
    people: raw.people,
    places: raw.places,
    owners: {
      items: deps.reconcileItems(),
      souvenirs: {
        list: () => deps.souvenirs.list(),
        setLinks: (souvenirId, links) => reconcileSouvenirs.updateSouvenir(souvenirId, { links }),
      },
      achievements: {
        list: async () =>
          (await deps.achievements.list()).filter((row) => row.origin === "manual"),
        setLinks: (achievementId, links) =>
          repairAchievements.updateManualAchievement(achievementId, { links }),
      },
    },
  });

  let running: Promise<void> | null = null;
  let again = false;
  async function runOnce(): Promise<void> {
    // The legacy text first: on start it lands before the first push, so the items it rewrites
    // leave with that push. Then the repair, which also settles text linked to a merged person.
    const { changed } = await reconcileLegacyText({
      items: deps.reconcileItems(),
      souvenirs: {
        list: () => deps.souvenirs.list(),
        update: (souvenirId, patch) => reconcileSouvenirs.updateSouvenir(souvenirId, patch),
      },
      persons: stores.persons,
      places: stores.places,
      now: deps.now,
    });
    const repaired = await mergeActions.repair();
    if (repaired.changed + changed > 0) deps.scheduleSync();
  }
  function maintain(): Promise<void> {
    if (running !== null) {
      again = true;
      return running;
    }
    running = (async () => {
      try {
        do {
          again = false;
          await runOnce();
        } while (again);
      } catch {
        // A failed pass leaves the text in place; the next sync run tries again.
      } finally {
        running = null;
      }
    })();
    return running;
  }

  return {
    peoplePlacesEngine,
    peoplePlacesStores: stores,
    peoplePlacesUseCases,
    peopleLinkActions,
    peopleMergeActions: {
      async merge(kind, sourceId, targetId) {
        const target = await mergeActions.merge(kind, sourceId, targetId);
        deps.onLocalWrite();
        return target;
      },
    },
    maintain,
    idle: () => running ?? Promise.resolve(),
  };
}
