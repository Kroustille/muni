import type { RuntimeCaching } from "serwist";
import { CacheableResponsePlugin, CacheFirst, ExpirationPlugin, NetworkOnly } from "serwist";

import { COVER_CLIENT_CACHE_NAME, COVER_ROUTE_PREFIX } from "@/domain/cover-key";

/**
 * Per-account answers (sync pulls, the auth session) and the sign-in pages, which carry one-time
 * tokens (`/auth/verify?token=…` keeps it in a hidden input, `/auth/callback?code=…`): never
 * written to Cache Storage.
 */
const PRIVATE_API_PREFIXES = [
  "/api/sync/",
  "/api/auth/",
  "/auth/",
  // 018: a share link and its covers (capability URLs) and the owner's link status.
  "/envies/",
  "/api/wishlist-share",
] as const;

export function isPrivateApiRequest({
  sameOrigin,
  url,
}: {
  sameOrigin: boolean;
  url: URL;
}): boolean {
  return sameOrigin && PRIVATE_API_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));
}

/**
 * Covers already seen display offline (FR-039, contracts/covers-api.md): same-origin
 * `/api/covers/*`, cache first, 200 answers only. Listed before `defaultCache`, whose
 * NetworkFirst `/api/` route would otherwise take them. Sign-out deletes this cache.
 */
const coverCaching: RuntimeCaching = {
  matcher: ({ request, sameOrigin, url }) =>
    sameOrigin && request.method === "GET" && url.pathname.startsWith(COVER_ROUTE_PREFIX),
  handler: new CacheFirst({
    cacheName: COVER_CLIENT_CACHE_NAME,
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({
        maxEntries: 1500,
        maxAgeSeconds: 90 * 24 * 60 * 60,
        purgeOnQuotaError: true,
      }),
    ],
  }),
};

/**
 * `defaultCache` keeps every same-origin `/api/` GET for 24 h in "apis", sync pulls and the
 * session included: another account on the device could read them, and offline the cached
 * session would pass for a live one. The app reads IndexedDB offline, so these go to the
 * network only (offline they fail like any unreachable server, which the app expects).
 */
const privateApiNetworkOnly: RuntimeCaching = {
  matcher: isPrivateApiRequest,
  handler: new NetworkOnly(),
};

/** Muni's rules first, then Serwist's `defaultCache` for the app shell and other assets. */
export function buildRuntimeCaching(defaultCache: readonly RuntimeCaching[]): RuntimeCaching[] {
  return [coverCaching, privateApiNetworkOnly, ...defaultCache];
}
