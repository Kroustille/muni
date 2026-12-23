import type { BookCatalogHit } from "@/application/ports/book-catalog-lookup";
import type { MovieSearchHit } from "@/application/ports/movie-catalog-search";
import type {
  MusicArtistSearchHit,
  MusicTrackSearchHit,
} from "@/application/ports/music-catalog-search";
import { ideaTextIssue } from "@/domain/ideas/idea-text";
import { isValidImdbId } from "@/domain/imdb";
import { isValidIsbn, normalizeIsbn } from "@/domain/isbn";
import type { Item, ItemType } from "@/domain/item";
import { isValidMusicBrainzId } from "@/domain/musicbrainz";
import { normalizeText } from "@/domain/text";

import type { QuickAddCatalogPort } from "./quick-add-catalog";

/**
 * Quick-add query (016 US3, research R7): one field, type chips, and grouped results —
 * local matches, catalog hits per kind, then « Autre » manual rows. Pure functions plus a
 * stale-guarded catalog search; the UI only renders what these return.
 */

export const QUICK_ADD_CHIPS = [
  "all",
  // 021 R4: second, so it is visible without scrolling at 390 px.
  "idea",
  "book",
  "movie",
  "music",
  "recipe",
  "shopping",
  "souvenir",
] as const;
export type QuickAddChip = (typeof QUICK_ADD_CHIPS)[number];

/** Local matches (« Déjà chez toi ») start at 2 characters, catalogs at 3 (R7). */
export const QUICK_ADD_LOCAL_MIN_CHARS = 2;
export const QUICK_ADD_CATALOG_MIN_CHARS = 3;
export const QUICK_ADD_CATALOG_DEBOUNCE_MS = 350;
export const QUICK_ADD_LOCAL_LIMIT = 3;
/** A scoped chip (Livre, Film, Musique) shows up to 8 hits per catalog kind. */
export const QUICK_ADD_SCOPED_CATALOG_LIMIT = 8;

export type CatalogKind = "book" | "movie" | "music_artist" | "music_track";

/** Per-kind limits under « Tout »: 3 books, 3 films/séries, 2 artists + 2 tracks. */
const ALL_CHIP_LIMITS: Record<CatalogKind, number> = {
  book: 3,
  movie: 3,
  music_artist: 2,
  music_track: 2,
};

export type ManualKind =
  "souvenir" | "idea" | "shopping" | "book" | "movie" | "recipe" | "music_artist" | "music_track";

/** Order of the « Autre » rows under « Tout » (ui-routes contract). */
const ALL_MANUAL_KINDS: readonly ManualKind[] = [
  "souvenir",
  "idea",
  "shopping",
  "book",
  "movie",
  "recipe",
  "music_artist",
  "music_track",
];

/** Souvenir as quick-add sees it (015 Souvenir is structurally compatible). */
export type QuickAddSouvenirSummary = {
  id: string;
  title: string;
  occurredOn: string;
  place?: string | null;
  deletedAt?: string | null;
  createdAt?: string;
};

export type LocalMatch =
  { kind: "item"; item: Item } | { kind: "souvenir"; souvenir: QuickAddSouvenirSummary };

export type CatalogHit =
  /** `full`: the hit is already the ISBN record; adding it asks the catalog nothing more. */
  | { kind: "book"; key: string; hit: BookCatalogHit; full?: true }
  | { kind: "movie"; key: string; hit: MovieSearchHit }
  | { kind: "music_artist"; key: string; hit: MusicArtistSearchHit }
  | { kind: "music_track"; key: string; hit: MusicTrackSearchHit };

export type CatalogHitOf<K extends CatalogKind> = Extract<CatalogHit, { kind: K }>;
export type CatalogHits = { [K in CatalogKind]: CatalogHitOf<K>[] };

export type CatalogSearchResult = {
  query: string;
  chip: QuickAddChip;
  hits: CatalogHits;
  /** Kinds whose provider failed (network, 5xx); their group shows the neutral line. */
  failed: CatalogKind[];
};

export function trimQuery(query: string): string {
  return query.trim().replace(/\s+/g, " ");
}

/** Outside « Idée », pasted line breaks become spaces (021 FR-003: the field stays one line). */
export function flattenPastedText(text: string): string {
  return text.replace(/[^\S\r\n]*[\r\n]+[^\S\r\n]*/gu, " ");
}

/** Kinds that one Return adds directly (no catalog to wait for). */
const RETURN_ADDS: Partial<Record<QuickAddChip, ManualKind>> = {
  shopping: "shopping",
  recipe: "recipe",
  souvenir: "souvenir",
};

export type ReturnKeyAction =
  /** Not Return, or a composition (dictation, accents) is running: leave the key alone. */
  | { type: "ignore" }
  /** « Idée »: Return inserts a line break (the browser's default). */
  | { type: "newline" }
  /** « Idée »: ⌘ or Ctrl + Return saves the idea. */
  | { type: "save" }
  /** Courses, recettes, souvenirs: Return adds the « Autre » row of the chip. */
  | { type: "add"; kind: ManualKind }
  /** Every other chip: Return never inserts a line and adds nothing. */
  | { type: "block" };

/** What a key press in the quick-add field does (021 FR-003, FR-004). */
export function returnKeyAction(event: {
  chip: QuickAddChip;
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  isComposing: boolean;
}): ReturnKeyAction {
  if (event.key !== "Enter" || event.isComposing) return { type: "ignore" };
  if (event.chip === "idea") {
    return event.metaKey || event.ctrlKey ? { type: "save" } : { type: "newline" };
  }
  const kind = RETURN_ADDS[event.chip];
  return kind === undefined ? { type: "block" } : { type: "add", kind };
}

/** Item types a chip covers for local matches. */
export function itemTypesForChip(chip: QuickAddChip): readonly ItemType[] {
  switch (chip) {
    case "all":
      return ["book", "movie", "music_artist", "music_track", "recipe", "shopping"];
    case "book":
      return ["book"];
    case "movie":
      return ["movie"];
    case "music":
      return ["music_artist", "music_track"];
    case "recipe":
      return ["recipe"];
    case "shopping":
      return ["shopping"];
    case "souvenir":
    case "idea":
      // Ideas never show as « Déjà chez toi », not even under « Tout » (021 D7).
      return [];
  }
}

/** A valid ISBN-10/13 typed or pasted in the field, normalized to ISBN-13; else null. */
export function detectIsbn(query: string): string | null {
  const trimmed = query.trim();
  if (!/\d/.test(trimmed) || !isValidIsbn(trimmed)) return null;
  try {
    return normalizeIsbn(trimmed);
  } catch {
    return null;
  }
}

/** Catalog kinds searched for this query and chip, in display order. */
export function catalogKindsFor(query: string, chip: QuickAddChip): CatalogKind[] {
  if (trimQuery(query).length < QUICK_ADD_CATALOG_MIN_CHARS) return [];
  const isbn = detectIsbn(query) !== null;
  switch (chip) {
    case "all":
      return isbn ? ["book"] : ["book", "movie", "music_artist", "music_track"];
    case "book":
      return ["book"];
    case "movie":
      return isbn ? [] : ["movie"];
    case "music":
      return isbn ? [] : ["music_artist", "music_track"];
    default:
      return [];
  }
}

export function catalogLimit(chip: QuickAddChip, kind: CatalogKind): number {
  return chip === "all" ? ALL_CHIP_LIMITS[kind] : QUICK_ADD_SCOPED_CATALOG_LIMIT;
}

/** Whether the chip shows the ISBN scanner button (FR-026: Tout and Livre, on mobile). */
export function chipOffersIsbnScan(chip: QuickAddChip): boolean {
  return chip === "all" || chip === "book";
}

/** « Autre » rows for the chip: all of them under « Tout », only the chip's own otherwise. */
export function manualKindsFor(
  query: string,
  chip: QuickAddChip,
  options: { souvenirs: boolean },
): ManualKind[] {
  if (trimQuery(query) === "") return [];
  // The idea rows read the raw text; above 50 000 characters the sheet says it is too long.
  const ideaSavable = ideaTextIssue(query) === null;
  const allowed = (kind: ManualKind) =>
    (kind !== "souvenir" || options.souvenirs) && (kind !== "idea" || ideaSavable);
  switch (chip) {
    case "all":
      return ALL_MANUAL_KINDS.filter(allowed);
    case "music":
      return ["music_artist", "music_track"];
    case "souvenir":
      return options.souvenirs ? ["souvenir"] : [];
    case "idea":
      return ideaSavable ? ["idea"] : [];
    default:
      return [chip];
  }
}

/** Chips offered in the sheet; « Souvenir » only when the souvenir use cases are wired. */
export function availableChips(options: { souvenirs: boolean }): QuickAddChip[] {
  return QUICK_ADD_CHIPS.filter((chip) => chip !== "souvenir" || options.souvenirs);
}

/**
 * A track typed as « Titre - Artiste » (spaced hyphen or dash) gives both fields; otherwise the
 * whole query is the title and the artist is still needed (a track requires one).
 */
export function splitTrackQuery(query: string): { title: string; artist: string | null } {
  const trimmed = trimQuery(query);
  const match = /^(.+?)\s+[-–—]\s+(.+)$/u.exec(trimmed);
  if (match === null) return { title: trimmed, artist: null };
  return { title: match[1]!.trim(), artist: match[2]!.trim() };
}

function secondaryFields(item: Item): string[] {
  switch (item.type) {
    case "book":
      return item.author ? [item.author] : [];
    case "movie":
      return item.director ? [item.director] : [];
    case "music_track":
      return item.artist ? [item.artist] : [];
    default:
      return [];
  }
}

/** 0: title starts with the query · 1: a title word starts with it · 2: title contains it · 3: other field. */
function rank(title: string, others: readonly string[], query: string): number | null {
  const normalized = normalizeText(title);
  if (normalized.startsWith(query)) return 0;
  if (normalized.split(/[\s'’-]+/u).some((word) => word.startsWith(query))) return 1;
  if (normalized.includes(query)) return 2;
  if (others.some((field) => normalizeText(field).includes(query))) return 3;
  return null;
}

/**
 * « Déjà chez toi »: items (and souvenirs under Tout/Souvenir) matching the query from 2
 * characters, best match first, then newest; deleted rows never match.
 */
export function localMatches(
  query: string,
  chip: QuickAddChip,
  library: { items: readonly Item[]; souvenirs: readonly QuickAddSouvenirSummary[] },
  limit: number = QUICK_ADD_LOCAL_LIMIT,
): LocalMatch[] {
  const normalizedQuery = normalizeText(trimQuery(query));
  if (normalizedQuery.length < QUICK_ADD_LOCAL_MIN_CHARS) return [];
  const types = new Set(itemTypesForChip(chip));
  const ranked: { match: LocalMatch; rank: number; createdAt: string }[] = [];

  for (const item of library.items) {
    if (item.deletedAt !== null || !types.has(item.type)) continue;
    const score = rank(item.title, secondaryFields(item), normalizedQuery);
    if (score === null) continue;
    ranked.push({ match: { kind: "item", item }, rank: score, createdAt: item.createdAt });
  }

  if (chip === "all" || chip === "souvenir") {
    for (const souvenir of library.souvenirs) {
      if (souvenir.deletedAt) continue;
      const score = rank(souvenir.title, souvenir.place ? [souvenir.place] : [], normalizedQuery);
      if (score === null) continue;
      ranked.push({
        match: { kind: "souvenir", souvenir },
        rank: score,
        createdAt: souvenir.createdAt ?? souvenir.occurredOn,
      });
    }
  }

  return ranked
    .sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, Math.max(0, limit))
    .map((entry) => entry.match);
}

function safe<T>(fn: () => T): T | null {
  try {
    return fn();
  } catch {
    return null;
  }
}

/**
 * Catalog identifiers of the active library, to mark hits « Déjà dans ta bibliothèque » (or
 * « Pas encore chez moi » with « Je l'ai », 018): each maps to the library item itself.
 */
export type LibraryIndex = {
  bookByIsbn: Map<string, Item>;
  bookByWorkId: Map<string, Item>;
  movieByImdbId: Map<string, Item>;
  artistByMbid: Map<string, Item>;
  trackByMbid: Map<string, Item>;
};

export function buildLibraryIndex(items: readonly Item[]): LibraryIndex {
  const index: LibraryIndex = {
    bookByIsbn: new Map(),
    bookByWorkId: new Map(),
    movieByImdbId: new Map(),
    artistByMbid: new Map(),
    trackByMbid: new Map(),
  };
  for (const item of items) {
    if (item.deletedAt !== null) continue;
    if (item.type === "book") {
      const isbn = item.isbn ? safe(() => normalizeIsbn(item.isbn!)) : null;
      if (isbn) index.bookByIsbn.set(isbn, item);
      if (item.workId?.trim()) index.bookByWorkId.set(item.workId.trim(), item);
    } else if (item.type === "movie" && item.imdbId && isValidImdbId(item.imdbId)) {
      index.movieByImdbId.set(item.imdbId.trim(), item);
    } else if (item.type === "music_artist" && item.musicBrainzArtistId) {
      index.artistByMbid.set(item.musicBrainzArtistId.trim().toLowerCase(), item);
    } else if (item.type === "music_track" && item.musicBrainzRecordingId) {
      index.trackByMbid.set(item.musicBrainzRecordingId.trim().toLowerCase(), item);
    }
  }
  return index;
}

/** Id of the library item a catalog hit already is (by ISBN or work, IMDb id, MusicBrainz id). */
export function existingItemId(result: CatalogHit, index: LibraryIndex): string | null {
  return existingItem(result, index)?.id ?? null;
}

/** The library item a catalog hit already is, or null. */
export function existingItem(result: CatalogHit, index: LibraryIndex): Item | null {
  switch (result.kind) {
    case "book": {
      const isbn = safe(() => normalizeIsbn(result.hit.isbn));
      const byIsbn = isbn ? index.bookByIsbn.get(isbn) : undefined;
      const workId = result.hit.workId?.trim();
      return byIsbn ?? (workId ? index.bookByWorkId.get(workId) : undefined) ?? null;
    }
    case "movie": {
      const imdbId = result.hit.imdbId?.trim();
      return imdbId ? (index.movieByImdbId.get(imdbId) ?? null) : null;
    }
    case "music_artist": {
      const mbid = result.hit.musicBrainzArtistId;
      return isValidMusicBrainzId(mbid)
        ? (index.artistByMbid.get(mbid.trim().toLowerCase()) ?? null)
        : null;
    }
    case "music_track": {
      const mbid = result.hit.musicBrainzRecordingId;
      return isValidMusicBrainzId(mbid)
        ? (index.trackByMbid.get(mbid.trim().toLowerCase()) ?? null)
        : null;
    }
  }
}

function emptyHits(): CatalogHits {
  return { book: [], movie: [], music_artist: [], music_track: [] };
}

function keyed(kind: CatalogKind, hits: readonly unknown[]): CatalogHit[] {
  const seen = new Set<string>();
  const out: CatalogHit[] = [];
  for (const raw of hits) {
    let result: CatalogHit | null = null;
    if (kind === "book") {
      const hit = raw as BookCatalogHit;
      if (hit?.isbn && hit.title) result = { kind, key: `book:${hit.isbn}`, hit };
    } else if (kind === "movie") {
      const hit = raw as MovieSearchHit;
      if (hit?.wikidataId && hit.title) result = { kind, key: `movie:${hit.wikidataId}`, hit };
    } else if (kind === "music_artist") {
      const hit = raw as MusicArtistSearchHit;
      if (hit?.musicBrainzArtistId && hit.name) {
        result = { kind, key: `artist:${hit.musicBrainzArtistId}`, hit };
      }
    } else {
      const hit = raw as MusicTrackSearchHit;
      if (hit?.musicBrainzRecordingId && hit.title) {
        result = { kind, key: `track:${hit.musicBrainzRecordingId}`, hit };
      }
    }
    if (result === null || seen.has(result.key)) continue;
    seen.add(result.key);
    out.push(result);
  }
  return out;
}

/** A book found by its ISBN comes with its whole record: no second lookup when it is added. */
function markFull(result: CatalogHit, query: string): CatalogHit {
  if (result.kind !== "book" || detectIsbn(query) === null) return result;
  return { ...result, full: true };
}

async function searchKind(
  catalog: QuickAddCatalogPort,
  kind: CatalogKind,
  query: string,
  signal: AbortSignal,
): Promise<unknown[]> {
  switch (kind) {
    case "book": {
      const isbn = detectIsbn(query);
      if (isbn !== null) {
        const hit = await catalog.lookupIsbn(isbn, signal);
        return hit === null ? [] : [hit];
      }
      return catalog.searchBooks(query, signal);
    }
    case "movie":
      return catalog.searchMovies(query, signal);
    case "music_artist":
      return catalog.searchArtists(query, signal);
    case "music_track":
      return catalog.searchTracks(query, signal);
  }
}

export type CatalogSearch = {
  /**
   * Searches every catalog kind of the chip in parallel. Resolves null when a newer `run` or a
   * `cancel` superseded it, so an older response never replaces newer results.
   */
  run(query: string, chip: QuickAddChip): Promise<CatalogSearchResult | null>;
  cancel(): void;
};

export function createCatalogSearch(catalog: QuickAddCatalogPort): CatalogSearch {
  let sequence = 0;
  let controller: AbortController | null = null;

  const cancel = () => {
    sequence += 1;
    controller?.abort();
    controller = null;
  };

  return {
    cancel,
    async run(rawQuery, chip) {
      cancel();
      const id = sequence;
      const query = trimQuery(rawQuery);
      const kinds = catalogKindsFor(query, chip);
      const current = new AbortController();
      controller = current;

      const hits = emptyHits();
      const failed: CatalogKind[] = [];
      await Promise.all(
        kinds.map(async (kind) => {
          try {
            const raw = await searchKind(catalog, kind, query, current.signal);
            const limited = keyed(kind, raw)
              .slice(0, catalogLimit(chip, kind))
              .map((result) => markFull(result, query));
            (hits as Record<CatalogKind, CatalogHit[]>)[kind] = limited;
          } catch {
            failed.push(kind);
          }
        }),
      );

      if (id !== sequence) return null;
      controller = null;
      return { query, chip, hits, failed: kinds.filter((kind) => failed.includes(kind)) };
    },
  };
}
