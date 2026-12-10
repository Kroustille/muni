import { beforeEach, describe, expect, it, vi } from "vitest";
import { createEmailAllowlist } from "../../src/application/auth/email-allowlist";
import { createGoogleUseCases } from "../../src/application/auth/google";
import { createMagicLinkUseCases } from "../../src/application/auth/magic-link";
import {
  createMagicLinkThrottle,
  createSignInCodeThrottle,
} from "../../src/application/auth/rate-limit";
import { createSessionUseCases } from "../../src/application/auth/sessions";
import {
  createInMemoryAuth,
  FakeOAuthProvider,
  type InMemoryAuth,
} from "../helpers/in-memory-auth";

/**
 * Injection seam: route handlers obtain their dependencies only through
 * `getServerContainer()` from `src/app/api/_lib/server-container.ts`. Tests
 * replace that module, so no database, SMTP or Google is involved.
 */
const APP_URL = "http://localhost:3000";
const SESSION_COOKIE = "muni_session";
const FLOW_COOKIE = "muni_oauth_flow";
const SAME_ORIGIN = { origin: APP_URL };

type Container = {
  appUrl: string;
  trustProxy: boolean;
  magicLink: ReturnType<typeof createMagicLinkUseCases>;
  sessions: ReturnType<typeof createSessionUseCases>;
  google: ReturnType<typeof createGoogleUseCases> | null;
};

type ContainerOptions = {
  withGoogle?: boolean;
  allowedEmails?: string[];
  trustProxy?: boolean;
};

const state = vi.hoisted(() => ({ container: null as unknown }));

vi.mock("@/app/api/_lib/server-container", () => ({
  getServerContainer: () => state.container,
}));

let auth: InMemoryAuth;
let idCounter: number;

function buildContainer(options: ContainerOptions | boolean = {}): Container {
  const {
    withGoogle = true,
    allowedEmails,
    trustProxy = false,
  } = typeof options === "boolean" ? { withGoogle: options } : options;
  const allowlist = createEmailAllowlist(allowedEmails);
  const sessions = createSessionUseCases({
    users: auth.users,
    sessions: auth.sessions,
    tokens: auth.tokens,
    ids: { newId: () => `id-${++idCounter}` },
    now: () => new Date(),
    allowlist,
  });
  return {
    appUrl: APP_URL,
    trustProxy,
    sessions,
    magicLink: createMagicLinkUseCases({
      magicLinkTokens: auth.magicLinkTokens,
      mailer: auth.mailer,
      tokens: auth.tokens,
      codes: auth.codes,
      ids: { newId: () => `id-${++idCounter}` },
      now: () => new Date(),
      appUrl: APP_URL,
      allowlist,
      throttle: createMagicLinkThrottle({ now: () => Date.now() }),
      codeThrottle: createSignInCodeThrottle({ now: () => Date.now() }),
    }),
    google: withGoogle
      ? createGoogleUseCases({
          oauth: auth.oauth,
          signInWithIdentity: sessions.signInWithIdentity,
        })
      : null,
  };
}

function setCookies(response: Response): string[] {
  return response.headers.getSetCookie();
}

function cookieNamed(response: Response, name: string): string | undefined {
  return setCookies(response).find((cookie) => cookie.startsWith(`${name}=`));
}

function cookieValue(cookie: string): string {
  return cookie.split(";")[0].split("=")[1];
}

function location(response: Response): URL {
  return new URL(response.headers.get("location") as string, APP_URL);
}

function post(path: string, init: { body?: unknown; headers?: Record<string, string> } = {}) {
  return new Request(`${APP_URL}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...init.headers },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

function get(path: string, cookie?: string) {
  return new Request(`${APP_URL}${path}`, { headers: cookie ? { cookie } : {} });
}

/** The form the /auth/verify page posts: `token=<token>`, urlencoded. */
function confirmPost(token: string, headers: Record<string, string> = SAME_ORIGIN) {
  return new Request(`${APP_URL}/auth/verify/confirm`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
    body: new URLSearchParams({ token }).toString(),
  });
}

function magicLinkPost(email: string, headers: Record<string, string> = {}) {
  return post("/api/auth/magic-link", { body: { email }, headers: { ...SAME_ORIGIN, ...headers } });
}

async function signedInSessionToken(email = "user@example.test"): Promise<string> {
  const { sessions } = state.container as Container;
  return (await sessions.signInWithIdentity({ email })).sessionToken;
}

async function requestMagicLinkToken(email = "user@example.test"): Promise<string> {
  const { POST } = await import("@/app/api/auth/magic-link/route");
  await POST(magicLinkPost(email));
  const link = auth.mailer.sent[auth.mailer.sent.length - 1].link;
  return new URL(link).searchParams.get("token") as string;
}

beforeEach(() => {
  auth = createInMemoryAuth();
  idCounter = 0;
  state.container = buildContainer(true);
  vi.unstubAllEnvs();
  vi.stubEnv("NODE_ENV", "production");
});

describe("POST /api/auth/magic-link", () => {
  it("emails a sign-in link and answers 200 { ok: true }", async () => {
    const { POST } = await import("@/app/api/auth/magic-link/route");

    const response = await POST(magicLinkPost("user@example.test"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(auth.mailer.sent).toHaveLength(1);
    expect(auth.mailer.sent[0].email).toBe("user@example.test");
  });

  it("does not enumerate accounts: known and unknown emails get identical answers", async () => {
    const { POST } = await import("@/app/api/auth/magic-link/route");
    await signedInSessionToken("known@example.test");

    const known = await POST(magicLinkPost("known@example.test"));
    const unknown = await POST(magicLinkPost("stranger@example.test"));

    expect(known.status).toBe(unknown.status);
    expect(await known.json()).toEqual(await unknown.json());
    expect(setCookies(known)).toEqual(setCookies(unknown));
  });

  it.each([{}, { email: "not-an-email" }, { email: 42 }])(
    "rejects an invalid body %j with 400",
    async (body) => {
      const { POST } = await import("@/app/api/auth/magic-link/route");

      const response = await POST(post("/api/auth/magic-link", { body, headers: SAME_ORIGIN }));

      expect(response.status).toBe(400);
      expect(auth.mailer.sent).toHaveLength(0);
    },
  );

  it("rejects a body that is not JSON with 400", async () => {
    const { POST } = await import("@/app/api/auth/magic-link/route");
    const request = new Request(`${APP_URL}/api/auth/magic-link`, {
      method: "POST",
      headers: SAME_ORIGIN,
      body: "nope",
    });

    expect((await POST(request)).status).toBe(400);
  });

  it.each([
    ["a cross-origin request", { origin: "https://evil.example" }],
    ["a request without Origin", {}],
    ["a cross-site request without Origin", { "sec-fetch-site": "cross-site" }],
  ])("rejects %s with 403 and sends nothing", async (_label, headers) => {
    const { POST } = await import("@/app/api/auth/magic-link/route");

    const response = await POST(
      post("/api/auth/magic-link", { body: { email: "user@example.test" }, headers }),
    );

    expect(response.status).toBe(403);
    expect(auth.mailer.sent).toHaveLength(0);
  });

  it("rejects a body over 4 KB with 413 before parsing it", async () => {
    const { POST } = await import("@/app/api/auth/magic-link/route");
    const big = { email: "user@example.test", padding: "x".repeat(4 * 1024) };

    const response = await POST(post("/api/auth/magic-link", { body: big, headers: SAME_ORIGIN }));

    expect(response.status).toBe(413);
    expect(auth.mailer.sent).toHaveLength(0);
  });

  it("rejects an oversized streamed body that declares no Content-Length", async () => {
    const { POST } = await import("@/app/api/auth/magic-link/route");
    const chunk = new TextEncoder().encode("x".repeat(1024));
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent++ < 8) controller.enqueue(chunk);
        else controller.close();
      },
    });
    const request = new Request(`${APP_URL}/api/auth/magic-link`, {
      method: "POST",
      headers: SAME_ORIGIN,
      body,
      duplex: "half",
    } as RequestInit);

    expect((await POST(request)).status).toBe(413);
    expect(sent).toBeLessThan(8);
  });

  it("answers the 4th request for one email in 15 minutes like success, without sending", async () => {
    const { POST } = await import("@/app/api/auth/magic-link/route");
    const responses = [];
    for (let i = 0; i < 4; i++) responses.push(await POST(magicLinkPost("user@example.test")));

    expect(responses.map((response) => response.status)).toEqual([200, 200, 200, 200]);
    expect(await responses[3].json()).toEqual({ ok: true });
    expect(auth.mailer.sent).toHaveLength(3);
  });

  it("limits a client IP to 10 requests an hour behind a trusted proxy (rightmost entry)", async () => {
    state.container = buildContainer({ trustProxy: true });
    const { POST } = await import("@/app/api/auth/magic-link/route");

    for (let i = 0; i < 11; i++) {
      // The client controls everything left of the entry Caddy appends.
      const forwarded = `198.51.100.${i}, 203.0.113.7`;
      const response = await POST(
        magicLinkPost(`u${i}@example.test`, { "x-forwarded-for": forwarded }),
      );
      expect(await response.json()).toEqual({ ok: true });
    }
    await POST(magicLinkPost("other@example.test", { "x-forwarded-for": "203.0.113.8" }));

    expect(auth.mailer.sent.map((mail) => mail.email)).not.toContain("u10@example.test");
    expect(auth.mailer.sent).toHaveLength(11);
  });

  it("ignores X-Forwarded-For without TRUST_PROXY (no per-IP limit)", async () => {
    const { POST } = await import("@/app/api/auth/magic-link/route");

    for (let i = 0; i < 12; i++) {
      await POST(magicLinkPost(`u${i}@example.test`, { "x-forwarded-for": "203.0.113.7" }));
    }

    expect(auth.mailer.sent).toHaveLength(12);
  });

  it("answers an email outside ALLOWED_EMAILS like success, without sending", async () => {
    state.container = buildContainer({ allowedEmails: ["ada@example.test"] });
    const { POST } = await import("@/app/api/auth/magic-link/route");

    const allowed = await POST(magicLinkPost("ada@example.test"));
    const refused = await POST(magicLinkPost("mallory@example.test"));

    expect(refused.status).toBe(allowed.status);
    expect(await refused.json()).toEqual(await allowed.json());
    expect(auth.mailer.sent.map((mail) => mail.email)).toEqual(["ada@example.test"]);
  });
});

describe("POST /auth/verify/confirm", () => {
  it("consumes a valid token, sets the session cookie and redirects to / with 303", async () => {
    const { POST } = await import("@/app/auth/verify/confirm/route");
    const token = await requestMagicLinkToken();

    const response = await POST(confirmPost(token));

    expect(response.status).toBe(303);
    expect(location(response).pathname).toBe("/");
    expect(cookieNamed(response, SESSION_COOKIE)).toBeDefined();
    expect(await auth.users.findByEmail("user@example.test")).not.toBeNull();
    expect(auth.sessions.size).toBe(1);
  });

  it("sets an opaque, HttpOnly, SameSite=Lax cookie on path /, Secure in production", async () => {
    const { POST } = await import("@/app/auth/verify/confirm/route");
    const token = await requestMagicLinkToken();

    const cookie = cookieNamed(await POST(confirmPost(token)), SESSION_COOKIE) as string;

    expect(cookie).toMatch(/;\s*HttpOnly/i);
    expect(cookie).toMatch(/;\s*Secure/i);
    expect(cookie).toMatch(/;\s*SameSite=Lax/i);
    expect(cookie).toMatch(/;\s*Path=\//i);
    const sessionToken = cookieValue(cookie);
    expect(sessionToken).not.toContain("@");
    expect(await auth.sessions.findByTokenHash(sessionToken)).toBeNull();
    expect(await auth.sessions.findByTokenHash(auth.tokens.hash(sessionToken))).not.toBeNull();
  });

  it("omits Secure in development so http://localhost works", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const { POST } = await import("@/app/auth/verify/confirm/route");
    const token = await requestMagicLinkToken();

    const cookie = cookieNamed(await POST(confirmPost(token)), SESSION_COOKIE) as string;

    expect(cookie).toMatch(/;\s*HttpOnly/i);
    expect(cookie).toMatch(/;\s*SameSite=Lax/i);
    expect(cookie).not.toMatch(/;\s*Secure/i);
  });

  it("redirects a used token to /sign-in?error=invalid_link without a cookie", async () => {
    const { POST } = await import("@/app/auth/verify/confirm/route");
    const token = await requestMagicLinkToken();
    await POST(confirmPost(token));

    const response = await POST(confirmPost(token));

    expect(response.status).toBe(303);
    expect(location(response).pathname).toBe("/sign-in");
    expect(location(response).searchParams.get("error")).toBe("invalid_link");
    expect(cookieNamed(response, SESSION_COOKIE)).toBeUndefined();
    expect(auth.sessions.size).toBe(1);
  });

  it.each(["", "unknown"])(
    "redirects the token %j to /sign-in?error=invalid_link",
    async (token) => {
      const { POST } = await import("@/app/auth/verify/confirm/route");

      const response = await POST(confirmPost(token));

      expect(location(response).pathname).toBe("/sign-in");
      expect(location(response).searchParams.get("error")).toBe("invalid_link");
      expect(cookieNamed(response, SESSION_COOKIE)).toBeUndefined();
    },
  );

  it.each([
    ["a cross-origin form (login CSRF)", { origin: "https://evil.example" }],
    ["a request without Origin", {}],
  ])("rejects %s with 403 and leaves the token usable", async (_label, headers) => {
    const { POST } = await import("@/app/auth/verify/confirm/route");
    const token = await requestMagicLinkToken();

    const response = await POST(confirmPost(token, headers));

    expect(response.status).toBe(403);
    expect(cookieNamed(response, SESSION_COOKIE)).toBeUndefined();
    expect(auth.sessions.size).toBe(0);
    const { magicLink } = state.container as Container;
    await expect(magicLink.peekMagicLink(token)).resolves.toEqual({ email: "user@example.test" });
  });

  it("rejects a body over 4 KB with 413", async () => {
    const { POST } = await import("@/app/auth/verify/confirm/route");

    const response = await POST(confirmPost("x".repeat(5 * 1024)));

    expect(response.status).toBe(413);
  });

  it("sends a new email outside ALLOWED_EMAILS to /sign-in?error=not_allowed", async () => {
    const token = await requestMagicLinkToken("mallory@example.test");
    state.container = buildContainer({ allowedEmails: ["ada@example.test"] });
    const { POST } = await import("@/app/auth/verify/confirm/route");

    const response = await POST(confirmPost(token));

    expect(location(response).pathname).toBe("/sign-in");
    expect(location(response).searchParams.get("error")).toBe("not_allowed");
    expect(cookieNamed(response, SESSION_COOKIE)).toBeUndefined();
    expect(await auth.users.findByEmail("mallory@example.test")).toBeNull();
  });
});

describe("GET /api/auth/session", () => {
  it("answers 200 { userId, email } for a valid session cookie", async () => {
    const { GET } = await import("@/app/api/auth/session/route");
    const token = await signedInSessionToken();

    const response = await GET(get("/api/auth/session", `${SESSION_COOKIE}=${token}`));

    expect(response.status).toBe(200);
    const user = await auth.users.findByEmail("user@example.test");
    expect(await response.json()).toEqual({ userId: user?.id, email: "user@example.test" });
  });

  it.each([
    ["no cookie", undefined],
    ["an unknown session", `${SESSION_COOKIE}=unknown`],
    ["an unrelated cookie", "other=1"],
  ])("answers 401 for %s", async (_label, cookie) => {
    const { GET } = await import("@/app/api/auth/session/route");

    const response = await GET(get("/api/auth/session", cookie));

    expect(response.status).toBe(401);
  });

  it("answers 401 after sign-out", async () => {
    const { GET } = await import("@/app/api/auth/session/route");
    const token = await signedInSessionToken();
    await (state.container as Container).sessions.signOut(token);

    expect((await GET(get("/api/auth/session", `${SESSION_COOKIE}=${token}`))).status).toBe(401);
  });
});

describe("POST /api/auth/sign-out", () => {
  it("deletes the session and clears the cookie for a same-origin request", async () => {
    const { POST } = await import("@/app/api/auth/sign-out/route");
    const token = await signedInSessionToken();

    const response = await POST(
      post("/api/auth/sign-out", {
        headers: { origin: APP_URL, cookie: `${SESSION_COOKIE}=${token}` },
      }),
    );

    expect(response.status).toBeLessThan(300);
    expect(auth.sessions.size).toBe(0);
    const cleared = cookieNamed(response, SESSION_COOKIE) as string;
    expect(cleared).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/i);
    expect(cleared).toMatch(/;\s*Path=\//i);
  });

  it("rejects a cross-origin request with 403 and keeps the session", async () => {
    const { POST } = await import("@/app/api/auth/sign-out/route");
    const token = await signedInSessionToken();

    const response = await POST(
      post("/api/auth/sign-out", {
        headers: { origin: "https://evil.example", cookie: `${SESSION_COOKIE}=${token}` },
      }),
    );

    expect(response.status).toBe(403);
    expect(auth.sessions.size).toBe(1);
    expect(cookieNamed(response, SESSION_COOKIE)).toBeUndefined();
  });

  it("rejects a request without an Origin header with 403", async () => {
    const { POST } = await import("@/app/api/auth/sign-out/route");
    const token = await signedInSessionToken();

    const response = await POST(
      post("/api/auth/sign-out", { headers: { cookie: `${SESSION_COOKIE}=${token}` } }),
    );

    expect(response.status).toBe(403);
    expect(auth.sessions.size).toBe(1);
  });

  it("succeeds idempotently without a session", async () => {
    const { POST } = await import("@/app/api/auth/sign-out/route");

    const response = await POST(post("/api/auth/sign-out", { headers: { origin: APP_URL } }));

    expect(response.status).toBeLessThan(300);
  });
});

describe("GET /api/auth/google", () => {
  it("redirects to the provider and keeps the flow state in a short-lived HttpOnly cookie", async () => {
    const { GET } = await import("@/app/api/auth/google/route");

    const response = await GET(get("/api/auth/google"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(FakeOAuthProvider.redirectUrl);
    const cookie = cookieNamed(response, FLOW_COOKIE) as string;
    expect(cookieValue(cookie)).toBe(FakeOAuthProvider.flowState);
    expect(cookie).toMatch(/;\s*HttpOnly/i);
    expect(cookie).toMatch(/;\s*SameSite=Lax/i);
    expect(cookie).toMatch(/;\s*Secure/i);
    const maxAge = Number(/Max-Age=(\d+)/i.exec(cookie)?.[1]);
    expect(maxAge).toBeGreaterThan(0);
    expect(maxAge).toBeLessThanOrEqual(3600);
  });

  it("answers 404 when Google is not configured", async () => {
    state.container = buildContainer(false);
    const { GET } = await import("@/app/api/auth/google/route");

    const response = await GET(get("/api/auth/google"));

    expect(response.status).toBe(404);
    expect(cookieNamed(response, FLOW_COOKIE)).toBeUndefined();
  });
});

describe("GET /auth/callback", () => {
  const callback = "/auth/callback?code=auth-code&state=state-from-google";
  const flowCookie = `${FLOW_COOKIE}=${FakeOAuthProvider.flowState}`;

  it("completes the flow, sets the session cookie, clears the flow cookie and redirects to /", async () => {
    auth.oauth.acceptIdentity({ email: "g@example.test", googleSub: "sub-1" });
    const { GET } = await import("@/app/auth/callback/route");

    const response = await GET(get(callback, flowCookie));

    expect(response.status).toBe(307);
    expect(location(response).pathname).toBe("/");
    expect(auth.oauth.completions).toEqual([
      {
        params: { code: "auth-code", state: "state-from-google" },
        flowState: FakeOAuthProvider.flowState,
      },
    ]);
    const session = cookieNamed(response, SESSION_COOKIE) as string;
    expect(session).toMatch(/;\s*HttpOnly/i);
    expect(session).toMatch(/;\s*SameSite=Lax/i);
    expect(session).toMatch(/;\s*Secure/i);
    expect(cookieNamed(response, FLOW_COOKIE)).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/i);
    expect((await auth.users.findByGoogleSub("sub-1"))?.email).toBe("g@example.test");
  });

  it("redirects to /sign-in?error=google_failed when the provider rejects the sign-in", async () => {
    auth.oauth.rejectWith("email_not_verified");
    const { GET } = await import("@/app/auth/callback/route");

    const response = await GET(get(callback, flowCookie));

    expect(location(response).pathname).toBe("/sign-in");
    expect(location(response).searchParams.get("error")).toBe("google_failed");
    expect(cookieNamed(response, SESSION_COOKIE)).toBeUndefined();
    expect(auth.sessions.size).toBe(0);
  });

  it("redirects to google_failed when the flow state cookie is missing or does not match", async () => {
    const { GET } = await import("@/app/auth/callback/route");

    for (const cookie of [undefined, `${FLOW_COOKIE}=another-flow-state`]) {
      const response = await GET(get(callback, cookie));

      expect(location(response).searchParams.get("error")).toBe("google_failed");
      expect(cookieNamed(response, SESSION_COOKIE)).toBeUndefined();
    }
    expect(auth.sessions.size).toBe(0);
  });

  it("sends a new Google account outside ALLOWED_EMAILS to /sign-in?error=not_allowed", async () => {
    state.container = buildContainer({ allowedEmails: ["ada@example.test"] });
    auth.oauth.acceptIdentity({ email: "mallory@example.test", googleSub: "sub-m" });
    const { GET } = await import("@/app/auth/callback/route");

    const response = await GET(get(callback, flowCookie));

    expect(location(response).pathname).toBe("/sign-in");
    expect(location(response).searchParams.get("error")).toBe("not_allowed");
    expect(cookieNamed(response, SESSION_COOKIE)).toBeUndefined();
    expect(cookieNamed(response, FLOW_COOKIE)).toMatch(/Max-Age=0/i);
    expect(await auth.users.findByEmail("mallory@example.test")).toBeNull();
  });

  it("refuses a Google account other than the one linked to the email (google_failed)", async () => {
    await (state.container as Container).sessions.signInWithIdentity({
      email: "g@example.test",
      googleSub: "sub-owner",
    });
    auth.oauth.acceptIdentity({ email: "g@example.test", googleSub: "sub-intruder" });
    const { GET } = await import("@/app/auth/callback/route");

    const response = await GET(get(callback, flowCookie));

    expect(location(response).searchParams.get("error")).toBe("google_failed");
    expect(cookieNamed(response, SESSION_COOKIE)).toBeUndefined();
    expect(auth.sessions.size).toBe(1);
  });

  it("redirects to /sign-in?error=google_unavailable when Google is not configured", async () => {
    state.container = buildContainer(false);
    const { GET } = await import("@/app/auth/callback/route");

    const response = await GET(get(callback, flowCookie));

    expect(location(response).pathname).toBe("/sign-in");
    expect(location(response).searchParams.get("error")).toBe("google_unavailable");
    expect(cookieNamed(response, SESSION_COOKIE)).toBeUndefined();
  });
});
