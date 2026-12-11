import { describe, expect, it, vi } from "vitest";

// Serwist's dev logger binds to the worker's `self` when its module loads.
vi.hoisted(() => {
  (globalThis as { self?: unknown }).self ??= globalThis;
});

import { CacheFirst, NetworkFirst, NetworkOnly, type RuntimeCaching } from "serwist";

import { buildRuntimeCaching, isPrivateApiRequest } from "@/app/sw-runtime-caching";

const ORIGIN = "https://muni.example";

/** The production `defaultCache` "apis" rule: NetworkFirst, 24 h, every same-origin /api/ GET. */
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
];

function firstMatch(rules: RuntimeCaching[], path: string, sameOrigin = true) {
  const url = new URL(path, sameOrigin ? ORIGIN : "https://elsewhere.example");
  const request = new Request(url, { method: "GET" });
  return rules.find((rule) => {
    if ((rule.method ?? "GET") !== "GET") return false;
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

describe("service worker runtime caching", () => {
  it("never caches sync pulls or the auth session (private, per-account answers)", () => {
    const rules = buildRuntimeCaching(defaultCacheLike);
    for (const path of [
      "/api/sync/pull?since=&limit=100",
      "/api/sync/quotes/pull?limit=100",
      "/api/sync/memories-growth/pull?limit=100",
      "/api/auth/session",
      // The sign-in pages carry one-time tokens (hidden input, OAuth code): never cached either.
      "/auth/verify?token=abc",
      "/auth/callback?code=xyz&state=s",
    ]) {
      expect(firstMatch(rules, path)?.handler, path).toBeInstanceOf(NetworkOnly);
    }
  });

  it("keeps covers cache-first", () => {
    const rules = buildRuntimeCaching(defaultCacheLike);
    expect(firstMatch(rules, "/api/covers/book?ol=1&size=s")?.handler).toBeInstanceOf(CacheFirst);
  });

  it("leaves other API answers to the default rules", () => {
    const rules = buildRuntimeCaching(defaultCacheLike);
    expect(firstMatch(rules, "/api/books/search?q=dune")?.handler).toBeInstanceOf(NetworkFirst);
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

    const rules = buildRuntimeCaching(defaultCacheLike);
    for (const path of [
      `/envies/${token}`,
      `/envies/${token}/cover?isbn=9782070612758&size=s`,
      "/api/wishlist-share",
    ]) {
      expect(firstMatch(rules, path)?.handler, path).toBeInstanceOf(NetworkOnly);
    }
  });
});
