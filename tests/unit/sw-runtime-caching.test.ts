import { afterEach, describe, expect, it, vi } from "vitest";

// Serwist's dev logger binds to the worker's `self` when its module loads.
vi.hoisted(() => {
  (globalThis as { self?: unknown }).self ??= globalThis;
});

import {
  CacheFirst,
  NetworkFirst,
  NetworkOnly,
  type RuntimeCaching,
  type StrategyHandler,
} from "serwist";

import {
  buildRuntimeCaching,
  CacheFirstWithin,
  deleteOtherBuildPageCaches,
  isOtherBuildPageCache,
  isPrivateApiRequest,
  newerBuildFirst,
  NetworkFirstWithin,
  PAGE_NETWORK_TIMEOUT_MS,
  type PageCachingOptions,
  pageCacheNames,
  sameBuildOnly,
  shellsOfBuild,
  STORED_PAGE_IGNORED_PARAMS,
  storedPageUrl,
  withoutEdit,
} from "@/app/sw-runtime-caching";
import { BUILD_HEADER } from "@/composition/build-id";
import { SHELL_ID, shellUrl } from "@/composition/page-shells";
import { COVER_CLIENT_CACHE_NAME } from "@/domain/cover-key";

const ORIGIN = "https://muni.example";
const BUILD = "build-b";
const STORED = new Set(["/", "/library", "/souvenirs", "/pratiques", "/plants/potager"]);
const SHELLS = ["/people/[id]", "/plants/[id]", "/items/[id]"].map(shellUrl);

/** The production `defaultCache` rules that matter here: "apis", its page rules, "others". */
const defaultCacheLike: RuntimeCaching[] = [
  {
    matcher: /\/api\/auth\/.*/,
    handler: new NetworkOnly(),
  },
  {
    matcher: ({ sameOrigin, url: { pathname } }) => sameOrigin && pathname.startsWith("/api/"),
    method: "GET",
    handler: new NetworkFirst({ cacheName: "apis" }),
  },
  {
    matcher: ({ request }) => request.headers.get("RSC") === "1",
    handler: new NetworkFirst({ cacheName: "pages-rsc-prefetch" }),
  },
  {
    matcher: ({ request }) => request.headers.get("RSC") === "1",
    handler: new NetworkFirst({ cacheName: "pages-rsc" }),
  },
  {
    matcher: ({ request }) => request.headers.get("Content-Type")?.includes("text/html") ?? false,
    handler: new NetworkFirst({ cacheName: "pages" }),
  },
  {
    matcher: ({ sameOrigin, url: { pathname } }) => sameOrigin && !pathname.startsWith("/api/"),
    handler: new NetworkFirst({ cacheName: "others" }),
  },
];

const rules = (shells: Partial<PageCachingOptions> = {}) =>
  buildRuntimeCaching(defaultCacheLike, {
    buildId: BUILD,
    isStoredPage: (url) => url.origin === ORIGIN && url.search === "" && STORED.has(url.pathname),
    shells: SHELLS,
    storedShell: async () => undefined,
    newerBuildWaiting: () => false,
    ...shells,
  });

type RequestShape = { headers?: Record<string, string>; mode?: RequestMode; method?: string };

function firstMatch(
  list: RuntimeCaching[],
  path: string,
  { headers = {}, mode = "cors", method = "GET" }: RequestShape = {},
  sameOrigin = true,
) {
  const url = new URL(path, sameOrigin ? ORIGIN : "https://elsewhere.example");
  // `mode: "navigate"` cannot be built with `new Request`: the matchers read these fields only.
  const request = { url: url.href, method, mode, headers: new Headers(headers) } as Request;
  return list.find((rule) => {
    if ((rule.method ?? "GET") !== method) return false;
    const { matcher } = rule;
    if (matcher instanceof RegExp) return matcher.test(url.href);
    if (typeof matcher === "function") {
      return Boolean(
        matcher({ url, request, sameOrigin, event: {} as never } as Parameters<
          Extract<typeof matcher, (...args: never[]) => unknown>
        >[0]),
      );
    }
    return false;
  });
}

const cacheNameOf = (rule: RuntimeCaching | undefined) =>
  (rule?.handler as { cacheName?: string } | undefined)?.cacheName;

const navigate: RequestShape = { mode: "navigate", headers: { Accept: "text/html" } };
const prefetch: RequestShape = {
  headers: { RSC: "1", "Next-Router-Prefetch": "1", "Next-Router-Segment-Prefetch": "/_tree" },
};
const rscNavigation: RequestShape = { headers: { RSC: "1", "Next-Router-State-Tree": "%5B%5D" } };

describe("service worker runtime caching", () => {
  it("never caches sync pulls or the auth session (private, per-account answers)", () => {
    for (const path of [
      "/api/sync/pull?since=&limit=100",
      "/api/sync/quotes/pull?limit=100",
      "/api/sync/memories-growth/pull?limit=100",
      "/api/auth/session",
      // The sign-in pages carry one-time tokens (hidden input, OAuth code): never cached either.
      "/auth/verify?token=abc",
      "/auth/callback?code=xyz&state=s",
    ]) {
      expect(firstMatch(rules(), path)?.handler, path).toBeInstanceOf(NetworkOnly);
      expect(firstMatch(rules(), path, navigate)?.handler, path).toBeInstanceOf(NetworkOnly);
      expect(firstMatch(rules(), path, rscNavigation)?.handler, path).toBeInstanceOf(NetworkOnly);
    }
  });

  it("keeps covers cache-first", () => {
    const rule = firstMatch(rules(), "/api/covers/book?ol=1&size=s");
    expect(rule?.handler).toBeInstanceOf(CacheFirst);
    expect(cacheNameOf(rule)).toBe(COVER_CLIENT_CACHE_NAME);
  });

  it("leaves other API answers to the default rules", () => {
    expect(firstMatch(rules(), "/api/books/search?q=dune")?.handler).toBeInstanceOf(NetworkFirst);
    expect(cacheNameOf(firstMatch(rules(), "/api/books/search?q=dune"))).toBe("apis");
  });

  it("matches only same-origin sync and auth paths", () => {
    const at = (path: string, sameOrigin = true) => ({
      sameOrigin,
      url: new URL(path, ORIGIN),
    });
    expect(isPrivateApiRequest(at("/api/sync/push"))).toBe(true);
    expect(isPrivateApiRequest(at("/api/auth/sign-out"))).toBe(true);
    expect(isPrivateApiRequest(at("/api/sync/pull", false))).toBe(false);
    expect(isPrivateApiRequest(at("/api/synchro"))).toBe(false);
    expect(isPrivateApiRequest(at("/api/covers/book"))).toBe(false);
    expect(isPrivateApiRequest(at("/auth/verify"))).toBe(true);
    expect(isPrivateApiRequest(at("/authors"))).toBe(false);
  });

  it("never keeps a share link, its covers or the owner's link status (018)", () => {
    const at = (path: string, sameOrigin = true) => ({
      sameOrigin,
      url: new URL(path, ORIGIN),
    });
    const token = "A".repeat(43);
    expect(isPrivateApiRequest(at(`/envies/${token}`))).toBe(true);
    expect(isPrivateApiRequest(at(`/envies/${token}/cover?isbn=9782070612758&size=s`))).toBe(true);
    expect(isPrivateApiRequest(at("/api/wishlist-share"))).toBe(true);
    expect(isPrivateApiRequest(at("/enviesx"))).toBe(false);

    for (const path of [
      `/envies/${token}`,
      `/envies/${token}/cover?isbn=9782070612758&size=s`,
      "/api/wishlist-share",
    ]) {
      expect(firstMatch(rules(), path)?.handler, path).toBeInstanceOf(NetworkOnly);
      expect(firstMatch(rules(), path, navigate)?.handler, path).toBeInstanceOf(NetworkOnly);
    }
  });
});

describe("pages from the device, one build at a time (023 US3)", () => {
  const names = pageCacheNames(BUILD);

  it("names every page cache after the build", () => {
    expect(names).toEqual({
      html: "pages-build-b",
      rsc: "pages-rsc-build-b",
      rscPrefetch: "pages-rsc-prefetch-build-b",
    });
  });

  it("orders covers, private APIs, the build's page rules, then the defaults", () => {
    const list = rules();
    const index = (path: string, shape?: RequestShape) =>
      list.indexOf(firstMatch(list, path, shape)!);
    expect(index("/api/covers/book?ol=1")).toBe(0);
    expect(index("/api/sync/pull")).toBe(1);
    expect(index("/library?_rsc=a", prefetch)).toBe(2);
    expect(index("/library?_rsc=b", rscNavigation)).toBe(3);
    expect(index("/people/p1?_rsc=b", rscNavigation)).toBe(3);
    expect(index("/library?from=x&_rsc=c", rscNavigation)).toBe(4);
    expect(index("/people/p1", navigate)).toBe(5);
    expect(index("/library?from=x", navigate)).toBe(6);
    expect(index("/manifest.webmanifest")).toBeGreaterThan(6);
  });

  it("answers prefetches from the device once stored, else waits D2 at most", () => {
    for (const path of ["/library?_rsc=a", "/people/p1?_rsc=b", "/?_rsc=c"]) {
      const rule = firstMatch(rules(), path, prefetch);
      expect(rule?.handler, path).toBeInstanceOf(CacheFirstWithin);
      expect(rule?.handler, path).toMatchObject({ timeoutMs: 2_000 });
      expect(cacheNameOf(rule), path).toBe(names.rscPrefetch);
    }
  });

  it("waits D2 at most for an in-app navigation, then opens a stored page in full (option b)", () => {
    const rule = firstMatch(rules(), "/souvenirs?_rsc=x", rscNavigation);
    expect(rule?.handler).toBeInstanceOf(NetworkFirstWithin);
    expect(cacheNameOf(rule)).toBe(names.rsc);
    expect(rule?.handler).toMatchObject({ timeoutMs: 2_000, whenNothingStored: "fail" });
  });

  it("opens a stored page with a period in its link the same way (027)", () => {
    for (const path of [
      "/souvenirs?month=2026-11&_rsc=x",
      "/souvenirs?period=month&date=2026-11-30&_rsc=x",
      "/souvenirs?period=year",
    ]) {
      const rule = firstMatch(rules(), path, rscNavigation);
      expect(rule?.handler, path).toBeInstanceOf(NetworkFirstWithin);
      expect(cacheNameOf(rule), path).toBe(names.rsc);
      expect(rule?.handler, path).toMatchObject({ timeoutMs: 2_000, whenNothingStored: "fail" });
    }
  });

  it("keeps waiting for a page the device never stored (a query, an id no shell takes)", () => {
    for (const path of [
      "/people/p%201?_rsc=x",
      "/people/p1/x?_rsc=x",
      "/?from=sign-in&_rsc=y",
      "/souvenirs?month=2026-11&from=e2e&_rsc=y",
    ]) {
      const rule = firstMatch(rules(), path, rscNavigation);
      expect(rule?.handler, path).toBeInstanceOf(NetworkFirstWithin);
      expect(rule?.handler, path).toMatchObject({ timeoutMs: 2_000, whenNothingStored: "wait" });
      expect(cacheNameOf(rule), path).toBe(names.rsc);
    }
    for (const path of ["/people/p%201", "/?from=sign-in", "/library", "/plants/potager?x=1"]) {
      const rule = firstMatch(rules(), path, navigate);
      expect(rule?.handler, path).toBeInstanceOf(NetworkFirst);
      expect(cacheNameOf(rule), path).toBe(names.html);
      expect(rule?.handler, path).toMatchObject({ _networkTimeoutSeconds: 2 });
    }
  });

  it("drops the default page rules, which shared one cache between builds", () => {
    const cacheNames = rules().map(cacheNameOf);
    for (const legacy of ["pages-rsc-prefetch", "pages-rsc", "pages"]) {
      expect(cacheNames).not.toContain(legacy);
    }
    expect(cacheNames).toContain("others");
  });

  it("reads the stored page of a URL without `_rsc` nor the period (027), and nothing else", () => {
    const stored = (path: string) => storedPageUrl(new URL(path, ORIGIN)).href;
    expect(stored("/library?_rsc=abc")).toBe(`${ORIGIN}/library`);
    expect(stored("/souvenirs?month=2026-11&_rsc=a")).toBe(`${ORIGIN}/souvenirs`);
    expect(stored("/recap?period=month&date=2026-11-15")).toBe(`${ORIGIN}/recap`);
    expect(stored("/?from=sign-in")).toBe(`${ORIGIN}/?from=sign-in`);
    expect(stored("/souvenirs?month=2026-11&from=e2e&_rsc=a")).toBe(`${ORIGIN}/souvenirs?from=e2e`);
    // Whole names only.
    expect(stored("/library?months=3&update=1&date_from=2&Period=x")).toBe(
      `${ORIGIN}/library?months=3&update=1&date_from=2&Period=x`,
    );
    const url = new URL("/souvenirs?month=2026-11", ORIGIN);
    storedPageUrl(url);
    expect(url.search, "the request's own URL is untouched").toBe("?month=2026-11");
  });

  it("lets the precache ignore Serwist's own parameters and the three of the period only", () => {
    const ignored = (name: string) => STORED_PAGE_IGNORED_PARAMS.some((re) => re.test(name));
    for (const name of ["utm_source", "fbclid", "period", "date", "month"]) {
      expect(ignored(name), name).toBe(true);
    }
    for (const name of ["from", "_rsc", "edit", "months", "update", "period2", "token", "Date"]) {
      expect(ignored(name), name).toBe(false);
    }
  });

  it("stores only whole answers of its own build", async () => {
    const plugin = sameBuildOnly(BUILD);
    const answer = (status: number, build?: string, redirected = false) => {
      const response = new Response("x", {
        status,
        headers: build === undefined ? {} : { [BUILD_HEADER]: build },
      });
      if (redirected) Object.defineProperty(response, "redirected", { value: true });
      return response;
    };
    const check = (response: Response) =>
      plugin.cacheWillUpdate!({
        request: new Request(ORIGIN),
        response,
        event: {} as ExtendableEvent,
        state: undefined,
      });
    const own = answer(200, BUILD);
    expect(await check(own)).toBe(own);
    expect(await check(answer(200, "build-c"))).toBeNull();
    expect(await check(answer(200))).toBeNull();
    expect(await check(answer(404, BUILD))).toBeNull();
    expect(await check(answer(200, BUILD, true))).toBeNull();
  });

  it("deletes the page caches of other builds and of workers before 023, nothing else", async () => {
    const present = [
      "serwist-precache-v2-https://muni.example/",
      COVER_CLIENT_CACHE_NAME,
      "apis",
      "others",
      "next-static-js-assets",
      "pages",
      "pages-rsc",
      "pages-rsc-prefetch",
      "pages-build-a",
      "pages-rsc-build-a",
      "pages-rsc-prefetch-build-a",
      names.html,
      names.rsc,
      names.rscPrefetch,
    ];
    const deleted: string[] = [];
    const caches = {
      keys: async () => [...present],
      delete: async (name: string) => {
        deleted.push(name);
        return true;
      },
    };
    expect(await deleteOtherBuildPageCaches(caches, BUILD)).toEqual([
      "pages",
      "pages-rsc",
      "pages-rsc-prefetch",
      "pages-build-a",
      "pages-rsc-build-a",
      "pages-rsc-prefetch-build-a",
    ]);
    expect(deleted.sort()).toEqual(
      [
        "pages",
        "pages-build-a",
        "pages-rsc",
        "pages-rsc-build-a",
        "pages-rsc-prefetch",
        "pages-rsc-prefetch-build-a",
      ].sort(),
    );
    // A build id that looks like another cache kind never deletes its own caches.
    const odd = "rsc-1";
    for (const name of Object.values(pageCacheNames(odd))) {
      expect(isOtherBuildPageCache(name, odd), name).toBe(false);
    }
  });
});

describe("the page of an item, with or without `?edit=1` (028)", () => {
  const names = pageCacheNames(BUILD);
  // When no shell can answer.
  const pagesRule = (path: string) => firstMatch(rules({ shells: [] }), path, navigate);

  /** The address a document is stored and looked up under. */
  async function keyOf(path: string, mode: "read" | "write") {
    const { handler } = pagesRule(path)!;
    let request = new Request(new URL(path, ORIGIN));
    for (const plugin of (handler as NetworkFirst).plugins) {
      const params = { request, mode, event: {} as ExtendableEvent, state: undefined };
      const key = (await plugin.cacheKeyWillBeUsed?.(params)) ?? request;
      request = typeof key === "string" ? new Request(key) : key;
    }
    return request.url;
  }

  it("stores and looks up a document without `edit`, and nothing else changes", async () => {
    for (const mode of ["read", "write"] as const) {
      expect(await keyOf("/items/x", mode)).toBe(`${ORIGIN}/items/x`);
      expect(await keyOf("/items/x?edit=1", mode)).toBe(`${ORIGIN}/items/x`);
      expect(await keyOf("/items/x?edit=1&from=e2e", mode)).toBe(`${ORIGIN}/items/x?from=e2e`);
      for (const other of ["/items/x?from=e2e", "/people/p?period=week", "/items/x?edited=1"]) {
        expect(await keyOf(other, mode), other).toBe(`${ORIGIN}${other}`);
      }
    }
  });

  it("gives back the request itself without `edit`, headers included", async () => {
    const request = new Request(`${ORIGIN}/items/x?q=a%20b`);
    const params = { request, mode: "read", event: {} as ExtendableEvent, state: undefined };
    expect(await withoutEdit.cacheKeyWillBeUsed!(params)).toBe(request);
  });

  it("asks the network first all the same, for at most D2", () => {
    for (const path of ["/items/x?edit=1", "/items/x?from=e2e"]) {
      const rule = pagesRule(path);
      expect(rule?.handler, path).toBeInstanceOf(NetworkFirst);
      expect(rule?.handler, path).toMatchObject({ _networkTimeoutSeconds: 2 });
      expect(cacheNameOf(rule), path).toBe(names.html);
    }
  });

  it("leaves the other caches alone: prefetches, router payloads, covers", () => {
    const [prefetched, routed, cover] = [
      firstMatch(rules(), "/items/x?edit=1&_rsc=a", prefetch),
      firstMatch(rules(), "/items/x?edit=1&_rsc=a", rscNavigation),
      firstMatch(rules(), "/api/covers/book?edit=1"),
    ];
    for (const rule of [prefetched, routed, cover]) {
      expect((rule?.handler as NetworkFirst).plugins).not.toContain(withoutEdit);
    }
  });
});

describe("a page with a dynamic segment, from its route's shell (2026-12-23)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const html = `<title>Muni</title><script>f("${SHELL_ID}")</script>`;
  const shell = () => new Response(html, { headers: { "content-type": "text/html" } });

  /** Opens `path` in full, with what the worker stored, the network and the fallback given. */
  async function open(
    path: string,
    {
      stored = async () => shell(),
      waiting = false,
      network = async () => new Response("newer build"),
    }: {
      stored?: PageCachingOptions["storedShell"];
      waiting?: boolean;
      network?: () => Promise<Response>;
    } = {},
  ) {
    const list = rules({ storedShell: stored, newerBuildWaiting: () => waiting });
    const fallback = vi
      .spyOn(NetworkFirst.prototype, "handle")
      .mockResolvedValue(new Response("today's rule"));
    fallback.mockClear();
    const fetched = vi.fn(network);
    vi.stubGlobal("fetch", fetched);
    const { handler } = firstMatch(list, path, navigate)!;
    const url = new URL(path, ORIGIN);
    const options = { url, request: new Request(url), event: {} as ExtendableEvent };
    const response =
      typeof handler === "function" ? await handler(options) : await handler.handle(options);
    return {
      text: await (response as Response).text(),
      fetched: fetched.mock.calls.length,
      fallback: fallback.mock.calls.length,
    };
  }

  it("opens at once with the id of the address, whatever the query, and no request", async () => {
    const seen: string[] = [];
    const stored = async (path: string) => {
      seen.push(path);
      return shell();
    };
    for (const path of ["/items/x1", "/items/x1?edit=1", "/items/x1?from=e2e&_rsc=a"]) {
      expect(await open(path, { stored }), path).toEqual({
        text: html.replace(SHELL_ID, "x1"),
        fetched: 0,
        fallback: 0,
      });
    }
    expect(new Set(seen)).toEqual(new Set([`/items/${SHELL_ID}`]));
  });

  it("follows today's rule when no shell can be used", async () => {
    const unusable: PageCachingOptions["storedShell"][] = [
      async () => undefined,
      async () => new Response("no id in it"),
      async () => new Response(html, { status: 500 }),
      async () => Promise.reject(new Error("Cache Storage is gone")),
    ];
    for (const stored of unusable) {
      expect(await open("/items/x1", { stored })).toMatchObject({ text: "today's rule" });
    }
    for (const path of [
      "/items/%3Cscript%3E",
      "/items/a%22b",
      "/items/$x",
      "/plants/potager?x=1",
    ]) {
      expect(await open(path), path).toMatchObject({ text: "today's rule", fallback: 1 });
    }
  });

  it("lets a newer build that waits go first, and opens the shell when the network fails", async () => {
    expect(await open("/items/x1", { waiting: true })).toEqual({
      text: "newer build",
      fetched: 1,
      fallback: 0,
    });
    const network = async () => Promise.reject(new TypeError("Failed to fetch"));
    expect(await open("/items/x1", { waiting: true, network })).toMatchObject({
      text: html.replace(SHELL_ID, "x1"),
      fallback: 0,
    });
  });

  it("waits D2 at most for a tap in the app, then lets the router open the page in full", () => {
    for (const path of ["/people/p1?_rsc=x", "/items/x1?edit=1&_rsc=x"]) {
      const rule = firstMatch(rules(), path, rscNavigation);
      expect(rule?.handler, path).toMatchObject({ timeoutMs: 2_000, whenNothingStored: "fail" });
      expect(cacheNameOf(rule), path).toBe(pageCacheNames(BUILD).rsc);
    }
  });

  it("never answers a share link nor a sign-in page, even with a shell of that shape", () => {
    const shells = ["/envies/[id]", "/auth/[id]"].map(shellUrl);
    for (const path of ["/envies/abc", "/auth/verify"]) {
      expect(firstMatch(rules({ shells }), path, navigate)?.handler, path).toBeInstanceOf(
        NetworkOnly,
      );
    }
  });

  it("stores a shell only as a whole answer of its own build", async () => {
    const plugin = shellsOfBuild(BUILD);
    const check = (path: string, status: number, build: string, redirected = false) => {
      const response = new Response("x", { status, headers: { [BUILD_HEADER]: build } });
      if (redirected) Object.defineProperty(response, "redirected", { value: true });
      const request = new Request(`${ORIGIN}${path}?__WB_REVISION__=${BUILD}`);
      const event = {} as ExtendableEvent;
      return plugin.cacheWillUpdate!({ request, response, event, state: undefined });
    };
    const path = SHELLS[0];
    expect(await check(path, 200, BUILD)).toBeInstanceOf(Response);
    expect(await check(path, 200, "build-c")).toBeNull();
    expect(await check(path, 500, BUILD)).toBeNull();
    expect(await check(path, 200, BUILD, true)).toBeNull();
    // Serwist's own rule for the rest of the precache.
    expect(await check("/library", 200, "build-c")).toBeInstanceOf(Response);
    expect(await check("/library", 404, BUILD)).toBeNull();
  });
});

describe("NetworkFirstWithin", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** A strategy handler whose network answers when the test says so. */
  function fakeHandler(stored?: Response) {
    let answer: (response: Response | Error) => void = () => undefined;
    const network = new Promise<Response>((resolve, reject) => {
      answer = (response) => (response instanceof Error ? reject(response) : resolve(response));
    });
    const waited: Promise<unknown>[] = [];
    const handler = {
      fetchAndCachePut: vi.fn(() => network),
      cacheMatch: vi.fn(async () => stored),
      waitUntil: vi.fn((promise: Promise<unknown>) => {
        waited.push(promise);
        return promise;
      }),
    } as unknown as StrategyHandler;
    return { handler, answer, waited };
  }

  const request = new Request(`${ORIGIN}/library?_rsc=a`);
  const strategy = (whenNothingStored: "wait" | "fail") =>
    new NetworkFirstWithin({
      cacheName: "c",
      timeoutMs: PAGE_NETWORK_TIMEOUT_MS,
      whenNothingStored,
    });

  it("answers from the network when it is in time", async () => {
    const { handler, answer } = fakeHandler(new Response("stored"));
    const handled = strategy("fail")._handle(request, handler);
    const fresh = new Response("fresh");
    answer(fresh);
    expect(await handled).toBe(fresh);
    expect(handler.cacheMatch).not.toHaveBeenCalled();
  });

  it("answers the stored copy after D2", async () => {
    vi.useFakeTimers();
    const stored = new Response("stored");
    const { handler, waited } = fakeHandler(stored);
    const handled = strategy("wait")._handle(request, handler);
    await vi.advanceTimersByTimeAsync(PAGE_NETWORK_TIMEOUT_MS - 1);
    expect(handler.cacheMatch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await handled).toBe(stored);
    // The late answer is still stored for next time.
    expect(waited).toHaveLength(1);
  });

  it("fails after D2 with nothing stored, so the router opens the stored page in full", async () => {
    vi.useFakeTimers();
    const { handler } = fakeHandler(undefined);
    const handled = strategy("fail")._handle(request, handler);
    await vi.advanceTimersByTimeAsync(PAGE_NETWORK_TIMEOUT_MS);
    expect(await handled).toBeUndefined();
  });

  it("keeps waiting for the network with nothing stored when told to", async () => {
    vi.useFakeTimers();
    const { handler, answer } = fakeHandler(undefined);
    const handled = strategy("wait")._handle(request, handler);
    await vi.advanceTimersByTimeAsync(5_000);
    const late = new Response("late");
    answer(late);
    expect(await handled).toBe(late);
  });

  it("falls back to the stored copy at once when the network fails (offline)", async () => {
    const stored = new Response("stored");
    const { handler, answer } = fakeHandler(stored);
    const handled = strategy("fail")._handle(request, handler);
    answer(new TypeError("Failed to fetch"));
    expect(await handled).toBe(stored);
  });

  it("fails at once offline with nothing stored", async () => {
    const { handler, answer } = fakeHandler(undefined);
    const handled = strategy("wait")._handle(request, handler);
    answer(new TypeError("Failed to fetch"));
    expect(await handled).toBeUndefined();
  });
});

describe("CacheFirstWithin", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function handlerWith(stored: Response | undefined, network: Promise<Response>) {
    const waited: Promise<unknown>[] = [];
    const handler = {
      cacheMatch: vi.fn(async () => stored),
      fetchAndCachePut: vi.fn(() => network),
      waitUntil: vi.fn((promise: Promise<unknown>) => {
        waited.push(promise);
        return promise;
      }),
    } as unknown as StrategyHandler;
    return { handler, waited };
  }

  const request = new Request(`${ORIGIN}/library?_rsc=a`);
  const strategy = () =>
    new CacheFirstWithin({ cacheName: "c", timeoutMs: PAGE_NETWORK_TIMEOUT_MS });

  it("answers the stored prefetch without the network", async () => {
    const stored = new Response("stored");
    const { handler } = handlerWith(stored, new Promise<Response>(() => undefined));
    expect(await strategy()._handle(request, handler)).toBe(stored);
    expect(handler.fetchAndCachePut).not.toHaveBeenCalled();
  });

  it("asks the network when nothing is stored", async () => {
    const fresh = new Response("fresh");
    const { handler } = handlerWith(undefined, Promise.resolve(fresh));
    expect(await strategy()._handle(request, handler)).toBe(fresh);
  });

  it("gives up after D2 so the router never waits on it, and still stores the late answer", async () => {
    vi.useFakeTimers();
    const { handler, waited } = handlerWith(undefined, new Promise<Response>(() => undefined));
    const handled = strategy()._handle(request, handler);
    await vi.advanceTimersByTimeAsync(PAGE_NETWORK_TIMEOUT_MS);
    expect(await handled).toBeUndefined();
    expect(waited).toHaveLength(1);
  });

  it("fails at once offline", async () => {
    const { handler } = handlerWith(undefined, Promise.reject(new TypeError("Failed to fetch")));
    expect(await strategy()._handle(request, handler)).toBeUndefined();
  });
});

describe("newerBuildFirst (the precache while a newer build waits)", () => {
  const pageRequest = { mode: "navigate", url: `${ORIGIN}/library` } as Request;
  const chunkRequest = new Request(`${ORIGIN}/_next/static/chunks/main.js`);
  /** The precache looks a page up by its key, a plain request: the fetch event tells a page. */
  const pageKey = new Request(`${ORIGIN}/library?__WB_REVISION__=${BUILD}`);
  const fetchOf = (request: Request) => ({ request }) as unknown as ExtendableEvent;

  function plugin(waiting: boolean, stored: Response | undefined = new Response("stored")) {
    const storedPage = vi.fn(async () => stored);
    return {
      storedPage,
      plugin: newerBuildFirst({ newerBuildWaiting: () => waiting, storedPage }),
    };
  }

  const used = (waiting: boolean, request: Request, cachedResponse: Response) =>
    plugin(waiting).plugin.cachedResponseWillBeUsed!({
      cacheName: "precache",
      request: request === pageRequest ? pageKey : request,
      cachedResponse,
      event: fetchOf(request),
      state: undefined,
    });

  it("answers from the device while this worker's build is the newest", async () => {
    const cached = new Response("this build");
    expect(await used(false, pageRequest, cached)).toBe(cached);
  });

  it("sends a page to the network once a newer build waits (« Recharger » gets the new one)", async () => {
    expect(await used(true, pageRequest, new Response("this build"))).toBeUndefined();
  });

  it("keeps serving this build's scripts to its own pages meanwhile", async () => {
    const cached = new Response("chunk");
    expect(await used(true, chunkRequest, cached)).toBe(cached);
  });

  it("leaves the install alone (no fetch event)", async () => {
    const cached = new Response("this build");
    const result = await plugin(true).plugin.cachedResponseWillBeUsed!({
      cacheName: "precache",
      request: pageKey,
      cachedResponse: cached,
      event: {} as ExtendableEvent,
      state: undefined,
    });
    expect(result).toBe(cached);
  });

  it("falls back to this build's stored page when the network fails", async () => {
    const stored = new Response("stored");
    const { plugin: p, storedPage } = plugin(true, stored);
    const error = new TypeError("Failed to fetch");
    const failed = (request: Request) =>
      p.handlerDidError!({ request, error, event: fetchOf(request), state: undefined });
    expect(await failed(pageRequest)).toBe(stored);
    expect(storedPage).toHaveBeenCalledWith(pageRequest);
    expect(await failed(chunkRequest)).toBeUndefined();
  });
});
