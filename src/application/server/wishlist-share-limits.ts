import { clientIpFromForwardedFor, ipRateLimitKey } from "../auth/client-ip";
import { createRateLimiter, type RateLimiter } from "../auth/rate-limit";

/**
 * In-memory limits of the share routes (018 research R13), counted before any parsing or lookup
 * so a 429 says nothing about a token. Same single-instance trade-off as the sign-in limits.
 */
export const SHARE_PAGE_LIMIT = 60;
export const SHARE_COVER_LIMIT = 600;
export const SHARE_PUBLIC_WINDOW_MS = 15 * 60 * 1000;
/** Owner POSTs (create or regenerate) per user, so a loop cannot churn links. */
export const SHARE_CREATE_LIMIT = 10;
export const SHARE_CREATE_WINDOW_MS = 60 * 60 * 1000;

export type WishlistShareLimits = {
  /** Public page, per client bucket. */
  page: RateLimiter;
  /** Public covers, per client bucket. */
  cover: RateLimiter;
  /** Owner create/regenerate, per user id. */
  create: RateLimiter;
};

export function createWishlistShareLimits(now: () => number): WishlistShareLimits {
  return {
    page: createRateLimiter({ limit: SHARE_PAGE_LIMIT, windowMs: SHARE_PUBLIC_WINDOW_MS, now }),
    cover: createRateLimiter({ limit: SHARE_COVER_LIMIT, windowMs: SHARE_PUBLIC_WINDOW_MS, now }),
    create: createRateLimiter({ limit: SHARE_CREATE_LIMIT, windowMs: SHARE_CREATE_WINDOW_MS, now }),
  };
}

/** Shared by every visitor when no trusted proxy gives an address. */
export const UNKNOWN_CLIENT_BUCKET = "unknown";

/**
 * A visitor's bucket: the client address from the trusted proxy (IPv6 by /64), else the one
 * shared `unknown` bucket. Without `trustProxy`, X-Forwarded-For is whatever the client sent.
 */
export function shareClientBucket(trustProxy: boolean, forwardedFor: string | null): string {
  const ip = trustProxy ? clientIpFromForwardedFor(forwardedFor) : null;
  return ip === null ? UNKNOWN_CLIENT_BUCKET : ipRateLimitKey(ip);
}
