import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";

import { createIndexedDbCodeProjectsStores } from "@/adapters/indexeddb/code-projects-repositories";
import { openMuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbMemoriesGrowthStores } from "@/adapters/indexeddb/memories-growth-repositories";
import { createIndexedDbPeoplePlacesStores } from "@/adapters/indexeddb/people-places-repositories";
import { createCodeProjectsSyncEngine } from "@/application/code-projects/sync-engine";
import { RemoteStoreError, RequestTimeoutError } from "@/application/ports/remote-store";
import { createSyncEngine } from "@/application/sync/engine";
import { createFitnessSyncEngine } from "@/application/sync/fitness-sync-engine";
import { createMemoriesGrowthSyncEngine } from "@/application/sync/memories-growth-sync-engine";
import { createMusicPracticeSyncEngine } from "@/application/sync/music-practice-sync-engine";
import { createPeoplePlacesSyncEngine } from "@/application/sync/people-places-sync-engine";
import { createPlantsGardenSyncEngine } from "@/application/sync/plants-garden-sync-engine";
import { createQuoteSyncEngine } from "@/application/sync/quote-sync-engine";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { makeItem } from "../../helpers/item-repository.contract";
import { buildProject } from "../code-projects/fixtures";
import { buildSouvenir } from "../memories-growth/fixtures";
import { buildPerson } from "../people-places/fixtures";

/**
 * 023 FR-011: a sync request that runs out of time counts as its group's failure for this run.
 * The connection stalled, so the group does not retry in the same run (that would double the
 * wait on screen); its rows stay queued and the next trigger sends them.
 */

type Remote = {
  push: ReturnType<typeof vi.fn>;
  pull: ReturnType<typeof vi.fn>;
};

type Harness = {
  engine: { run(): Promise<unknown> };
  remote: Remote;
  /** Rows still waiting in the group's outboxes. */
  waiting(): Promise<number>;
};

function remoteFailingPushWith(error: unknown): Remote {
  return {
    push: vi.fn(async () => {
      throw error;
    }),
    pull: vi.fn(async () => {
      throw new Error("no pull after a failed push in this test");
    }),
  };
}

let dbCounter = 0;
const freshDb = () => openMuniDb(`muni-timeout-run-${Date.now()}-${dbCounter++}`);
const sleep = vi.fn(async () => undefined);

const ENGINES: [string, (error: unknown) => Promise<Harness>][] = [
  [
    "items",
    async (error) => {
      const repository = new InMemoryItemRepository();
      await repository.put(makeItem({ title: "Dune" }), { enqueue: true });
      const remote = remoteFailingPushWith(error);
      const engine = createSyncEngine({
        repository,
        remote: remote as never,
        items: { applyRemote: vi.fn(async () => undefined) },
        pullLimit: 50,
        now: () => 0,
        sleep,
      });
      return { engine, remote, waiting: async () => (await repository.outbox()).length };
    },
  ],
  [
    "cookbooks and quotes",
    async (error) => {
      const outbox = new Set(["q1"]);
      const remote = remoteFailingPushWith(error);
      const engine = createQuoteSyncEngine<{ id: string }, { id: string }>({
        repository: {
          get: async (id) => ({ id }),
          outbox: async () => [...outbox],
          clearOutbox: async (ids) => ids.forEach((id) => outbox.delete(id)),
        },
        meta: new InMemoryItemRepository().meta,
        remote: remote as never,
        quotes: { applyRemote: vi.fn(async () => undefined) },
        pullLimit: 50,
        sleep,
        pullCursorMetaKey: "quotePullCursor",
        toWire: (quote) => quote,
        safeParseWire: (wire) => ({ success: true, data: wire }),
      });
      return { engine, remote, waiting: async () => outbox.size };
    },
  ],
  [
    "fitness",
    async (error) => {
      const queued = {
        sessionTemplates: [{}],
        scheduledSessions: [],
        workoutLogs: [],
        skipRecords: [],
        settings: [],
      };
      const sync = {
        collectPushPayload: vi.fn(async () => queued),
        applyPushed: vi.fn(async () => undefined),
        applyRemote: vi.fn(async () => undefined),
      };
      const remote = remoteFailingPushWith(error);
      const engine = createFitnessSyncEngine({
        meta: new InMemoryItemRepository().meta,
        remote: remote as never,
        sync: sync as never,
        pullLimit: 50,
        sleep,
      });
      return { engine, remote, waiting: async () => (sync.applyPushed.mock.calls.length ? 0 : 1) };
    },
  ],
  [
    "music practice",
    async (error) => {
      const queued = {
        compositions: [{}],
        djSets: [],
        instruments: [],
        exercises: [],
        plans: [],
        logs: [],
        learningPieces: [],
        compositionSessions: [],
      };
      const sync = {
        collectPushPayload: vi.fn(async () => queued),
        applyPushed: vi.fn(async () => undefined),
        applyRemote: vi.fn(async () => undefined),
      };
      const remote = remoteFailingPushWith(error);
      const engine = createMusicPracticeSyncEngine({
        meta: new InMemoryItemRepository().meta,
        remote: remote as never,
        sync: sync as never,
        pullLimit: 50,
        sleep,
      });
      return { engine, remote, waiting: async () => (sync.applyPushed.mock.calls.length ? 0 : 1) };
    },
  ],
  [
    "plants",
    async (error) => {
      const queued = {
        plants: [{}],
        careEvents: [],
        careProfiles: [],
        cultures: [],
        milestones: [],
      };
      const sync = {
        collectPushPayload: vi.fn(async () => queued),
        applyPushed: vi.fn(async () => undefined),
        applyRemote: vi.fn(async () => undefined),
      };
      const remote = remoteFailingPushWith(error);
      const engine = createPlantsGardenSyncEngine({
        meta: new InMemoryItemRepository().meta,
        remote: remote as never,
        sync: sync as never,
        pullLimit: 50,
        sleep,
      });
      return { engine, remote, waiting: async () => (sync.applyPushed.mock.calls.length ? 0 : 1) };
    },
  ],
  [
    "memories and growth",
    async (error) => {
      const stores = createIndexedDbMemoriesGrowthStores(await freshDb());
      await stores.souvenirs.upsert(buildSouvenir());
      const remote = remoteFailingPushWith(error);
      const engine = createMemoriesGrowthSyncEngine({
        meta: new InMemoryItemRepository().meta,
        remote: remote as never,
        stores,
        pullLimit: 50,
        sleep,
      });
      return { engine, remote, waiting: async () => (await stores.souvenirs.outbox()).length };
    },
  ],
  [
    "code projects",
    async (error) => {
      const stores = createIndexedDbCodeProjectsStores(await freshDb());
      await stores.projects.upsert(buildProject());
      const remote = remoteFailingPushWith(error);
      const engine = createCodeProjectsSyncEngine({
        meta: new InMemoryItemRepository().meta,
        remote: remote as never,
        stores,
        pullLimit: 50,
        sleep,
      });
      return { engine, remote, waiting: async () => (await stores.projects.outbox()).length };
    },
  ],
  [
    "people and places",
    async (error) => {
      const stores = createIndexedDbPeoplePlacesStores(await freshDb());
      await stores.persons.upsert(buildPerson());
      const remote = remoteFailingPushWith(error);
      const engine = createPeoplePlacesSyncEngine({
        meta: new InMemoryItemRepository().meta,
        remote: remote as never,
        stores,
        pullLimit: 50,
        sleep,
      });
      return { engine, remote, waiting: async () => (await stores.persons.outbox()).length };
    },
  ],
];

describe.each(ENGINES)("%s sync engine", (_name, setup) => {
  it("ends its run on a push out of time: no retry, no pull, the rows stay queued", async () => {
    const { engine, remote, waiting } = await setup(new RequestTimeoutError());

    await expect(engine.run()).rejects.toBeInstanceOf(RequestTimeoutError);

    expect(remote.push).toHaveBeenCalledTimes(1);
    expect(remote.pull).not.toHaveBeenCalled();
    expect(await waiting()).toBe(1);
  });

  it("still retries a push that failed without running out of time", async () => {
    const { engine, remote, waiting } = await setup(new RemoteStoreError("network"));

    await engine.run().catch(() => undefined);

    expect(remote.push).toHaveBeenCalledTimes(2);
    expect(await waiting()).toBe(1);
  });

  it("runs again once the network answers", async () => {
    const { engine, remote } = await setup(new RequestTimeoutError());
    await engine.run().catch(() => undefined);

    remote.push.mockImplementation(async (body: unknown) => body);
    remote.pull.mockImplementation(async () => ({ cursor: "", hasMore: false }));
    await engine.run().catch(() => undefined);

    expect(remote.push).toHaveBeenCalledTimes(2);
  });
});

describe("a pull out of time", () => {
  it("ends the items run with the time out, so the run counts as failed", async () => {
    const repository = new InMemoryItemRepository();
    const engine = createSyncEngine({
      repository,
      remote: {
        push: vi.fn(),
        pull: vi.fn(async () => {
          throw new RequestTimeoutError();
        }),
      },
      items: { applyRemote: vi.fn(async () => undefined) },
      pullLimit: 50,
      now: () => 0,
      sleep,
    });

    await expect(engine.run()).rejects.toBeInstanceOf(RequestTimeoutError);
    expect(await repository.meta.get("pullCursor")).toBeUndefined();
  });
});
