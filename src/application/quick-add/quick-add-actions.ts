import type { ItemUseCases } from "@/application/items";
import type { BookCatalogHit } from "@/application/ports/book-catalog-lookup";
import { DEFAULT_ACTIVITY_TIMEZONE, toLocalDateKey } from "@/application/shared/activity-days";
import type { Item, ItemPatch, ItemStatus, ItemType, MediaKind } from "@/domain/item";

import type { QuickAddCatalogPort } from "./quick-add-catalog";
import { splitTrackQuery, trimQuery, type CatalogHit, type ManualKind } from "./quick-add-query";

/**
 * Souvenir creation for quick-add's « Souvenir » chip and row (015 FR-001, today's date).
 * Implemented by 015's souvenir use cases (T1521); when absent, quick-add hides souvenirs.
 */
export type QuickAddSouvenirPort = {
  createSouvenir(input: { title: string; occurredOn: string }): Promise<{ id: string }>;
};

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

export type QuickAddActionsDeps = {
  items: QuickAddItemPort;
  catalog: Pick<QuickAddCatalogPort, "lookupIsbn" | "movieDetail">;
  souvenirs?: QuickAddSouvenirPort;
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
};

export type AddedSouvenir = { target: "souvenir"; id: string; title: string };

export type AddedEntry = AddedItem | AddedSouvenir;

export class QuickAddInputError extends Error {
  readonly code: "empty_title" | "artist_required" | "souvenirs_unavailable";

  constructor(code: QuickAddInputError["code"]) {
    super(code);
    this.name = "QuickAddInputError";
    this.code = code;
  }
}

export type QuickAddActions = {
  /** One tap on a catalog hit: saved with the type's default status (or merged, 002/003 rules). */
  addCatalogHit(result: CatalogHit): Promise<AddedItem>;
  /** Title-only add (« Livre « … » sans fiche », courses, souvenir dated today…). */
  addManual(kind: ManualKind, query: string, options?: { artist?: string }): Promise<AddedEntry>;
  /** The optional second tap: one status write on the item just added. */
  setStatus(entry: AddedItem, status: ItemStatus): Promise<AddedItem>;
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

function toAdded(item: Item): AddedItem {
  return {
    target: "item",
    id: item.id,
    itemType: item.type,
    status: item.status,
    mediaKind: item.mediaKind,
    title: item.title,
  };
}

function orNull<T>(value: T | undefined): T | null {
  return value === undefined ? null : value;
}

export function createQuickAddActions({
  items,
  catalog,
  souvenirs,
  now,
  timeZone = DEFAULT_ACTIVITY_TIMEZONE,
}: QuickAddActionsDeps): QuickAddActions {
  const today = (): string =>
    toLocalDateKey(new Date(now()).toISOString(), timeZone) ??
    new Date(now()).toISOString().slice(0, 10);

  async function fullBookHit(hit: BookCatalogHit): Promise<BookCatalogHit> {
    try {
      return (await catalog.lookupIsbn(hit.isbn)) ?? hit;
    } catch {
      // The search hit is enough to save; details can be filled in later.
      return hit;
    }
  }

  async function addCatalogHit(result: CatalogHit): Promise<AddedItem> {
    switch (result.kind) {
      case "book": {
        const hit = await fullBookHit(result.hit);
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
        const detail = await catalog.movieDetail(result.hit.wikidataId).catch(() => null);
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

  async function addManual(
    kind: ManualKind,
    query: string,
    options: { artist?: string } = {},
  ): Promise<AddedEntry> {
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
    const patch: ItemPatch = { status };
    if (entry.itemType === "movie") {
      patch.watchedAt = status === "watched" ? today() : null;
    }
    const updated = await items.updateItem(entry.id, patch);
    return { ...entry, status: updated.status };
  }

  return { addCatalogHit, addManual, setStatus };
}
