import type {
  PlantsGardenPlantRepository,
  Unsubscribe,
} from "@/application/ports/plants-garden-plant-repository";
import type { MetaStore } from "@/application/ports/item-repository";
import type { IdGenerator } from "@/application/ports/id-generator";
import { createFitnessHlc } from "@/application/fitness/hlc";
import { localCalendarDate } from "@/application/fitness/today";
import { plantSchema, validatePlantTitle, type Plant } from "@/domain/plant";
import { createRowEdits, optionalText, type RowWrite } from "./row-edits";

export type PlantUseCasesDeps = {
  plants: PlantsGardenPlantRepository;
  meta: MetaStore;
  idGenerator: IdGenerator;
  now: () => number;
};

export type PlantPatch = Partial<Pick<Plant, "title" | "locationTag" | "notes" | "seasonalHints">>;

export type PlantUseCases = {
  listPlants(): Promise<Plant[]>;
  getPlant(id: string): Promise<Plant | undefined>;
  createPlant(input: { title: string }): Promise<Plant>;
  /**
   * Changes a live plant as it is now and returns the row it replaced (028: « Annuler » puts it
   * back). `change` may run twice and must not await: keep it a pure function. When nothing
   * changed, nothing is written and `after` is `before`.
   */
  editPlant(id: string, change: (current: Plant) => PlantPatch): Promise<RowWrite<Plant>>;
  softDeletePlant(id: string): Promise<Plant>;
  restorePlant(id: string): Promise<Plant>;
  /** Calls `listener` after each change of the device's plants, a pull included. */
  subscribe(listener: () => void): Unsubscribe;
};

export function createPlantUseCases(deps: PlantUseCasesDeps): PlantUseCases {
  const hlc = createFitnessHlc(deps.meta, deps.idGenerator, deps.now);
  const rows = createRowEdits<Plant, PlantPatch>({
    store: deps.plants,
    clean: ({ title, locationTag, notes, seasonalHints }) => ({
      ...(title === undefined ? {} : { title: title.trim() }),
      ...(locationTag === undefined ? {} : { locationTag }),
      ...(notes === undefined ? {} : { notes: optionalText(notes) }),
      ...(seasonalHints === undefined ? {} : { seasonalHints }),
    }),
    parse: (row) => plantSchema.parse(row) as Plant,
    nextStamp: hlc.nextFieldStamp,
    now: deps.now,
    notFound: "plant not found",
  });

  return {
    listPlants: () => deps.plants.list(),
    getPlant: (id) => deps.plants.get(id),

    async createPlant(input) {
      const titleErr = validatePlantTitle(input.title);
      if (titleErr !== null) throw new Error(titleErr);
      const stamp = await hlc.nextFieldStamp();
      const plant = plantSchema.parse({
        id: deps.idGenerator.newId(),
        title: input.title.trim(),
        locationTag: "indoor",
        notes: null,
        careProfileId: null,
        seasonalHints: [],
        deletedAt: null,
        fieldsUpdatedAt: {
          title: stamp,
          locationTag: stamp,
          notes: stamp,
          careProfileId: stamp,
          seasonalHints: stamp,
        },
      }) as Plant;
      return deps.plants.upsert(plant);
    },

    editPlant: rows.edit,
    softDeletePlant: rows.remove,
    restorePlant: rows.restore,

    subscribe: (listener) => deps.plants.subscribe(listener),
  };
}

export function formatLastWateredLabel(
  lastDate: string | null,
  today: string = localCalendarDate(),
): string {
  if (lastDate === null) return "—";
  return lastDate === today ? "aujourd'hui" : lastDate;
}
