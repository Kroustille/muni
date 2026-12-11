import { describe, expect, it } from "vitest";

import { createBrowserLinkSharer } from "@/adapters/browser/link-sharer";
import { createHttpWishlistShareGateway } from "@/adapters/http/wishlist-share-gateway";

const ANSWER = {
  available: true,
  share: {
    displayName: "Mes envies",
    createdAt: "2026-12-10T10:00:00.000Z",
    expiresAt: "2027-03-10T10:00:00.000Z",
    state: "active",
    url: `https://muni.example/envies/${"A".repeat(43)}`,
  },
};

type Seen = { url: string; init: RequestInit | undefined };

function fakeFetch(respond: (seen: Seen) => Response | Promise<Response>) {
  const seen: Seen[] = [];
  const fetch = (async (url: string, init?: RequestInit) => {
    const call = { url, init };
    seen.push(call);
    return respond(call);
  }) as typeof globalThis.fetch;
  return { fetch, seen };
}

describe("HTTP wishlist share gateway", () => {
  it("reads and writes /api/wishlist-share, same origin, never from a cache", async () => {
    const { fetch, seen } = fakeFetch(({ init }) =>
      init?.method === "DELETE"
        ? new Response(null, { status: 204 })
        : Response.json(ANSWER, { status: init?.method === "POST" ? 201 : 200 }),
    );
    const gateway = createHttpWishlistShareGateway({ fetch, baseUrl: "" });
    await expect(gateway.status()).resolves.toEqual({ ok: true, answer: ANSWER });
    await expect(gateway.create("Mes envies")).resolves.toEqual({ ok: true, answer: ANSWER });
    await expect(gateway.rename("Autre")).resolves.toEqual({ ok: true, answer: ANSWER });
    await expect(gateway.revoke()).resolves.toEqual({ ok: true });
    expect(seen.map(({ url, init }) => [url, init?.method, init?.body])).toEqual([
      ["/api/wishlist-share", "GET", undefined],
      ["/api/wishlist-share", "POST", JSON.stringify({ displayName: "Mes envies" })],
      ["/api/wishlist-share", "PATCH", JSON.stringify({ displayName: "Autre" })],
      ["/api/wishlist-share", "DELETE", undefined],
    ]);
    for (const { init } of seen) {
      expect(init?.credentials).toBe("same-origin");
      expect(init?.cache).toBe("no-store");
    }
  });

  it.each([
    [401, "unauthorized"],
    [403, "unauthorized"],
    [404, "no_share"],
    [422, "invalid_display_name"],
    [429, "rate_limited"],
    [503, "unavailable"],
    [500, "server"],
  ])("maps HTTP %i to %s", async (status, reason) => {
    const { fetch } = fakeFetch(() => Response.json({ error: "x" }, { status }));
    const gateway = createHttpWishlistShareGateway({ fetch, baseUrl: "" });
    await expect(gateway.create("Mes envies")).resolves.toEqual({ ok: false, reason });
    await expect(gateway.revoke()).resolves.toEqual({ ok: false, reason });
  });

  it("reports a dropped network and an answer it cannot read", async () => {
    const down = createHttpWishlistShareGateway({
      fetch: (async () => {
        throw new TypeError("Failed to fetch");
      }) as typeof globalThis.fetch,
      baseUrl: "",
    });
    await expect(down.status()).resolves.toEqual({ ok: false, reason: "network" });
    await expect(down.revoke()).resolves.toEqual({ ok: false, reason: "network" });
    const garbled = createHttpWishlistShareGateway({
      fetch: fakeFetch(() => new Response("<html>", { status: 200 })).fetch,
      baseUrl: "",
    });
    await expect(garbled.status()).resolves.toEqual({ ok: false, reason: "server" });
    const wrongShape = createHttpWishlistShareGateway({
      fetch: fakeFetch(() => Response.json({ available: "yes" })).fetch,
      baseUrl: "",
    });
    await expect(wrongShape.status()).resolves.toEqual({ ok: false, reason: "server" });
  });
});

describe("browser link sharer", () => {
  it("shares through the Web Share API and copies through the clipboard", async () => {
    const shared: unknown[] = [];
    const copied: string[] = [];
    const sharer = createBrowserLinkSharer({
      share: async (data) => {
        shared.push(data);
      },
      clipboard: {
        writeText: async (text) => {
          copied.push(text);
        },
      },
    });
    expect(sharer.canShare()).toBe(true);
    await expect(sharer.share({ title: "T", url: "https://x.example/envies/a" })).resolves.toBe(
      "shared",
    );
    await expect(sharer.copy("lien")).resolves.toBe(true);
    expect(shared).toEqual([{ title: "T", url: "https://x.example/envies/a" }]);
    expect(copied).toEqual(["lien"]);
  });

  it("tells a dismissed share sheet from a failure", async () => {
    const abort = new Error("closed");
    abort.name = "AbortError";
    const dismissed = createBrowserLinkSharer({
      share: async () => {
        throw abort;
      },
    });
    await expect(dismissed.share({ title: "T", url: "u" })).resolves.toBe("dismissed");
    const broken = createBrowserLinkSharer({
      share: async () => {
        throw new Error("NotAllowedError");
      },
    });
    await expect(broken.share({ title: "T", url: "u" })).resolves.toBe("failed");
  });

  it("copes without either API", async () => {
    const bare = createBrowserLinkSharer({});
    expect(bare.canShare()).toBe(false);
    await expect(bare.share({ title: "T", url: "u" })).resolves.toBe("failed");
    await expect(bare.copy("lien")).resolves.toBe(false);
    const refused = createBrowserLinkSharer({
      clipboard: {
        writeText: async () => {
          throw new Error("denied");
        },
      },
    });
    await expect(refused.copy("lien")).resolves.toBe(false);
  });
});
