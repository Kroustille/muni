import {
  CoverUpstreamError,
  type BookCoverFetcher,
  type CoverImage,
  type MoviePosterFetcher,
  type PosterFiles,
} from "@/application/ports/cover-fetchers";

/** A small JPEG-looking body (magic bytes) tagged so tests can tell images apart. */
export function fakeImage(tag: number): CoverImage {
  return { contentType: "image/jpeg", bytes: Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, tag]) };
}

type Answer<T> = T | CoverUpstreamError;

function answer<T>(value: Answer<T> | undefined, fallback: T): Promise<T> {
  if (value instanceof CoverUpstreamError) return Promise.reject(value);
  return Promise.resolve(value === undefined ? fallback : value);
}

export const upstreamDown = () => new CoverUpstreamError("upstream down");

/** BookCoverFetcher fake: answers from tables, records every call in order. */
export function fakeBookFetcher(tables: {
  isbn?: Record<string, Answer<number[]>>;
  work?: Record<string, Answer<number[]>>;
  images?: Record<number, Answer<CoverImage | null>>;
}): BookCoverFetcher & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    coverIdsForIsbn(isbn) {
      calls.push(`isbn:${isbn}`);
      return answer(tables.isbn?.[isbn], []);
    },
    coverIdsForWork(workId) {
      calls.push(`work:${workId}`);
      return answer(tables.work?.[workId], []);
    },
    coverImage(coverId, size) {
      calls.push(`image:${coverId}:${size}`);
      return answer(tables.images?.[coverId], null);
    },
  };
}

/** MoviePosterFetcher fake: answers from tables, records every call in order. */
export function fakeMovieFetcher(tables: {
  files?: Record<string, Answer<PosterFiles>>;
  imdb?: Record<string, Answer<string | null>>;
  images?: Record<string, Answer<CoverImage | null>>;
}): MoviePosterFetcher & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    posterFiles(wikidataId) {
      calls.push(`files:${wikidataId}`);
      return answer(tables.files?.[wikidataId], { poster: null, image: null });
    },
    wikidataIdForImdb(imdbId) {
      calls.push(`imdb:${imdbId}`);
      return answer(tables.imdb?.[imdbId], null);
    },
    posterImage(fileName, size) {
      calls.push(`image:${fileName}:${size}`);
      return answer(tables.images?.[fileName], null);
    },
  };
}
