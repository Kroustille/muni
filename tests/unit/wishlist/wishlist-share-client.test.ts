import { beforeEach, describe, expect, it } from "vitest";

import type { LinkSharer, ShareOutcome } from "@/application/ports/link-sharer";
import type {
  ShareGatewayResult,
  WishlistShareGateway,
} from "@/application/ports/wishlist-share-gateway";
import {
  createWishlistShareClient,
  SHARE_VIEW_LOADING,
  shareViewOf,
  type WishlistShareClient,
} from "@/application/wishlist/wishlist-share-client";
import type { ShareAnswer, ShareStatus } from "@/domain/wishlist";

import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { book, movie, wishlisted } from "./fixtures";

const URL_A = `https://muni.example/envies/${"A".repeat(43)}`;
const URL_B = `https://muni.example/envies/${"B".repeat(43)}`;

const status = (overrides: Partial<ShareStatus> = {}): ShareStatus => ({
  displayName: "Mes envies",
  createdAt: "2026-12-10T10:00:00.000Z",
  expiresAt: "2027-03-10T10:00:00.000Z",
  state: "active",
  url: URL_A,
  ...overrides,
});

type Call = { method: "status" | "create" | "rename" | "revoke"; displayName?: string };

function fakeGateway() {
  const calls: Call[] = [];
  const answers: Record<Call["method"], ShareGatewayResult[]> = {
    status: [],
    create: [],
    rename: [],
    revoke: [],
  };
  const next = (method: Call["method"]): ShareGatewayResult =>
    answers[method].shift() ?? { ok: false, reason: "server" };
  const gateway: WishlistShareGateway = {
    async status() {
      calls.push({ method: "status" });
      return next("status");
    },
    async create(displayName) {
      calls.push({ method: "create", displayName });
      return next("create");
    },
    async rename(displayName) {
      calls.push({ method: "rename", displayName });
      return next("rename");
    },
    async revoke() {
      calls.push({ method: "revoke" });
      return next("revoke");
    },
  };
  return {
    gateway,
    calls,
    answer(method: Call["method"], ...results: ShareGatewayResult[]) {
      answers[method].push(...results);
    },
  };
}

const ok = (answer: ShareAnswer): ShareGatewayResult => ({ ok: true, answer });

function fakeSharer(options: { canShare: boolean; share?: ShareOutcome; copy?: boolean }) {
  const calls: string[] = [];
  const sharer: LinkSharer = {
    canShare: () => options.canShare,
    async share({ url }) {
      calls.push(`share ${url}`);
      return options.share ?? "shared";
    },
    async copy(text) {
      calls.push(`copy ${text}`);
      return options.copy ?? true;
    },
  };
  return { sharer, calls };
}

/** A device repository whose every write is recorded: the share client must never write. */
function spiedRepository() {
  const repository = new InMemoryItemRepository();
  const writes: string[] = [];
  const spied = {
    query: repository.query.bind(repository),
    outbox: repository.outbox.bind(repository),
    get: repository.get.bind(repository),
    put: async () => {
      writes.push("put");
    },
    clearOutbox: async () => {
      writes.push("clearOutbox");
    },
    meta: {
      get: repository.meta.get,
      set: async () => {
        writes.push("meta.set");
      },
    },
  };
  return { repository, spied, writes };
}

let gateway: ReturnType<typeof fakeGateway>;
let sharer: ReturnType<typeof fakeSharer>;
let device: ReturnType<typeof spiedRepository>;
let online: boolean;
let client: WishlistShareClient;

function build(sharerOptions: Parameters<typeof fakeSharer>[0] = { canShare: false }) {
  sharer = fakeSharer(sharerOptions);
  client = createWishlistShareClient({
    gateway: gateway.gateway,
    sharer: sharer.sharer,
    connectivity: { isOnline: () => online },
    items: device.spied,
  });
}

beforeEach(() => {
  gateway = fakeGateway();
  device = spiedRepository();
  online = true;
  build();
});

describe("share views", () => {
  it("starts loading, then maps every answer to one state", () => {
    expect(SHARE_VIEW_LOADING).toEqual({ kind: "loading" });
    expect(shareViewOf({ available: true, share: null })).toEqual({ kind: "none" });
    expect(shareViewOf({ available: true, share: status() })).toEqual({
      kind: "active",
      share: status(),
      url: URL_A,
    });
    const expired = status({ state: "expired", url: undefined });
    expect(shareViewOf({ available: true, share: expired })).toEqual({
      kind: "expired",
      share: expired,
    });
    const invalidated = status({ state: "invalidated", url: undefined });
    expect(shareViewOf({ available: true, share: invalidated })).toEqual({
      kind: "invalidated",
      share: invalidated,
    });
    const stored = status({ url: undefined });
    expect(shareViewOf({ available: false, share: stored })).toEqual({
      kind: "unavailable",
      share: stored,
    });
    expect(shareViewOf({ available: false, share: null })).toEqual({
      kind: "unavailable",
      share: null,
    });
    // An active link must come with its URL; anything else is a server error, never a guess.
    expect(shareViewOf({ available: true, share: status({ url: undefined }) })).toEqual({
      kind: "error",
    });
  });
});

describe("wishlist share client — status", () => {
  it("reads the status from the server", async () => {
    gateway.answer("status", ok({ available: true, share: status() }));
    await expect(client.status()).resolves.toEqual({
      kind: "active",
      share: status(),
      url: URL_A,
    });
  });

  it("is offline without asking the server when the device is offline", async () => {
    online = false;
    await expect(client.status()).resolves.toEqual({ kind: "offline" });
    expect(gateway.calls).toEqual([]);
  });

  it("is offline when the network drops, an error for anything else", async () => {
    gateway.answer("status", { ok: false, reason: "network" }, { ok: false, reason: "server" });
    await expect(client.status()).resolves.toEqual({ kind: "offline" });
    await expect(client.status()).resolves.toEqual({ kind: "error" });
  });
});

describe("wishlist share client — actions", () => {
  it("creates and regenerates, answering the active link with its URL", async () => {
    gateway.answer("create", ok({ available: true, share: status() }));
    await expect(client.create(" Mes envies ")).resolves.toEqual({
      ok: true,
      view: { kind: "active", share: status(), url: URL_A },
    });
    gateway.answer("create", ok({ available: true, share: status({ url: URL_B }) }));
    await expect(client.regenerate("Mes envies")).resolves.toEqual({
      ok: true,
      view: { kind: "active", share: status({ url: URL_B }), url: URL_B },
    });
    expect(gateway.calls).toEqual([
      { method: "create", displayName: "Mes envies" },
      { method: "create", displayName: "Mes envies" },
    ]);
  });

  it("checks the display name before calling the server", async () => {
    for (const name of ["", "   ", "x".repeat(61)]) {
      await expect(client.create(name)).resolves.toEqual({
        ok: false,
        reason: "invalid_display_name",
      });
      await expect(client.rename(name)).resolves.toEqual({
        ok: false,
        reason: "invalid_display_name",
      });
    }
    expect(gateway.calls).toEqual([]);
  });

  it("turns a 503 sharing_unavailable into the unavailable state, not an error", async () => {
    gateway.answer("create", { ok: false, reason: "unavailable" });
    gateway.answer("status", ok({ available: false, share: status({ url: undefined }) }));
    await expect(client.create("Mes envies")).resolves.toEqual({
      ok: true,
      view: { kind: "unavailable", share: status({ url: undefined }) },
    });
    gateway.answer("rename", { ok: false, reason: "unavailable" });
    gateway.answer("status", { ok: false, reason: "network" });
    await expect(client.rename("Autre")).resolves.toEqual({
      ok: true,
      view: { kind: "unavailable", share: null },
    });
  });

  it("renames, and reloads the status when the link is gone meanwhile", async () => {
    gateway.answer("rename", ok({ available: true, share: status({ displayName: "Noël" }) }));
    await expect(client.rename("Noël")).resolves.toEqual({
      ok: true,
      view: { kind: "active", share: status({ displayName: "Noël" }), url: URL_A },
    });
    gateway.answer("rename", { ok: false, reason: "no_share" });
    gateway.answer("status", ok({ available: true, share: null }));
    await expect(client.rename("Noël")).resolves.toEqual({ ok: true, view: { kind: "none" } });
  });

  it("stops sharing, then shows the fresh status", async () => {
    gateway.answer("revoke", ok({ available: true, share: null }));
    gateway.answer("status", ok({ available: true, share: null }));
    await expect(client.revoke()).resolves.toEqual({ ok: true, view: { kind: "none" } });
    expect(gateway.calls.map((call) => call.method)).toEqual(["revoke", "status"]);
  });

  it("refuses every action offline without calling the server", async () => {
    online = false;
    for (const attempt of [
      client.create("Mes envies"),
      client.regenerate("Mes envies"),
      client.rename("Mes envies"),
      client.revoke(),
    ]) {
      await expect(attempt).resolves.toEqual({ ok: false, reason: "offline" });
    }
    expect(gateway.calls).toEqual([]);
  });

  it("reports network drops as offline, limits and other failures as such", async () => {
    gateway.answer(
      "create",
      { ok: false, reason: "network" },
      { ok: false, reason: "rate_limited" },
      { ok: false, reason: "server" },
    );
    await expect(client.create("A")).resolves.toEqual({ ok: false, reason: "offline" });
    await expect(client.create("A")).resolves.toEqual({ ok: false, reason: "rate_limited" });
    await expect(client.create("A")).resolves.toEqual({ ok: false, reason: "error" });
  });
});

describe("wishlist share client — sending the link", () => {
  it("uses the system share sheet when there is one", async () => {
    build({ canShare: true, share: "shared" });
    expect(client.canShare()).toBe(true);
    await expect(client.send({ title: "Mes envies", url: URL_A })).resolves.toBe("shared");
    expect(sharer.calls).toEqual([`share ${URL_A}`]);
  });

  it("treats a dismissed share sheet as nothing happening, not an error", async () => {
    build({ canShare: true, share: "dismissed" });
    await expect(client.send({ title: "Mes envies", url: URL_A })).resolves.toBe("dismissed");
    expect(sharer.calls).toEqual([`share ${URL_A}`]);
  });

  it("copies instead when sharing is not possible or fails", async () => {
    build({ canShare: false });
    expect(client.canShare()).toBe(false);
    await expect(client.send({ title: "Mes envies", url: URL_A })).resolves.toBe("copied");
    expect(sharer.calls).toEqual([`copy ${URL_A}`]);

    build({ canShare: true, share: "failed" });
    await expect(client.send({ title: "Mes envies", url: URL_A })).resolves.toBe("copied");
    expect(sharer.calls).toEqual([`share ${URL_A}`, `copy ${URL_A}`]);

    build({ canShare: false, copy: false });
    await expect(client.copy(URL_A)).resolves.toBe(false);
  });

  it("copies even offline: a URL already on screen stays usable", async () => {
    online = false;
    await expect(client.copy(URL_A)).resolves.toBe(true);
  });
});

describe("wishlist share client — preview", () => {
  it("projects the local wishlist like the page, and says when changes wait for sync", async () => {
    const wished = wishlisted({ title: "Zola", author: "É. Zola", notes: "MARQUEUR-NOTES" });
    const other = wishlisted({ title: "Âme brisée" });
    await device.repository.put(wished, { enqueue: false });
    await device.repository.put(other, { enqueue: false });
    await device.repository.put(book({ title: "Chez moi" }), { enqueue: false });
    await device.repository.put(movie({ title: "Film" }), { enqueue: false });
    await device.repository.put(
      wishlisted({ title: "Supprimé" }, { deletedAt: "2026-12-01T00:00:00.000Z" }),
      { enqueue: false },
    );

    const synced = await client.preview();
    expect(synced.pending).toBe(false);
    expect(synced.entries.map((entry) => entry.title)).toEqual(["Âme brisée", "Zola"]);
    expect(JSON.stringify(synced.entries)).not.toContain("MARQUEUR-NOTES");

    await device.repository.put({ ...other, notOwned: false }, { enqueue: true });
    const pending = await client.preview();
    expect(pending.pending).toBe(true);
    expect(pending.entries.map((entry) => entry.title)).toEqual(["Zola"]);
  });

  it("counts a deletion waiting for sync as a pending change", async () => {
    await device.repository.put(
      wishlisted({ title: "Supprimé hors ligne" }, { deletedAt: "2026-12-01T00:00:00.000Z" }),
      { enqueue: true },
    );
    await expect(client.preview()).resolves.toEqual({ entries: [], pending: true });
  });

  it("works offline", async () => {
    online = false;
    await device.repository.put(wishlisted({ title: "Hors ligne" }), { enqueue: false });
    expect((await client.preview()).entries).toHaveLength(1);
  });
});

describe("wishlist share client — nothing on the device (SC-009)", () => {
  it("writes to no local store whatever happens (it is given no storage but reads)", async () => {
    gateway.answer("status", ok({ available: true, share: status() }));
    gateway.answer("create", ok({ available: true, share: status({ url: URL_B }) }));
    gateway.answer("rename", ok({ available: true, share: status({ url: URL_B }) }));
    gateway.answer("revoke", ok({ available: true, share: null }));
    gateway.answer("status", ok({ available: true, share: null }));
    await client.status();
    await client.create("Mes envies");
    await client.rename("Autre");
    await client.send({ title: "Mes envies", url: URL_B });
    await client.revoke();
    await client.preview();
    expect(device.writes).toEqual([]);
    expect(await device.repository.outbox()).toEqual([]);
    expect(await device.repository.meta.get("userId")).toBeUndefined();
  });
});
