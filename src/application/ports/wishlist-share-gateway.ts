import type { ShareAnswer } from "../../domain/wishlist";

/**
 * `/api/wishlist-share` from a device (018 contracts/wishlist-share-api.md § Owner API). The
 * answers carry the link's URL; the caller keeps it on screen only, never in a store.
 */
export type ShareGatewayFailure =
  /** No answer at all (offline, the network dropped). */
  | "network"
  /** 503: the server has no valid SHARE_LINK_SECRET. */
  | "unavailable"
  | "invalid_display_name"
  /** 404 on rename: there is no link (any more). */
  | "no_share"
  | "rate_limited"
  /** 401/403: no session (any more). */
  | "unauthorized"
  /** Anything else, including an answer that does not parse. */
  | "server";

export type ShareGatewayResult =
  | { ok: true; answer: ShareAnswer }
  | { ok: false; reason: ShareGatewayFailure };

export type ShareGatewayDone = { ok: true } | { ok: false; reason: ShareGatewayFailure };

export interface WishlistShareGateway {
  status(): Promise<ShareGatewayResult>;
  /** Creates the link, or regenerates it when one exists. */
  create(displayName: string): Promise<ShareGatewayResult>;
  rename(displayName: string): Promise<ShareGatewayResult>;
  revoke(): Promise<ShareGatewayDone>;
}
