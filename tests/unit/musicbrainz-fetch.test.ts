import { describe, expect, it, vi } from "vitest";

import { createMusicBrainzFetch } from "@/adapters/musicbrainz/musicbrainz-fetch";
import { MusicCatalogSearchError } from "@/application/ports/music-catalog-search";

const URL_A = "https://mb.test/ws/2/artist?query=a&fmt=json&limit=20";

const busy = () =>
  new Response(JSON.stringify({ error: "The MusicBrainz web server is currently busy." }), {
    status: 503,
  });

/** A fetch that never answers until its abort signal fires. */
const hangingFetch = vi.fn(
  (_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
    }),
) as unknown as typeof fetch;

describe("createMusicBrainzFetch", () => {
  it("identifies itself and sets a timeout signal on every request", async () => {
    const fetchFn = vi.fn(async () => Response.json({ artists: [] }));
    const mbFetch = createMusicBrainzFetch(fetchFn as unknown as typeof fetch);
    await mbFetch(URL_A);
    const init = (fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1];
    const headers = init.headers as Record<string, string>;
    expect(headers["User-Agent"]).toMatch(/^Muni\/\S+ \(.+\)$/);
    expect(headers.Accept).toBe("application/json");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("fails with a catalog error when MusicBrainz does not answer in time, without retrying", async () => {
    const mbFetch = createMusicBrainzFetch(hangingFetch, { timeoutMs: 20, minIntervalMs: 1 });
    await expect(mbFetch(URL_A)).rejects.toBeInstanceOf(MusicCatalogSearchError);
    expect(hangingFetch).toHaveBeenCalledTimes(1);
  });

  it("wraps network failures in a catalog error", async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const mbFetch = createMusicBrainzFetch(fetchFn as unknown as typeof fetch, {
      minIntervalMs: 1,
    });
    await expect(mbFetch(URL_A)).rejects.toBeInstanceOf(MusicCatalogSearchError);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("retries when MusicBrainz is busy (503) and returns the next good answer", async () => {
    const fetchFn = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(busy())
      .mockResolvedValueOnce(Response.json({ artists: [] }));
    const mbFetch = createMusicBrainzFetch(fetchFn as unknown as typeof fetch, {
      minIntervalMs: 1,
    });
    const response = await mbFetch(URL_A);
    expect(response.status).toBe(200);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("gives up after four busy answers", async () => {
    const fetchFn = vi.fn(async () => busy());
    const mbFetch = createMusicBrainzFetch(fetchFn as unknown as typeof fetch, {
      minIntervalMs: 1,
    });
    await expect(mbFetch(URL_A)).rejects.toThrow("MusicBrainz request failed (503)");
    expect(fetchFn).toHaveBeenCalledTimes(4);
  });

  it("does not retry a rejected query (400)", async () => {
    const fetchFn = vi.fn(async () => new Response("bad query", { status: 400 }));
    const mbFetch = createMusicBrainzFetch(fetchFn as unknown as typeof fetch, {
      minIntervalMs: 1,
    });
    await expect(mbFetch(URL_A)).rejects.toBeInstanceOf(MusicCatalogSearchError);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("keeps requests spaced when a retry backs off while other searches wait", async () => {
    const interval = 60;
    const sentAt: number[] = [];
    let first = true;
    const fetchFn = vi.fn(async () => {
      sentAt.push(Date.now());
      if (first) {
        first = false;
        return busy();
      }
      return Response.json({ artists: [] });
    });
    const mbFetch = createMusicBrainzFetch(fetchFn as unknown as typeof fetch, {
      minIntervalMs: interval,
    });
    // Three searches at once: the first is told to back off while the others hold later slots.
    await Promise.all([mbFetch(URL_A), mbFetch(URL_A), mbFetch(URL_A)]);
    expect(fetchFn).toHaveBeenCalledTimes(4);
    const sorted = [...sentAt].sort((a, b) => a - b);
    const gaps = sorted.slice(1).map((time, index) => time - sorted[index]);
    for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(interval - 15);
  });
});
