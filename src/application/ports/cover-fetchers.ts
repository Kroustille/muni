import {
  MAX_COVER_IMAGE_BYTES,
  sniffCoverImageType,
  type CoverImageType,
} from "@/domain/cover-image";
import type { CoverSize } from "@/domain/cover-key";

/** An upstream image already checked: accepted type (magic bytes) and within the size cap. */
export type CoverImage = {
  readonly contentType: CoverImageType;
  readonly bytes: Uint8Array;
};

/**
 * Upstream failure: network error, timeout, HTTP error, redirect outside the allowlist,
 * oversize body or invalid image. Never cached; the route answers 502.
 */
export class CoverUpstreamError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = "CoverUpstreamError";
    if (cause !== undefined) this.cause = cause;
  }
}

/** Checks an upstream image body: within the 2 MB cap and a JPEG, PNG or WebP by magic bytes. */
export function toCoverImage(bytes: Uint8Array): CoverImage {
  if (bytes.length > MAX_COVER_IMAGE_BYTES) {
    throw new CoverUpstreamError(`cover image over ${MAX_COVER_IMAGE_BYTES} bytes`);
  }
  const contentType = sniffCoverImageType(bytes);
  if (contentType === null) {
    throw new CoverUpstreamError("cover is not a JPEG, PNG or WebP image");
  }
  return { contentType, bytes };
}

/** Open Library cover lookups (contracts/covers-api.md § Resolution, Book). */
export interface BookCoverFetcher {
  /** Cover ids of the edition with this ISBN-13 (positive ids only); [] when unknown. */
  coverIdsForIsbn(isbn: string): Promise<number[]>;
  /** Cover ids of this Open Library work (positive ids only); [] when unknown. */
  coverIdsForWork(workId: string): Promise<number[]>;
  /** The image for this cover id at this size; null when Open Library has none. */
  coverImage(coverId: number, size: CoverSize): Promise<CoverImage | null>;
}

/** Commons file names read from a Wikidata entity. */
export type PosterFiles = {
  /** P3383 (film poster). */
  readonly poster: string | null;
  /** P18 (image). */
  readonly image: string | null;
};

/** Wikidata / Wikimedia Commons poster lookups (contracts/covers-api.md § Resolution, Movie). */
export interface MoviePosterFetcher {
  /** Poster and image file names of this entity; both null when it has none (or is unknown). */
  posterFiles(wikidataId: string): Promise<PosterFiles>;
  /** The entity carrying this IMDb id (P345), or null. */
  wikidataIdForImdb(imdbId: string): Promise<string | null>;
  /** The Commons file as a thumbnail at this size; null when Commons has no such file. */
  posterImage(fileName: string, size: CoverSize): Promise<CoverImage | null>;
}
