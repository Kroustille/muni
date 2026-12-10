import {
  isSameOriginRequest,
  redirectResponse,
  sessionCookieValue,
} from "@/app/api/_lib/auth-cookies";
import { AUTH_BODY_MAX_BYTES, readBodyWithLimit } from "@/app/api/_lib/read-body";
import { getServerContainer } from "@/app/api/_lib/server-container";
import { SignInRefusedError } from "@/application/auth/sessions";

/**
 * The /auth/verify button posts here: only this same-origin POST consumes the magic link, so
 * mail scanners that GET the link cannot burn it, and another site cannot sign you into its
 * own account (login CSRF). 303 redirects make the browser follow with a GET.
 */
export async function POST(request: Request): Promise<Response> {
  const { appUrl, magicLink, sessions } = getServerContainer();
  if (!isSameOriginRequest(request, appUrl)) {
    return new Response(null, { status: 403 });
  }

  const body = await readBodyWithLimit(request, AUTH_BODY_MAX_BYTES);
  if (body === null) {
    return new Response(null, { status: 413 });
  }
  const token = new URLSearchParams(body).get("token") ?? "";

  const identity = await magicLink.verifyMagicLink(token);
  if (!identity) {
    return redirectResponse(appUrl, "/sign-in?error=invalid_link", { status: 303 });
  }

  try {
    const { sessionToken, expiresAt } = await sessions.signInWithIdentity({
      email: identity.email,
    });
    return redirectResponse(appUrl, "/", {
      status: 303,
      cookies: [sessionCookieValue(sessionToken, expiresAt)],
    });
  } catch (error) {
    // A link sent before ALLOWED_EMAILS was set, to an email that has no account.
    if (error instanceof SignInRefusedError) {
      return redirectResponse(appUrl, "/sign-in?error=not_allowed", { status: 303 });
    }
    throw error;
  }
}
