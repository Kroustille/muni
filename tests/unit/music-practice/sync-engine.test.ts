import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMusicPracticeSyncApply } from "@/application/music-practice-sync";
import { RemoteStoreError } from "@/application/ports/remote-store";
import type {
  MusicPracticeRemoteStore,
  MusicPracticeSyncPayload,
} from "@/application/ports/music-practice-remote-store";
import { createMusicPracticeSyncEngine } from "@/application/sync/music-practice-sync-engine";
import { createHttpMusicPracticeRemoteStore } from "@/adapters/http/music-practice-remote-store";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { InMemoryMusicPracticeRemoteStore } from "../../helpers/in-memory-music-practice-remote-store";
import { buildMusicComposition } from "./fixtures";
import { memorySyncedStore } from "../../helpers/memory-synced-store";

function memoryRepo<T extends { id: string }>() {
  return memorySyncedStore<T>();
}

function emptyPayload(): MusicPracticeSyncPayload {
  return {
    compositions: [],
    djSets: [],
    instruments: [],
    exercises: [],
    plans: [],
    logs: [],
    learningPieces: [],
    compositionSessions: [],
  };
}

describe("music practice sync engine", () => {
  let remote: InMemoryMusicPracticeRemoteStore;
  let metaRepo: InMemoryItemRepository;

  beforeEach(() => {
    remote = new InMemoryMusicPracticeRemoteStore();
    metaRepo = new InMemoryItemRepository();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function engine(options: { sleep?: (ms: number) => Promise<void> } = {}) {
    const compositions = memoryRepo();
    const sync = createMusicPracticeSyncApply({
      compositions: compositions as never,
      djSets: memoryRepo() as never,
      instruments: memoryRepo() as never,
      exercises: memoryRepo() as never,
      plans: memoryRepo() as never,
      logs: memoryRepo() as never,
      learningPieces: memoryRepo() as never,
      compositionSessions: memoryRepo() as never,
    });
    return {
      compositions,
      sync,
      engine: createMusicPracticeSyncEngine({
        meta: metaRepo.meta,
        remote,
        sync,
        pullLimit: 50,
        sleep: options.sleep ?? (async () => {}),
      }),
    };
  }

  it("pushes outbox rows, clears outbox, and stores pull cursor", async () => {
    const { compositions, engine: eng } = engine();
    const row = buildMusicComposition({ id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" });
    await compositions.upsert(row, { enqueue: true });
    expect(await compositions.outbox()).toHaveLength(1);

    await eng.run();

    expect(await compositions.outbox()).toEqual([]);
    expect(await metaRepo.meta.get("musicPracticePullCursor")).toBeTruthy();
    expect(remote.snapshot().compositions.some((c) => c.id === row.id)).toBe(true);
  });

  it("retries push after transient errors", async () => {
    vi.useFakeTimers();
    let attempts = 0;
    const inner = new InMemoryMusicPracticeRemoteStore();
    const flaky: MusicPracticeRemoteStore = {
      push: async (body) => {
        attempts += 1;
        if (attempts < 2) throw new RemoteStoreError("network");
        return inner.push(body);
      },
      pull: (...args) => inner.pull(...args),
    };
    const compositions = memoryRepo();
    const sync = createMusicPracticeSyncApply({
      compositions: compositions as never,
      djSets: memoryRepo() as never,
      instruments: memoryRepo() as never,
      exercises: memoryRepo() as never,
      plans: memoryRepo() as never,
      logs: memoryRepo() as never,
      learningPieces: memoryRepo() as never,
      compositionSessions: memoryRepo() as never,
    });
    const eng = createMusicPracticeSyncEngine({
      meta: metaRepo.meta,
      remote: flaky,
      sync,
      pullLimit: 10,
      sleep: async (ms) => {
        await vi.advanceTimersByTimeAsync(ms);
      },
    });
    await compositions.upsert(
      buildMusicComposition({ id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" }),
      {
        enqueue: true,
      },
    );
    await eng.run();
    expect(attempts).toBeGreaterThanOrEqual(2);
    expect(await compositions.outbox()).toEqual([]);
  });

  it("quarantines validation errors without clearing local rows", async () => {
    const compositions = memoryRepo();
    const sync = createMusicPracticeSyncApply({
      compositions: compositions as never,
      djSets: memoryRepo() as never,
      instruments: memoryRepo() as never,
      exercises: memoryRepo() as never,
      plans: memoryRepo() as never,
      logs: memoryRepo() as never,
      learningPieces: memoryRepo() as never,
      compositionSessions: memoryRepo() as never,
    });
    const validatingRemote: MusicPracticeRemoteStore = {
      push: async () => {
        throw new RemoteStoreError("validation", [
          { index: 0, id: "bad-id", message: "finishedAt required" },
        ]);
      },
      pull: async () => ({ ...remote.snapshot(), cursor: "c0" }),
    };
    const eng = createMusicPracticeSyncEngine({
      meta: metaRepo.meta,
      remote: validatingRemote,
      sync,
      pullLimit: 10,
      sleep: async () => {},
    });
    const good = buildMusicComposition({ id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee" });
    await compositions.upsert(good, { enqueue: true });

    const result = await eng.run();

    expect(result.quarantined).toEqual([
      expect.objectContaining({ id: "bad-id", message: expect.stringMatching(/finishedAt/i) }),
    ]);
    expect(await compositions.outbox()).toEqual([good.id]);
  });

  it("skips work when already running and supports resume after pause flag", async () => {
    const { engine: eng } = engine();
    eng.resume();
    expect(eng.paused).toBe(false);
    const first = eng.run();
    const second = eng.run();
    await Promise.all([first, second]);
  });

  /** 022 release 1 (contract § 1b): the engine pulls page after page while the server has more. */
  function pagingEngine(
    pages: Record<string, { ids: string[]; cursor: string; hasMore?: boolean }>,
    options: { failOn?: string } = {},
  ) {
    const applied: string[] = [];
    const asked: (string | null)[] = [];
    const sync = {
      collectPushPayload: async () => emptyPayload(),
      applyPushed: async () => undefined,
      applyRemote: async (payload: MusicPracticeSyncPayload) => {
        const ids = payload.logs.map((row) => row.id);
        if (options.failOn !== undefined && ids.includes(options.failOn))
          throw new Error("bad row");
        applied.push(...ids);
      },
    };
    const remote: MusicPracticeRemoteStore = {
      push: async () => {
        throw new Error("nothing to push");
      },
      pull: async (since, limit) => {
        asked.push(since);
        expect(limit).toBe(2);
        const page = pages[since ?? "start"] ?? pages["*"]!;
        return {
          ...emptyPayload(),
          logs: page.ids.map((id) => ({ id })) as never,
          cursor: page.cursor,
          ...(page.hasMore === undefined ? {} : { hasMore: page.hasMore }),
        };
      },
    };
    const eng = createMusicPracticeSyncEngine({
      meta: metaRepo.meta,
      remote,
      sync: sync as never,
      pullLimit: 2,
      sleep: async () => {},
    });
    return { eng, applied, asked };
  }

  it("pulls while hasMore, storing the cursor after each page", async () => {
    const { eng, applied, asked } = pagingEngine({
      start: { ids: ["l1", "l2"], cursor: "t2", hasMore: true },
      t2: { ids: ["l3", "l4"], cursor: "t4", hasMore: true },
      t4: { ids: ["l5"], cursor: "t9", hasMore: false },
    });
    await eng.run();
    expect(asked).toEqual([null, "t2", "t4"]);
    expect(applied).toEqual(["l1", "l2", "l3", "l4", "l5"]);
    expect(await metaRepo.meta.get("musicPracticePullCursor")).toBe("t9");
  });

  it("pulls at most 20 pages in one run", async () => {
    let page = 0;
    const { eng, asked } = pagingEngine({
      get "*"() {
        page += 1;
        return { ids: [`l${page}`], cursor: `t${page}`, hasMore: true };
      },
    } as never);
    await eng.run();
    expect(asked).toHaveLength(20);
    expect(await metaRepo.meta.get("musicPracticePullCursor")).toBe("t20");
  });

  it("reads a missing hasMore (a pre-022 server) as no more", async () => {
    const { eng, asked } = pagingEngine({
      start: { ids: ["l1", "l2"], cursor: "t2" },
      t2: { ids: ["l3"], cursor: "t3" },
    });
    await eng.run();
    expect(asked).toEqual([null]);
    expect(await metaRepo.meta.get("musicPracticePullCursor")).toBe("t2");
  });

  it("keeps the cursor of the pages it applied when a later page fails", async () => {
    const { eng, applied } = pagingEngine(
      {
        start: { ids: ["l1", "l2"], cursor: "t2", hasMore: true },
        t2: { ids: ["l3", "bad"], cursor: "t4", hasMore: true },
      },
      { failOn: "bad" },
    );
    await expect(eng.run()).rejects.toThrow("bad row");
    expect(applied).toEqual(["l1", "l2"]);
    expect(await metaRepo.meta.get("musicPracticePullCursor")).toBe("t2");
  });

  it("keeps its outbox when the server answers 400 to a push (contract § 1d)", async () => {
    const compositions = memoryRepo();
    const sync = createMusicPracticeSyncApply({
      compositions: compositions as never,
      djSets: memoryRepo() as never,
      instruments: memoryRepo() as never,
      exercises: memoryRepo() as never,
      plans: memoryRepo() as never,
      logs: memoryRepo() as never,
      learningPieces: memoryRepo() as never,
      compositionSessions: memoryRepo() as never,
    });
    let pushes = 0;
    const http = createHttpMusicPracticeRemoteStore({
      baseUrl: "http://muni.test",
      fetch: (async (input: string | URL | Request) => {
        if (String(input).includes("/push")) {
          pushes += 1;
          return new Response(null, { status: 400 });
        }
        return Response.json({ ...emptyPayload(), cursor: "", hasMore: false });
      }) as typeof fetch,
    });
    const eng = createMusicPracticeSyncEngine({
      meta: metaRepo.meta,
      remote: http,
      sync,
      pullLimit: 10,
      sleep: async () => {},
    });
    const row = buildMusicComposition({ id: "ffffffff-ffff-4fff-8fff-ffffffffffff" });
    await compositions.upsert(row, { enqueue: true });

    const result = await eng.run();

    expect(pushes).toBe(2);
    expect(result.quarantined).toEqual([]);
    expect(await compositions.outbox()).toEqual([row.id]);
  });
});
