import type { WishlistItemType, WishlistSource } from "../../domain/wishlist";

/** Server read of the public projection's sources (018 research R18). */
export interface WishlistReader {
  /**
   * Non-deleted items of `types` carrying the mention, newest first, at most `limit`; only the
   * `WishlistSource` columns. `total` counts every matching item, shown or not.
   */
  listForShare(
    userId: string,
    types: readonly WishlistItemType[],
    limit: number,
  ): Promise<{ sources: WishlistSource[]; total: number }>;
}
