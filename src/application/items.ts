import { formatHlc, parseHlc, receiveHlc, tickHlc, type Hlc } from "../domain/clock";
import {
  ITEM_TYPES,
  SHOPPING_QUANTITY_FIELDS,
  itemToWire,
  newItem,
  updateItem as applyPatch,
  wireToItem,
  type Item,
  type ItemPatch,
  type ItemStatus,
  type ItemType,
  type ItemWire,
  type NewItemInput,
} from "../domain/item";
import { finishDateIsAfter } from "../domain/item-finish";
import {
  completeShoppingQuantityPatch,
  shoppingQuantityChanges,
} from "../domain/shopping/item-quantity";
import { DEFAULT_LIST_SORT, type ListSort, sortItemsForList } from "../domain/list-sort";
import { localCalendarDate } from "../domain/music-practice-dates";
import { holdsUnsyncedChanges, merge } from "../domain/merge";
import { resolveRemoteWire } from "./sync/remote-rows";
import {
  libraryOverview,
  type LibraryOverview,
  type LibraryOverviewOptions,
} from "./library/library-overview";
import { normalizeText } from "../domain/text";
import { readingActivityFieldStamps } from "./books/reading-activity";
import { DEFAULT_ACTIVITY_TIMEZONE, toLocalDateKey } from "./shared/activity-days";
import { watchActivityFieldStamps } from "./movies/watch-activity";
import { createUpsertBookFromCatalog } from "./books/upsert-from-catalog";
import type { UpsertBookFromCatalogInput } from "./books/upsert-from-catalog";
import { createUpsertMovieFromCatalog } from "./movies/upsert-from-catalog";
import type { UpsertMovieFromCatalogInput } from "./movies/upsert-from-catalog";
import {
  createUpsertMusicArtistFromCatalog,
  createUpsertMusicTrackFromCatalog,
} from "./music/upsert-from-catalog";
import type {
  UpsertMusicArtistFromCatalogInput,
  UpsertMusicTrackFromCatalogInput,
} from "./music/upsert-from-catalog";
import type { IdGenerator } from "./ports/id-generator";
import type { ItemRepository, Unsubscribe } from "./ports/item-repository";
import type { ReadingDayChange } from "./ports/reading-days-repositories";
import {
  markChange,
  readingDaysOfCreate,
  readingDaysOfWrite,
  type ReadingWrite,
} from "./reading-days/item-write-days";
import type { CookbookUseCases } from "./cookbooks/cookbook-use-cases";

export type RecipeSourcePayload = {
  cookbookId: string | null;
  sourcePage: string | null;
  pendingCookbookTitle?: string | null;
  cookbookAuthor?: string | null;
  cookbookIsbn?: string | null;
};

export type CreateItemExtra = Partial<Omit<NewItemInput, "id" | "type" | "title" | "createdAt">> & {
  recipeSource?: RecipeSourcePayload;
};

export type ItemUseCasesDeps = {
  repository: ItemRepository;
  idGenerator: IdGenerator;
  now: () => number;
  cookbooks?: CookbookUseCases;
  /**
   * 026: a book's new page records its reading day in the item's own write, and
   * `ItemWriteOptions.reading` applies. Without it, no write touches the reading days.
   */
  recordsReadingDays?: boolean;
};

export type ItemWriteOptions = {
  /**
   * 021 (FR-014): stamp every field of the patch with one stamp, even one whose value did not
   * change, so LWW resolves them from the same write (an idea's title and text). Nothing is
   * written when no field changed.
   */
  stampTogether?: boolean;
  /** 026: what the gesture says of the book's reading days (ignored for other items). */
  reading?: ReadingWrite;
};

type ItemEdit = { before: Item; after: Item };

export type ItemUseCases = {
  createItem(type: ItemType, title: string, extra?: CreateItemExtra): Promise<Item>;
  updateItem(id: string, patch: ItemPatch, options?: ItemWriteOptions): Promise<Item>;
  /**
   * 028: `updateItem` with a patch computed from what the item holds at the write; returns the
   * row it replaced (« Annuler » puts it back). When no field changed, `after` is `before`.
   */
  editItem(
    id: string,
    change: (current: Item) => ItemPatch,
    options?: Pick<ItemWriteOptions, "reading">,
  ): Promise<ItemEdit>;
  deleteItem(id: string): Promise<void>;
  restoreItem(id: string): Promise<void>;
  getItem(id: string): Promise<Item | undefined>;
  listItems(type: ItemType, options?: { status?: ItemStatus; sort?: ListSort }): Promise<Item[]>;
  counts(): Promise<Record<ItemType, number>>;
  /** Per-list counts behind the Bibliothèque status lines (016). */
  libraryOverview(options?: LibraryOverviewOptions): Promise<LibraryOverview>;
  recent(limit: number): Promise<Item[]>;
  subscribe(listener: () => void): Unsubscribe;
  applyRemote(rows: ItemWire[]): Promise<void>;
  upsertBookFromCatalog(input: UpsertBookFromCatalogInput): Promise<Item>;
  upsertMovieFromCatalog(input: UpsertMovieFromCatalogInput): Promise<Item>;
  upsertMusicArtistFromCatalog(input: UpsertMusicArtistFromCatalogInput): Promise<Item>;
  upsertMusicTrackFromCatalog(input: UpsertMusicTrackFromCatalogInput): Promise<Item>;
  musicArtistSuggestions(prefix: string): Promise<string[]>;
  createRecipe(
    title: string,
    extra?: Omit<CreateItemExtra, "recipeSource">,
    source?: RecipeSourcePayload,
  ): Promise<Item>;
  updateRecipe(id: string, patch: ItemPatch, source?: RecipeSourcePayload): Promise<Item>;
};

const ITEM_CODEC = {
  toWire: (item: Item) => itemToWire(item),
  fromWire: wireToItem,
  merge,
  holdsUnsynced: holdsUnsyncedChanges,
};

/** `put` options; `readingDays` is only named when there is something to write. */
const queued = (readingDays: readonly ReadingDayChange[]) =>
  readingDays.length === 0 ? { enqueue: true } : { enqueue: true, readingDays };

const byNewest = (a: Item, b: Item): number =>
  a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;

/**
 * « Terminé quand ? » never accepts a day after today: the later of the device's day and the
 * récap one (writers use either), so a finish written « Aujourd'hui » always passes.
 */
function assertFinishDaysNotFuture(fields: Partial<Item>, nowMs: number): void {
  const zoned = toLocalDateKey(new Date(nowMs).toISOString(), DEFAULT_ACTIVITY_TIMEZONE);
  const local = localCalendarDate(nowMs);
  const latest = zoned !== null && zoned > local ? zoned : local;
  for (const field of ["finishedOn", "watchedAt"] as const) {
    const day = fields[field];
    if (typeof day === "string" && finishDateIsAfter(day, latest)) {
      throw new Error(`${field} must not be in the future`);
    }
  }
}

const sameValue = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

type StampedGroup = {
  type: ItemType;
  fields: readonly (keyof Item)[];
  /** The whole group's values for a write naming `fields` of it (`current` is null on create). */
  complete(current: Item | null, fields: Partial<Item>): Partial<Item>;
  /**
   * Whether the group's values `whole` change what `current` holds as the group reads it, not
   * field by field: a shopping line whose text an older build wrote last reads its quantity
   * from the text (D5), and « 500 g » and « 500 G » hold the same quantity.
   */
  changes(current: Item, whole: Partial<Item>): boolean;
};

/**
 * Fields always written together with one stamp, whatever the caller passes (025 plan D3): a
 * create or patch touching any of them writes and stamps them all, so concurrent edits win
 * together (FR-030). A form save that changes only the unit still stamps the whole quantity.
 */
const STAMPED_TOGETHER: readonly StampedGroup[] = [
  {
    type: "shopping",
    fields: SHOPPING_QUANTITY_FIELDS,
    complete: completeShoppingQuantityPatch,
    changes: shoppingQuantityChanges,
  },
];

const pickFields = (source: Partial<Item>, fields: readonly (keyof Item)[]): Partial<Item> =>
  Object.fromEntries(
    fields.filter((field) => source[field] !== undefined).map((field) => [field, source[field]]),
  );

/** `keys`, plus every field of a group one of them belongs to (the stamps of a create). */
function withGroupKeys(type: ItemType, keys: string[]): string[] {
  const result = new Set(keys);
  for (const group of STAMPED_TOGETHER) {
    if (group.type === type && group.fields.some((field) => result.has(field))) {
      for (const field of group.fields) result.add(field);
    }
  }
  return [...result];
}

/** The fields of `extra` plus every group a create names with a value (`createItem`). */
function withCreatedGroups<T extends Partial<Item>>(type: ItemType, extra: T): T {
  let result = extra;
  for (const group of STAMPED_TOGETHER) {
    if (group.type !== type) continue;
    const named = pickFields(extra, group.fields);
    if (!Object.values(named).some((value) => value !== null)) continue;
    result = { ...result, ...group.complete(null, named) };
  }
  return result;
}

export function createItemUseCases({
  repository,
  idGenerator,
  now,
  cookbooks,
  recordsReadingDays = false,
}: ItemUseCasesDeps): ItemUseCases {
  let queue: Promise<unknown> = Promise.resolve();
  const serialized = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  };

  async function deviceId(): Promise<string> {
    const existing = await repository.meta.get("deviceId");
    if (existing !== undefined) return existing;
    const created = idGenerator.newId();
    await repository.meta.set("deviceId", created);
    return created;
  }

  async function loadClock(): Promise<Hlc | null> {
    const state = await repository.meta.get("hlcState");
    return state === undefined ? null : parseHlc(state);
  }

  async function nextStamp(): Promise<string> {
    const next = tickHlc(await loadClock(), await deviceId(), now());
    const stamp = formatHlc(next);
    await repository.meta.set("hlcState", stamp);
    return stamp;
  }

  async function requireItem(id: string): Promise<Item> {
    const item = await repository.get(id);
    if (item === undefined) throw new Error(`Unknown item: ${id}`);
    return item;
  }

  const upsertBookFromCatalog = createUpsertBookFromCatalog({
    repository,
    idGenerator,
    now,
  });

  const upsertMovieFromCatalog = createUpsertMovieFromCatalog({
    repository,
    idGenerator,
    now,
  });

  const upsertMusicArtistFromCatalog = createUpsertMusicArtistFromCatalog({
    repository,
    idGenerator,
    now,
  });

  const upsertMusicTrackFromCatalog = createUpsertMusicTrackFromCatalog({
    repository,
    idGenerator,
    now,
  });

  async function writeItem(
    id: string,
    change: (current: Item) => ItemPatch,
    options: ItemWriteOptions = {},
  ): Promise<ItemEdit> {
    const current = await requireItem(id);
    const fields = { ...change(current) };
    delete fields.fieldsUpdatedAt;
    let defined = Object.entries(fields).filter(([, value]) => value !== undefined);
    let changedOnly = defined.filter(
      ([key, value]) => !sameValue(value, current[key as keyof Item]),
    );
    // A group is written whole, or not at all when its values hold what the line holds.
    for (const group of STAMPED_TOGETHER) {
      const named = pickFields(fields, group.fields);
      if (group.type !== current.type || Object.keys(named).length === 0) continue;
      const whole = group.complete(current, named);
      const inGroup = ([key]: [string, unknown]) =>
        (group.fields as readonly string[]).includes(key);
      defined = defined.filter((entry) => !inGroup(entry));
      changedOnly = changedOnly.filter((entry) => !inGroup(entry));
      for (const field of group.fields) delete (fields as Partial<Item>)[field];
      if (!options.stampTogether && !group.changes(current, whole)) continue;
      defined.push(...Object.entries(whole));
      changedOnly.push(...Object.entries(whole));
      Object.assign(fields, whole);
    }
    const reading = recordsReadingDays && current.type === "book" ? options.reading : undefined;
    if (changedOnly.length === 0) {
      if (reading !== undefined && reading.kind !== "undo") {
        const readingDays = await Promise.all(markChange(id, reading, await nextStamp()));
        await repository.put(current, { enqueue: false, readingDays });
      }
      const unchanged = applyPatch(current, {});
      return { before: unchanged, after: unchanged };
    }
    const changed = options.stampTogether ? defined : changedOnly;
    applyPatch(current, fields);
    assertFinishDaysNotFuture(Object.fromEntries(changed) as Partial<Item>, now());
    const stamp = await nextStamp();
    const patchFields = Object.fromEntries(changed) as ItemPatch;
    const activityStamps = {
      ...readingActivityFieldStamps(current, patchFields, stamp),
      ...watchActivityFieldStamps(current, patchFields, stamp),
    };
    const updated = applyPatch(current, {
      ...patchFields,
      fieldsUpdatedAt: {
        ...Object.fromEntries(changed.map(([key]) => [key, stamp])),
        ...activityStamps,
      },
    });
    const readingDays = recordsReadingDays
      ? await readingDaysOfWrite({ before: current, after: updated, stamp, reading, nextStamp })
      : [];
    await repository.put(updated, queued(readingDays));
    return { before: current, after: updated };
  }

  const patchItem = async (
    id: string,
    patch: ItemPatch,
    options?: ItemWriteOptions,
  ): Promise<Item> => (await writeItem(id, () => patch, options)).after;

  async function resolveRecipeSource(
    source: RecipeSourcePayload | undefined,
  ): Promise<{ cookbookId: string | null; sourcePage: string | null }> {
    if (source === undefined || cookbooks === undefined) {
      return { cookbookId: null, sourcePage: null };
    }
    let cookbookId = source.cookbookId;
    let sourcePage = source.sourcePage?.trim() ? source.sourcePage.trim() : null;

    if (source.pendingCookbookTitle?.trim()) {
      const created = await cookbooks.upsertCookbook({
        title: source.pendingCookbookTitle.trim(),
        author: source.cookbookAuthor ?? null,
        isbn: source.cookbookIsbn ?? null,
      });
      cookbookId = created.id;
    } else if (
      cookbookId &&
      (source.cookbookAuthor !== undefined || source.cookbookIsbn !== undefined)
    ) {
      const existing = await cookbooks.getCookbook(cookbookId);
      if (existing !== undefined) {
        await cookbooks.upsertCookbook({
          id: cookbookId,
          title: existing.title,
          author: source.cookbookAuthor !== undefined ? source.cookbookAuthor : existing.author,
          isbn: source.cookbookIsbn !== undefined ? source.cookbookIsbn : existing.isbn,
        });
      }
    }

    if (!cookbookId) sourcePage = null;
    return { cookbookId, sourcePage };
  }

  return {
    createItem: (type, title, extra = {}) =>
      serialized(async () => {
        const { recipeSource, ...rest } = extra;
        let itemExtra = withCreatedGroups(type, rest);
        if (type === "recipe") {
          const sourceFields = await resolveRecipeSource(recipeSource);
          itemExtra = { ...itemExtra, ...sourceFields };
        }
        const createdAt = new Date(now()).toISOString();
        const item = newItem({ ...itemExtra, id: idGenerator.newId(), type, title, createdAt });
        assertFinishDaysNotFuture(itemExtra, now());
        const stamp = await nextStamp();
        const provided = withGroupKeys(
          type,
          Object.entries(itemExtra)
            .filter(([, value]) => value !== undefined && value !== null)
            .map(([key]) => key),
        );
        const stamped: Item = {
          ...item,
          fieldsUpdatedAt: Object.fromEntries(["title", ...provided].map((key) => [key, stamp])),
        };
        const readingDays = recordsReadingDays ? await readingDaysOfCreate(stamped) : [];
        await repository.put(stamped, queued(readingDays));
        return stamped;
      }),

    updateItem: (id, patch, options) => serialized(() => patchItem(id, patch, options)),

    editItem: (id, change, options) => serialized(() => writeItem(id, change, options)),

    createRecipe: (title, extra = {}, source) =>
      serialized(async () => {
        const sourceFields = await resolveRecipeSource(source);
        const createdAt = new Date(now()).toISOString();
        const item = newItem({
          ...extra,
          ...sourceFields,
          id: idGenerator.newId(),
          type: "recipe",
          title,
          createdAt,
        });
        const stamp = await nextStamp();
        const provided = Object.entries({ ...extra, ...sourceFields })
          .filter(([, value]) => value !== undefined && value !== null)
          .map(([key]) => key);
        const stamped: Item = {
          ...item,
          fieldsUpdatedAt: Object.fromEntries(["title", ...provided].map((key) => [key, stamp])),
        };
        await repository.put(stamped, { enqueue: true });
        return stamped;
      }),

    updateRecipe: (id, patch, source) =>
      serialized(async () => {
        const sourceFields = await resolveRecipeSource(source);
        const mergedPatch =
          source === undefined
            ? patch
            : {
                ...patch,
                cookbookId: sourceFields.cookbookId,
                sourcePage: sourceFields.sourcePage,
              };
        return patchItem(id, mergedPatch);
      }),

    deleteItem: (id) =>
      serialized(async () => {
        await requireItem(id);
        await patchItem(id, { deletedAt: new Date(now()).toISOString() });
      }),

    restoreItem: (id) =>
      serialized(async () => {
        await requireItem(id);
        await patchItem(id, { deletedAt: null });
      }),

    getItem: (id) => repository.get(id),

    listItems: async (type, options = {}) => {
      const rows = await repository.query({ type, status: options.status });
      return sortItemsForList(rows, options.sort ?? DEFAULT_LIST_SORT);
    },

    counts: async () => {
      const result = Object.fromEntries(ITEM_TYPES.map((type) => [type, 0])) as Record<
        ItemType,
        number
      >;
      for (const item of await repository.query()) result[item.type] += 1;
      return result;
    },

    libraryOverview: async (options) => libraryOverview(await repository.query(), options),

    recent: async (limit) => (await repository.query()).sort(byNewest).slice(0, Math.max(0, limit)),

    subscribe: (listener) => repository.subscribe(listener),

    upsertBookFromCatalog: (input) => serialized(() => upsertBookFromCatalog(input)),

    upsertMovieFromCatalog: (input) => serialized(() => upsertMovieFromCatalog(input)),

    upsertMusicArtistFromCatalog: (input) => serialized(() => upsertMusicArtistFromCatalog(input)),

    upsertMusicTrackFromCatalog: (input) => serialized(() => upsertMusicTrackFromCatalog(input)),

    musicArtistSuggestions: async (prefix) => {
      const wanted = normalizeText(prefix);
      const seen = new Map<string, string>();
      for (const item of await repository.query({ type: "music_artist" })) {
        if (item.deletedAt !== null) continue;
        const title = item.title;
        if (!normalizeText(title).startsWith(wanted)) continue;
        if (!seen.has(title)) seen.set(title, title);
      }
      return [...seen.values()].sort((a, b) => a.localeCompare(b, "fr"));
    },

    applyRemote: (rows) =>
      serialized(async () => {
        const id = await deviceId();
        let clock = await loadClock();
        for (const remote of rows) {
          for (const stamp of Object.values(remote.fields_updated_at)) {
            clock = receiveHlc(clock, stamp, id, now());
          }
          // An item edited here since its last push keeps those edits and stays queued.
          await repository.resolveRemote(remote.id, (local) =>
            resolveRemoteWire(ITEM_CODEC, local, remote),
          );
        }
        if (clock !== null) await repository.meta.set("hlcState", formatHlc(clock));
      }),
  };
}
