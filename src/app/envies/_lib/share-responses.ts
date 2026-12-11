import { shareSecurityHeaders } from "@/composition/security-headers";

import { NOT_FOUND_HTML, TOO_MANY_HTML } from "./render-wishlist-page";

/**
 * Answers of the public share routes (018 contracts/wishlist-share-api.md § Headers): every one
 * carries `shareSecurityHeaders`, none sets a cookie, and the 404 is one constant document.
 */

type Kind = "page" | "image";

function headers(kind: Kind, extra: Record<string, string> = {}): Headers {
  const result = new Headers(extra);
  for (const { key, value } of shareSecurityHeaders(kind)) result.set(key, value);
  return result;
}

const HTML = { "Content-Type": "text/html; charset=utf-8" } as const;

export function htmlResponse(html: string, status: number, kind: Kind = "page"): Response {
  return new Response(html, { status, headers: headers(kind, HTML) });
}

/** Unknown, malformed, stopped, regenerated, expired or invalidated token, sharing off, cover not listed. */
export function notFoundResponse(kind: Kind): Response {
  return htmlResponse(NOT_FOUND_HTML, 404, kind);
}

/** Over the rate limit: the page says so, an image gets an empty body. */
export function tooManyResponse(kind: Kind): Response {
  if (kind === "page") {
    return new Response(TOO_MANY_HTML, {
      status: 429,
      headers: headers("page", { ...HTML, "Retry-After": "60" }),
    });
  }
  return new Response(null, { status: 429, headers: headers("image", { "Retry-After": "60" }) });
}

export function imageResponse(bytes: Uint8Array, contentType: string): Response {
  return new Response(bytes as BodyInit, {
    status: 200,
    headers: headers("image", { "Content-Type": contentType }),
  });
}

/** The cover provider failed: empty body, retry later. */
export function providerErrorResponse(): Response {
  return new Response(null, { status: 502, headers: headers("image", { "Retry-After": "300" }) });
}

export function methodNotAllowedResponse(kind: Kind): Response {
  return new Response(null, { status: 405, headers: headers(kind, { Allow: "GET, HEAD" }) });
}

export function serverErrorResponse(kind: Kind): Response {
  return new Response(null, { status: 500, headers: headers(kind) });
}

/**
 * The one log line of an unexpected failure: the path redacted to `/envies/…`, no query string,
 * and the token cut out of the error text should it ever appear there.
 */
export function logShareRouteError(error: unknown, token: string): void {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : "unknown error";
  const redacted = token === "" ? text : text.split(token).join("…");
  console.error("share route error", { path: "/envies/…", error: redacted });
}
