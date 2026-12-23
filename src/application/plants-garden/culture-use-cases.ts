import type {
  PlantsGardenCultureRepository,
  Unsubscribe,
} from "@/application/ports/plants-garden-culture-repository";
import type { PlantsGardenMilestoneRepository } from "@/application/ports/plants-garden-milestone-repository";
import type { MetaStore } from "@/application/ports/item-repository";
import type { IdGenerator } from "@/application/ports/id-generator";
import { createFitnessHlc } from "@/application/fitness/hlc";
import { localCalendarDate } from "@/application/fitness/today";
import { validateOccurredAtNotFuture } from "@/domain/plant-care-event";
import {
  milestoneOnDay,
  vegetableMilestoneSchema,
  type VegetableMilestone,
  type VegetableMilestoneType,
} from "@/domain/vegetable-milestone";
import {
  CULTURE_TITLE_MAX,
  vegetableCultureSchema,
  type VegetableCulture,
} from "@/domain/vegetable-culture";
import { createRowEdits, optionalText, type RowWrite } from "./row-edits";

export type CultureUseCasesDeps = {
  cultures: PlantsGardenCultureRepository;
  milestones: PlantsGardenMilestoneRepository;
  meta: MetaStore;
  idGenerator: IdGenerator;
  now: () => number;
};

export type CulturePatch = Partial<
  Pick<VegetableCulture, "title" | "locationNote" | "variety" | "notes">
>;

export type CultureUseCases = {
  listCultures(): Promise<VegetableCulture[]>;
  getCulture(id: string): Promise<VegetableCulture | undefined>;
  createCulture(input: { title: string }): Promise<VegetableCulture>;
  /** The contract of `PlantUseCases.editPlant`. */
  editCulture(
    id: string,
    change: (current: VegetableCulture) => CulturePatch,
  ): Promise<RowWrite<VegetableCulture>>;
  softDeleteCulture(id: string): Promise<VegetableCulture>;
  restoreCulture(id: string): Promise<VegetableCulture>;
  /** Calls `listener` after each change of the device's cultures, a pull included. */
  subscribe(listener: () => void): Unsubscribe;
  recordMilestone(input: {
    cultureId: string;
    milestoneType: VegetableMilestoneType;
    occurredAt: string;
    notes?: string | null;
  }): Promise<{ kind: "created" | "deduped"; milestone: VegetableMilestone }>;
  listMilestones(cultureId: string): Promise<VegetableMilestone[]>;
};

export function createCultureUseCases(deps: CultureUseCasesDeps): CultureUseCases {
  const hlc = createFitnessHlc(deps.meta, deps.idGenerator, deps.now);
  const rows = createRowEdits<VegetableCulture, CulturePatch>({
    store: deps.cultures,
    clean: ({ title, locationNote, variety, notes }) => ({
      ...(title === undefined ? {} : { title: title.trim() }),
      ...(locationNote === undefined ? {} : { locationNote: optionalText(locationNote) }),
      ...(variety === undefined ? {} : { variety: optionalText(variety) }),
      ...(notes === undefined ? {} : { notes: optionalText(notes) }),
    }),
    parse: (row) => vegetableCultureSchema.parse(row) as VegetableCulture,
    nextStamp: hlc.nextFieldStamp,
    now: deps.now,
    notFound: "culture not found",
  });

  return {
    listCultures: () => deps.cultures.list(),
    getCulture: (id) => deps.cultures.get(id),

    async createCulture(input) {
      const title = input.title.trim();
      if (title.length < 1 || title.length > CULTURE_TITLE_MAX)
        throw new Error("title length 1-500");
      const stamp = await hlc.nextFieldStamp();
      const culture = vegetableCultureSchema.parse({
        id: deps.idGenerator.newId(),
        title,
        locationNote: null,
        variety: null,
        notes: null,
        plantId: null,
        deletedAt: null,
        fieldsUpdatedAt: {
          title: stamp,
          locationNote: stamp,
          variety: stamp,
          notes: stamp,
          plantId: stamp,
        },
      }) as VegetableCulture;
      return deps.cultures.upsert(culture);
    },

    editCulture: rows.edit,
    softDeleteCulture: rows.remove,
    restoreCulture: rows.restore,
    subscribe: (listener) => deps.cultures.subscribe(listener),

    async recordMilestone(input) {
      const culture = await deps.cultures.get(input.cultureId);
      if (culture === undefined || culture.deletedAt !== null) throw new Error("culture not found");
      const today = localCalendarDate(deps.now());
      const dateErr = validateOccurredAtNotFuture(input.occurredAt, today);
      if (dateErr !== null) throw new Error(dateErr);
      const existing = await deps.milestones.listByCulture(input.cultureId);
      const dup = milestoneOnDay(existing, input.cultureId, input.milestoneType, input.occurredAt);
      if (dup !== undefined) return { kind: "deduped", milestone: dup };
      const stamp = await hlc.nextFieldStamp();
      const milestone = vegetableMilestoneSchema.parse({
        id: deps.idGenerator.newId(),
        cultureId: input.cultureId,
        milestoneType: input.milestoneType,
        occurredAt: input.occurredAt,
        notes: input.notes ?? null,
        deletedAt: null,
        fieldsUpdatedAt: {
          cultureId: stamp,
          milestoneType: stamp,
          occurredAt: stamp,
          notes: stamp,
        },
      }) as VegetableMilestone;
      const saved = await deps.milestones.upsert(milestone);
      return { kind: "created", milestone: saved };
    },

    listMilestones: (cultureId) => deps.milestones.listByCulture(cultureId),
  };
}
