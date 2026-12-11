import {
  isSameOriginRequest,
  resolveSessionUserId,
} from "@/app/api/_lib/auth-cookies";
import { AUTH_BODY_MAX_BYTES, readBodyWithLimit } from "@/app/api/_lib/read-body";
import { getServerContainer } from "@/app/api/_lib/server-container";
import type { ShareWriteResult } from "@/application/server/wishlist-share-service";
import { normalizeDisplayName } from "@/domain/wishlist";

/**
 * The owner's share link (018 contracts/wishlist-share-api.md § Owner API). Every answer is
 * `no-store` JSON without CORS headers; the `url` field carries the token, so no body is ever
 * logged. GET checks the session only (no Origin check, 2026-11-10 rule); writes also need the
 * same origin.
 */

const NO_STORE = { "Cache-Control": "no-store" } as const;

const empty = (status: number) => new Response(null, { status, headers: NO_STORE });
const json = (body: unknown, status: number) =>
  Response.json(body, { status, headers: NO_STORE });

/** The session user of a same-origin write, or the refusal to send. */
async function writer(request: Request): Promise<string | Response> {
  const { appUrl, sessions } = getServerContainer();
  const userId = await resolveSessionUserId(request, sessions);
  if (userId === null) return empty(401);
  if (!isSameOriginRequest(request, appUrl)) return empty(403);
  return userId;
}

/** The raw `displayName` of a `{ displayName }` body when it normalizes, else the refusal. */
async function displayNameFrom(request: Request): Promise<string | Response> {
  const body = await readBodyWithLimit(request, AUTH_BODY_MAX_BYTES);
  if (body === null) return empty(413);
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const raw =
    parsed !== null && typeof parsed === "object" && "displayName" in parsed
      ? (parsed as { displayName: unknown }).displayName
      : undefined;
  if (typeof raw !== "string" || normalizeDisplayName(raw) === null) {
    return json({ error: "invalid_display_name" }, 422);
  }
  return raw;
}

function writeAnswer(result: ShareWriteResult, successStatus: number): Response {
  if (result.ok) return json(result.answer, successStatus);
  switch (result.error) {
    case "sharing_unavailable":
      return json({ error: "sharing_unavailable" }, 503);
    case "invalid_display_name":
      return json({ error: "invalid_display_name" }, 422);
    case "no_share":
      return json({ error: "no_share" }, 404);
  }
}

export async function GET(request: Request): Promise<Response> {
  const { sessions, wishlistShare } = getServerContainer();
  const userId = await resolveSessionUserId(request, sessions);
  if (userId === null) return empty(401);
  return json(await wishlistShare.status(userId), 200);
}

/** Creates the link, or regenerates it when one exists (new token, new expiry). */
export async function POST(request: Request): Promise<Response> {
  const userId = await writer(request);
  if (userId instanceof Response) return userId;
  const { wishlistShare, wishlistShareLimits } = getServerContainer();
  if (!wishlistShare.available) return json({ error: "sharing_unavailable" }, 503);
  const displayName = await displayNameFrom(request);
  if (displayName instanceof Response) return displayName;
  if (!wishlistShareLimits.create.tryConsume(userId)) {
    return json({ error: "rate_limited" }, 429);
  }
  return writeAnswer(await wishlistShare.create(userId, displayName), 201);
}

/** Renames the link; its URL and expiry stay. */
export async function PATCH(request: Request): Promise<Response> {
  const userId = await writer(request);
  if (userId instanceof Response) return userId;
  const { wishlistShare } = getServerContainer();
  if (!wishlistShare.available) return json({ error: "sharing_unavailable" }, 503);
  const displayName = await displayNameFrom(request);
  if (displayName instanceof Response) return displayName;
  return writeAnswer(await wishlistShare.rename(userId, displayName), 200);
}

/** Stops sharing; idempotent, and allowed while sharing is off. */
export async function DELETE(request: Request): Promise<Response> {
  const userId = await writer(request);
  if (userId instanceof Response) return userId;
  await getServerContainer().wishlistShare.revoke(userId);
  return empty(204);
}
