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

/** What it doesn't name stays. */
export type NamedEntityPatch = Partial<Pick<NamedEntity, "name" | "note">>;

export type NamedEntityWrite<T extends NamedEntity> = { before: T; after: T };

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
  /**
   * Changes a live entity as it is now, in the transaction that queues it, and returns the row it
   * replaced (028: « Annuler » puts it back). `change` may run twice and must not await: keep it a
   * pure function. When nothing changed, nothing is written and `after` is `before`.
   */
  edit(id: string, change: (current: T) => NamedEntityPatch): Promise<NamedEntityWrite<T>>;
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
type EntityFields = Partial<Pick<NamedEntity, Editable>>;

const changedFields = (current: NamedEntity, fields: EntityFields): Editable[] =>
  (Object.keys(fields) as Editable[]).filter((field) => fields[field] !== current[field]);

type Serialized = <R>(task: () => Promise<R>) => Promise<R>;

/** One write at a time on this page: the stamps follow the order of the gestures. */
function createQueue(): Serialized {
  let queue: Promise<unknown> = Promise.resolve();
  return (task) => {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  };
}

function createEntityUseCases<T extends NamedEntity>(
  store: SyncedLocalStore<T>,
  model: { cleanName(raw: string): string; parse(row: unknown): T },
  stamp: () => Promise<string>,
  serialized: Serialized,
  deps: Pick<PeoplePlacesUseCasesDeps, "idGenerator" | "now">,
): NamedEntityUseCases<T> {
  const live = async () =>
    (await store.list(true)).filter((row) => row.deletedAt === null).sort(compareByName);

  /** Writes only the fields whose value changed, each with a fresh HLC stamp. */
  function withChanges(current: T, fields: EntityFields, fieldStamp: string): T | null {
    const changed = changedFields(current, fields);
    if (changed.length === 0) return null;
    return model.parse({
      ...current,
      ...Object.fromEntries(changed.map((field) => [field, fields[field]])),
      fieldsUpdatedAt: {
        ...current.fieldsUpdatedAt,
        ...Object.fromEntries(changed.map((field) => [field, fieldStamp])),
      },
    });
  }

  /**
   * Every write to an existing row, as `souvenir-use-cases.ts` does: the first read draws no stamp
   * when nothing changes, then the store's transaction applies `fieldsOf` again to the row as it is
   * then, so what a sync or another tab wrote meanwhile stays.
   */
  const write = (
    id: string,
    fieldsOf: (current: T) => EntityFields,
  ): Promise<NamedEntityWrite<T>> =>
    serialized(async () => {
      const seen = await store.get(id);
      if (seen === undefined) throw new PeoplePlacesError("not_found");
      if (changedFields(seen, fieldsOf(seen)).length === 0) return { before: seen, after: seen };
      const fieldStamp = await stamp();
      const written = await store.update(id, (current) =>
        withChanges(current, fieldsOf(current), fieldStamp),
      );
      if (written === undefined) throw new PeoplePlacesError("not_found");
      return written;
    });

  const edit: NamedEntityUseCases<T>["edit"] = (id, change) =>
    write(id, (current) => {
      if (current.deletedAt !== null) throw new PeoplePlacesError("not_found");
      const { name, note } = change(current);
      return {
        ...(name === undefined ? {} : { name: model.cleanName(name) }),
        ...(note === undefined ? {} : { note: cleanEntityNote(note) }),
      };
    });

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

    edit,

    rename: async (id, name) => (await edit(id, () => ({ name }))).after,

    setNote: async (id, note) => (await edit(id, () => ({ note }))).after,

    async remove(id) {
      const deletedAt = new Date(deps.now()).toISOString();
      const { after } = await write(id, (current) =>
        current.deletedAt === null ? { deletedAt } : {},
      );
      return after;
    },

    restore: async (id) => (await write(id, () => ({ deletedAt: null }))).after,

    async markMerged(id, intoId) {
      if (id === intoId) throw new PeoplePlacesError("merge_self");
      const mergedAt = new Date(deps.now()).toISOString();
      const { after } = await write(id, (current) => ({
        mergedIntoId: intoId,
        deletedAt: current.deletedAt ?? mergedAt,
      }));
      return after;
    },

    unmerge: async (id) => (await write(id, () => ({ mergedIntoId: null, deletedAt: null }))).after,

    subscribe: (listener) => store.subscribe(listener),
  };
}

export function createPeoplePlacesUseCases(deps: PeoplePlacesUseCasesDeps): PeoplePlacesUseCases {
  const hlc = createFitnessHlc(deps.meta, deps.idGenerator, deps.now);
  const stamp = () => hlc.nextFieldStamp();
  const serialized = createQueue();
  return {
    people: createEntityUseCases<Person>(
      deps.stores.persons,
      { cleanName: cleanPersonName, parse: (row) => personSchema.parse(row) },
      stamp,
      serialized,
      deps,
    ),
    places: createEntityUseCases<Place>(
      deps.stores.places,
      { cleanName: cleanPlaceName, parse: (row) => placeSchema.parse(row) },
      stamp,
      serialized,
      deps,
    ),
  };
}
