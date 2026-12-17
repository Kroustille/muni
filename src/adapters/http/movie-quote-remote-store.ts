import type { MovieQuoteWire } from "@/domain/movie-quote";
import { RemoteStoreError, type RowError } from "@/application/ports/remote-store";
import type {
  MovieQuotePullResult,
  MovieQuoteRemoteStore,
} from "@/application/ports/movie-quote-remote-store";
import { noAnswerError, withTimeLimit } from "./network-failure";

export type HttpMovieQuoteRemoteStoreDeps = {
  fetch: typeof globalThis.fetch;
  baseUrl: string;
};

function joinUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/$/, "")}${path}`;
}

async function watchedJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function validationError(body: unknown): RemoteStoreError {
  const rowErrors = (body as { errors?: RowError[] } | undefined)?.errors ?? [];
  return new RemoteStoreError("validation", rowErrors);
}

export function createHttpMovieQuoteRemoteStore(
  deps: HttpMovieQuoteRemoteStoreDeps,
): MovieQuoteRemoteStore {
  const { baseUrl } = deps;
  // 023 FR-011: each request (a push, or one pull page) gives up after 20 s.
  const fetch = withTimeLimit(deps.fetch);

  async function request(url: string, init: RequestInit): Promise<unknown> {
    try {
      const response = await fetch(url, init);
      if (response.status === 401) {
        throw new RemoteStoreError("unauthenticated");
      }
      const body = await watchedJson(response);
      if (response.status === 422) {
        throw validationError(body);
      }
      if (!response.ok) {
        throw new RemoteStoreError("network", [], `HTTP ${response.status}`);
      }
      return body;
    } catch (error) {
      if (error instanceof RemoteStoreError) throw error;
      throw noAnswerError(error) ?? error;
    }
  }

  return {
    async push(quotes: MovieQuoteWire[]): Promise<MovieQuoteWire[]> {
      const body = await request(joinUrl(baseUrl, "/api/sync/movie-quotes/push"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ quotes }),
        credentials: "include",
      });
      return (body as { quotes: MovieQuoteWire[] }).quotes;
    },

    async pull(since: string | null, limit: number): Promise<MovieQuotePullResult> {
      const params = new URLSearchParams();
      if (since !== null) params.set("since", since);
      params.set("limit", String(limit));
      const query = params.toString();
      const path = query ? `/api/sync/movie-quotes/pull?${query}` : "/api/sync/movie-quotes/pull";
      const body = await request(joinUrl(baseUrl, path), {
        credentials: "include",
      });
      const parsed = body as { quotes: MovieQuoteWire[]; cursor: string };
      return { quotes: parsed.quotes, cursor: parsed.cursor };
    },
  };
}
