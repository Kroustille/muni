import {
  BookCatalogLookupClientError,
  fetchBookCatalogHit,
} from "@/application/books/fetch-catalog-hit";
import { fetchBookCatalogSearch } from "@/application/books/fetch-book-catalog-search";
import {
  fetchMovieCatalogDetail,
  MovieCatalogClientError,
  searchMoviesCatalog,
} from "@/application/movies/fetch-movie-catalog";
import {
  searchMusicArtistsCatalog,
  searchMusicTracksCatalog,
} from "@/application/music/fetch-music-catalog";
import type { BookCatalogHit } from "@/application/ports/book-catalog-lookup";
import type { MovieCatalogDetail, MovieSearchHit } from "@/application/ports/movie-catalog-search";
import type {
  MusicArtistSearchHit,
  MusicTrackSearchHit,
} from "@/application/ports/music-catalog-search";

/**
 * Catalog access for quick-add (016 US3). Every call goes to Muni's own `/api/*` routes through
 * the existing client fetchers (X2: the client never contacts a provider). Searches accept an
 * AbortSignal so a newer query can cancel an older one.
 */
export type QuickAddCatalogPort = {
  searchBooks(query: string, signal?: AbortSignal): Promise<BookCatalogHit[]>;
  /** ISBN lookup; null when the catalog has no record (or the ISBN is invalid). */
  lookupIsbn(isbn: string, signal?: AbortSignal): Promise<BookCatalogHit | null>;
  searchMovies(query: string, signal?: AbortSignal): Promise<MovieSearchHit[]>;
  /** Full film/series record (synopsis, director, cast); null when unknown. */
  movieDetail(wikidataId: string): Promise<MovieCatalogDetail | null>;
  searchArtists(query: string, signal?: AbortSignal): Promise<MusicArtistSearchHit[]>;
  searchTracks(query: string, signal?: AbortSignal): Promise<MusicTrackSearchHit[]>;
};

export type HttpQuickAddCatalogDeps = {
  fetch: typeof fetch;
  baseUrl?: string;
};

export function createHttpQuickAddCatalog({
  fetch: fetchFn,
  baseUrl = "",
}: HttpQuickAddCatalogDeps): QuickAddCatalogPort {
  const deps = (signal?: AbortSignal) => ({
    baseUrl,
    fetch: ((input: RequestInfo | URL, init?: RequestInit) =>
      fetchFn(input, signal === undefined ? init : { ...init, signal })) as typeof fetch,
  });

  return {
    searchBooks: (query, signal) => fetchBookCatalogSearch(query, deps(signal)),
    lookupIsbn: async (isbn, signal) => {
      try {
        return await fetchBookCatalogHit(isbn, deps(signal));
      } catch (error) {
        if (
          error instanceof BookCatalogLookupClientError &&
          (error.code === "not_found" || error.code === "invalid_isbn")
        ) {
          return null;
        }
        throw error;
      }
    },
    searchMovies: (query, signal) => searchMoviesCatalog(query, deps(signal)),
    movieDetail: async (wikidataId) => {
      try {
        return await fetchMovieCatalogDetail(wikidataId, deps());
      } catch (error) {
        if (error instanceof MovieCatalogClientError && error.code === "not_found") return null;
        throw error;
      }
    },
    searchArtists: (query, signal) => searchMusicArtistsCatalog(query, deps(signal)),
    searchTracks: (query, signal) => searchMusicTracksCatalog(query, deps(signal)),
  };
}
