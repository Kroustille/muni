import { defaultCache } from "@serwist/next/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { Serwist } from "serwist";

import { isShellUrl } from "@/composition/page-shells";

import {
  buildRuntimeCaching,
  deleteOtherBuildPageCaches,
  newerBuildFirst,
  shellsOfBuild,
  STORED_PAGE_IGNORED_PARAMS,
  storedPageUrl,
} from "./sw-runtime-caching";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

/** This worker's build (`next.config.ts` inlines it): its stored pages and page caches. */
const BUILD_ID = process.env.MUNI_BUILD_ID ?? "development";

/**
 * The build's chunks, `public/` files, static pages (023 US3) and page shells, one per route with
 * a dynamic segment: the pages open from here. (Serwist's build replaces the one mention of it.)
 */
const manifest = self.__SW_MANIFEST ?? [];
const shells = manifest
  .map((entry) => (typeof entry === "string" ? entry : entry.url))
  .filter(isShellUrl);

const newerBuildWaiting = () => self.registration.waiting !== null;

const serwist: Serwist = new Serwist({
  precacheEntries: manifest,
  precacheOptions: {
    // `/souvenirs?month=2026-03` opens the stored `/souvenirs` (027); another query does not.
    ignoreURLParametersMatching: STORED_PAGE_IGNORED_PARAMS,
    // « Recharger » while a newer build's worker waits gets the newer build, from the network.
    plugins: [
      newerBuildFirst({
        newerBuildWaiting,
        storedPage: (request) => serwist.matchPrecache(storedPageUrl(new URL(request.url)).href),
      }),
      shellsOfBuild(BUILD_ID),
    ],
  },
  skipWaiting: true,
  clientsClaim: true,
  // Off (023 US3): Serwist answers a stored page with the preload response when there is one,
  // which waits for the network; and every navigation would send a request for nothing.
  navigationPreload: false,
  // Covers cache-first, sync/auth network-only, the build's pages, then Serwist's defaults.
  runtimeCaching: buildRuntimeCaching(defaultCache, {
    buildId: BUILD_ID,
    isStoredPage: (url): boolean => serwist.getPrecacheKeyForUrl(url.href) !== undefined,
    shells,
    storedShell: (path): Promise<Response | undefined> => serwist.matchPrecache(path),
    newerBuildWaiting,
  }),
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      // One build at a time (FR-008): the previous builds' stored pages go.
      deleteOtherBuildPageCaches(self.caches, BUILD_ID),
      // A worker from before 023 turned navigation preload on: it outlives that worker.
      self.registration.navigationPreload?.disable(),
    ]),
  );
});

serwist.addEventListeners();
