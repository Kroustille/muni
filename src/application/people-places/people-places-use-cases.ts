import { createFitnessHlc } from "@/application/fitness/hlc";
import type { IdGenerator } from "@/application/ports/id-generator";
import type { MetaStore } from "@/application/ports/item-repository";
import type {
  PeoplePlacesLocalStores,
  Unsubscribe,
} from "@/application/ports/people-places-repositories";
import type { SyncedLocalStore } from "@/application/ports/memories-growth-repositories";
import { entityNameKey } from "@/domain/entity-name-key";
import { cleanEntityNote, PeoplePlacesError, type NamedEntity } from "@/domain/named-entity";
import { cleanPersonName, personSchema, type Person } from "@/domain/person";
import { cleanPlaceName, placeSchema, type Place } from "@/domain/place";
import { canonicalId } from "./resolve-merged";

/**
 * Personnes and Lieux (017 FR-001, FR-002, FR-014, FR-017): create from a name alone, find by
 * name, rename, note, soft delete with undo. IndexedDB is the source of truth; the composition
 * root wraps the writes so each one schedules a background sync.
 */

export type NamedEntityInput = { name: string; note?: string | null };

export type NamedEntityUseCases<T extends NamedEntity> = {
  /** Live entities, French order (`Intl.Collator("fr")`). */
  list(): Promise<T[]>;
  /** Every row, tombstones and merged ones included (link resolution, repair). */
  listAll(): Promise<T[]>;
  /** `undefined` when unknown or soft-deleted, unless `includeDeleted` (undo window). */
  get(id: string, options?: { includeDeleted?: boolean }): Promise<T | undefined>;
  /** The entity a reference to `id` shows: merges followed, tombstones kept. */
  resolve(id: string): Promise<T | undefined>;
  /** The live entity whose name equals `name` ignoring case, accents and spaces. */
  findByName(name: string): Promise<T | undefined>;
  create(input: NamedEntityInput): Promise<T>;
  /** That name's live entity, else a new one (« Nouvelle personne « … » », typed text on save). */
  findOrCreate(name: string): Promise<T>;
  rename(id: string, name: string): Promise<T>;
  setNote(id: string, note: string | null): Promise<T>;
  /** Soft delete; pair with `restore` for the undo toast. Links stay and show « supprimé ». */
  remove(id: string): Promise<T>;
  restore(id: string): Promise<T>;
  /** Retires `id` into `intoId` (merge, FR-015): soft-deleted, pointing to the survivor. */
  markMerged(id: string, intoId: string): Promise<T>;
  /** Brings back the survivor of opposite merges made on two devices (cycle repair). */
  unmerge(id: string): Promise<T>;
  subscribe(listener: () => void): Unsubscribe;
};

export type PeoplePlacesUseCases = {
  people: NamedEntityUseCases<Person>;
  places: NamedEntityUseCases<Place>;
};

export type PeoplePlacesUseCasesDeps = {
  stores: PeoplePlacesLocalStores;
  meta: MetaStore;
  idGenerator: IdGenerator;
  now: () => number;
};

const COLLATOR = new Intl.Collator("fr", { sensitivity: "base", numeric: true });

export const compareByName = (a: { name: string }, b: { name: string }): number =>
  COLLATOR.compare(a.name, b.name) || a.name.localeCompare(b.name, "fr");

type Editable = "name" | "note" | "deletedAt" | "mergedIntoId";

function createEntityUseCases<T extends NamedEntity>(
  store: SyncedLocalStore<T>,
  model: { cleanName(raw: string): string; parse(row: unknown): T },
  stamp: () => Promise<string>,
  deps: Pick<PeoplePlacesUseCasesDeps, "idGenerator" | "now">,
): NamedEntityUseCases<T> {
  const live = async () =>
    (await store.list(true)).filter((row) => row.deletedAt === null).sort(compareByName);

  async function requireRow(id: string): Promise<T> {
    const row = await store.get(id);
    if (row === undefined) throw new PeoplePlacesError("not_found");
    return row;
  }

  async function requireLive(id: string): Promise<T> {
    const row = await requireRow(id);
    if (row.deletedAt !== null) throw new PeoplePlacesError("not_found");
    return row;
  }

  /** Writes only the fields whose value changed, each with a fresh HLC stamp. */
  async function applyChanges(current: T, changes: Partial<Pick<T, Editable>>): Promise<T> {
    const changed = (Object.keys(changes) as Editable[]).filter(
      (field) => changes[field] !== current[field],
    );
    if (changed.length === 0) return current;
    const fieldStamp = await stamp();
    return store.upsert(
      model.parse({
        ...current,
        ...Object.fromEntries(changed.map((field) => [field, changes[field]])),
        fieldsUpdatedAt: {
          ...current.fieldsUpdatedAt,
          ...Object.fromEntries(changed.map((field) => [field, fieldStamp])),
        },
      }),
    );
  }

  const findByName = async (name: string): Promise<T | undefined> => {
    const key = entityNameKey(name);
    if (key === "") return undefined;
    return (await live()).find((row) => entityNameKey(row.name) === key);
  };

  const create = async (input: NamedEntityInput): Promise<T> => {
    const name = model.cleanName(input.name);
    const note = cleanEntityNote(input.note);
    const fieldStamp = await stamp();
    return store.upsert(
      model.parse({
        id: deps.idGenerator.newId(),
        name,
        note,
        mergedIntoId: null,
        createdAt: new Date(deps.now()).toISOString(),
        deletedAt: null,
        fieldsUpdatedAt: {
          name: fieldStamp,
          note: fieldStamp,
          mergedIntoId: fieldStamp,
          deletedAt: fieldStamp,
        },
      }),
    );
  };

  return {
    list: live,
    listAll: () => store.list(true),

    async get(id, options = {}) {
      const row = await store.get(id);
      if (row === undefined) return undefined;
      return row.deletedAt === null || options.includeDeleted ? row : undefined;
    },

    async resolve(id) {
      const rows = await store.list(true);
      const byId = new Map(rows.map((row) => [row.id, row]));
      return byId.get(canonicalId(id, byId));
    },

    findByName,
    create,

    async findOrCreate(name) {
      return (await findByName(name)) ?? create({ name });
    },

    async rename(id, name) {
      return applyChanges(await requireLive(id), {
        name: model.cleanName(name),
      } as Partial<Pick<T, Editable>>);
    },

    async setNote(id, note) {
      return applyChanges(await requireLive(id), {
        note: cleanEntityNote(note),
      } as Partial<Pick<T, Editable>>);
    },

    async remove(id) {
      const current = await requireRow(id);
      if (current.deletedAt !== null) return current;
      return applyChanges(current, {
        deletedAt: new Date(deps.now()).toISOString(),
      } as Partial<Pick<T, Editable>>);
    },

    async restore(id) {
      const current = await requireRow(id);
      if (current.deletedAt === null) return current;
      return applyChanges(current, { deletedAt: null } as Partial<Pick<T, Editable>>);
    },

    async markMerged(id, intoId) {
      if (id === intoId) throw new PeoplePlacesError("merge_self");
      const current = await requireRow(id);
      return applyChanges(current, {
        mergedIntoId: intoId,
        deletedAt: current.deletedAt ?? new Date(deps.now()).toISOString(),
      } as Partial<Pick<T, Editable>>);
    },

    async unmerge(id) {
      return applyChanges(await requireRow(id), {
        mergedIntoId: null,
        deletedAt: null,
      } as Partial<Pick<T, Editable>>);
    },

    subscribe: (listener) => store.subscribe(listener),
  };
}

export function createPeoplePlacesUseCases(deps: PeoplePlacesUseCasesDeps): PeoplePlacesUseCases {
  const hlc = createFitnessHlc(deps.meta, deps.idGenerator, deps.now);
  const stamp = () => hlc.nextFieldStamp();
  return {
    people: createEntityUseCases<Person>(
      deps.stores.persons,
      { cleanName: cleanPersonName, parse: (row) => personSchema.parse(row) },
      stamp,
      deps,
    ),
    places: createEntityUseCases<Place>(
      deps.stores.places,
      { cleanName: cleanPlaceName, parse: (row) => placeSchema.parse(row) },
      stamp,
      deps,
    ),
  };
}
