/**
 * The one share link of an account (018 `wishlist_shares`). Only the random share id and the
 * SHA-256 hex of the derived token are stored, never the token itself.
 */
export type WishlistShareRow = {
  userId: string;
  id: string;
  tokenHash: string;
  displayName: string;
  createdAt: Date;
  expiresAt: Date;
};

export interface WishlistShareRepository {
  findByUser(userId: string): Promise<WishlistShareRow | null>;
  findByTokenHash(tokenHash: string): Promise<WishlistShareRow | null>;
  /** Deletes the user's row (if any) and inserts `row`, in one transaction. */
  replaceForUser(row: WishlistShareRow): Promise<void>;
  /** Renames the user's row; null when there is none. */
  rename(userId: string, displayName: string): Promise<WishlistShareRow | null>;
  /** Idempotent. */
  deleteForUser(userId: string): Promise<void>;
}
