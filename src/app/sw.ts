import { defaultCache } from "@serwist/next/worker";
import type { PrecacheEntry, RuntimeCaching, SerwistGlobalConfig } from "serwist";
import { CacheableResponsePlugin, CacheFirst, ExpirationPlugin, Serwist } from "serwist";

import { COVER_CLIENT_CACHE_NAME, COVER_ROUTE_PREFIX } from "@/domain/cover-key";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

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

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [coverCaching, ...defaultCache],
});

serwist.addEventListeners();
