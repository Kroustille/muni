import { ensureSearchResultsArray } from "@/domain/ensure-search-results-array";
import {
  BookCatalogLookup,
  BookCatalogHit,
  CatalogLookupError,
} from "@/application/ports/book-catalog-lookup";
import type { CatalogCacheRepository } from "@/application/ports/catalog-cache-repository";

import { normalizeOpenLibraryWorkKey } from "@/domain/open-library-work";
import { bookCatalogSearchCacheKey } from "@/domain/book-catalog-query";
import { isbn13ToIsbn10 } from "@/domain/isbn";
import { bookCoverKeyToken, parseOlCoverId } from "@/domain/cover-key";

import {
  mapSearchResponseToHits,
  OPEN_LIBRARY_SEARCH_FIELDS,
  type OpenLibrarySearchResponse,
} from "./open-library-search-mapper";

const USER_AGENT = "Muni/0.1 (book catalog; +https://github.com/Kroustille/muni)";
const DEFAULT_TIMEOUT_MS = 8000;
/** Most hits a title search returns to callers. */
const MAX_SEARCH_RESULTS = 20;
/**
 * Docs requested from search.json. Kept at MAX_SEARCH_RESULTS: on a 45-title French
 * probe, 40 docs put the right book at the same rank as 20, but the slowest searches
 * took 2.2 s instead of 1.3 s (the `editions` sub-query costs more per doc). Docs
 * without an ISBN are still dropped, so a list can come back shorter than 20.
 */
const SEARCH_FETCH_LIMIT = MAX_SEARCH_RESULTS;

type OpenLibraryEdition = {
  title?: string;
  publishers?: string[];
  number_of_pages?: number;
  publish_date?: string;
  authors?: { key: string }[];
  works?: { key: string }[];
  subjects?: string[];
  /** Open Library cover ids of the edition. */
  covers?: unknown[];
};

type OpenLibraryAuthor = {
  name?: string;
};

type OpenLibraryWork = {
  description?: string | { type?: string; value?: string };
  subjects?: string[];
};

export type OpenLibraryBookCatalogLookupDeps = {
  fetch?: typeof fetch;
  apiBase?: string;
  cache?: CatalogCacheRepository;
  now?: () => Date;
  /** Per-request timeout; defaults to 8 s. */
  timeoutMs?: number;
};

function parsePublicationYear(publishDate: unknown): number | undefined {
  if (typeof publishDate !== "string") return undefined;
  const match = publishDate.match(/\d{4}/);
  if (!match) return undefined;
  const year = Number(match[0]);
  if (year < 1000 || year > 2100) return undefined;
  return year;
}

function readDescription(description: OpenLibraryWork["description"]): string | undefined {
  if (typeof description === "string") {
    const trimmed = description.trim();
    return trimmed === "" ? undefined : trimmed;
  }
  if (description && typeof description.value === "string") {
    const trimmed = description.value.trim();
    return trimmed === "" ? undefined : trimmed;
  }
  return undefined;
}

function normalizeSubjects(subjects: unknown): string[] | undefined {
  if (!Array.isArray(subjects)) return undefined;
  const labels = subjects
    .map((entry) => {
      if (typeof entry === "string") return entry.replace(/^\/subjects\//, "");
      return null;
    })
    .filter((value): value is string => value !== null && value.trim() !== "");
  return labels.length === 0 ? undefined : labels;
}

type FetchJsonResult<T> = { ok: true; data: T } | { ok: false; status: 404 };

/** GET a JSON document; 404 is a result, anything else that fails is a CatalogLookupError. */
async function fetchJson<T>(
  fetchFn: typeof fetch,
  url: string,
  timeoutMs: number,
): Promise<FetchJsonResult<T>> {
  try {
    const response = await fetchFn(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 404) {
      return { ok: false, status: 404 };
    }
    if (!response.ok) {
      throw new CatalogLookupError(`Open Library request failed (${response.status}) for ${url}`);
    }
    return { ok: true, data: (await response.json()) as T };
  } catch (error) {
    throw error instanceof CatalogLookupError
      ? error
      : new CatalogLookupError(`Open Library request failed for ${url}`, error);
  }
}

/** Optional enrichment request: `failed` means the data may exist but could not be read. */
async function fetchOptionalJson<T>(
  fetchFn: typeof fetch,
  url: string,
  timeoutMs: number,
): Promise<{ data: T | null; failed: boolean }> {
  try {
    const result = await fetchJson<T>(fetchFn, url, timeoutMs);
    return { data: result.ok ? result.data : null, failed: false };
  } catch {
    return { data: null, failed: true };
  }
}

export function createOpenLibraryBookCatalogLookup(
  deps: OpenLibraryBookCatalogLookupDeps = {},
): BookCatalogLookup {
  const fetchFn = deps.fetch ?? fetch;
  const apiBase = deps.apiBase ?? "https://openlibrary.org";
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function fetchEdition(isbn: string): Promise<OpenLibraryEdition | null> {
    const edition = await fetchJson<OpenLibraryEdition>(
      fetchFn,
      `${apiBase}/isbn/${encodeURIComponent(isbn)}.json`,
      timeoutMs,
    );
    if (edition.ok) return edition.data;

    const isbn10 = isbn13ToIsbn10(isbn);
    if (isbn10 === null || isbn10 === isbn) return null;
    const retry = await fetchJson<OpenLibraryEdition>(
      fetchFn,
      `${apiBase}/isbn/${encodeURIComponent(isbn10)}.json`,
      timeoutMs,
    );
    return retry.ok ? retry.data : null;
  }

  return {
    async lookupByIsbn(isbn: string): Promise<BookCatalogHit | null> {
      const now = deps.now?.() ?? new Date();
      if (deps.cache) {
        const cached = await deps.cache.get("open_library", isbn, now);
        if (cached !== null) {
          return cached as BookCatalogHit;
        }
      }

      const edition = await fetchEdition(isbn);
      const title = edition?.title?.trim();
      if (!edition || !title) {
        return null;
      }

      // Authors and work only enrich the edition: when they fail, return what we have.
      const workKey = edition.works?.[0]?.key;
      const [authorResults, workResult] = await Promise.all([
        Promise.all(
          (edition.authors ?? []).map((authorRef) =>
            fetchOptionalJson<OpenLibraryAuthor>(
              fetchFn,
              `${apiBase}${authorRef.key}.json`,
              timeoutMs,
            ),
          ),
        ),
        workKey
          ? fetchOptionalJson<OpenLibraryWork>(fetchFn, `${apiBase}${workKey}.json`, timeoutMs)
          : Promise.resolve({ data: null, failed: false }),
      ]);
      const enrichmentFailed = workResult.failed || authorResults.some((result) => result.failed);

      const authorNames = authorResults
        .map((result) => result.data?.name?.trim() ?? "")
        .filter((name) => name !== "");
      const synopsis = workResult.data ? readDescription(workResult.data.description) : undefined;
      const genres =
        normalizeSubjects(edition.subjects) ?? normalizeSubjects(workResult.data?.subjects);

      const publisher = edition.publishers?.[0]?.trim();
      const pageCount =
        typeof edition.number_of_pages === "number" && edition.number_of_pages >= 1
          ? edition.number_of_pages
          : undefined;

      const hit: BookCatalogHit = {
        isbn,
        title,
      };
      if (authorNames.length > 0) hit.author = authorNames.join(", ");
      if (synopsis) hit.synopsis = synopsis;
      if (genres) hit.genres = genres;
      const publicationYear = parsePublicationYear(edition.publish_date);
      if (publicationYear !== undefined) hit.publicationYear = publicationYear;
      if (publisher) hit.publisher = publisher;
      if (pageCount !== undefined) hit.pageCount = pageCount;
      if (workKey) {
        const normalizedWorkId = normalizeOpenLibraryWorkKey(workKey);
        if (normalizedWorkId !== "") hit.workId = normalizedWorkId;
      }
      const coverId = edition.covers?.map(parseOlCoverId).find((id) => id !== undefined);
      if (coverId !== undefined) hit.coverKey = bookCoverKeyToken(coverId);

      // A partial hit is fine to show now but must not hide the full one for 24 h.
      if (deps.cache && !enrichmentFailed) {
        await deps.cache.upsert({
          provider: "open_library",
          cacheKey: isbn,
          payload: hit,
          fetchedAt: now,
        });
      }

      return hit;
    },

    /** `query` is the search text prepared by the use case (prepareBookCatalogTitleSearchQuery). */
    async searchByTitle(query: string, limit = MAX_SEARCH_RESULTS): Promise<BookCatalogHit[]> {
      const searchQuery = query.trim();
      if (searchQuery === "") return [];
      const capped = Math.min(Math.max(1, limit), MAX_SEARCH_RESULTS);
      const now = deps.now?.() ?? new Date();
      const cacheKey = bookCatalogSearchCacheKey(searchQuery, capped);

      if (deps.cache) {
        const cached = await deps.cache.get("open_library", cacheKey, now);
        const cachedHits = ensureSearchResultsArray<BookCatalogHit>(cached);
        if (cachedHits.length > 0) return cachedHits;
      }

      // search.json leaves out `isbn` unless `fields=` asks for it (and we drop ISBN-less docs).
      // With `lang=fr`, `editions.docs[0]` is the work's best French edition: its title and
      // ISBN are shown instead of the work's (often original-language) title.
      const searchUrl =
        `${apiBase}/search.json?q=${encodeURIComponent(searchQuery)}&lang=fr` +
        `&fields=${OPEN_LIBRARY_SEARCH_FIELDS.join(",")}&limit=${SEARCH_FETCH_LIMIT}`;
      const result = await fetchJson<OpenLibrarySearchResponse>(fetchFn, searchUrl, timeoutMs);
      if (!result.ok) {
        throw new CatalogLookupError(
          `Open Library search failed (${result.status}) for ${searchUrl}`,
        );
      }

      const hits = mapSearchResponseToHits(result.data, capped);

      // Empty results are not cached: a provider hiccup or format change would
      // otherwise pin "Aucun résultat" for everyone for 24 h, and a miss costs one request.
      if (deps.cache && hits.length > 0) {
        await deps.cache.upsert({
          provider: "open_library",
          cacheKey,
          payload: hits,
          fetchedAt: now,
        });
      }

      return hits;
    },
  };
}
