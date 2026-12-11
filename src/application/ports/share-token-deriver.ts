/**
 * Wishlist share tokens (018 research R8–R9): `base64url(HMAC-SHA256(key, shareTokenMessage(userId,
 * shareId)))`. The adapter (`src/adapters/node/share-token-deriver.ts`) is the only code that sees
 * the key; the composition root builds it only when `SHARE_LINK_SECRET` is valid, so its absence
 * is the disabled mode (fail closed, R26).
 */
export interface ShareTokenDeriver {
  /** base64url HMAC-SHA256 of shareTokenMessage(userId, shareId) under the server secret. */
  derive(userId: string, shareId: string): string;
  /** Constant-time comparison of a presented token with derive(userId, shareId). */
  matches(presented: string, userId: string, shareId: string): boolean;
}
