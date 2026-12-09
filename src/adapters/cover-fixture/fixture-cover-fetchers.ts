import type {
  BookCoverFetcher,
  CoverImage,
  MoviePosterFetcher,
} from "@/application/ports/cover-fetchers";

/**
 * Offline cover fetchers for e2e runs (`COVER_FETCHER=fixture`): no network, deterministic
 * answers. Every key has a cover except the ones below, which have none (404).
 */
export const FIXTURE_NO_COVER = {
  isbn: "9780000000002",
  work: "OL404W",
  olcover: 404,
  qid: "Q404",
  imdb: "tt0000404",
} as const;

/** 60×90 PNGs: a teal book cover and a wine-red film poster. */
const BOOK_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAADwAAABaCAIAAABrM6JiAAAAbUlEQVR42u3XQQkAIBAAwWtkIRscmMcMpjSBrwPhYGADzHdjzNWugIaGhoaGhob+ic592gUNDQ0NDQ0NDQ0NXUDbLWhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGjoRxeJDFLiXvpfKAAAAABJRU5ErkJggg==";
const POSTER_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAADwAAABaCAIAAABrM6JiAAAAbUlEQVR42u3XsQkAIAwAwQzlDM6T0tqZHNAJrAJC4OAHuPZjjdmugIaGhoaGhob+iT652wUNDQ0NDQ0NDQ0NXUDbLWhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGjoRxfhrr8rFtMa7gAAAABJRU5ErkJggg==";

const FIXTURE_COVER_ID = 1;
const FIXTURE_POSTER_FILE = "Fixture poster.png";
const FIXTURE_ENTITY_ID = "Q1";

function png(base64: string): CoverImage {
  return {
    contentType: "image/png",
    bytes: Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)),
  };
}

export type FixtureCoverFetcherOptions = {
  /** Simulated upstream latency per call (SC-009 runs with 500 ms); none by default. */
  latencyMs?: number;
};

export function createFixtureCoverFetchers(options: FixtureCoverFetcherOptions = {}): {
  books: BookCoverFetcher;
  movies: MoviePosterFetcher;
} {
  const latencyMs = options.latencyMs ?? 0;
  async function answer<T>(value: T): Promise<T> {
    if (latencyMs > 0) await new Promise((resolve) => setTimeout(resolve, latencyMs));
    return value;
  }

  return {
    books: {
      coverIdsForIsbn: (isbn) => answer(isbn === FIXTURE_NO_COVER.isbn ? [] : [FIXTURE_COVER_ID]),
      coverIdsForWork: (workId) =>
        answer(workId === FIXTURE_NO_COVER.work ? [] : [FIXTURE_COVER_ID]),
      coverImage: (coverId) => answer(coverId === FIXTURE_NO_COVER.olcover ? null : png(BOOK_PNG)),
    },
    movies: {
      posterFiles: (wikidataId) =>
        answer(
          wikidataId === FIXTURE_NO_COVER.qid
            ? { poster: null, image: null }
            : { poster: FIXTURE_POSTER_FILE, image: null },
        ),
      wikidataIdForImdb: (imdbId) =>
        answer(imdbId === FIXTURE_NO_COVER.imdb ? null : FIXTURE_ENTITY_ID),
      posterImage: () => answer(png(POSTER_PNG)),
    },
  };
}
