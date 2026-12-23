import type {
  RouteHandlerCallback,
  RuntimeCaching,
  SerwistPlugin,
  StrategyHandler,
  StrategyOptions,
} from "serwist";
import {
  CacheableResponsePlugin,
  CacheFirst,
  ExpirationPlugin,
  NetworkFirst,
  NetworkOnly,
  Strategy,
} from "serwist";

import { THREAD_PARAMS } from "@/application/memories-growth/period-url";
import { BUILD_HEADER } from "@/composition/build-id";
import { fillShell, isShellUrl, shellFor } from "@/composition/page-shells";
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

// ---------------------------------------------------------------------------------------------
// 023 US3: pages from the device, one build at a time.
//
// The worker stores the build's static pages on install (precache, answered before any rule
// below), and one shell per route with a dynamic segment, which the first page rule fills with
// the id of the address. The other rules cover what it cannot store in advance: the router's RSC
// payloads, and any address no stored page answers. Their caches carry the build id in their
// name, and only answers of that same build go in (`x-muni-build`), so a stored page never meets
// another build's code. A new worker deletes the previous builds' page caches when it activates.
// ---------------------------------------------------------------------------------------------

/** D2: how long a page the device lacks waits for the network before a stored copy is used. */
export const PAGE_NETWORK_TIMEOUT_MS = 2_000;

/** Page caches before 023 (Serwist's `defaultCache` names): one shared by every build. */
const LEGACY_PAGE_CACHES = ["pages-rsc-prefetch", "pages-rsc", "pages"] as const;

/** This build's page caches: documents, RSC navigations and RSC prefetches. */
export function pageCacheNames(buildId: string) {
  return {
    html: `pages-${buildId}`,
    rsc: `pages-rsc-${buildId}`,
    rscPrefetch: `pages-rsc-prefetch-${buildId}`,
  } as const;
}

/** A page cache of another build, or of a worker from before 023. Covers and precache are not. */
export function isOtherBuildPageCache(name: string, buildId: string): boolean {
  if ((Object.values(pageCacheNames(buildId)) as string[]).includes(name)) return false;
  return name === "pages" || name.startsWith("pages-");
}

/** On activate: the stored pages of other builds go (FR-008). Returns the deleted names. */
export async function deleteOtherBuildPageCaches(
  caches: Pick<CacheStorage, "keys" | "delete">,
  buildId: string,
): Promise<string[]> {
  const stale = (await caches.keys()).filter((name) => isOtherBuildPageCache(name, buildId));
  await Promise.all(stale.map((name) => caches.delete(name)));
  return stale;
}

/**
 * Only a whole answer (200, never a redirect) of this very build is stored: during a deploy the
 * server may already run the next build while this worker still serves the previous one.
 */
export function sameBuildOnly(buildId: string): SerwistPlugin {
  return {
    cacheWillUpdate: async ({ response }) =>
      response.status === 200 &&
      !response.redirected &&
      response.headers.get(BUILD_HEADER) === buildId
        ? response
        : null,
  };
}

/**
 * A plugin for the precache. A newer build's worker waits while this one still has work for an
 * open page, so this worker may still answer a page opened or reloaded (« Recharger ») then. Its
 * stored page would be the old build again: until the newer worker takes over, a page comes from
 * the network (the newer build, as before 023), and this build's stored page only if the network
 * fails. Scripts and other files are unaffected: this build's open pages still need them.
 */
export function newerBuildFirst({
  newerBuildWaiting,
  storedPage,
}: {
  newerBuildWaiting: () => boolean;
  storedPage: (request: Request) => Promise<Response | undefined>;
}): SerwistPlugin {
  const isPage = (request: Request) => request.mode === "navigate";
  // The precache looks a page up by its key (a plain request): the fetch event has the page's.
  const fetched = (event: ExtendableEvent | undefined) =>
    (event as Partial<FetchEvent> | undefined)?.request;
  return {
    cachedResponseWillBeUsed: async ({ event, cachedResponse }) => {
      const request = fetched(event);
      return request && isPage(request) && newerBuildWaiting() ? undefined : cachedResponse;
    },
    handlerDidError: async ({ request }) => (isPage(request) ? storedPage(request) : undefined),
  };
}

/**
 * A plugin for the precache. A shell (2026-12-23) is rendered by the server when asked, so it is
 * stored only as a whole answer of this very build; anything else fails the install, and the
 * browser tries the new worker again later. The other entries follow Serwist's own rule, which a
 * plugin of this kind replaces: anything but an error.
 */
export function shellsOfBuild(buildId: string): SerwistPlugin {
  const sameBuild = sameBuildOnly(buildId);
  return {
    cacheWillUpdate: async (params) => {
      if (isShellUrl(new URL(params.request.url).pathname)) {
        return sameBuild.cacheWillUpdate!(params);
      }
      return params.response.status >= 400 ? null : params.response;
    },
  };
}

/** Same-origin page traffic: not an API, not a build asset, not a private page. */
function isPageTraffic({ sameOrigin, url }: { sameOrigin: boolean; url: URL }): boolean {
  return (
    sameOrigin &&
    !url.pathname.startsWith("/api/") &&
    !url.pathname.startsWith("/_next/") &&
    !isPrivateApiRequest({ sameOrigin, url })
  );
}

const isRsc = (request: Request) => request.headers.get("RSC") === "1";
const isPrefetch = (request: Request) => request.headers.get("Next-Router-Prefetch") === "1";

/**
 * What the precache ignores in a URL. Setting Serwist's option replaces its default (`utm_*`,
 * `fbclid`), so both are repeated. The Fil de vie's period (027) is read in the browser only: a
 * link with one opens the stored page, even offline. Any other query is another page.
 */
export const STORED_PAGE_IGNORED_PARAMS: RegExp[] = [
  /^utm_/,
  /^fbclid$/,
  ...THREAD_PARAMS.map((name) => new RegExp(`^${name}$`)),
];

/**
 * The URL a page is stored under: without the period (027), nor the cache-busting `_rsc` of
 * Next's RSC requests. For Serwist's exact lookups, which ignore the option above.
 */
export function storedPageUrl(url: URL): URL {
  const page = new URL(url.href);
  for (const name of ["_rsc", ...THREAD_PARAMS]) page.searchParams.delete(name);
  return page;
}

/**
 * `/items/x?edit=1` is stored and looked up as `/items/x` (028): the page reads `edit` in the
 * browser, so both are the same document. Any other query is still another page.
 */
export const withoutEdit: SerwistPlugin = {
  cacheKeyWillBeUsed: async ({ request }) => {
    const url = new URL(request.url);
    if (!url.searchParams.has("edit")) return request;
    url.searchParams.delete("edit");
    return url.href;
  },
};

/**
 * Network first, for at most `timeoutMs`; then the stored copy of this build, if any. With
 * nothing stored, `whenNothingStored: "wait"` keeps waiting for the network, while `"fail"`
 * fails at once: the router then opens the page with a full navigation, which the worker answers
 * from the pages it stored on install. The network answer is still stored when it comes.
 */
export class NetworkFirstWithin extends Strategy {
  private readonly timeoutMs: number;
  private readonly whenNothingStored: "wait" | "fail";

  constructor(
    options: StrategyOptions & { timeoutMs: number; whenNothingStored: "wait" | "fail" },
  ) {
    const { timeoutMs, whenNothingStored, ...strategyOptions } = options;
    super(strategyOptions);
    this.timeoutMs = timeoutMs;
    this.whenNothingStored = whenNothingStored;
  }

  async _handle(request: Request, handler: StrategyHandler): Promise<Response | undefined> {
    const network = handler.fetchAndCachePut(request).then(
      (response) => response,
      () => undefined,
    );
    void handler.waitUntil(network);
    const timedOut = Symbol("timed out");
    let timer: ReturnType<typeof setTimeout> | undefined;
    const first = await Promise.race([
      network,
      new Promise<typeof timedOut>((resolve) => {
        timer = setTimeout(() => resolve(timedOut), this.timeoutMs);
      }),
    ]);
    clearTimeout(timer);
    if (first !== timedOut && first !== undefined) return first;
    const stored = await handler.cacheMatch(request);
    if (stored !== undefined) return stored;
    if (first === timedOut && this.whenNothingStored === "wait") return network;
    return undefined;
  }
}

/**
 * The stored copy of this build if any; else the network for at most `timeoutMs`, then a
 * failure, so a stalled prefetch never holds the router's navigation. The network answer is
 * still stored when it comes, for the next time.
 */
export class CacheFirstWithin extends Strategy {
  private readonly timeoutMs: number;

  constructor(options: StrategyOptions & { timeoutMs: number }) {
    const { timeoutMs, ...strategyOptions } = options;
    super(strategyOptions);
    this.timeoutMs = timeoutMs;
  }

  async _handle(request: Request, handler: StrategyHandler): Promise<Response | undefined> {
    const stored = await handler.cacheMatch(request);
    if (stored !== undefined) return stored;
    const network = handler.fetchAndCachePut(request).then(
      (response) => response,
      () => undefined,
    );
    void handler.waitUntil(network);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const answer = await Promise.race([
      network,
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), this.timeoutMs);
      }),
    ]);
    clearTimeout(timer);
    return answer;
  }
}

export type PageCachingOptions = {
  buildId: string;
  /** Whether this worker stored this exact URL on install (one of its build's static pages). */
  isStoredPage: (url: URL) => boolean;
  /** The paths of the shells this worker stored on install, one per dynamic route. */
  shells: readonly string[];
  /** The stored answer of one of them. */
  storedShell: (path: string) => Promise<Response | undefined>;
  newerBuildWaiting: () => boolean;
};

/**
 * Opens an address from its route's shell, at once, like a static page: no wait for the network.
 * While a newer build waits, the network goes first, as in `newerBuildFirst`. Whenever the shell
 * can't be used (gone, unreadable), `otherwise` answers: the network is never out of reach.
 */
export function shellFirst({
  page,
  newerBuildWaiting,
  otherwise,
}: {
  page: (url: URL) => Promise<Response | undefined>;
  newerBuildWaiting: () => boolean;
  otherwise: Strategy;
}): RouteHandlerCallback {
  return async (options) => {
    if (newerBuildWaiting()) {
      const newer = await fetch(options.request).catch(() => undefined);
      if (newer !== undefined) return newer;
    }
    const filled = await page(options.url).catch(() => undefined);
    return filled ?? otherwise.handle(options);
  };
}

function pageRules({
  buildId,
  isStoredPage,
  shells,
  storedShell,
  newerBuildWaiting,
}: PageCachingOptions): RuntimeCaching[] {
  const names = pageCacheNames(buildId);
  const sameBuild = sameBuildOnly(buildId);
  /**
   * The shell of an address, whatever its query: these pages read it in the browser. A static
   * page beside the route is not one of its ids (`/progression/objectifs/nouveau?x=1`).
   */
  const shellOf = (url: URL) => {
    const shell = shellFor(url.pathname, shells);
    return shell !== null && isStoredPage(new URL(url.pathname, url)) ? null : shell;
  };
  /** Documents from the network, for at most D2; then the copy kept from an earlier visit. */
  const documents = new NetworkFirst({
    cacheName: names.html,
    networkTimeoutSeconds: PAGE_NETWORK_TIMEOUT_MS / 1000,
    plugins: [
      withoutEdit,
      sameBuild,
      new ExpirationPlugin({ maxEntries: 64, purgeOnQuotaError: true }),
    ],
  });
  return [
    // Prefetches (the bottom bar's tabs, every link in view): the same for every account and
    // fixed within a build, so stored once and answered from the device from then on. Not
    // stored yet: at most D2 on the network, since the router waits for a pending prefetch.
    {
      matcher: ({ request, sameOrigin, url }) =>
        isPageTraffic({ sameOrigin, url }) && isRsc(request) && isPrefetch(request),
      handler: new CacheFirstWithin({
        cacheName: names.rscPrefetch,
        timeoutMs: PAGE_NETWORK_TIMEOUT_MS,
        plugins: [sameBuild, new ExpirationPlugin({ maxEntries: 512, purgeOnQuotaError: true })],
      }),
    },
    // An in-app navigation to a stored page, or to one a shell opens: at most D2 on the network,
    // then a full navigation that opens it from the device.
    {
      matcher: ({ request, sameOrigin, url }) =>
        isPageTraffic({ sameOrigin, url }) &&
        isRsc(request) &&
        !isPrefetch(request) &&
        (isStoredPage(storedPageUrl(url)) || shellOf(url) !== null),
      handler: new NetworkFirstWithin({
        cacheName: names.rsc,
        timeoutMs: PAGE_NETWORK_TIMEOUT_MS,
        whenNothingStored: "fail",
        plugins: [sameBuild, new ExpirationPlugin({ maxEntries: 128, purgeOnQuotaError: true })],
      }),
    },
    // Any other in-app navigation (a query on a static page, an odd id): at most D2, then the
    // copy kept from an earlier visit, else the network whenever it answers.
    {
      matcher: ({ request, sameOrigin, url }) =>
        isPageTraffic({ sameOrigin, url }) && isRsc(request) && !isPrefetch(request),
      handler: new NetworkFirstWithin({
        cacheName: names.rsc,
        timeoutMs: PAGE_NETWORK_TIMEOUT_MS,
        whenNothingStored: "wait",
        plugins: [sameBuild, new ExpirationPlugin({ maxEntries: 128, purgeOnQuotaError: true })],
      }),
    },
    // Opening the page of a dynamic route (a composition, a person…): its shell.
    {
      matcher: ({ request, sameOrigin, url }) =>
        isPageTraffic({ sameOrigin, url }) && request.mode === "navigate" && shellOf(url) !== null,
      handler: shellFirst({
        page: async (url) => {
          const shell = shellOf(url);
          const stored = shell === null ? undefined : await storedShell(shell.url);
          return shell === null || stored === undefined ? undefined : fillShell(stored, shell.id);
        },
        newerBuildWaiting,
        otherwise: documents,
      }),
    },
    // Opening any other page the worker did not store: the same as in the app.
    {
      matcher: ({ request, sameOrigin, url }) =>
        isPageTraffic({ sameOrigin, url }) && request.mode === "navigate",
      handler: documents,
    },
  ];
}

/** `defaultCache` without its page rules, which wrote every build's pages to shared caches. */
function withoutLegacyPageRules(defaultCache: readonly RuntimeCaching[]): RuntimeCaching[] {
  return defaultCache.filter((rule) => {
    const cacheName = (rule.handler as { cacheName?: unknown }).cacheName;
    return !(LEGACY_PAGE_CACHES as readonly unknown[]).includes(cacheName);
  });
}

/**
 * Muni's rules first: covers, private APIs, then the build's pages (023); then Serwist's
 * `defaultCache` for the other assets, without its page rules.
 */
export function buildRuntimeCaching(
  defaultCache: readonly RuntimeCaching[],
  pages: PageCachingOptions,
): RuntimeCaching[] {
  return [
    coverCaching,
    privateApiNetworkOnly,
    ...pageRules(pages),
    ...withoutLegacyPageRules(defaultCache),
  ];
}
