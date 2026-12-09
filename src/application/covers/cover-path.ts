import {
  buildBookCoverKey,
  buildMovieCoverKey,
  coverRequestPath,
  DEFAULT_COVER_SIZE,
  parseCoverImdbId,
  parseCoverIsbn,
  parseCoverKeyToken,
  parseOpenLibraryWorkId,
  type CoverKey,
  type CoverSize,
} from "@/domain/cover-key";
import type { ItemType } from "@/domain/item";

/**
 * What a cover can be found from: an item (books: `workId` + `isbn`, films and series:
 * `imdbId`) or a catalog hit carrying `coverKey` (`olcover:{id}` or `qid:{id}`). Extra
 * fields are ignored, so an `Item`, a `BookCatalogHit` or a `MovieSearchHit` fits as is.
 */
export type CoverSubject = {
  readonly type?: ItemType;
  readonly coverKey?: string | null;
  readonly isbn?: string | null;
  readonly workId?: string | null;
  readonly imdbId?: string | null;
};

function itemCoverKey(subject: CoverSubject, size: CoverSize): CoverKey | null {
  if (subject.type === "book") {
    const isbn = parseCoverIsbn(subject.isbn);
    const work = parseOpenLibraryWorkId(subject.workId);
    return buildBookCoverKey({ isbn, work }, size);
  }
  if (subject.type === "movie") {
    return buildMovieCoverKey({ imdb: parseCoverImdbId(subject.imdbId) }, size);
  }
  return null;
}

/**
 * Same-origin URL of the cover or poster to show for `subject`, or null when there is
 * nothing to look up (recipes, shopping, music, items without catalog ids): then no request
 * is made and the `Cover` placeholder stays. A hit's `coverKey` wins over its other fields;
 * a hit without one falls back to the item rules when `type` is given, so quick-add can pass
 * `{ type: "book", ...hit }`. The browser only ever requests `/api/covers/…` on the app's
 * own origin (X2); every non-200 answer keeps the placeholder.
 *
 * @example <Cover title={item.title} domain="books" src={coverPathFor(item)} />
 * @example <Cover size="m" … src={coverPathFor(item, "m")} /> // detail hero
 */
export function coverPathFor(
  subject: CoverSubject,
  size: CoverSize = DEFAULT_COVER_SIZE,
): string | null {
  const token = parseCoverKeyToken(subject.coverKey);
  const key =
    token?.kind === "book"
      ? buildBookCoverKey({ olcover: token.olcover }, size)
      : token?.kind === "movie"
        ? buildMovieCoverKey({ qid: token.qid }, size)
        : itemCoverKey(subject, size);
  return key === null ? null : coverRequestPath(key);
}
