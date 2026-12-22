import {
  mergePlant,
  plantToWire,
  plantWireSchema,
  wireToPlant,
  type PlantWire,
} from "@/domain/plant";
import {
  mergePlantCareEvent,
  plantCareEventToWire,
  plantCareEventWireSchema,
  wireToPlantCareEvent,
  type PlantCareEventWire,
} from "@/domain/plant-care-event";
import {
  mergePlantCareProfile,
  plantCareProfileToWire,
  plantCareProfileWireSchema,
  wireToPlantCareProfile,
  type PlantCareProfileWire,
} from "@/domain/plant-care-profile";
import {
  mergeVegetableCulture,
  vegetableCultureToWire,
  vegetableCultureWireSchema,
  wireToVegetableCulture,
  type VegetableCultureWire,
} from "@/domain/vegetable-culture";
import {
  mergeVegetableMilestone,
  vegetableMilestoneToWire,
  vegetableMilestoneWireSchema,
  wireToVegetableMilestone,
  type VegetableMilestoneWire,
} from "@/domain/vegetable-milestone";
import type { ServerPlantsGardenPlantRepository } from "@/application/ports/plants-garden-plant-repository";
import type { ServerPlantsGardenCareEventRepository } from "@/application/ports/plants-garden-care-event-repository";
import type { ServerPlantsGardenCareProfileRepository } from "@/application/ports/plants-garden-care-profile-repository";
import type { ServerPlantsGardenCultureRepository } from "@/application/ports/plants-garden-culture-repository";
import type { ServerPlantsGardenMilestoneRepository } from "@/application/ports/plants-garden-milestone-repository";
import { openPull, pullCursor, readStampedPage } from "./pull-cursor";
import { createServerClock } from "./server-clock";
import { SyncAuthError, SyncValidationError, type RowError } from "./sync-service";

export type PlantsGardenSyncService = {
  push(
    userId: string,
    body: {
      plants: PlantWire[];
      careEvents: PlantCareEventWire[];
      careProfiles: PlantCareProfileWire[];
      cultures: VegetableCultureWire[];
      milestones: VegetableMilestoneWire[];
    },
  ): Promise<{
    plants: PlantWire[];
    careEvents: PlantCareEventWire[];
    careProfiles: PlantCareProfileWire[];
    cultures: VegetableCultureWire[];
    milestones: VegetableMilestoneWire[];
  }>;
  pull(
    userId: string,
    since: string | null,
    limit: number,
  ): Promise<{
    plants: PlantWire[];
    careEvents: PlantCareEventWire[];
    careProfiles: PlantCareProfileWire[];
    cultures: VegetableCultureWire[];
    milestones: VegetableMilestoneWire[];
    cursor: string;
  }>;
};

type PlantsGardenSyncServiceDeps = {
  plants: ServerPlantsGardenPlantRepository;
  careEvents: ServerPlantsGardenCareEventRepository;
  careProfiles: ServerPlantsGardenCareProfileRepository;
  cultures: ServerPlantsGardenCultureRepository;
  milestones: ServerPlantsGardenMilestoneRepository;
  now?: () => Date;
};

function assertUserId(userId: string): void {
  if (!userId) throw new SyncAuthError();
}

function formatZodIssues(error: { issues: { message: string }[] }): string {
  const messages = error.issues.map((issue) => issue.message).filter(Boolean);
  return messages.length > 0 ? messages.join("; ") : "validation failed";
}

function validateWireArray<T>(
  items: unknown[],
  label: string,
  schema: {
    safeParse: (
      v: unknown,
    ) => { success: true; data: T } | { success: false; error: { issues: { message: string }[] } };
  },
): T[] {
  const rowErrors: RowError[] = [];
  const validated: T[] = [];
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (item === null || typeof item !== "object") {
      rowErrors.push({ index, message: `invalid ${label}` });
      continue;
    }
    const record = item as Record<string, unknown>;
    const id = typeof record.id === "string" ? record.id : undefined;
    if (Object.prototype.hasOwnProperty.call(record, "user_id")) {
      rowErrors.push({ index, id, message: "user_id must not be present" });
      continue;
    }
    const parsed = schema.safeParse(item);
    if (!parsed.success) {
      rowErrors.push({ index, id, message: formatZodIssues(parsed.error) });
      continue;
    }
    validated.push(parsed.data);
  }
  if (rowErrors.length > 0) throw new SyncValidationError(rowErrors);
  return validated;
}

export function validatePushPlantsGarden(body: {
  plants?: unknown[];
  careEvents?: unknown[];
  careProfiles?: unknown[];
  cultures?: unknown[];
  milestones?: unknown[];
}): {
  plants: PlantWire[];
  careEvents: PlantCareEventWire[];
  careProfiles: PlantCareProfileWire[];
  cultures: VegetableCultureWire[];
  milestones: VegetableMilestoneWire[];
} {
  return {
    plants: validateWireArray(body.plants ?? [], "plant", plantWireSchema),
    careEvents: validateWireArray(body.careEvents ?? [], "care event", plantCareEventWireSchema),
    careProfiles: validateWireArray(
      body.careProfiles ?? [],
      "care profile",
      plantCareProfileWireSchema,
    ),
    cultures: validateWireArray(body.cultures ?? [], "culture", vegetableCultureWireSchema),
    milestones: validateWireArray(body.milestones ?? [], "milestone", vegetableMilestoneWireSchema),
  };
}

async function pushPlants(
  userId: string,
  repo: ServerPlantsGardenPlantRepository,
  incoming: PlantWire[],
  nextStamp: () => string,
): Promise<PlantWire[]> {
  if (incoming.length === 0) return [];
  return repo.transaction(userId, async (plants) => {
    const results: PlantWire[] = [];
    for (const row of incoming) {
      const locked = await plants.findByIds(userId, [row.id]);
      const existing = locked[0];
      const existingWire = existing === undefined ? undefined : plantToWire(existing);
      // The domain row carries no server time, so even an unchanged row is written again.
      const merged: PlantWire =
        existingWire === undefined || JSON.stringify(row) === JSON.stringify(existingWire)
          ? row
          : mergePlant(row, existingWire);
      const stamp = nextStamp();
      const saved = await plants.upsert(userId, wireToPlant(merged), stamp);
      results.push(plantToWire(saved, stamp));
    }
    return results;
  });
}

async function pushCareEvents(
  userId: string,
  repo: ServerPlantsGardenCareEventRepository,
  incoming: PlantCareEventWire[],
  nextStamp: () => string,
): Promise<PlantCareEventWire[]> {
  if (incoming.length === 0) return [];
  return repo.transaction(userId, async (events) => {
    const results: PlantCareEventWire[] = [];
    for (let index = 0; index < incoming.length; index++) {
      const row = incoming[index]!;
      if (row.event_type === "water" && row.deleted_at === null) {
        const duplicate = await events.findWaterOnDay(
          userId,
          row.plant_id,
          row.occurred_at,
          row.id,
        );
        if (duplicate !== undefined) {
          throw new SyncValidationError([
            { index, id: row.id, message: "duplicate water event for plant on calendar day" },
          ]);
        }
      }
      const locked = await events.findByIds(userId, [row.id]);
      const existing = locked[0];
      const existingWire = existing === undefined ? undefined : plantCareEventToWire(existing);
      // The domain row carries no server time, so even an unchanged row is written again.
      const merged: PlantCareEventWire =
        existingWire === undefined || JSON.stringify(row) === JSON.stringify(existingWire)
          ? row
          : mergePlantCareEvent(row, existingWire);
      const stamp = nextStamp();
      const saved = await events.upsert(userId, wireToPlantCareEvent(merged), stamp);
      results.push(plantCareEventToWire(saved, stamp));
    }
    return results;
  });
}

async function pushCareProfiles(
  userId: string,
  repo: ServerPlantsGardenCareProfileRepository,
  incoming: PlantCareProfileWire[],
  nextStamp: () => string,
): Promise<PlantCareProfileWire[]> {
  if (incoming.length === 0) return [];
  return repo.transaction(userId, async (profiles) => {
    const results: PlantCareProfileWire[] = [];
    for (const row of incoming) {
      const locked = await profiles.findByIds(userId, [row.id]);
      const existing = locked[0];
      const existingWire = existing === undefined ? undefined : plantCareProfileToWire(existing);
      // The domain row carries no server time, so even an unchanged row is written again.
      const merged: PlantCareProfileWire =
        existingWire === undefined || JSON.stringify(row) === JSON.stringify(existingWire)
          ? row
          : mergePlantCareProfile(row, existingWire);
      const stamp = nextStamp();
      const saved = await profiles.upsert(userId, wireToPlantCareProfile(merged), stamp);
      results.push(plantCareProfileToWire(saved, stamp));
    }
    return results;
  });
}

async function pushCultures(
  userId: string,
  repo: ServerPlantsGardenCultureRepository,
  incoming: VegetableCultureWire[],
  nextStamp: () => string,
): Promise<VegetableCultureWire[]> {
  if (incoming.length === 0) return [];
  return repo.transaction(userId, async (cultures) => {
    const results: VegetableCultureWire[] = [];
    for (const row of incoming) {
      const locked = await cultures.findByIds(userId, [row.id]);
      const existing = locked[0];
      const existingWire = existing === undefined ? undefined : vegetableCultureToWire(existing);
      // The domain row carries no server time, so even an unchanged row is written again.
      const merged: VegetableCultureWire =
        existingWire === undefined || JSON.stringify(row) === JSON.stringify(existingWire)
          ? row
          : mergeVegetableCulture(row, existingWire);
      const stamp = nextStamp();
      const saved = await cultures.upsert(userId, wireToVegetableCulture(merged), stamp);
      results.push(vegetableCultureToWire(saved, stamp));
    }
    return results;
  });
}

async function pushMilestones(
  userId: string,
  repo: ServerPlantsGardenMilestoneRepository,
  incoming: VegetableMilestoneWire[],
  nextStamp: () => string,
): Promise<VegetableMilestoneWire[]> {
  if (incoming.length === 0) return [];
  return repo.transaction(userId, async (milestones) => {
    const results: VegetableMilestoneWire[] = [];
    for (let index = 0; index < incoming.length; index++) {
      const row = incoming[index]!;
      if (row.deleted_at === null) {
        const duplicate = await milestones.findOnDay(
          userId,
          row.culture_id,
          row.milestone_type,
          row.occurred_at,
          row.id,
        );
        if (duplicate !== undefined) {
          throw new SyncValidationError([
            {
              index,
              id: row.id,
              message: "duplicate milestone for culture type on calendar day",
            },
          ]);
        }
      }
      const locked = await milestones.findByIds(userId, [row.id]);
      const existing = locked[0];
      const existingWire = existing === undefined ? undefined : vegetableMilestoneToWire(existing);
      // The domain row carries no server time, so even an unchanged row is written again.
      const merged: VegetableMilestoneWire =
        existingWire === undefined || JSON.stringify(row) === JSON.stringify(existingWire)
          ? row
          : mergeVegetableMilestone(row, existingWire);
      const stamp = nextStamp();
      const saved = await milestones.upsert(userId, wireToVegetableMilestone(merged), stamp);
      results.push(vegetableMilestoneToWire(saved, stamp));
    }
    return results;
  });
}

export function createPlantsGardenSyncService(
  deps: PlantsGardenSyncServiceDeps,
): PlantsGardenSyncService {
  const clock = createServerClock(deps.now ?? (() => new Date()));

  return {
    async push(userId, body) {
      assertUserId(userId);
      const validated = validatePushPlantsGarden(body);
      const [plants, careEvents, careProfiles, cultures, milestones] = await Promise.all([
        pushPlants(userId, deps.plants, validated.plants, clock.nextStamp),
        pushCareEvents(userId, deps.careEvents, validated.careEvents, clock.nextStamp),
        pushCareProfiles(userId, deps.careProfiles, validated.careProfiles, clock.nextStamp),
        pushCultures(userId, deps.cultures, validated.cultures, clock.nextStamp),
        pushMilestones(userId, deps.milestones, validated.milestones, clock.nextStamp),
      ]);
      await clock.catchUp();
      return { plants, careEvents, careProfiles, cultures, milestones };
    },

    async pull(userId, since, limit) {
      assertUserId(userId);
      const query = { userId, since: since === null ? null : new Date(since), limit };
      // One lock for the group: any of its repositories waits for the pushes to all five tables.
      const horizon = await openPull(deps.plants, userId, clock);
      const [plants, careEvents, careProfiles, cultures, milestones] = await Promise.all([
        readStampedPage(deps.plants, plantToWire, query),
        readStampedPage(deps.careEvents, plantCareEventToWire, query),
        readStampedPage(deps.careProfiles, plantCareProfileToWire, query),
        readStampedPage(deps.cultures, vegetableCultureToWire, query),
        readStampedPage(deps.milestones, vegetableMilestoneToWire, query),
      ]);
      const pages = [plants, careEvents, careProfiles, cultures, milestones];
      return {
        plants: plants.rows,
        careEvents: careEvents.rows,
        careProfiles: careProfiles.rows,
        cultures: cultures.rows,
        milestones: milestones.rows,
        // This client asks once per sync: a table with more goes on at the next one.
        cursor: pullCursor(pages, since, horizon).cursor,
      };
    },
  };
}
