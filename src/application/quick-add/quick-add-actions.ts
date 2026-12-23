import type { IdeaUseCases } from "@/application/ideas/idea-use-cases";
import type { ItemUseCases } from "@/application/items";
import type { ProjectIdeaUseCases } from "@/application/project-ideas/project-idea-use-cases";
import type { BookCatalogHit } from "@/application/ports/book-catalog-lookup";
import { DEFAULT_ACTIVITY_TIMEZONE, toLocalDateKey } from "@/application/shared/activity-days";
import {
  createShoppingAdd,
  type ShoppingAddResult,
  type ShoppingAddUseCases,
} from "@/application/shopping/shopping-add";
import { ideaTextIssue } from "@/domain/ideas/idea-text";
import type { Item, ItemStatus, ItemType, MediaKind } from "@/domain/item";
import {
  finishDateChoiceOf,
  finishDateForStatus,
  finishDatePatch,
  type FinishDateChoice,
} from "@/domain/item-finish";
import type { ShoppingQuantity } from "@/domain/shopping/quantity";
import { readTypedProduct } from "@/domain/shopping/quantity-text";
import { isWishlistItemType } from "@/domain/wishlist";

import type { QuickAddCatalogPort } from "./quick-add-catalog";
import { splitTrackQuery, trimQuery, type CatalogHit, type ManualKind } from "./quick-add-query";

/**
 * Souvenir creation for quick-add's « Souvenir » chip and row (015 FR-001, today's date).
 * Implemented by 015's souvenir use cases (T1521); when absent, quick-add hides souvenirs.
 */
export type QuickAddSouvenirPort = {
  createSouvenir(input: { title: string; occurredOn: string }): Promise<{ id: string }>;
  /** « Avec qui ? » (017 T1748): links a person to the souvenir just added. */
  addSouvenirLink?(id: string, link: { kind: "person"; id: string }): Promise<unknown>;
};

/** People for « Avec qui ? » (017 FR-027): that name's person, else a new one. */
export type QuickAddPeoplePort = {
  findOrCreate(name: string): Promise<{ id: string; name: string }>;
};

/** « Conseillé par… » under a book: a picked person, or text typed without picking. */
export type QuickAddRecommender = { personId: string | null; name: string };

/** A person picked in « Avec qui ? », or a name typed for « Nouvelle personne « … » ». */
export type QuickAddPersonPick = { id: string; name: string } | { name: string };

/** Idea capture for the « Idée » chip and row (021 US1): the raw text, normalised on save. */
export type QuickAddIdeaPort = Pick<IdeaUseCases, "createIdea">;

/** 024: the « Idée » chip's « Projet » files the idea under a code project. */
export type QuickAddProjectIdeaPort = Pick<ProjectIdeaUseCases, "addProjectIdea">;

/** The « Projet » chosen on the « Idée » chip; none (or null) is a free idea. */
export type QuickAddIdeaOptions = { projectId?: string | null };

export type QuickAddItemPort = Pick<
  ItemUseCases,
  | "createItem"
  | "createRecipe"
  | "updateItem"
  | "upsertBookFromCatalog"
  | "upsertMovieFromCatalog"
  | "upsertMusicArtistFromCatalog"
  | "upsertMusicTrackFromCatalog"
>;

/** 025: « Ajouter aux courses » creates, merges or revives a line (FR-017–019). */
export type QuickAddShoppingPort = Pick<ShoppingAddUseCases, "addShoppingProduct">;

/**
 * How long an add waits for the full record of a hit. The hit is enough to save: a slow catalog
 * must never hold the add (X1), it only costs the details.
 */
export const DETAIL_PATIENCE_MS = 4000;

/** `task`'s answer, or null when it fails or takes longer than the patience. */
async function patiently<T>(task: (signal: AbortSignal) => Promise<T | null>): Promise<T | null> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      resolve(null);
      controller.abort();
    }, DETAIL_PATIENCE_MS);
  });
  try {
    return await Promise.race([task(controller.signal), tooLong]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export type QuickAddActionsDeps = {
  items: QuickAddItemPort;
  /** 025: the shopping add path; without it, every course is a new line. */
  shopping?: QuickAddShoppingPort;
  catalog: Pick<QuickAddCatalogPort, "lookupIsbn" | "movieDetail">;
  souvenirs?: QuickAddSouvenirPort;
  ideas?: QuickAddIdeaPort;
  /** 024: ideas filed under a code project from the « Idée » chip. */
  projectIdeas?: QuickAddProjectIdeaPort;
  /** « Avec qui ? » under a souvenir just added (017); hidden when absent. */
  people?: QuickAddPeoplePort;
  now: () => number;
  timeZone?: string;
};

export type AddedItem = {
  target: "item";
  id: string;
  itemType: ItemType;
  status: ItemStatus | null;
  mediaKind: MediaKind | null;
  title: string;
  /** « Terminé quand ? » answer once Lu / Vu; null otherwise. */
  finish: FinishDateChoice | null;
  /** Books: « Pas encore chez moi » (018). */
  notOwned: boolean;
  /** « Conseillé par » as shown under a book just added (018): the person's name (017). */
  recommendedBy: string | null;
  /** The recommender (017); null when none, or legacy text only. */
  recommendedByPersonId: string | null;
};

export type AddedSouvenir = {
  target: "souvenir";
  id: string;
  title: string;
  /** People linked from « Avec qui ? » (017), in the order they were picked. */
  people?: readonly { id: string; name: string }[];
};

/** « Pommes · 2 kg »: what one course added, as the « Ajoutés : » chips show it (025 FR-016). */
export type ShoppingLabel = { name: string; quantity: ShoppingQuantity };

/** 025: a course just added, with what happened to the list and how to undo it (FR-020). */
export type AddedShopping = AddedItem & {
  outcome: ShoppingAddResult["outcome"];
  label: ShoppingLabel;
  /** The line's quantity after the add (« Lait : 3 L au total »). */
  total: ShoppingQuantity;
  undo: ShoppingAddResult["undo"];
};

export type AddedEntry = AddedItem | AddedSouvenir;

export class QuickAddInputError extends Error {
  readonly code:
    | "empty_title"
    | "artist_required"
    | "souvenirs_unavailable"
    | "ideas_unavailable"
    | "people_unavailable";

  constructor(code: QuickAddInputError["code"]) {
    super(code);
    this.name = "QuickAddInputError";
    this.code = code;
  }
}

export type QuickAddActions = {
  /** One tap on a catalog hit: saved with the type's default status (or merged, 002/003 rules). */
  addCatalogHit(result: CatalogHit): Promise<AddedItem>;
  /**
   * 025: « Ajouter aux courses » — the name and quantity read from `text` (FR-013, FR-014), or
   * the `pinned` quantity the row's − / + and chips set (FR-015); merged or revived when the
   * list already holds the product (FR-017–019).
   */
  addShopping(text: string, pinned?: ShoppingQuantity | null): Promise<AddedShopping>;
  /** Title-only add (« Livre « … » sans fiche », courses, souvenir dated today…). */
  addManual(kind: ManualKind, query: string, options?: { artist?: string }): Promise<AddedEntry>;
  /**
   * « Noter l'idée »: the field's raw value, line breaks and spaces kept (021 FR-004, FR-005);
   * with a project (024 FR-003), at the end of that project's open ideas.
   */
  addIdea(text: string, options?: QuickAddIdeaOptions): Promise<AddedItem>;
  /** The optional second tap: one status write on the item just added (Lu / Vu dated today). */
  setStatus(entry: AddedItem, status: ItemStatus): Promise<AddedItem>;
  /** « Terminé quand ? » / « Vu quand ? » after Lu / Vu: another day or « Je ne sais plus ». */
  setFinishDate(entry: AddedItem, choice: FinishDateChoice): Promise<AddedItem>;
  /** Books: « Pas encore chez moi » on or off; nothing else is written (018 FR-004). */
  setNotOwned(entry: AddedItem, notOwned: boolean): Promise<AddedItem>;
  /** Books: « Conseillé par… », trimmed; an empty name clears it. */
  /** « Conseillé par… » (017): the picked person, or a typed name found or created; blank clears. */
  setRecommendedBy(entry: AddedItem, value: QuickAddRecommender): Promise<AddedItem>;
  /** « Avec qui ? » (017 T1748): links the person (created from a typed name) at once. */
  addSouvenirPerson(entry: AddedSouvenir, pick: QuickAddPersonPick): Promise<AddedSouvenir>;
  /** « Je l'ai » on a book already in the library (a scan at the bookshop): clears the mention. */
  gotIt(itemId: string): Promise<Item>;
  /** « Annuler » after « Je l'ai »: the mention again, with a new stamp. */
  undoGotIt(itemId: string): Promise<Item>;
};

/** Inline status choice after an add (ui-routes « After add »); empty when the type has none. */
export function statusChoicesFor(entry: Pick<AddedItem, "itemType" | "mediaKind">): ItemStatus[] {
  switch (entry.itemType) {
    case "book":
      return ["to_read", "reading", "read"];
    case "movie":
      return entry.mediaKind === "series"
        ? ["to_watch", "in_progress", "watched"]
        : ["to_watch", "watched"];
    case "music_track":
      return ["to_listen", "listened"];
    default:
      return [];
  }
}

function orNull<T>(value: T | undefined): T | null {
  return value === undefined ? null : value;
}

export function createQuickAddActions({
  items,
  shopping = createShoppingAdd({ items, listShopping: async () => [] }),
  catalog,
  souvenirs,
  ideas,
  projectIdeas,
  people,
  now,
  timeZone = DEFAULT_ACTIVITY_TIMEZONE,
}: QuickAddActionsDeps): QuickAddActions {
  const today = (): string =>
    toLocalDateKey(new Date(now()).toISOString(), timeZone) ??
    new Date(now()).toISOString().slice(0, 10);

  function toAdded(item: Item): AddedItem {
    return {
      target: "item",
      id: item.id,
      itemType: item.type,
      status: item.status,
      mediaKind: item.mediaKind,
      title: item.title,
      finish: finishDateChoiceOf(item, today()),
      notOwned: item.notOwned === true,
      recommendedBy: item.recommendedBy,
      recommendedByPersonId: item.recommendedByPersonId,
    };
  }

  async function fullBookHit(hit: BookCatalogHit): Promise<BookCatalogHit> {
    return (await patiently((signal) => catalog.lookupIsbn(hit.isbn, signal))) ?? hit;
  }

  async function addCatalogHit(result: CatalogHit): Promise<AddedItem> {
    switch (result.kind) {
      case "book": {
        const hit = result.full ? result.hit : await fullBookHit(result.hit);
        const item = await items.upsertBookFromCatalog({
          isbn: hit.isbn || result.hit.isbn,
          title: hit.title || result.hit.title,
          author: orNull(hit.author),
          synopsis: orNull(hit.synopsis),
          genres: hit.genres && hit.genres.length > 0 ? hit.genres : null,
          publicationYear: orNull(hit.publicationYear),
          publisher: orNull(hit.publisher),
          pageCount: orNull(hit.pageCount),
          workId: orNull(hit.workId ?? result.hit.workId),
        });
        return toAdded(item);
      }
      case "movie": {
        const detail = await patiently(() => catalog.movieDetail(result.hit.wikidataId));
        const hit = { ...result.hit, ...(detail ?? {}) };
        const item = await items.upsertMovieFromCatalog({
          imdbId: orNull(hit.imdbId),
          title: hit.title,
          synopsis: orNull(detail?.synopsis),
          releaseYear: orNull(hit.releaseYear),
          catalogRating: orNull(hit.catalogRating),
          mediaKind: hit.mediaKind,
          director: orNull(detail?.director),
          cast: detail?.cast && detail.cast.length > 0 ? detail.cast : null,
        });
        return toAdded(item);
      }
      case "music_artist": {
        const item = await items.upsertMusicArtistFromCatalog({
          musicBrainzArtistId: result.hit.musicBrainzArtistId,
          title: result.hit.name,
          spotifyUrl: orNull(result.hit.spotifyUrl),
          soundcloudUrl: orNull(result.hit.soundcloudUrl),
        });
        return toAdded(item);
      }
      case "music_track": {
        const item = await items.upsertMusicTrackFromCatalog({
          musicBrainzRecordingId: result.hit.musicBrainzRecordingId,
          title: result.hit.title,
          artist: result.hit.artist,
          album: orNull(result.hit.album),
          releaseYear: orNull(result.hit.releaseYear),
          spotifyUrl: orNull(result.hit.spotifyUrl),
          soundcloudUrl: orNull(result.hit.soundcloudUrl),
        });
        return toAdded(item);
      }
    }
  }

  async function addIdea(text: string, options: QuickAddIdeaOptions = {}): Promise<AddedItem> {
    if (ideas === undefined) throw new QuickAddInputError("ideas_unavailable");
    if (ideaTextIssue(text) === "empty") throw new QuickAddInputError("empty_title");
    const projectId = options.projectId ?? null;
    if (projectId === null) return toAdded(await ideas.createIdea({ text }));
    // 024: at the end of the project's open ideas (its rank is the project's to compute).
    if (projectIdeas === undefined) throw new QuickAddInputError("ideas_unavailable");
    return toAdded(await projectIdeas.addProjectIdea(projectId, text));
  }

  async function addShopping(
    text: string,
    pinned: ShoppingQuantity | null = null,
  ): Promise<AddedShopping> {
    const reading = readTypedProduct(trimQuery(text));
    if (reading.name === "") throw new QuickAddInputError("empty_title");
    const quantity = pinned ?? reading.quantity;
    const result = await shopping.addShoppingProduct({ name: reading.name, quantity });
    return {
      ...toAdded(result.item),
      outcome: result.outcome,
      label: { name: reading.name, quantity },
      total: result.total,
      undo: result.undo,
    };
  }

  async function addManual(
    kind: ManualKind,
    query: string,
    options: { artist?: string } = {},
  ): Promise<AddedEntry> {
    if (kind === "idea") return addIdea(query);
    const title = trimQuery(query);
    if (title === "") throw new QuickAddInputError("empty_title");
    switch (kind) {
      case "souvenir": {
        if (souvenirs === undefined) throw new QuickAddInputError("souvenirs_unavailable");
        const created = await souvenirs.createSouvenir({ title, occurredOn: today() });
        return { target: "souvenir", id: created.id, title };
      }
      case "recipe":
        return toAdded(await items.createRecipe(title));
      case "shopping":
        return addShopping(title);
      case "music_track": {
        const split = splitTrackQuery(title);
        const artist = trimQuery(options.artist ?? "") || split.artist;
        if (!artist) throw new QuickAddInputError("artist_required");
        const trackTitle = options.artist ? title : split.title;
        return toAdded(await items.createItem("music_track", trackTitle, { artist }));
      }
      default:
        return toAdded(await items.createItem(kind, title));
    }
  }

  async function setStatus(entry: AddedItem, status: ItemStatus): Promise<AddedItem> {
    const finish = finishDateForStatus(entry.itemType, status, today());
    const updated = await items.updateItem(entry.id, { status, ...finish });
    return { ...entry, status: updated.status, finish: finishDateChoiceOf(updated, today()) };
  }

  async function setFinishDate(entry: AddedItem, choice: FinishDateChoice): Promise<AddedItem> {
    if (entry.itemType !== "book" && entry.itemType !== "movie") return entry;
    const updated = await items.updateItem(
      entry.id,
      finishDatePatch(entry.itemType, choice, today()),
    );
    return { ...entry, finish: finishDateChoiceOf(updated, today()) };
  }

  async function setNotOwned(entry: AddedItem, notOwned: boolean): Promise<AddedItem> {
    if (!isWishlistItemType(entry.itemType)) return entry;
    const updated = await items.updateItem(entry.id, { notOwned });
    return { ...entry, notOwned: updated.notOwned === true };
  }

  async function addSouvenirPerson(
    entry: AddedSouvenir,
    pick: QuickAddPersonPick,
  ): Promise<AddedSouvenir> {
    if (people === undefined || souvenirs?.addSouvenirLink === undefined) {
      throw new QuickAddInputError("people_unavailable");
    }
    if (!("id" in pick) && pick.name.trim() === "") return entry;
    const person = "id" in pick ? pick : await people.findOrCreate(pick.name);
    await souvenirs.addSouvenirLink(entry.id, { kind: "person", id: person.id });
    const current = entry.people ?? [];
    if (current.some((other) => other.id === person.id)) return entry;
    return { ...entry, people: [...current, { id: person.id, name: person.name }] };
  }

  async function setRecommendedBy(
    entry: AddedItem,
    value: QuickAddRecommender,
  ): Promise<AddedItem> {
    if (entry.itemType !== "book") return entry;
    if (people === undefined) throw new QuickAddInputError("people_unavailable");
    const typed = value.name.trim();
    const person =
      value.personId !== null
        ? { id: value.personId, name: typed }
        : typed === ""
          ? null
          : await people.findOrCreate(typed);
    await items.updateItem(entry.id, {
      recommendedByPersonId: person?.id ?? null,
      recommendedBy: null,
    });
    return {
      ...entry,
      recommendedBy: person?.name ?? null,
      recommendedByPersonId: person?.id ?? null,
    };
  }

  function gotIt(itemId: string): Promise<Item> {
    return items.updateItem(itemId, { notOwned: false });
  }

  function undoGotIt(itemId: string): Promise<Item> {
    return items.updateItem(itemId, { notOwned: true });
  }

  return {
    addCatalogHit,
    addShopping,
    addManual,
    addIdea,
    setStatus,
    setFinishDate,
    setNotOwned,
    setRecommendedBy,
    addSouvenirPerson,
    gotIt,
    undoGotIt,
  };
}
