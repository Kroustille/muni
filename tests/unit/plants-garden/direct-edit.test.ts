import { describe, expect, it } from "vitest";

import { openMuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbPlantsGardenCultureRepository } from "@/adapters/indexeddb/plants-garden-culture-repository";
import { createIndexedDbPlantsGardenMilestoneRepository } from "@/adapters/indexeddb/plants-garden-milestone-repository";
import { createIndexedDbPlantsGardenPlantRepository } from "@/adapters/indexeddb/plants-garden-plant-repository";
import {
  createCultureUseCases,
  type CulturePatch,
} from "@/application/plants-garden/culture-use-cases";
import { createPlantUseCases, type PlantPatch } from "@/application/plants-garden/plant-use-cases";
import {
  CULTURE_LOCATION_MAX,
  CULTURE_TITLE_MAX,
  CULTURE_VARIETY_MAX,
} from "@/domain/vegetable-culture";
import { GARDEN_NOTES_MAX, PLANT_TITLE_MAX, type PlantSeasonalHint } from "@/domain/plant";

const UNKNOWN = "44444444-4444-4444-8444-000000000002";
const HINT: PlantSeasonalHint = {
  id: "55555555-5555-4555-8555-000000000001",
  seasonKey: "spring",
  monthRangeText: null,
  actionText: "Rempoter",
  sortOrder: 0,
};
let counter = 0;

/** The use cases over the real IndexedDB stores: each change and its outbox together. */
async function world() {
  const db = await openMuniDb(`garden-direct-edit-${(counter += 1)}`);
  let clock = Date.parse("2026-12-23T10:00:00.000Z");
  const plantStore = createIndexedDbPlantsGardenPlantRepository(db);
  const cultureStore = createIndexedDbPlantsGardenCultureRepository(db);
  const deps = {
    meta: { get: async () => undefined, set: async () => {} },
    idGenerator: { newId: () => crypto.randomUUID() },
    now: () => (clock += 1_000),
  };
  const plants = createPlantUseCases({ ...deps, plants: plantStore });
  const cultures = createCultureUseCases({
    ...deps,
    cultures: cultureStore,
    milestones: createIndexedDbPlantsGardenMilestoneRepository(db),
  });
  const plant = await plants.createPlant({ title: "Ficus" });
  const culture = await cultures.createCulture({ title: "Tomates" });
  await plantStore.clearOutbox([plant.id]);
  await cultureStore.clearOutbox([culture.id]);
  return { plantStore, cultureStore, plants, cultures, plant, culture };
}

/** The names of the fields whose stamp moved. */
const stamped = (
  { fieldsUpdatedAt: before }: { fieldsUpdatedAt: Record<string, string> },
  { fieldsUpdatedAt: after }: { fieldsUpdatedAt: Record<string, string> },
) => Object.keys(after).filter((field) => after[field] !== before[field]);

describe("a plant edited where it is read (028)", () => {
  it("writes and stamps the changed field alone, and queues it", async () => {
    const { plants, plantStore, plant } = await world();
    const { before, after } = await plants.editPlant(plant.id, () => ({
      title: "Ficus",
      notes: "  Près de la fenêtre. ",
    }));
    expect(before).toEqual(plant);
    expect(after).toMatchObject({ title: "Ficus", notes: "Près de la fenêtre." });
    expect(stamped(plant, after)).toEqual(["notes"]);
    expect(await plants.getPlant(plant.id)).toEqual(after);
    expect(await plantStore.outbox()).toEqual([plant.id]);
  });

  it("writes, queues and tells nothing when the value is the one it has", async () => {
    const { plants, plantStore, plant } = await world();
    let told = 0;
    plants.subscribe(() => (told += 1));
    const { before, after } = await plants.editPlant(plant.id, () => ({
      title: " Ficus ",
      locationTag: "indoor",
      notes: "  ",
      seasonalHints: [],
    }));
    expect(after).toBe(before);
    expect(await plantStore.outbox()).toEqual([]);
    expect(told).toBe(0);
    await plants.editPlant(plant.id, () => ({ locationTag: "both" }));
    expect(told).toBe(1);
  });

  it("a « conseil » added while its name and notes change brings neither back", async () => {
    const { plants, plantStore, plant } = await world();
    await Promise.all([
      plants.editPlant(plant.id, () => ({ title: "Ficus lyrata" })),
      plants.editPlant(plant.id, ({ seasonalHints }) => ({
        seasonalHints: [...seasonalHints, HINT],
      })),
      // A sync's write, beside the use cases.
      plantStore.update(plant.id, (current) => ({ ...current, notes: "Écrit ailleurs" })),
    ]);
    expect(await plants.getPlant(plant.id)).toMatchObject({
      title: "Ficus lyrata",
      notes: "Écrit ailleurs",
      seasonalHints: [HINT],
    });
  });

  it("refuses a blank name, texts too long, a deleted or unknown plant; and brings one back", async () => {
    const { plants, plant } = await world();
    const edit = (patch: PlantPatch) => plants.editPlant(plant.id, () => patch);
    await expect(edit({ title: " " })).rejects.toThrow();
    await expect(edit({ title: "a".repeat(PLANT_TITLE_MAX + 1) })).rejects.toThrow();
    await expect(edit({ notes: "a".repeat(GARDEN_NOTES_MAX + 1) })).rejects.toThrow();
    expect(await plants.getPlant(plant.id)).toEqual(plant);
    await expect(plants.editPlant(UNKNOWN, () => ({ notes: "x" }))).rejects.toThrow();
    await expect(plants.restorePlant(UNKNOWN)).rejects.toThrow();

    const deleted = await plants.softDeletePlant(plant.id);
    expect(await plants.listPlants()).toEqual([]);
    expect((await plants.softDeletePlant(plant.id)).deletedAt).toBe(deleted.deletedAt);
    await expect(edit({ notes: "x" })).rejects.toThrow("plant not found");
    const back = await plants.restorePlant(plant.id);
    expect(back).toEqual({ ...plant, fieldsUpdatedAt: back.fieldsUpdatedAt });
    expect(stamped(deleted, back)).toEqual(["deletedAt"]);
  });
});

describe("a culture edited where it is read (028)", () => {
  it("stamps the changed field, never the four", async () => {
    const { cultures, cultureStore, culture } = await world();
    const { before, after } = await cultures.editCulture(culture.id, () => ({
      title: "Tomates",
      locationNote: null,
      variety: " Cœur de bœuf ",
      notes: "",
    }));
    expect(before).toEqual(culture);
    expect(after.variety).toBe("Cœur de bœuf");
    expect(stamped(culture, after)).toEqual(["variety"]);
    expect(await cultureStore.outbox()).toEqual([culture.id]);
  });

  it("writes and tells nothing when nothing changed, and tells each change", async () => {
    const { cultures, cultureStore, culture } = await world();
    let told = 0;
    const stop = cultures.subscribe(() => (told += 1));
    const { before, after } = await cultures.editCulture(culture.id, () => ({ title: "Tomates " }));
    expect(after).toBe(before);
    expect(await cultureStore.outbox()).toEqual([]);
    expect(told).toBe(0);
    await cultures.editCulture(culture.id, () => ({ notes: "Bac sud" }));
    expect(told).toBe(1);
    stop();
  });

  it("keeps two changes started together", async () => {
    const { cultures, cultureStore, culture } = await world();
    await Promise.all([
      cultures.editCulture(culture.id, () => ({ title: "Tomates cerises" })),
      cultureStore.update(culture.id, (current) => ({ ...current, variety: "Noire de Crimée" })),
      cultures.editCulture(culture.id, () => ({ locationNote: "Bac 3" })),
    ]);
    expect(await cultures.getCulture(culture.id)).toMatchObject({
      title: "Tomates cerises",
      variety: "Noire de Crimée",
      locationNote: "Bac 3",
    });
  });

  it("refuses a blank name, texts too long, a deleted or unknown culture; and brings one back", async () => {
    const { cultures, culture } = await world();
    const edit = (patch: CulturePatch) => cultures.editCulture(culture.id, () => patch);
    const long = (max: number) => "a".repeat(max + 1);
    await expect(edit({ title: " " })).rejects.toThrow();
    await expect(edit({ title: long(CULTURE_TITLE_MAX) })).rejects.toThrow();
    await expect(edit({ variety: long(CULTURE_VARIETY_MAX) })).rejects.toThrow();
    await expect(edit({ locationNote: long(CULTURE_LOCATION_MAX) })).rejects.toThrow();
    await expect(edit({ notes: long(GARDEN_NOTES_MAX) })).rejects.toThrow();
    expect(await cultures.getCulture(culture.id)).toEqual(culture);
    await expect(cultures.editCulture(UNKNOWN, () => ({ notes: "x" }))).rejects.toThrow();

    await cultures.softDeleteCulture(culture.id);
    await expect(edit({ notes: "x" })).rejects.toThrow("culture not found");
    expect((await cultures.restoreCulture(culture.id)).deletedAt).toBeNull();
  });
});
