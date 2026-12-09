import { MusicCatalogSearchError } from "@/application/ports/music-catalog-search";

const USER_AGENT = "Muni/0.1 (music catalog; +https://github.com/Kroustille/muni)";
/** MusicBrainz allows one request per second per client. */
const MIN_INTERVAL_MS = 1100;
const DEFAULT_TIMEOUT_MS = 8000;
const RETRYABLE_STATUSES = new Set([502, 503, 429]);
const MAX_ATTEMPTS = 4;

export type MusicBrainzFetch = (url: string) => Promise<Response>;

export type MusicBrainzFetchOptions = {
  /** Per-request timeout; defaults to 8 s. A timed-out request is not retried. */
  timeoutMs?: number;
  /** Spacing between requests; defaults to 1.1 s. */
  minIntervalMs?: number;
};

export function createMusicBrainzFetch(
  fetchFn: typeof fetch,
  options: MusicBrainzFetchOptions = {},
): MusicBrainzFetch {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const minIntervalMs = options.minIntervalMs ?? MIN_INTERVAL_MS;
  let nextSlotMs = 0;

  async function waitForSlot(): Promise<void> {
    const now = Date.now();
    const start = Math.max(now, nextSlotMs);
    nextSlotMs = start + minIntervalMs;
    const delay = start - now;
    if (delay > 0) {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  async function send(url: string): Promise<Response> {
    try {
      return await fetchFn(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw new MusicCatalogSearchError("MusicBrainz request failed", error);
    }
  }

  return async (url: string): Promise<Response> => {
    for (let attempt = 1; ; attempt++) {
      await waitForSlot();
      const response = await send(url);
      if (response.ok) return response;
      await response.body?.cancel().catch(() => undefined);
      if (!RETRYABLE_STATUSES.has(response.status) || attempt === MAX_ATTEMPTS) {
        throw new MusicCatalogSearchError(`MusicBrainz request failed (${response.status})`);
      }
      // Back off, but never pull forward a slot another waiting search already holds.
      nextSlotMs = Math.max(nextSlotMs, Date.now() + minIntervalMs * (attempt + 1));
    }
  };
}

export async function fetchMusicBrainzJson<T>(mbFetch: MusicBrainzFetch, url: string): Promise<T> {
  const response = await mbFetch(url);
  try {
    return (await response.json()) as T;
  } catch (error) {
    throw new MusicCatalogSearchError("MusicBrainz response could not be read as JSON", error);
  }
}
