import { describe, expect, it } from "vitest";

import { createMusicPracticeSyncApply } from "@/application/music-practice-sync";
import { createMusicPracticeSyncEngine } from "@/application/sync/music-practice-sync-engine";
import type {
  MusicPracticePullResult,
  MusicPracticeRemoteStore,
} from "@/application/ports/music-practice-remote-store";
import { djSetToWire, type DjSet, type DjSetWire } from "@/domain/dj-set";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { deferred, hlcStamp, memorySyncedStore } from "../../helpers/memory-synced-store";
import { buildDjSet } from "./fixtures";

/**
 * A music-practice write made while a sync request is in flight must survive the response: the
 * server answers with the row as it was sent (push) or as it was before (pull).
 */

function setup(remote: MusicPracticeRemoteStore) {
  const djSets = memorySyncedStore<DjSet>();
  const sync = createMusicPracticeSyncApply({
    compositions: memorySyncedStore() as never,
    djSets: djSets as never,
    instruments: memorySyncedStore() as never,
    exercises: memorySyncedStore() as never,
    plans: memorySyncedStore() as never,
    logs: memorySyncedStore() as never,
    learningPieces: memorySyncedStore() as never,
    compositionSessions: memorySyncedStore() as never,
  });
  const engine = createMusicPracticeSyncEngine({
    meta: new InMemoryItemRepository().meta,
    remote,
    sync,
    pullLimit: 50,
    sleep: async () => {},
  });
  return { engine, djSets };
}

const answer = (djSets: DjSetWire[] = []): MusicPracticePullResult => ({
  compositions: [],
  djSets,
  instruments: [],
  exercises: [],
  plans: [],
  logs: [],
  learningPieces: [],
  compositionSessions: [],
  cursor: "",
});

const planned = buildDjSet({
  title: "Set annulé",
  fieldsUpdatedAt: { title: hlcStamp(1000), status: hlcStamp(1000) },
});
const cancelled: DjSet = {
  ...planned,
  status: "cancelled",
  fieldsUpdatedAt: {
    ...planned.fieldsUpdatedAt,
    status: hlcStamp(2000),
    performedAt: hlcStamp(2000),
  },
};
const served = (row: DjSet): DjSetWire => ({
  ...djSetToWire(row),
  server_updated_at: "2026-12-10T10:00:00.000Z",
});

describe("music-practice sync and local edits made during a request", () => {
  it("keeps a DJ set cancelled while its push was in flight, and queued to push again", async () => {
    const pushed = deferred<MusicPracticePullResult>();
    const onTheWire = deferred<void>();
    const sent: DjSetWire[][] = [];
    const { engine, djSets } = setup({
      push: async (body) => {
        sent.push(body.djSets);
        if (sent.length > 1) return answer(body.djSets);
        onTheWire.resolve();
        return pushed.promise;
      },
      pull: async () => answer(),
    });
    await djSets.upsert(planned);

    const run = engine.run();
    await onTheWire.promise;
    expect(sent[0]?.[0]?.status).toBe("planned");
    await djSets.upsert(cancelled);
    pushed.resolve(answer([served(planned)]));
    await run;

    expect(djSets.rows.get(planned.id)?.status).toBe("cancelled");
    expect(djSets.queued.has(planned.id)).toBe(true);

    await engine.run();
    expect(sent[1]?.[0]?.status).toBe("cancelled");
    expect(djSets.queued.has(planned.id)).toBe(false);
  });

  it("never lets a pull revert an edit made while it was in flight", async () => {
    const pulled = deferred<MusicPracticePullResult>();
    const onTheWire = deferred<void>();
    const { engine, djSets } = setup({
      push: async (body) => answer(body.djSets),
      pull: () => {
        onTheWire.resolve();
        return pulled.promise;
      },
    });
    await djSets.upsert(planned, { enqueue: false });

    const run = engine.run();
    await onTheWire.promise;
    await djSets.upsert(cancelled);
    pulled.resolve(answer([served(planned)]));
    await run;

    expect(djSets.rows.get(planned.id)?.status).toBe("cancelled");
    expect(djSets.queued.has(planned.id)).toBe(true);
  });

  it("dequeues a pushed DJ set the server answers in full", async () => {
    const { engine, djSets } = setup({
      push: async (body) =>
        answer(body.djSets.map((wire) => ({ ...wire, server_updated_at: "x" }))),
      pull: async () => answer(),
    });
    await djSets.upsert(cancelled);

    await engine.run();

    expect(djSets.rows.get(planned.id)?.status).toBe("cancelled");
    expect(djSets.queued.size).toBe(0);
  });
});
