import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createHttpBookQuoteRemoteStore } from "@/adapters/http/book-quote-remote-store";
import { createHttpCodeProjectsRemoteStore } from "@/adapters/http/code-projects-remote-store";
import { createHttpCookbookRemoteStore } from "@/adapters/http/cookbook-remote-store";
import { createHttpFitnessRemoteStore } from "@/adapters/http/fitness-remote-store";
import { createHttpMemoriesGrowthRemoteStore } from "@/adapters/http/memories-growth-remote-store";
import { createHttpMovieQuoteRemoteStore } from "@/adapters/http/movie-quote-remote-store";
import { createHttpMusicPracticeRemoteStore } from "@/adapters/http/music-practice-remote-store";
import {
  SYNC_REQUEST_TIMEOUT_MS,
  isNetworkFailure,
  withTimeLimit,
} from "@/adapters/http/network-failure";
import { createHttpPeoplePlacesRemoteStore } from "@/adapters/http/people-places-remote-store";
import { createHttpPlantsGardenRemoteStore } from "@/adapters/http/plants-garden-remote-store";
import { createHttpReadingDaysRemoteStore } from "@/adapters/http/reading-days-remote-store";
import { createHttpRemoteStore } from "@/adapters/http/remote-store";
import { RemoteStoreError, RequestTimeoutError } from "@/application/ports/remote-store";

/** 023 FR-011: each sync request (a push, or one pull page) gives up after 20 s. */

type SyncStore = {
  push(body: never): Promise<unknown>;
  pull(since: string | null, limit: number): Promise<unknown>;
};

type Deps = { fetch: typeof globalThis.fetch; baseUrl: string };

const STORES: [string, (deps: Deps) => SyncStore][] = [
  ["items", createHttpRemoteStore],
  ["cookbooks", createHttpCookbookRemoteStore],
  ["book quotes", createHttpBookQuoteRemoteStore],
  ["movie quotes", createHttpMovieQuoteRemoteStore],
  ["fitness", createHttpFitnessRemoteStore],
  ["music practice", createHttpMusicPracticeRemoteStore],
  ["plants", createHttpPlantsGardenRemoteStore],
  ["memories and growth", createHttpMemoriesGrowthRemoteStore],
  ["code projects", createHttpCodeProjectsRemoteStore],
  ["people and places", createHttpPeoplePlacesRemoteStore],
  ["reading days", createHttpReadingDaysRemoteStore],
];

/** A network that never answers: the request ends only when its signal aborts. */
function stalledFetch() {
  const signals: AbortSignal[] = [];
  const fetch = vi.fn((_url: RequestInfo | URL, init?: RequestInit) => {
    const signal = init?.signal;
    if (signal) signals.push(signal);
    return new Promise<Response>((_resolve, reject) => {
      if (signal?.aborted) reject(signal.reason);
      signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  });
  return { fetch: fetch as unknown as typeof globalThis.fetch, calls: fetch, signals };
}

/** Headers arrive at once, then the body never ends (until the signal aborts). */
function stalledBodyFetch() {
  const fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    const signal = init?.signal;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        signal?.addEventListener("abort", () => controller.error(signal.reason), { once: true });
      },
    });
    return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
  });
  return fetch as unknown as typeof globalThis.fetch;
}

/** Settles `promise` into a readable state without an unhandled rejection. */
function track<T>(promise: Promise<T>) {
  const state: { settled: boolean; error?: unknown; value?: T } = { settled: false };
  promise.then(
    (value) => Object.assign(state, { settled: true, value }),
    (error: unknown) => Object.assign(state, { settled: true, error }),
  );
  return state;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("sync request time limit", () => {
  it("is 20 s per request (023 D3)", () => {
    expect(SYNC_REQUEST_TIMEOUT_MS).toBe(20_000);
  });

  describe.each(STORES)("%s store", (_name, create) => {
    it("ends a pull that never answers after 20 s, as a network error", async () => {
      const { fetch } = stalledFetch();
      const store = create({ fetch, baseUrl: "https://muni.test" });

      const pull = track(store.pull(null, 50));
      await vi.advanceTimersByTimeAsync(SYNC_REQUEST_TIMEOUT_MS - 1);
      expect(pull.settled).toBe(false);

      await vi.advanceTimersByTimeAsync(1);
      expect(pull.error).toBeInstanceOf(RemoteStoreError);
      expect((pull.error as RemoteStoreError).kind).toBe("network");
      expect(pull.error).toBeInstanceOf(RequestTimeoutError);
    });

    it("ends a push that never answers after 20 s, as a network error", async () => {
      const { fetch } = stalledFetch();
      const store = create({ fetch, baseUrl: "https://muni.test" });

      const push = track(store.push([] as never));
      await vi.advanceTimersByTimeAsync(SYNC_REQUEST_TIMEOUT_MS);
      expect(push.error).toBeInstanceOf(RequestTimeoutError);
      expect((push.error as RemoteStoreError).kind).toBe("network");
    });

    it("counts a body that stops arriving in the same 20 s", async () => {
      const store = create({ fetch: stalledBodyFetch(), baseUrl: "https://muni.test" });

      const pull = track(store.pull("2026-12-17T00:00:00.000Z", 50));
      await vi.advanceTimersByTimeAsync(SYNC_REQUEST_TIMEOUT_MS - 1);
      expect(pull.settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(pull.error).toBeInstanceOf(RequestTimeoutError);
    });

    it("gives each request its own limit, which ends with it", async () => {
      const fetch = vi.fn(
        async (_url: RequestInfo | URL, _init?: RequestInit) =>
          new Response(JSON.stringify({ cursor: "" }), { status: 200 }),
      );
      const store = create({
        fetch: fetch as unknown as typeof globalThis.fetch,
        baseUrl: "https://muni.test",
      });

      await vi.advanceTimersByTimeAsync(SYNC_REQUEST_TIMEOUT_MS - 1);
      await expect(store.pull(null, 50)).resolves.toBeDefined();
      await expect(store.pull("c", 50)).resolves.toBeDefined();
      await vi.advanceTimersByTimeAsync(SYNC_REQUEST_TIMEOUT_MS * 2);

      const signals = fetch.mock.calls.map(([, init]) => init?.signal);
      expect(signals).toHaveLength(2);
      expect(signals[0]).not.toBe(signals[1]);
      // A request that ended is never aborted afterwards.
      expect(signals.every((signal) => signal instanceof AbortSignal && !signal.aborted)).toBe(
        true,
      );
      expect(vi.getTimerCount()).toBe(0);
    });

    it("still maps an offline fetch (TypeError) to a plain network error", async () => {
      const fetch = vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      });
      const store = create({
        fetch: fetch as unknown as typeof globalThis.fetch,
        baseUrl: "https://muni.test",
      });

      const error = await store.pull(null, 50).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(RemoteStoreError);
      expect((error as RemoteStoreError).kind).toBe("network");
      expect(error).not.toBeInstanceOf(RequestTimeoutError);
    });
  });
});

describe("withTimeLimit", () => {
  it("lets the caller's own signal abort first, as a network failure, not a time out", async () => {
    const { fetch, signals } = stalledFetch();
    const caller = new AbortController();

    const request = track(
      withTimeLimit(fetch)("https://muni.test/api/sync/pull", { signal: caller.signal }),
    );
    caller.abort();
    await vi.advanceTimersByTimeAsync(0);

    expect(signals[0]?.aborted).toBe(true);
    expect(isNetworkFailure(request.error)).toBe(true);
    expect((request.error as Error).name).toBe("AbortError");
  });

  it("aborts at once when the caller's signal is already aborted", async () => {
    const { fetch } = stalledFetch();
    const caller = new AbortController();
    caller.abort();

    const request = track(withTimeLimit(fetch)("https://muni.test/x", { signal: caller.signal }));
    await vi.advanceTimersByTimeAsync(0);
    expect(isNetworkFailure(request.error)).toBe(true);
  });

  it("merges the caller's signal by hand where AbortSignal.any is missing", async () => {
    const any = AbortSignal.any;
    (AbortSignal as { any?: unknown }).any = undefined;
    try {
      const { fetch } = stalledFetch();
      const caller = new AbortController();
      const viaCaller = track(
        withTimeLimit(fetch)("https://muni.test/a", { signal: caller.signal }),
      );
      caller.abort();
      await vi.advanceTimersByTimeAsync(0);
      expect((viaCaller.error as Error).name).toBe("AbortError");

      const viaLimit = track(
        withTimeLimit(fetch, 50)("https://muni.test/b", { signal: new AbortController().signal }),
      );
      await vi.advanceTimersByTimeAsync(50);
      expect((viaLimit.error as Error).name).toBe("TimeoutError");
    } finally {
      AbortSignal.any = any;
    }
  });

  it("passes the request's own options through", async () => {
    const fetch = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response("{}"));
    await withTimeLimit(fetch as unknown as typeof globalThis.fetch)("https://muni.test/p", {
      method: "POST",
      credentials: "include",
      body: "{}",
    });
    const init = fetch.mock.calls[0]![1]!;
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    expect(init.body).toBe("{}");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
});

describe("isNetworkFailure", () => {
  it("covers no answer at all: offline, our time limit, an abort", () => {
    expect(isNetworkFailure(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkFailure(new DOMException("late", "TimeoutError"))).toBe(true);
    expect(isNetworkFailure(new DOMException("stop", "AbortError"))).toBe(true);
  });

  it("leaves other errors alone", () => {
    expect(isNetworkFailure(new SyntaxError("Unexpected token"))).toBe(false);
    expect(isNetworkFailure(new Error("boom"))).toBe(false);
    expect(isNetworkFailure(null)).toBe(false);
    expect(isNetworkFailure("TimeoutError")).toBe(false);
  });
});
