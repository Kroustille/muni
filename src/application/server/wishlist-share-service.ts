import { coverCacheKey, type BookCoverKey } from "../../domain/cover-key";
import {
  isShareActive,
  isShareTokenFormat,
  normalizeDisplayName,
  SHARE_PAGE_MAX_ENTRIES,
  shareExpiresAt,
  sortWishlistEntries,
  toWishlistEntry,
  wishlistCoverKey,
  WISHLIST_ITEM_TYPES,
  type ShareAnswer,
  type ShareState,
  type ShareStatus,
  type WishlistEntry,
} from "../../domain/wishlist";
import type { CoverResult, ResolveCover } from "../covers/resolve-cover";
import type { IdGenerator } from "../ports/id-generator";
import type { ShareTokenDeriver } from "../ports/share-token-deriver";
import type { WishlistReader } from "../ports/wishlist-reader";
import type { WishlistShareRepository, WishlistShareRow } from "../ports/wishlist-share-repository";

/**
 * The wishlist share link on the server (018, contracts/wishlist-share-api.md). Tokens are derived
 * from the server secret and recomputed on demand; only their hash is stored. Without a deriver
 * (no valid SHARE_LINK_SECRET) the service runs disabled: no URL, no write, no public page — but
 * the owner can still remove a stored link. Nothing here logs a token, a URL or an answer.
 */

export type ShareWriteError = "sharing_unavailable" | "invalid_display_name" | "no_share";

export type ShareWriteResult =
  | { ok: true; answer: ShareAnswer }
  | { ok: false; error: ShareWriteError };

/** What the public page shows; `userId` and `shareId` stay on the server (cover budget only). */
export type PublicWishlist = {
  displayName: string;
  entries: WishlistEntry[];
  /** Books on the list beyond the newest SHARE_PAGE_MAX_ENTRIES. */
  hidden: number;
  shareId: string;
  userId: string;
};

export interface WishlistShareService {
  /** False when the server has no valid secret (fail closed). */
  readonly available: boolean;
  status(userId: string): Promise<ShareAnswer>;
  /** Creates the link, or regenerates it (new id, new token, new expiry) when one exists. */
  create(userId: string, displayName: string): Promise<ShareWriteResult>;
  /** A new link in place of the current one, keeping its name unless another is given. */
  regenerate(userId: string, displayName?: string): Promise<ShareWriteResult>;
  /** Same link, same expiry, another name. */
  rename(userId: string, displayName: string): Promise<ShareWriteResult>;
  /** Idempotent; works while sharing is disabled too. */
  revoke(userId: string): Promise<void>;
  /** The list behind a presented token, or null (the uniform 404). */
  resolvePublic(rawToken: string): Promise<PublicWishlist | null>;
  /** A cover of a book currently on that list, on the share's own miss budget; else null. */
  resolvePublicCover(rawToken: string, key: BookCoverKey): Promise<CoverResult | null>;
}

export type WishlistShareServiceDeps = {
  shares: WishlistShareRepository;
  reader: WishlistReader;
  /** Absent: sharing disabled. */
  deriver: ShareTokenDeriver | undefined;
  /** SHA-256 hex of a token (`TokenGenerator.hash`). */
  hash: (token: string) => string;
  ids: IdGenerator;
  now: () => Date;
  appUrl: string;
  resolveCover: ResolveCover;
};

/** Miss budget of a share's covers, apart from the owner's own (research R14). */
export function shareCoverBudgetKey(shareId: string): string {
  return `share:${shareId}`;
}

export function createWishlistShareService(deps: WishlistShareServiceDeps): WishlistShareService {
  const { shares, reader, deriver, hash, ids, now } = deps;
  const baseUrl = deps.appUrl.replace(/\/+$/, "");
  const unavailable = { ok: false, error: "sharing_unavailable" } as const;
  const invalidName = { ok: false, error: "invalid_display_name" } as const;
  const noShare = { ok: false, error: "no_share" } as const;

  function describe(row: WishlistShareRow): ShareStatus {
    const dates = {
      displayName: row.displayName,
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
    };
    const dateState: ShareState = isShareActive(row.expiresAt, now()) ? "active" : "expired";
    if (deriver === undefined) return { ...dates, state: dateState };
    const token = deriver.derive(row.userId, row.id);
    if (hash(token) !== row.tokenHash) return { ...dates, state: "invalidated" };
    if (dateState === "expired") return { ...dates, state: "expired" };
    return { ...dates, state: "active", url: `${baseUrl}/envies/${token}` };
  }

  const answer = (row: WishlistShareRow | null): ShareAnswer => ({
    available: deriver !== undefined,
    share: row === null ? null : describe(row),
  });

  async function issue(
    active: ShareTokenDeriver,
    userId: string,
    displayName: string,
  ): Promise<ShareWriteResult> {
    const id = ids.newId();
    const createdAt = now();
    const row: WishlistShareRow = {
      userId,
      id,
      tokenHash: hash(active.derive(userId, id)),
      displayName,
      createdAt,
      expiresAt: shareExpiresAt(createdAt),
    };
    await shares.replaceForUser(row);
    return { ok: true, answer: answer(row) };
  }

  /** The row behind a presented token: enabled, well-formed, known, made by this secret, live. */
  async function lookup(rawToken: string): Promise<WishlistShareRow | null> {
    if (deriver === undefined || !isShareTokenFormat(rawToken)) return null;
    const row = await shares.findByTokenHash(hash(rawToken));
    if (row === null) return null;
    if (!deriver.matches(rawToken, row.userId, row.id)) return null;
    return isShareActive(row.expiresAt, now()) ? row : null;
  }

  async function listFor(row: WishlistShareRow): Promise<PublicWishlist> {
    const { sources, total } = await reader.listForShare(
      row.userId,
      WISHLIST_ITEM_TYPES,
      SHARE_PAGE_MAX_ENTRIES,
    );
    return {
      displayName: row.displayName,
      entries: sortWishlistEntries(sources.map(toWishlistEntry)),
      hidden: Math.max(0, total - sources.length),
      shareId: row.id,
      userId: row.userId,
    };
  }

  return {
    available: deriver !== undefined,

    async status(userId) {
      return answer(await shares.findByUser(userId));
    },

    async create(userId, rawName) {
      if (deriver === undefined) return unavailable;
      const displayName = normalizeDisplayName(rawName);
      if (displayName === null) return invalidName;
      return issue(deriver, userId, displayName);
    },

    async regenerate(userId, rawName) {
      if (deriver === undefined) return unavailable;
      let displayName: string | null;
      if (rawName === undefined) {
        displayName = (await shares.findByUser(userId))?.displayName ?? null;
        if (displayName === null) return noShare;
      } else {
        displayName = normalizeDisplayName(rawName);
        if (displayName === null) return invalidName;
      }
      return issue(deriver, userId, displayName);
    },

    async rename(userId, rawName) {
      if (deriver === undefined) return unavailable;
      const displayName = normalizeDisplayName(rawName);
      if (displayName === null) return invalidName;
      const row = await shares.rename(userId, displayName);
      return row === null ? noShare : { ok: true, answer: answer(row) };
    },

    async revoke(userId) {
      await shares.deleteForUser(userId);
    },

    async resolvePublic(rawToken) {
      const row = await lookup(rawToken);
      return row === null ? null : listFor(row);
    },

    async resolvePublicCover(rawToken, key) {
      const row = await lookup(rawToken);
      if (row === null) return null;
      const wanted = coverCacheKey(key);
      const { entries, shareId } = await listFor(row);
      const listed = entries.some((entry) => {
        const own = wishlistCoverKey(entry, key.size);
        return own !== null && coverCacheKey(own) === wanted;
      });
      if (!listed) return null;
      return deps.resolveCover(key, shareCoverBudgetKey(shareId));
    },
  };
}
