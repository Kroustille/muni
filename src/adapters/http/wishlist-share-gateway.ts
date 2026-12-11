import type {
  ShareGatewayDone,
  ShareGatewayFailure,
  ShareGatewayResult,
  WishlistShareGateway,
} from "@/application/ports/wishlist-share-gateway";
import { shareAnswerSchema } from "@/domain/wishlist";

export type HttpWishlistShareGatewayDeps = {
  fetch: typeof globalThis.fetch;
  /** "" in the browser (same origin). */
  baseUrl: string;
};

const PATH = "/api/wishlist-share";

function failureOf(status: number): ShareGatewayFailure {
  switch (status) {
    case 401:
    case 403:
      return "unauthorized";
    case 404:
      return "no_share";
    case 422:
      return "invalid_display_name";
    case 429:
      return "rate_limited";
    case 503:
      return "unavailable";
    default:
      return "server";
  }
}

/**
 * `/api/wishlist-share` over fetch. The answers are `no-store` and network-only in the service
 * worker; this adapter keeps nothing either — the URL goes back to the caller and nowhere else.
 */
export function createHttpWishlistShareGateway(
  deps: HttpWishlistShareGatewayDeps,
): WishlistShareGateway {
  const url = `${deps.baseUrl.replace(/\/$/, "")}${PATH}`;

  async function request(method: string, body?: unknown): Promise<Response | null> {
    try {
      return await deps.fetch(url, {
        method,
        credentials: "same-origin",
        cache: "no-store",
        headers: body === undefined ? undefined : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      return null;
    }
  }

  async function answerOf(response: Response | null): Promise<ShareGatewayResult> {
    if (response === null) return { ok: false, reason: "network" };
    if (!response.ok) return { ok: false, reason: failureOf(response.status) };
    try {
      const parsed = shareAnswerSchema.safeParse(await response.json());
      return parsed.success ? { ok: true, answer: parsed.data } : { ok: false, reason: "server" };
    } catch {
      return { ok: false, reason: "server" };
    }
  }

  return {
    status: async () => answerOf(await request("GET")),
    create: async (displayName) => answerOf(await request("POST", { displayName })),
    rename: async (displayName) => answerOf(await request("PATCH", { displayName })),
    async revoke(): Promise<ShareGatewayDone> {
      const response = await request("DELETE");
      if (response === null) return { ok: false, reason: "network" };
      return response.ok ? { ok: true } : { ok: false, reason: failureOf(response.status) };
    },
  };
}
