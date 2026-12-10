import { z } from "zod";

import { isSameOriginRequest } from "@/app/api/_lib/auth-cookies";
import { AUTH_BODY_MAX_BYTES, readBodyWithLimit } from "@/app/api/_lib/read-body";
import { getServerContainer } from "@/app/api/_lib/server-container";
import { clientIpFromForwardedFor } from "@/application/auth/client-ip";

const bodySchema = z.object({
  email: z.string().email(),
});

/**
 * Same-origin only, 4 KB at most. Throttled, unlisted and unknown emails all get the same
 * 200 { ok: true } as a sent link (no enumeration); only the mail is skipped.
 */
export async function POST(request: Request): Promise<Response> {
  const { appUrl, magicLink, trustProxy } = getServerContainer();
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
  await magicLink.requestMagicLink(parsed.data.email, { clientIp });
  return Response.json({ ok: true });
}
