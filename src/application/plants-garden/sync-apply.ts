import { mergePlant, plantToWire, wireToPlant, type Plant, type PlantWire } from "@/domain/plant";
import {
  mergePlantCareEvent,
  plantCareEventToWire,
  wireToPlantCareEvent,
  type PlantCareEvent,
  type PlantCareEventWire,
} from "@/domain/plant-care-event";
import {
  mergePlantCareProfile,
  plantCareProfileToWire,
  wireToPlantCareProfile,
  type PlantCareProfile,
  type PlantCareProfileWire,
} from "@/domain/plant-care-profile";
import {
  mergeVegetableCulture,
  vegetableCultureToWire,
  wireToVegetableCulture,
  type VegetableCulture,
  type VegetableCultureWire,
} from "@/domain/vegetable-culture";
import {
  mergeVegetableMilestone,
  vegetableMilestoneToWire,
  wireToVegetableMilestone,
  type VegetableMilestone,
  type VegetableMilestoneWire,
} from "@/domain/vegetable-milestone";
import type { PlantsGardenPlantRepository } from "@/application/ports/plants-garden-plant-repository";
import type { PlantsGardenCareEventRepository } from "@/application/ports/plants-garden-care-event-repository";
import type { PlantsGardenCareProfileRepository } from "@/application/ports/plants-garden-care-profile-repository";
import type { PlantsGardenCultureRepository } from "@/application/ports/plants-garden-culture-repository";
import type { PlantsGardenMilestoneRepository } from "@/application/ports/plants-garden-milestone-repository";
import type { RemoteRowStore } from "@/application/ports/remote-row-store";
import {
  applyPushedRows,
  applyRemoteRows,
  collectQueuedRows,
  type SyncedTable,
  type SyncedWire,
} from "@/application/sync/remote-rows";

export type PlantsGardenSyncApplyDeps = {
  plants: PlantsGardenPlantRepository & RemoteRowStore<Plant>;
  careEvents: PlantsGardenCareEventRepository & RemoteRowStore<PlantCareEvent>;
  careProfiles: PlantsGardenCareProfileRepository & RemoteRowStore<PlantCareProfile>;
  cultures: PlantsGardenCultureRepository & RemoteRowStore<VegetableCulture>;
  milestones: PlantsGardenMilestoneRepository & RemoteRowStore<VegetableMilestone>;
};

export type PlantsGardenSyncPayload = {
  plants: PlantWire[];
  careEvents: PlantCareEventWire[];
  careProfiles: PlantCareProfileWire[];
  cultures: VegetableCultureWire[];
  milestones: VegetableMilestoneWire[];
};

export type PlantsGardenSyncApply = {
  /**
   * Writes server rows locally. A row edited here since it was last pushed keeps those edits:
   * it is merged field by field with the server row and stays queued for the next push.
   */
  applyRemote(payload: PlantsGardenSyncPayload): Promise<void>;
  /**
   * Writes the push answer and dequeues the rows the server now holds in full. A row edited
   * again while the push was on the wire is merged with the answer and stays queued.
   */
  applyPushed(sent: PlantsGardenSyncPayload, answer: PlantsGardenSyncPayload): Promise<void>;
  collectPushPayload(): Promise<PlantsGardenSyncPayload>;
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

export function createPlantsGardenSyncApply(
  deps: PlantsGardenSyncApplyDeps,
): PlantsGardenSyncApply {
  const tables = {
    plants: table(deps.plants, {
      toWire: (row) => plantToWire(row),
      fromWire: wireToPlant,
      merge: mergePlant,
    }),
    careEvents: table(deps.careEvents, {
      toWire: (row) => plantCareEventToWire(row),
      fromWire: wireToPlantCareEvent,
      merge: mergePlantCareEvent,
    }),
    careProfiles: table(deps.careProfiles, {
      toWire: (row) => plantCareProfileToWire(row),
      fromWire: wireToPlantCareProfile,
      merge: mergePlantCareProfile,
    }),
    cultures: table(deps.cultures, {
      toWire: (row) => vegetableCultureToWire(row),
      fromWire: wireToVegetableCulture,
      merge: mergeVegetableCulture,
    }),
    milestones: table(deps.milestones, {
      toWire: (row) => vegetableMilestoneToWire(row),
      fromWire: wireToVegetableMilestone,
      merge: mergeVegetableMilestone,
    }),
  };

  return {
    async applyRemote(payload) {
      await applyRemoteRows(tables.plants, payload.plants);
      await applyRemoteRows(tables.careEvents, payload.careEvents);
      await applyRemoteRows(tables.careProfiles, payload.careProfiles);
      await applyRemoteRows(tables.cultures, payload.cultures);
      await applyRemoteRows(tables.milestones, payload.milestones);
    },

    async applyPushed(sent, answer) {
      await applyPushedRows(tables.plants, sent.plants, answer.plants);
      await applyPushedRows(tables.careEvents, sent.careEvents, answer.careEvents);
      await applyPushedRows(tables.careProfiles, sent.careProfiles, answer.careProfiles);
      await applyPushedRows(tables.cultures, sent.cultures, answer.cultures);
      await applyPushedRows(tables.milestones, sent.milestones, answer.milestones);
    },

    async collectPushPayload() {
      const [plants, careEvents, careProfiles, cultures, milestones] = await Promise.all([
        collectQueuedRows(tables.plants, () => deps.plants.outbox()),
        collectQueuedRows(tables.careEvents, () => deps.careEvents.outbox()),
        collectQueuedRows(tables.careProfiles, () => deps.careProfiles.outbox()),
        collectQueuedRows(tables.cultures, () => deps.cultures.outbox()),
        collectQueuedRows(tables.milestones, () => deps.milestones.outbox()),
      ]);
      return { plants, careEvents, careProfiles, cultures, milestones };
    },
  };
}
