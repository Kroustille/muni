import { describe, expect, it, vi } from "vitest";

import { createFitnessSyncApply } from "@/application/fitness/sync-apply";
import { createFitnessSyncEngine } from "@/application/sync/fitness-sync-engine";
import { RemoteStoreError } from "@/application/ports/remote-store";
import type { FitnessRemoteStore } from "@/application/ports/fitness-remote-store";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";

describe("fitness sync engine", () => {
  it("pushes payload, clears outbox, and stores pull cursor", async () => {
    const metaRepo = new InMemoryItemRepository();
    const templates = {
      get: async () => undefined,
      list: async () => [],
      upsert: async (row: unknown) => row,
      subscribe: () => () => undefined,
      outbox: async () => ["11111111-1111-4111-8111-111111111111"],
      clearOutbox: async () => {},
      resolveRemote: vi.fn(
        async (_id: string, resolve: (local: unknown) => { row: unknown; queued: boolean }) => {
          resolutions.push(resolve(templateRow));
        },
      ),
    };
    const resolutions: { row: unknown; queued: boolean }[] = [];
    const templateRow = {
      id: "11111111-1111-4111-8111-111111111111",
      title: "Force",
      sortOrder: 0,
      templateExercises: [],
      deletedAt: null,
      fieldsUpdatedAt: { title: "s" },
    };
    templates.get = async () => templateRow as never;
    const scheduled = {
      get: async () => undefined,
      list: async () => [],
      listForDate: async () => [],
      upsert: async (row: unknown) => row,
      subscribe: () => () => undefined,
      outbox: async () => [],
      clearOutbox: async () => {},
    };
    const workouts = {
      get: async () => undefined,
      getInProgress: async () => undefined,
      list: async () => [],
      upsert: async (row: unknown) => row,
      subscribe: () => () => undefined,
      outbox: async () => [],
      clearOutbox: async () => {},
    };
    const skips = {
      list: async () => [],
      upsert: async (row: unknown) => row,
      subscribe: () => () => undefined,
      outbox: async () => [],
      clearOutbox: async () => {},
    };
    const settings = {
      get: async () => undefined,
      upsert: async (row: unknown) => row,
      subscribe: () => () => undefined,
      outbox: async () => [],
    };
    const sync = createFitnessSyncApply({
      templates: templates as never,
      scheduled: scheduled as never,
      workouts: workouts as never,
      skips: skips as never,
      settings: settings as never,
    });
    const remote: FitnessRemoteStore = {
      push: async (payload) => ({ ...payload, cursor: "c1" }),
      pull: async () => ({
        sessionTemplates: [],
        scheduledSessions: [],
        workoutLogs: [],
        skipRecords: [],
        settings: [],
        cursor: "c2",
      }),
    };
    const engine = createFitnessSyncEngine({
      meta: metaRepo.meta,
      remote,
      sync,
      pullLimit: 10,
      sleep: async () => {},
    });
    await engine.run();
    // The server answered with every local field: the row leaves the outbox.
    expect(resolutions).toEqual([{ row: templateRow, queued: false }]);
    expect(await metaRepo.meta.get("fitnessPullCursor")).toBe("c2");
  });

  it("records validation quarantine rows", async () => {
    const metaRepo = new InMemoryItemRepository();
    const sync = createFitnessSyncApply({
      templates: {
        get: async () => ({
          id: "11111111-1111-4111-8111-111111111111",
          title: "P",
          sortOrder: 0,
          templateExercises: [],
          deletedAt: null,
          fieldsUpdatedAt: { title: "s" },
        }),
        list: async () => [],
        upsert: async (row: unknown) => row,
        subscribe: () => () => undefined,
        outbox: async () => ["11111111-1111-4111-8111-111111111111"],
        clearOutbox: async () => {},
      } as never,
      scheduled: {
        get: async () => undefined,
        list: async () => [],
        listForDate: async () => [],
        upsert: async (row: unknown) => row,
        subscribe: () => () => undefined,
        outbox: async () => [],
        clearOutbox: async () => {},
      } as never,
      workouts: {
        get: async () => undefined,
        getInProgress: async () => undefined,
        list: async () => [],
        upsert: async (row: unknown) => row,
        subscribe: () => () => undefined,
        outbox: async () => [],
        clearOutbox: async () => {},
      } as never,
      skips: {
        list: async () => [],
        upsert: async (row: unknown) => row,
        subscribe: () => () => undefined,
        outbox: async () => [],
        clearOutbox: async () => {},
      } as never,
      settings: {
        get: async () => undefined,
        upsert: async (row: unknown) => row,
        subscribe: () => () => undefined,
        outbox: async () => [],
      } as never,
    });
    const engine = createFitnessSyncEngine({
      meta: metaRepo.meta,
      remote: {
        push: async () => {
          throw new RemoteStoreError("validation", [{ index: 0, id: "bad", message: "invalid" }]);
        },
        pull: async () => ({
          sessionTemplates: [],
          scheduledSessions: [],
          workoutLogs: [],
          skipRecords: [],
          settings: [],
          cursor: "",
        }),
      },
      sync,
      pullLimit: 5,
      sleep: async () => {},
    });
    const result = await engine.run();
    expect(result.quarantined[0]?.message).toBe("invalid");
  });

  it("pulls page after page while the server has more (A6)", async () => {
    const metaRepo = new InMemoryItemRepository();
    const applied: string[] = [];
    const sync = {
      collectPushPayload: async () => ({
        sessionTemplates: [],
        scheduledSessions: [],
        workoutLogs: [],
        skipRecords: [],
        settings: [],
      }),
      applyPushed: async () => undefined,
      applyRemote: async (payload: { workoutLogs: { id: string }[] }) => {
        applied.push(...payload.workoutLogs.map((row) => row.id));
      },
    };
    const pages: Record<string, { ids: string[]; cursor: string; hasMore: boolean }> = {
      start: { ids: ["w1", "w2"], cursor: "t2", hasMore: true },
      t2: { ids: ["w3", "w4"], cursor: "t4", hasMore: true },
      t4: { ids: ["w5"], cursor: "t9", hasMore: false },
    };
    const asked: (string | null)[] = [];
    const engine = createFitnessSyncEngine({
      meta: metaRepo.meta,
      remote: {
        push: async () => {
          throw new Error("nothing to push");
        },
        pull: async (since, limit) => {
          asked.push(since);
          expect(limit).toBe(2);
          const page = pages[since ?? "start"]!;
          return {
            sessionTemplates: [],
            scheduledSessions: [],
            workoutLogs: page.ids.map((id) => ({ id })) as never,
            skipRecords: [],
            settings: [],
            cursor: page.cursor,
            hasMore: page.hasMore,
          };
        },
      },
      sync: sync as never,
      pullLimit: 2,
      sleep: async () => {},
    });

    await engine.run();

    expect(asked).toEqual([null, "t2", "t4"]);
    expect(applied).toEqual(["w1", "w2", "w3", "w4", "w5"]);
    expect(await metaRepo.meta.get("fitnessPullCursor")).toBe("t9");
  });
});
