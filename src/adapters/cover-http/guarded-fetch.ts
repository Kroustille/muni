import { CoverUpstreamError } from "@/application/ports/cover-fetchers";
import { isAllowedCoverHost, MAX_COVER_IMAGE_BYTES } from "@/domain/cover-image";

/**
 * A `fetch` for the cover fetchers that enforces the upstream rules of
 * contracts/covers-api.md: HTTPS to allowlisted hosts only (redirects included, at most 3),
 * a timeout per request, a body cap (the stream is aborted beyond it), a concurrency limit
 * and no cookies or referrer. Failures throw {@link CoverUpstreamError}. The body comes back
 * fully buffered in a plain `Response`, so callers read it with `json()` / `arrayBuffer()`.
 */
export type GuardedFetchOptions = {
  fetch?: typeof fetch;
  /** Hosts this provider may reach; the whole cover allowlist by default. */
  isAllowedHost?: (hostname: string) => boolean;
  /** Body cap in bytes; 2 MB by default. */
  maxBytes?: number;
  /** Timeout per request (each redirect hop); 5 s by default. */
  timeoutMs?: number;
  maxRedirects?: number;
  /** Concurrent upstream requests (per provider: one guarded fetch per provider); 4 by default. */
  concurrency?: number;
};

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

/** FIFO limit on concurrent tasks. */
export function createSemaphore(limit: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async function run<T>(task: () => Promise<T>): Promise<T> {
    if (active >= limit) {
      await new Promise<void>((resolve) => waiting.push(resolve));
    } else {
      active += 1;
    }
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active -= 1;
    }
  };
}

async function readCapped(response: Response, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new CoverUpstreamError(`upstream body too large (${declared} bytes)`);
  }
  if (!response.body) return new Uint8Array(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new CoverUpstreamError(`upstream body over ${maxBytes} bytes`);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

export function createGuardedFetch(options: GuardedFetchOptions = {}): typeof fetch {
  const fetchFn = options.fetch ?? fetch;
  const isAllowedHost = options.isAllowedHost ?? isAllowedCoverHost;
  const maxBytes = options.maxBytes ?? MAX_COVER_IMAGE_BYTES;
  const timeoutMs = options.timeoutMs ?? 5000;
  const maxRedirects = options.maxRedirects ?? 3;
  const limit = createSemaphore(options.concurrency ?? 4);

  async function request(url: string, init?: RequestInit): Promise<Response> {
    let current: URL;
    try {
      current = new URL(url);
    } catch (error) {
      throw new CoverUpstreamError("invalid upstream URL", error);
    }
    for (let redirects = 0; ; redirects += 1) {
      if (current.protocol !== "https:" || !isAllowedHost(current.hostname)) {
        throw new CoverUpstreamError(`upstream host not allowed: ${current.hostname}`);
      }
      let response: Response;
      try {
        response = await fetchFn(current.href, {
          method: "GET",
          headers: init?.headers,
          redirect: "manual",
          credentials: "omit",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        throw new CoverUpstreamError(`upstream request failed: ${current.hostname}`, error);
      }

      if (REDIRECT_STATUSES.has(response.status)) {
        await response.body?.cancel().catch(() => undefined);
        const location = response.headers.get("location");
        if (location === null || redirects >= maxRedirects) {
          throw new CoverUpstreamError(`too many or invalid redirects from ${current.hostname}`);
        }
        try {
          current = new URL(location, current);
        } catch (error) {
          throw new CoverUpstreamError("invalid redirect location", error);
        }
        continue;
      }

      let bytes: Uint8Array;
      try {
        bytes = await readCapped(response, maxBytes);
      } catch (error) {
        throw error instanceof CoverUpstreamError
          ? error
          : new CoverUpstreamError(`upstream body failed: ${current.hostname}`, error);
      }
      const headers = new Headers();
      const contentType = response.headers.get("content-type");
      if (contentType !== null) headers.set("content-type", contentType);
      const body = NULL_BODY_STATUSES.has(response.status) ? null : (bytes as BodyInit);
      return new Response(body, { status: response.status, headers });
    }
  }

  return ((input: RequestInfo | URL, init?: RequestInit) =>
    limit(() => request(requestUrl(input), init))) as typeof fetch;
}
