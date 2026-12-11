import { createHmac, timingSafeEqual } from "node:crypto";

import type { ShareTokenDeriver } from "../../application/ports/share-token-deriver";
import { isShareTokenFormat, shareTokenMessage } from "../../domain/wishlist";

/** Shortest accepted key, as in `SHARE_LINK_SECRET` parsing. */
const MIN_KEY_BYTES = 32;

/** HMAC-SHA256 of `message` under `key` (exported for the RFC 4231 test vectors). */
export function hmacSha256(key: Uint8Array, message: Uint8Array): Uint8Array {
  return new Uint8Array(createHmac("sha256", key).update(message).digest());
}

/**
 * The only code that sees the share-link key (018 research R8). Tokens are compared as their
 * 43-character text, so a non-canonical spelling of the same bytes never matches.
 */
export function createShareTokenDeriver(key: Uint8Array): ShareTokenDeriver {
  if (key.length < MIN_KEY_BYTES) {
    throw new Error(`share link key must hold at least ${MIN_KEY_BYTES} bytes`);
  }
  const secret = Uint8Array.from(key);
  const derive = (userId: string, shareId: string) =>
    Buffer.from(hmacSha256(secret, shareTokenMessage(userId, shareId))).toString("base64url");

  return {
    derive,
    matches(presented, userId, shareId) {
      if (!isShareTokenFormat(presented)) return false;
      const expected = Buffer.from(derive(userId, shareId), "ascii");
      const given = Buffer.from(presented, "ascii");
      return expected.length === given.length && timingSafeEqual(expected, given);
    },
  };
}
