import { describe, expect, it, vi } from "vitest";

import { createNoOpStreamingAvailabilityLookup } from "@/adapters/streaming/no-op-streaming-availability-lookup";
import { lookupMovieStreaming } from "@/application/movies/streaming-lookup";

describe("lookupMovieStreaming", () => {
  it("returns empty providers and caches stub result", async () => {
    const lookup = createNoOpStreamingAvailabilityLookup();
    const cache = {
      store: new Map<string, unknown>(),
      async get(provider: string, key: string) {
        return this.store.get(`${provider}:${key}`) ?? null;
      },
      async upsert(record: { provider: string; cacheKey: string; payload: unknown }) {
        this.store.set(`${record.provider}:${record.cacheKey}`, record.payload);
      },
    };

    const first = await lookupMovieStreaming("tt0211915", { cache, lookup });
    expect(first).toEqual([]);
    const second = await lookupMovieStreaming("tt0211915", { cache, lookup });
    expect(second).toEqual([]);
    expect(cache.store.get("movie_streaming:tt0211915")).toEqual([]);
  });

  it("never looks up nor caches something that is not an IMDb id", async () => {
    const lookup = { lookupByImdbId: vi.fn(async () => []) };
    const cache = { get: vi.fn(async () => null), upsert: vi.fn(async () => undefined) };

    expect(await lookupMovieStreaming("anything-at-all", { cache, lookup })).toEqual([]);
    expect(lookup.lookupByImdbId).not.toHaveBeenCalled();
    expect(cache.get).not.toHaveBeenCalled();
    expect(cache.upsert).not.toHaveBeenCalled();
  });
});
