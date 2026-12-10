import { z } from "zod";

import { isSameOriginRequest, sessionCookieValue } from "@/app/api/_lib/auth-cookies";
import { AUTH_BODY_MAX_BYTES, readBodyWithLimit } from "@/app/api/_lib/read-body";
import { getServerContainer } from "@/app/api/_lib/server-container";
import { clientIpFromForwardedFor } from "@/application/auth/client-ip";
import { SignInRefusedError } from "@/application/auth/sessions";
import { parseSignInCode } from "@/domain/sign-in-code";

const bodySchema = z.object({
  email: z.string().trim().max(320).pipe(z.email()),
  code: z
    .string()
    .max(32)
    .refine((code) => parseSignInCode(code) !== null),
});

/**
 * The sign-in code typed in the app (an installed iOS PWA cannot use the link, which signs
 * Safari in). Same-origin only (403), 4 KB at most (413); a malformed body is a 400 and costs
 * no attempt. One neutral 401 for every refusal (no token, unlisted, wrong, expired, used,
 * locked), 429 once the attempt limits are spent (counted before any lookup, so it says
 * nothing about the account). Success sets the session cookie, like the link's confirm POST.
 * Codes are never logged.
 */
export async function POST(request: Request): Promise<Response> {
  const { appUrl, magicLink, sessions, trustProxy } = getServerContainer();
  if (!isSameOriginRequest(request, appUrl)) {
    return new Response(null, { status: 403 });
  }

  const body = await readBodyWithLimit(request, AUTH_BODY_MAX_BYTES);
  if (body === null) {
    return new Response(null, { status: 413 });
  }

  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return new Response(null, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return new Response(null, { status: 400 });
  }

  // Only behind the trusted proxy: without one, X-Forwarded-For is whatever the client sent.
  const clientIp = trustProxy
    ? clientIpFromForwardedFor(request.headers.get("x-forwarded-for"))
    : null;
  const outcome = await magicLink.verifyMagicLinkCode(parsed.data.email, parsed.data.code, {
    clientIp,
  });
  if (outcome.status === "throttled") {
    return Response.json({ error: "too_many_attempts" }, { status: 429 });
  }
  if (outcome.status === "invalid") {
    return Response.json({ error: "invalid_code" }, { status: 401 });
  }

  try {
    const { sessionToken, expiresAt } = await sessions.signInWithIdentity({
      email: outcome.email,
    });
    const headers = new Headers({ "Set-Cookie": sessionCookieValue(sessionToken, expiresAt) });
    return Response.json({ ok: true }, { headers });
  } catch (error) {
    // A code sent before ALLOWED_EMAILS was set, to an email that has no account. Only the
    // mailbox owner gets this far, so naming the reason reveals nothing.
    if (error instanceof SignInRefusedError) {
      return Response.json({ error: "not_allowed" }, { status: 403 });
    }
    throw error;
  }
}
