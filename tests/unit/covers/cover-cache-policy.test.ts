import { describe, expect, it } from "vitest";

import { createMissBudget } from "@/application/covers/miss-budget";
import {
  COVER_FRESH_MS,
  COVER_NONE_TTL_MS,
  COVER_TOUCH_INTERVAL_MS,
  createResolveCover,
  DEFAULT_COVER_CACHE_MAX_BYTES,
} from "@/application/covers/resolve-cover";
import type { CoverCacheEntry } from "@/application/ports/cover-store";
import { coverCacheKey, type CoverKey } from "@/domain/cover-key";
import { fakeBookFetcher, fakeImage, upstreamDown } from "../../helpers/fake-cover-fetchers";
import { InMemoryCoverStore } from "../../helpers/in-memory-cover-store";

const T0 = new Date("2026-12-09T12:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const KEY: CoverKey = { kind: "book", olcover: 7, size: "s" };
const CACHE_KEY = coverCacheKey(KEY);

function setup(
  options: {
    images?: Parameters<typeof fakeBookFetcher>[0]["images"];
    budget?: number;
    maxCacheBytes?: number;
  } = {},
) {
  let now = T0;
  const store = new InMemoryCoverStore();
  const books = fakeBookFetcher({ images: options.images ?? { 7: fakeImage(7) } });
  const resolve = createResolveCover({
    store,
    books,
    movies: {
      posterFiles: async () => ({ poster: null, image: null }),
      wikidataIdForImdb: async () => null,
      posterImage: async () => null,
    },
    missBudget: createMissBudget({ capacity: options.budget, now: () => now.getTime() }),
    hash: (bytes) => `sha-${bytes.length}`,
    now: () => now,
    maxCacheBytes: options.maxCacheBytes,
  });
  return {
    store,
    books,
    resolve: (key: CoverKey = KEY, userId = "u1") => resolve(key, userId),
    advance(ms: number) {
      now = new Date(now.getTime() + ms);
    },
  };
}

function okRow(fetchedAt: Date, tag = 1): CoverCacheEntry {
  const image = fakeImage(tag);
  return {
    cacheKey: CACHE_KEY,
    status: "ok",
    contentType: image.contentType,
    bytes: image.bytes,
    etag: `etag-${tag}`,
    fetchedAt,
    lastAccessAt: fetchedAt,
  };
}

describe("cover cache policy — ok rows", () => {
  it("stores a fetched cover and serves it from the cache afterwards", async () => {
    const { store, books, resolve } = setup();
    await expect(resolve()).resolves.toMatchObject({ status: "ok", etag: "sha-5" });
    expect(store.rows.get(CACHE_KEY)).toMatchObject({ status: "ok", fetchedAt: T0 });
    await expect(resolve()).resolves.toMatchObject({ status: "ok", etag: "sha-5" });
    expect(books.calls).toEqual(["image:7:s"]);
  });

  it("serves rows younger than 90 days without asking upstream", async () => {
    const { store, books, resolve } = setup();
    await store.put(okRow(new Date(T0.getTime() - COVER_FRESH_MS + 1)));
    await expect(resolve()).resolves.toMatchObject({ status: "ok", etag: "etag-1" });
    expect(books.calls).toEqual([]);
  });

  it("refreshes rows of 90 days or more", async () => {
    const { store, books, resolve } = setup();
    await store.put(okRow(new Date(T0.getTime() - COVER_FRESH_MS)));
    await expect(resolve()).resolves.toMatchObject({ status: "ok", etag: "sha-5" });
    expect(books.calls).toEqual(["image:7:s"]);
    expect(store.rows.get(CACHE_KEY)?.fetchedAt).toEqual(T0);
  });

  it("serves the stale row when the refresh fails", async () => {
    const { store, resolve } = setup({ images: { 7: upstreamDown() } });
    await store.put(okRow(new Date(T0.getTime() - COVER_FRESH_MS - DAY)));
    await expect(resolve()).resolves.toMatchObject({ status: "ok", etag: "etag-1" });
    expect(store.rows.get(CACHE_KEY)).toMatchObject({ status: "ok", etag: "etag-1" });
  });

  it("serves the stale row without refreshing when the miss budget is spent", async () => {
    const { store, books, resolve } = setup({ budget: 1 });
    await resolve({ kind: "book", olcover: 99, size: "s" });
    await store.put(okRow(new Date(T0.getTime() - COVER_FRESH_MS - DAY)));
    await expect(resolve()).resolves.toMatchObject({ status: "ok", etag: "etag-1" });
    expect(books.calls).toEqual(["image:99:s"]);
  });

  it("replaces a stale row with none when the provider no longer has the cover", async () => {
    const { store, resolve } = setup({ images: { 7: null } });
    await store.put(okRow(new Date(T0.getTime() - COVER_FRESH_MS - DAY)));
    await expect(resolve()).resolves.toEqual({ status: "none" });
    expect(store.rows.get(CACHE_KEY)?.status).toBe("none");
  });
});

describe("cover cache policy — none rows and failures", () => {
  it("caches none and trusts it for 7 days", async () => {
    const { store, books, resolve, advance } = setup({ images: { 7: null } });
    await expect(resolve()).resolves.toEqual({ status: "none" });
    expect(store.rows.get(CACHE_KEY)).toMatchObject({ status: "none" });
    advance(COVER_NONE_TTL_MS - 1);
    await expect(resolve()).resolves.toEqual({ status: "none" });
    expect(books.calls).toEqual(["image:7:s"]);
  });

  it("asks upstream again once a none row is 7 days old", async () => {
    const { books, resolve, advance } = setup({ images: { 7: null } });
    await resolve();
    advance(COVER_NONE_TTL_MS);
    await resolve();
    expect(books.calls).toEqual(["image:7:s", "image:7:s"]);
  });

  it("never caches upstream failures", async () => {
    const { store, books, resolve } = setup({ images: { 7: upstreamDown() } });
    await expect(resolve()).resolves.toEqual({ status: "provider_error" });
    expect(store.rows.size).toBe(0);
    await expect(resolve()).resolves.toEqual({ status: "provider_error" });
    expect(books.calls).toHaveLength(2);
  });
});

describe("cover cache policy — access time and eviction", () => {
  it("records accesses at most once per hour per key", async () => {
    const { store, resolve, advance } = setup();
    await resolve();
    advance(COVER_TOUCH_INTERVAL_MS - 1);
    await resolve();
    expect(store.touches).toEqual([]);
    advance(1);
    await resolve();
    expect(store.touches).toEqual([
      { cacheKey: CACHE_KEY, at: new Date(T0.getTime() + COVER_TOUCH_INTERVAL_MS) },
    ]);
  });

  it("still serves the cover when recording the access fails", async () => {
    const { store, resolve, advance } = setup();
    await resolve();
    store.touch = () => Promise.reject(new Error("db down"));
    advance(COVER_TOUCH_INTERVAL_MS);
    await expect(resolve()).resolves.toMatchObject({ status: "ok" });
  });

  it("evicts after each stored image, with the 512 MB cap by default", async () => {
    const { store, resolve } = setup();
    await resolve();
    expect(store.evictions).toEqual([DEFAULT_COVER_CACHE_MAX_BYTES]);
  });

  it("keeps the most recently accessed rows within 90 % of the cap", async () => {
    // Each fake image is 5 bytes: a 20-byte cap keeps 18 bytes, i.e. the 3 newest covers.
    const images = Object.fromEntries([1, 2, 3, 4, 5].map((id) => [id, fakeImage(id)]));
    const { store, resolve, advance } = setup({ images, maxCacheBytes: 20 });
    for (const olcover of [1, 2, 3, 4, 5]) {
      await resolve({ kind: "book", olcover, size: "s" });
      advance(1000);
    }
    expect([...store.rows.keys()].sort()).toEqual([
      "book|olcover=3|s",
      "book|olcover=4|s",
      "book|olcover=5|s",
    ]);
    expect(store.totalBytes()).toBeLessThanOrEqual(18);
  });
});

describe("cover cache policy — per-user miss budget", () => {
  it("limits cache misses per user and answers rate_limited beyond", async () => {
    const images = Object.fromEntries([1, 2, 3].map((id) => [id, fakeImage(id)]));
    const { resolve } = setup({ images, budget: 2 });
    await expect(resolve({ kind: "book", olcover: 1, size: "s" })).resolves.toMatchObject({
      status: "ok",
    });
    await resolve({ kind: "book", olcover: 2, size: "s" });
    await expect(resolve({ kind: "book", olcover: 3, size: "s" })).resolves.toEqual({
      status: "rate_limited",
    });
    await expect(resolve({ kind: "book", olcover: 3, size: "s" }, "u2")).resolves.toMatchObject({
      status: "ok",
    });
  });

  it("never limits cache hits", async () => {
    const { resolve } = setup({ budget: 1 });
    await resolve();
    for (let i = 0; i < 5; i += 1) {
      await expect(resolve()).resolves.toMatchObject({ status: "ok" });
    }
  });

  it("does not spend the budget on failed-then-retried keys beyond one token per miss", async () => {
    const { resolve } = setup({ images: { 7: upstreamDown() }, budget: 2 });
    await resolve();
    await resolve();
    await expect(resolve()).resolves.toEqual({ status: "rate_limited" });
  });
});

describe("createMissBudget", () => {
  it("allows 120 misses per 10 minutes by default and refills over time", () => {
    let now = 0;
    const budget = createMissBudget({ now: () => now });
    for (let i = 0; i < 120; i += 1) expect(budget.tryConsume("u1")).toBe(true);
    expect(budget.tryConsume("u1")).toBe(false);
    now += 5_000; // one token every 5 s
    expect(budget.tryConsume("u1")).toBe(true);
    expect(budget.tryConsume("u1")).toBe(false);
    now += 10 * 60 * 1000;
    for (let i = 0; i < 120; i += 1) expect(budget.tryConsume("u1")).toBe(true);
    expect(budget.tryConsume("u1")).toBe(false);
  });

  it("keeps users apart and forgets full buckets", () => {
    let now = 0;
    const budget = createMissBudget({ capacity: 1, windowMs: 1000, now: () => now });
    expect(budget.tryConsume("a")).toBe(true);
    expect(budget.tryConsume("a")).toBe(false);
    expect(budget.tryConsume("b")).toBe(true);
    for (let i = 0; i < 1100; i += 1) budget.tryConsume(`user-${i}`);
    now += 2000;
    expect(budget.tryConsume("a")).toBe(true);
  });
});
