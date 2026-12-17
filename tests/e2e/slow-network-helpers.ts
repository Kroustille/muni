import type { BrowserContext, Request, Route } from "@playwright/test";

/**
 * Slow and stalled networks for e2e (023 « Ouverture rapide »).
 *
 * Caveats:
 * - Requests the service worker makes go through `context.route` (Chromium), but **navigation
 *   preload** requests do not: a page served through navigation preload is never delayed here.
 *   Specs that time page loads need preload off (023 US3) or must say what they do not cover.
 * - A request the service worker handles shows twice in `context.on("request")`: once from the
 *   page (to the worker) and once from the worker (to the network, `viaServiceWorker`). The
 *   network timing is the worker's entry when there is one.
 */

/** Which requests a helper applies to, by URL (same origin or not) and request. */
export type RequestMatch = (url: URL, request: Request) => boolean;

/** Same-origin requests whose path starts with one of `prefixes`. */
export function pathStartsWith(baseURL: string, ...prefixes: string[]): RequestMatch {
  const origin = new URL(baseURL).origin;
  return (url) => url.origin === origin && prefixes.some((p) => url.pathname.startsWith(p));
}

export type HeldRequests = {
  /** Lets every request held so far go on, and stops holding new ones. */
  release(): Promise<void>;
  /** How many matching requests were held (delayed or still waiting) so far. */
  count(): number;
};

/**
 * Holds matching requests: each waits `delayMs` before it goes on, or, with `forever`, until
 * `release()`. Other requests go on untouched. Call `release()` before the test ends.
 */
export async function holdRequests(
  context: BrowserContext,
  options: { match: RequestMatch } & ({ delayMs: number } | { forever: true }),
): Promise<HeldRequests> {
  const waiting = new Set<Route>();
  let held = 0;
  let released = false;

  const goOn = async (route: Route) => {
    // The page may have navigated away or closed meanwhile: nothing left to continue.
    await route.fallback().catch(() => undefined);
  };

  const handler = async (route: Route) => {
    const request = route.request();
    if (released || !options.match(new URL(request.url()), request)) {
      await route.fallback();
      return;
    }
    held += 1;
    if ("delayMs" in options) {
      await new Promise((resolve) => setTimeout(resolve, options.delayMs));
      await goOn(route);
      return;
    }
    waiting.add(route);
  };

  await context.route("**/*", handler);
  return {
    count: () => held,
    async release() {
      released = true;
      const routes = [...waiting];
      waiting.clear();
      await Promise.all(routes.map(goOn));
      await context.unroute("**/*", handler).catch(() => undefined);
    },
  };
}

export type RecordedRequest = {
  method: string;
  path: string;
  /** Made by the service worker (its network request), not by the page. */
  viaServiceWorker: boolean;
  /** Milliseconds since `mark()`. */
  start: number;
  /** Milliseconds since `mark()`; undefined while in flight. */
  end?: number;
  failed?: boolean;
};

export type RequestRecorder = {
  /** Resets the clock and forgets what was recorded before. */
  mark(): void;
  entries(): RecordedRequest[];
  stop(): void;
};

/** Records matching requests with start and end times relative to the last `mark()`. */
export function recordRequests(context: BrowserContext, match: RequestMatch): RequestRecorder {
  let t0 = Date.now();
  let list: RecordedRequest[] = [];
  const byRequest = new Map<Request, RecordedRequest>();

  const onRequest = (request: Request) => {
    const url = new URL(request.url());
    if (!match(url, request)) return;
    const entry: RecordedRequest = {
      method: request.method(),
      path: url.pathname,
      viaServiceWorker: request.serviceWorker() !== null,
      start: Date.now() - t0,
    };
    byRequest.set(request, entry);
    list.push(entry);
  };
  const onEnd = (failed: boolean) => (request: Request) => {
    const entry = byRequest.get(request);
    if (!entry) return;
    entry.end = Date.now() - t0;
    if (failed) entry.failed = true;
    byRequest.delete(request);
  };
  const onFinished = onEnd(false);
  const onFailed = onEnd(true);

  context.on("request", onRequest);
  context.on("requestfinished", onFinished);
  context.on("requestfailed", onFailed);
  return {
    mark() {
      t0 = Date.now();
      list = [];
      byRequest.clear();
    },
    entries: () => [...list],
    stop() {
      context.off("request", onRequest);
      context.off("requestfinished", onFinished);
      context.off("requestfailed", onFailed);
    },
  };
}
