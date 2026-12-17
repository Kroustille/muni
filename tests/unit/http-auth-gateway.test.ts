import { afterEach, describe, expect, it, vi } from "vitest";
import { createHttpAuthGateway, SESSION_CHECK_TIMEOUT_MS } from "@/adapters/http/auth-gateway";
import { RemoteStoreError } from "@/application/ports/remote-store";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function setup(response: Response | Error) {
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => {
    if (response instanceof Error) throw response;
    return response;
  });
  const navigate = vi.fn();
  const gateway = createHttpAuthGateway({
    fetch: fetch as unknown as typeof globalThis.fetch,
    baseUrl: "https://muni.test",
    navigate,
  });
  return { fetch, navigate, gateway };
}

describe("HTTP AuthGateway", () => {
  it("requests a magic link with a JSON POST", async () => {
    const { fetch, gateway } = setup(json({ ok: true }, 202));
    await gateway.startMagicLinkSignIn("a@b.co");
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://muni.test/api/auth/magic-link");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ email: "a@b.co" });
  });

  it("maps a rejected magic-link request to a validation error", async () => {
    const { gateway } = setup(json({ error: "invalid" }, 400));
    await expect(gateway.startMagicLinkSignIn("nope")).rejects.toMatchObject({
      kind: "validation",
    });
  });

  it("maps a network failure on magic link to a network error", async () => {
    const { gateway } = setup(new TypeError("offline"));
    const error = await gateway.startMagicLinkSignIn("a@b.co").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RemoteStoreError);
    expect(error).toMatchObject({ kind: "network" });
  });

  it("reads an authenticated session, sending cookies", async () => {
    const { fetch, gateway } = setup(json({ userId: "u1", email: "a@b.co" }));
    await expect(gateway.currentSession()).resolves.toEqual({
      status: "authenticated",
      session: { userId: "u1", email: "a@b.co" },
    });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://muni.test/api/auth/session");
    expect(init?.credentials).toBe("include");
  });

  it("maps a 401 session response to expired", async () => {
    const { gateway } = setup(json({ error: "unauthenticated" }, 401));
    await expect(gateway.currentSession()).resolves.toEqual({ status: "expired" });
  });

  it("rejects with a network error when the session cannot be read", async () => {
    const { gateway } = setup(new TypeError("offline"));
    await expect(gateway.currentSession()).rejects.toMatchObject({ kind: "network" });
  });

  describe("the session check's time limit (023 FR-004, D1)", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    /** A server that never answers: like a real fetch, only the request's signal ends it. */
    function stalled() {
      const fetch = vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
          }),
      );
      const gateway = createHttpAuthGateway({
        fetch: fetch as unknown as typeof globalThis.fetch,
        baseUrl: "https://muni.test",
        navigate: vi.fn(),
      });
      return { fetch, gateway };
    }

    it("gives up after 10 s as a network error, the « unreachable » path", async () => {
      vi.useFakeTimers();
      const { gateway } = stalled();
      let outcome: unknown;
      const check = gateway.currentSession().then(
        (value) => (outcome = value),
        (error: unknown) => (outcome = error),
      );

      await vi.advanceTimersByTimeAsync(SESSION_CHECK_TIMEOUT_MS - 1);
      expect(outcome).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      await check;

      expect(outcome).toBeInstanceOf(RemoteStoreError);
      expect(outcome).toMatchObject({ kind: "network" });
    });

    it("waits ten seconds", () => {
      expect(SESSION_CHECK_TIMEOUT_MS).toBe(10_000);
    });

    it("leaves no timer behind once the server answered", async () => {
      vi.useFakeTimers();
      const { gateway } = setup(json({ userId: "u1", email: "a@b.co" }));
      await gateway.currentSession();
      expect(vi.getTimerCount()).toBe(0);
    });

    it.each(["TimeoutError", "AbortError"])("maps a %s to a network error", async (name) => {
      const { gateway } = setup(new DOMException("stopped", name));
      const error = await gateway.currentSession().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(RemoteStoreError);
      expect(error).toMatchObject({ kind: "network" });
    });
  });

  it("signs out with a POST", async () => {
    const { fetch, gateway } = setup(new Response(null, { status: 204 }));
    await gateway.signOut();
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://muni.test/api/auth/sign-out");
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("include");
  });

  it("redirects the browser to the Google endpoint", () => {
    const { fetch, navigate, gateway } = setup(json({}));
    gateway.startGoogleSignIn();
    expect(navigate).toHaveBeenCalledWith("https://muni.test/api/auth/google");
    expect(fetch).not.toHaveBeenCalled();
  });

  describe("signInWithCode", () => {
    it("posts the email and the code as JSON, with cookies, and stays on the page", async () => {
      const { fetch, navigate, gateway } = setup(json({ ok: true }));

      await expect(gateway.signInWithCode("a@b.co", "482913")).resolves.toBe("signed_in");

      const [url, init] = fetch.mock.calls[0]!;
      expect(url).toBe("https://muni.test/api/auth/magic-link/code");
      expect(init?.method).toBe("POST");
      expect(init?.credentials).toBe("include");
      expect(JSON.parse(String(init?.body))).toEqual({ email: "a@b.co", code: "482913" });
      expect(navigate).not.toHaveBeenCalled();
    });

    it.each([
      [401, { error: "invalid_code" }, "invalid"],
      [429, { error: "too_many_attempts" }, "too_many_attempts"],
      [403, { error: "not_allowed" }, "not_allowed"],
    ] as const)("maps %i to %s", async (status, body, expected) => {
      const { gateway } = setup(json(body, status));

      await expect(gateway.signInWithCode("a@b.co", "482913")).resolves.toBe(expected);
    });

    it("maps a 400 to a validation error", async () => {
      const { gateway } = setup(new Response(null, { status: 400 }));

      await expect(gateway.signInWithCode("a@b.co", "48")).rejects.toMatchObject({
        kind: "validation",
      });
    });

    it.each([
      ["a cross-origin 403 without a body", new Response(null, { status: 403 })],
      ["a server error", new Response(null, { status: 500 })],
      ["no network", new TypeError("offline")],
    ])("maps %s to a network error", async (_label, response) => {
      const { gateway } = setup(response);

      const error = await gateway.signInWithCode("a@b.co", "482913").catch((e: unknown) => e);
      expect(error).toBeInstanceOf(RemoteStoreError);
      expect(error).toMatchObject({ kind: "network" });
    });
  });
});
