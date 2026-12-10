import { describe, expect, it } from "vitest";

import { createPlantsGardenSyncApply } from "@/application/plants-garden/sync-apply";
import { createPlantsGardenSyncEngine } from "@/application/sync/plants-garden-sync-engine";
import type {
  PlantsGardenPullResult,
  PlantsGardenRemoteStore,
} from "@/application/ports/plants-garden-remote-store";
import { plantToWire, type Plant, type PlantWire } from "@/domain/plant";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { deferred, hlcStamp, memorySyncedStore } from "../../helpers/memory-synced-store";
import { buildPlant } from "./fixtures";

/**
 * A plants-garden write made while a sync request is in flight must survive the response: the
 * server answers with the row as it was sent (push) or as it was before (pull).
 */

function setup(remote: PlantsGardenRemoteStore) {
  const plants = memorySyncedStore<Plant>();
  const sync = createPlantsGardenSyncApply({
    plants: plants as never,
    careEvents: memorySyncedStore() as never,
    careProfiles: memorySyncedStore() as never,
    cultures: memorySyncedStore() as never,
    milestones: memorySyncedStore() as never,
  });
  const engine = createPlantsGardenSyncEngine({
    meta: new InMemoryItemRepository().meta,
    remote,
    sync,
    pullLimit: 50,
    sleep: async () => {},
  });
  return { engine, plants };
}

const answer = (plants: PlantWire[] = []): PlantsGardenPullResult => ({
  plants,
  careEvents: [],
  careProfiles: [],
  cultures: [],
  milestones: [],
  cursor: "",
});

const monstera = buildPlant({
  fieldsUpdatedAt: { title: hlcStamp(1000), locationTag: hlcStamp(1000) },
});
const renamed: Plant = {
  ...monstera,
  title: "Monstera du salon",
  fieldsUpdatedAt: { ...monstera.fieldsUpdatedAt, title: hlcStamp(2000) },
};
const served = (row: Plant): PlantWire => plantToWire(row, "2026-12-10T10:00:00.000Z");

describe("plants-garden sync and local edits made during a request", () => {
  it("keeps a plant renamed while its push was in flight, and queued to push again", async () => {
    const pushed = deferred<PlantsGardenPullResult>();
    const onTheWire = deferred<void>();
    const sent: PlantWire[][] = [];
    const { engine, plants } = setup({
      push: async (body) => {
        sent.push(body.plants);
        if (sent.length > 1) return answer(body.plants);
        onTheWire.resolve();
        return pushed.promise;
      },
      pull: async () => answer(),
    });
    await plants.upsert(monstera);

    const run = engine.run();
    await onTheWire.promise;
    expect(sent[0]?.[0]?.title).toBe("Monstera");
    await plants.upsert(renamed);
    pushed.resolve(answer([served(monstera)]));
    await run;

    expect(plants.rows.get(monstera.id)?.title).toBe("Monstera du salon");
    expect(plants.queued.has(monstera.id)).toBe(true);

    await engine.run();
    expect(sent[1]?.[0]?.title).toBe("Monstera du salon");
    expect(plants.queued.has(monstera.id)).toBe(false);
  });

  it("never lets a pull revert an edit made while it was in flight", async () => {
    const pulled = deferred<PlantsGardenPullResult>();
    const onTheWire = deferred<void>();
    const { engine, plants } = setup({
      push: async (body) => answer(body.plants),
      pull: () => {
        onTheWire.resolve();
        return pulled.promise;
      },
    });
    await plants.upsert(monstera, { enqueue: false });

    const run = engine.run();
    await onTheWire.promise;
    await plants.upsert(renamed);
    pulled.resolve(answer([served(monstera)]));
    await run;

    expect(plants.rows.get(monstera.id)?.title).toBe("Monstera du salon");
    expect(plants.queued.has(monstera.id)).toBe(true);
  });
});
