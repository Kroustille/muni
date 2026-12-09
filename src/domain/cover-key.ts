import { isValidIsbn, normalizeIsbn } from "./isbn";
import { normalizeOpenLibraryWorkKey } from "./open-library-work";

/**
 * Cover keys (016 US5, specs/016-refonte-aube/contracts/covers-api.md): the public catalog
 * identifiers a book cover or film poster is looked up by. A key is never a URL, a host or
 * a file name, so the client cannot make the server fetch anything else (X2, FR-038).
 */

/** `s`: rows, quick-add results, En cours cards. `m`: detail hero. */
export type CoverSize = "s" | "m";
export const DEFAULT_COVER_SIZE: CoverSize = "s";

export type BookCoverKey = {
  readonly kind: "book";
  /** Open Library cover id (a search hit's `cover_i`). */
  readonly olcover?: number;
  /** ISBN-13 (ISBN-10 input is converted). */
  readonly isbn?: string;
  /** Open Library work id, e.g. `OL20893680W`. */
  readonly work?: string;
  readonly size: CoverSize;
};

export type MovieCoverKey = {
  readonly kind: "movie";
  /** Wikidata entity id, e.g. `Q20856802`. */
  readonly qid?: string;
  /** IMDb id, e.g. `tt3783958`. */
  readonly imdb?: string;
  readonly size: CoverSize;
};

export type CoverKey = BookCoverKey | MovieCoverKey;

/** Same-origin path prefix of the cover routes (service-worker route, request guard). */
export const COVER_ROUTE_PREFIX = "/api/covers/";

/** Service-worker cache holding covers already seen; deleted on sign-out (FR-039). */
export const COVER_CLIENT_CACHE_NAME = "muni-covers";

const OLCOVER_PATTERN = /^[1-9]\d{0,11}$/;
const WORK_PATTERN = /^OL\d{1,12}W$/;
const QID_PATTERN = /^Q\d{1,12}$/;
const IMDB_PATTERN = /^tt\d{7,9}$/;

/** Positive Open Library cover id, or undefined. */
export function parseOlCoverId(raw: unknown): number | undefined {
  if (typeof raw === "number") {
    return Number.isSafeInteger(raw) && raw > 0 ? raw : undefined;
  }
  if (typeof raw !== "string" || !OLCOVER_PATTERN.test(raw.trim())) return undefined;
  return Number(raw.trim());
}

/** ISBN-10 or ISBN-13 with a valid checksum, as ISBN-13; undefined otherwise. */
export function parseCoverIsbn(raw: unknown): string | undefined {
  if (typeof raw !== "string" || raw.trim() === "" || !isValidIsbn(raw)) return undefined;
  return normalizeIsbn(raw);
}

/** Open Library work id (`OL…W`, a `/works/` prefix is stripped), or undefined. */
export function parseOpenLibraryWorkId(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const work = normalizeOpenLibraryWorkKey(raw);
  return WORK_PATTERN.test(work) ? work : undefined;
}

/** Wikidata entity id (`Q…`), or undefined. */
export function parseWikidataId(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const qid = raw.trim();
  return QID_PATTERN.test(qid) ? qid : undefined;
}

/** IMDb title id (`tt` + 7 to 9 digits), or undefined. */
export function parseCoverImdbId(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const imdb = raw.trim();
  return IMDB_PATTERN.test(imdb) ? imdb : undefined;
}

/** `s` or `m`; anything else (or nothing) is the default `s`. */
export function parseCoverSize(raw: unknown): CoverSize {
  return raw === "m" ? "m" : DEFAULT_COVER_SIZE;
}

/** Query parameters as read from a URL (URLSearchParams satisfies it). */
export type CoverParamReader = { get(name: string): string | null };

/**
 * Reads `olcover`, `isbn`, `work` and `size`. Invalid values are dropped one by one;
 * null when no valid key remains (400 `invalid_key`). Unknown parameters are ignored.
 */
export function parseBookCoverKey(params: CoverParamReader): BookCoverKey | null {
  const olcover = parseOlCoverId(params.get("olcover"));
  const isbn = parseCoverIsbn(params.get("isbn"));
  const work = parseOpenLibraryWorkId(params.get("work"));
  return buildBookCoverKey({ olcover, isbn, work }, parseCoverSize(params.get("size")));
}

/** Reads `qid`, `imdb` and `size`; null when no valid key remains. */
export function parseMovieCoverKey(params: CoverParamReader): MovieCoverKey | null {
  const qid = parseWikidataId(params.get("qid"));
  const imdb = parseCoverImdbId(params.get("imdb"));
  return buildMovieCoverKey({ qid, imdb }, parseCoverSize(params.get("size")));
}

/** A book key from already validated parts (absent parts omitted); null when empty. */
export function buildBookCoverKey(
  parts: { olcover?: number; isbn?: string; work?: string },
  size: CoverSize,
): BookCoverKey | null {
  if (parts.olcover === undefined && parts.isbn === undefined && parts.work === undefined) {
    return null;
  }
  return {
    kind: "book",
    ...(parts.olcover !== undefined && { olcover: parts.olcover }),
    ...(parts.isbn !== undefined && { isbn: parts.isbn }),
    ...(parts.work !== undefined && { work: parts.work }),
    size,
  };
}

/** A movie key from already validated parts (absent parts omitted); null when empty. */
export function buildMovieCoverKey(
  parts: { qid?: string; imdb?: string },
  size: CoverSize,
): MovieCoverKey | null {
  if (parts.qid === undefined && parts.imdb === undefined) return null;
  return {
    kind: "movie",
    ...(parts.qid !== undefined && { qid: parts.qid }),
    ...(parts.imdb !== undefined && { imdb: parts.imdb }),
    size,
  };
}

/** Key parameters in their fixed order (equal keys give equal URLs and cache keys). */
function keyParams(key: CoverKey): [string, string][] {
  const entries: [string, string | number | undefined][] =
    key.kind === "book"
      ? [
          ["olcover", key.olcover],
          ["isbn", key.isbn],
          ["work", key.work],
        ]
      : [
          ["qid", key.qid],
          ["imdb", key.imdb],
        ];
  return entries.flatMap(([name, value]) =>
    value === undefined ? [] : [[name, String(value)] as [string, string]],
  );
}

/** Server cache key: `book|olcover=…|isbn=…|work=…|s` (absent params omitted). */
export function coverCacheKey(key: CoverKey): string {
  const params = keyParams(key).map(([name, value]) => `${name}=${value}`);
  return [key.kind, ...params, key.size].join("|");
}

/** Same-origin request path, e.g. `/api/covers/book?isbn=9782070612758&size=s`. */
export function coverRequestPath(key: CoverKey): string {
  const query = [...keyParams(key), ["size", key.size]]
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join("&");
  return `${COVER_ROUTE_PREFIX}${key.kind}?${query}`;
}

/** `coverKey` of a book search hit: its Open Library cover id. */
export function bookCoverKeyToken(coverId: number): string {
  return `olcover:${coverId}`;
}

/** `coverKey` of a film or series search hit: its Wikidata entity id. */
export function movieCoverKeyToken(wikidataId: string): string {
  return `qid:${wikidataId}`;
}

/** Parses a hit's `coverKey` (`olcover:{id}` or `qid:{id}`); null when malformed. */
export function parseCoverKeyToken(
  token: unknown,
): { kind: "book"; olcover: number } | { kind: "movie"; qid: string } | null {
  if (typeof token !== "string") return null;
  const separator = token.indexOf(":");
  if (separator === -1) return null;
  const prefix = token.slice(0, separator);
  const value = token.slice(separator + 1);
  if (prefix === "olcover") {
    const olcover = parseOlCoverId(value);
    return olcover === undefined ? null : { kind: "book", olcover };
  }
  if (prefix === "qid") {
    const qid = parseWikidataId(value);
    return qid === undefined ? null : { kind: "movie", qid };
  }
  return null;
}
