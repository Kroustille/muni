import {
  RemoteStoreError,
  type ItemWire,
  type PullResult,
  type RemoteStore,
  type RowError,
} from "@/application/ports/remote-store";
import { noAnswerError, withTimeLimit } from "./network-failure";

export type HttpRemoteStoreDeps = {
  fetch: typeof globalThis.fetch;
  baseUrl: string;
};

function joinUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/$/, "")}${path}`;
}

async function readJson(response: Response): Promise<unknown> {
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

export function createHttpRemoteStore(deps: HttpRemoteStoreDeps): RemoteStore {
  const { baseUrl } = deps;
  // 023 FR-011: each request (a push, or one pull page) gives up after 20 s.
  const fetch = withTimeLimit(deps.fetch);

  async function request(url: string, init: RequestInit): Promise<unknown> {
    try {
      const response = await fetch(url, init);
      if (response.status === 401) {
        throw new RemoteStoreError("unauthenticated");
      }
      const body = await readJson(response);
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
    async push(items: ItemWire[]): Promise<ItemWire[]> {
      const body = await request(joinUrl(baseUrl, "/api/sync/push"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items }),
        credentials: "include",
      });
      return (body as { items: ItemWire[] }).items;
    },

    async pull(since: string | null, limit: number): Promise<PullResult> {
      const params = new URLSearchParams();
      if (since !== null) params.set("since", since);
      params.set("limit", String(limit));
      const query = params.toString();
      const path = query ? `/api/sync/pull?${query}` : "/api/sync/pull";
      const body = await request(joinUrl(baseUrl, path), {
        credentials: "include",
      });
      const parsed = body as { items: ItemWire[]; cursor: string };
      return { items: parsed.items, cursor: parsed.cursor };
    },
  };
}
