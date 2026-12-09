import { getServerContainer } from "@/app/api/_lib/server-container";
import { resolveSessionFromRequest } from "@/app/api/_lib/auth-cookies";
import type { CoverKey, CoverParamReader } from "@/domain/cover-key";

/** Answers of `/api/covers/*` (contracts/covers-api.md § Responses). */
const IMAGE_HEADERS = {
  "Cache-Control": "private, max-age=604800, stale-while-revalidate=2592000",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'",
} as const;
const NO_STORE = { "Cache-Control": "no-store" } as const;

/** True when `If-None-Match` lists this entity tag (weak or strong) or `*`. */
export function ifNoneMatchHits(header: string | null, etag: string): boolean {
  if (header === null) return false;
  return header
    .split(",")
    .map((tag) => tag.trim().replace(/^W\//, ""))
    .some((tag) => tag === "*" || tag === `"${etag}"`);
}

/**
 * GET handler shared by the book and movie routes: session required (401; no Origin check
 * on GET), a valid key (400), then the resolver's answer as image bytes, 304, 404, 429 or 502.
 */
export async function handleCoverRequest(
  request: Request,
  parseKey: (params: CoverParamReader) => CoverKey | null,
): Promise<Response> {
  const { sessions, resolveCover } = getServerContainer();
  const session = await resolveSessionFromRequest(request, sessions);
  if (!session) {
    return new Response(null, { status: 401, headers: NO_STORE });
  }

  const key = parseKey(new URL(request.url).searchParams);
  if (key === null) {
    return Response.json({ error: "invalid_key" }, { status: 400, headers: NO_STORE });
  }

  const result = await resolveCover(key, session.userId);
  switch (result.status) {
    case "ok": {
      const headers = { ...IMAGE_HEADERS, ETag: `"${result.etag}"` };
      if (ifNoneMatchHits(request.headers.get("if-none-match"), result.etag)) {
        return new Response(null, { status: 304, headers });
      }
      return new Response(result.bytes as BodyInit, {
        status: 200,
        headers: { ...headers, "Content-Type": result.contentType },
      });
    }
    case "none":
      return Response.json(
        { error: "no_cover" },
        { status: 404, headers: { "Cache-Control": "private, max-age=86400" } },
      );
    case "rate_limited":
      return Response.json(
        { error: "rate_limited" },
        { status: 429, headers: { ...NO_STORE, "Retry-After": "60" } },
      );
    case "provider_error":
      return Response.json(
        { error: "provider_error" },
        { status: 502, headers: { ...NO_STORE, "Retry-After": "300" } },
      );
  }
}
