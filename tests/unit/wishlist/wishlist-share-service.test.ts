import { beforeEach, describe, expect, it } from "vitest";

import { createShareTokenDeriver } from "@/adapters/node/share-token-deriver";
import { createTokenGenerator } from "@/adapters/node/token-generator";
import type { CoverResult } from "@/application/covers/resolve-cover";
import type { ShareTokenDeriver } from "@/application/ports/share-token-deriver";
import type {
  WishlistShareRepository,
  WishlistShareRow,
} from "@/application/ports/wishlist-share-repository";
import type { WishlistReader } from "@/application/ports/wishlist-reader";
import {
  createWishlistShareService,
  type WishlistShareService,
} from "@/application/server/wishlist-share-service";
import { buildBookCoverKey, type BookCoverKey, type CoverKey } from "@/domain/cover-key";
import type { Item } from "@/domain/item";
import { isOnWishlist, SHARE_PAGE_MAX_ENTRIES, type WishlistSource } from "@/domain/wishlist";

import {
  book,
  fakeClock,
  movie,
  OTHER_USER_ID,
  OWNER_ID,
  PRIVATE_MARKERS,
  shopping,
  TEST_KEY_A,
  TEST_KEY_B,
  wishlisted,
  wishlistedWithPrivateMarkers,
} from "./fixtures";

const APP_URL = "https://muni.example/";
const { hash } = createTokenGenerator();

type RepoCall = keyof WishlistShareRepository;

function inMemoryShares() {
  const rows = new Map<string, WishlistShareRow>();
  const calls: RepoCall[] = [];
  const writes = () => calls.filter((call) => call !== "findByUser" && call !== "findByTokenHash");
  const repository: WishlistShareRepository = {
    async findByUser(userId) {
      calls.push("findByUser");
      const row = rows.get(userId);
      return row === undefined ? null : { ...row };
    },
    async findByTokenHash(tokenHash) {
      calls.push("findByTokenHash");
      const row = [...rows.values()].find((candidate) => candidate.tokenHash === tokenHash);
      return row === undefined ? null : { ...row };
    },
    async replaceForUser(row) {
      calls.push("replaceForUser");
      rows.set(row.userId, { ...row });
    },
    async rename(userId, displayName) {
      calls.push("rename");
      const row = rows.get(userId);
      if (row === undefined) return null;
      const renamed = { ...row, displayName };
      rows.set(userId, renamed);
      return { ...renamed };
    },
    async deleteForUser(userId) {
      calls.push("deleteForUser");
      rows.delete(userId);
    },
  };
  return { repository, rows, calls, writes };
}

function inMemoryReader() {
  const items = new Map<string, Item[]>();
  let calls = 0;
  const reader: WishlistReader = {
    async listForShare(userId, types, limit) {
      calls += 1;
      const listed = (items.get(userId) ?? [])
        .filter((item) => isOnWishlist(item) && (types as readonly string[]).includes(item.type))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const sources: WishlistSource[] = listed.slice(0, limit).map((item) => ({
        type: item.type,
        title: item.title,
        author: item.author,
        publisher: item.publisher,
        publicationYear: item.publicationYear,
        isbn: item.isbn,
        workId: item.workId,
      }));
      return { sources, total: listed.length };
    },
  };
  return {
    reader,
    put(userId: string, ...added: Item[]) {
      items.set(userId, [...(items.get(userId) ?? []), ...added]);
    },
    calls: () => calls,
  };
}

function coverSpy() {
  const calls: { key: CoverKey; budgetKey: string }[] = [];
  const result: CoverResult = { status: "none" };
  return {
    calls,
    resolveCover: async (key: CoverKey, budgetKey: string) => {
      calls.push({ key, budgetKey });
      return result;
    },
  };
}

let shares: ReturnType<typeof inMemoryShares>;
let reader: ReturnType<typeof inMemoryReader>;
let covers: ReturnType<typeof coverSpy>;
let clock: ReturnType<typeof fakeClock>;
let idCounter: number;

function service(deriver: ShareTokenDeriver | undefined): WishlistShareService {
  return createWishlistShareService({
    shares: shares.repository,
    reader: reader.reader,
    deriver,
    hash,
    ids: {
      newId: () => `30000000-0000-4000-8000-${String(++idCounter).padStart(12, "0")}`,
    },
    now: clock.now,
    appUrl: APP_URL,
    resolveCover: covers.resolveCover,
  });
}

const enabled = () => service(createShareTokenDeriver(TEST_KEY_A));
const tokenOf = (url: string | undefined) => {
  expect(url).toMatch(/^https:\/\/muni\.example\/envies\/[A-Za-z0-9_-]{43}$/);
  return (url as string).split("/").at(-1) as string;
};

async function createdUrl(sharing: WishlistShareService, name = "Mes envies"): Promise<string> {
  const result = await sharing.create(OWNER_ID, name);
  if (!result.ok) throw new Error(result.error);
  return result.answer.share?.url as string;
}

beforeEach(() => {
  shares = inMemoryShares();
  reader = inMemoryReader();
  covers = coverSpy();
  clock = fakeClock("2026-12-10T10:00:00.000Z");
  idCounter = 0;
});

describe("wishlist share service — owner operations", () => {
  it("answers no link yet while sharing is available", async () => {
    await expect(enabled().status(OWNER_ID)).resolves.toEqual({ available: true, share: null });
  });

  it("creates a link: stores only the share id and the token hash, returns the URL", async () => {
    const result = await enabled().create(OWNER_ID, "  Mes   envies  ");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const token = tokenOf(result.answer.share?.url);
    expect(result.answer).toEqual({
      available: true,
      share: {
        displayName: "Mes envies",
        createdAt: "2026-12-10T10:00:00.000Z",
        expiresAt: "2027-03-10T10:00:00.000Z",
        state: "active",
        url: `https://muni.example/envies/${token}`,
      },
    });

    const stored = shares.rows.get(OWNER_ID) as WishlistShareRow;
    expect(Object.keys(stored).sort()).toEqual(
      ["createdAt", "displayName", "expiresAt", "id", "tokenHash", "userId"].sort(),
    );
    expect(stored.tokenHash).toBe(hash(token));
    expect(stored.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(stored)).not.toContain(token);
  });

  it("refuses an invalid display name without writing", async () => {
    for (const name of ["", "   ", "x".repeat(61), "a\u0000b"]) {
      await expect(enabled().create(OWNER_ID, name)).resolves.toEqual({
        ok: false,
        error: "invalid_display_name",
      });
    }
    expect(shares.writes()).toEqual([]);
  });

  it("gives the same URL on every status read (recomputed, never stored)", async () => {
    const sharing = enabled();
    const url = await createdUrl(sharing);
    const first = await sharing.status(OWNER_ID);
    const second = await enabled().status(OWNER_ID);
    expect(first.share?.url).toBe(url);
    expect(second.share?.url).toBe(url);
  });

  it("never exposes the token hash or the share id", async () => {
    const sharing = enabled();
    await createdUrl(sharing);
    const stored = shares.rows.get(OWNER_ID) as WishlistShareRow;
    const answers = [await sharing.status(OWNER_ID), await sharing.regenerate(OWNER_ID)];
    const renamed = await sharing.rename(OWNER_ID, "Autre nom");
    for (const answer of [...answers, renamed]) {
      const text = JSON.stringify(answer);
      expect(text).not.toContain(stored.tokenHash);
      expect(text).not.toContain(stored.id);
      expect(text).not.toContain(OWNER_ID);
    }
  });

  it("regenerates: new id, hash, creation and expiry in one write, and a new URL", async () => {
    const sharing = enabled();
    const oldUrl = await createdUrl(sharing);
    const before = shares.rows.get(OWNER_ID) as WishlistShareRow;
    clock.set("2027-01-31T08:30:00.000Z");
    const writesBefore = shares.writes().length;

    const result = await sharing.regenerate(OWNER_ID);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(shares.writes().slice(writesBefore)).toEqual(["replaceForUser"]);
    const after = shares.rows.get(OWNER_ID) as WishlistShareRow;
    expect(after.id).not.toBe(before.id);
    expect(after.tokenHash).not.toBe(before.tokenHash);
    expect(after.createdAt.toISOString()).toBe("2027-01-31T08:30:00.000Z");
    expect(after.expiresAt.toISOString()).toBe("2027-04-30T08:30:00.000Z");
    expect(after.displayName).toBe("Mes envies");
    expect(result.answer.share?.url).not.toBe(oldUrl);
    expect(result.answer.share?.state).toBe("active");
    await expect(sharing.resolvePublic(tokenOf(oldUrl))).resolves.toBeNull();
    expect(await sharing.resolvePublic(tokenOf(result.answer.share?.url))).not.toBeNull();
  });

  it("creating again over a link regenerates it with the new name", async () => {
    const sharing = enabled();
    const oldUrl = await createdUrl(sharing, "Premier");
    const url = await createdUrl(sharing, "Second");
    expect(url).not.toBe(oldUrl);
    expect(shares.rows.size).toBe(1);
    expect(shares.rows.get(OWNER_ID)?.displayName).toBe("Second");
  });

  it("regenerate without a link answers no_share", async () => {
    await expect(enabled().regenerate(OWNER_ID)).resolves.toEqual({
      ok: false,
      error: "no_share",
    });
  });

  it("renames: same expiry, same URL", async () => {
    const sharing = enabled();
    const url = await createdUrl(sharing);
    clock.set("2027-02-01T00:00:00.000Z");
    const result = await sharing.rename(OWNER_ID, "Pour Noël");
    expect(result).toEqual({
      ok: true,
      answer: {
        available: true,
        share: {
          displayName: "Pour Noël",
          createdAt: "2026-12-10T10:00:00.000Z",
          expiresAt: "2027-03-10T10:00:00.000Z",
          state: "active",
          url,
        },
      },
    });
    await expect(sharing.rename(OTHER_USER_ID, "Pour Noël")).resolves.toEqual({
      ok: false,
      error: "no_share",
    });
    await expect(sharing.rename(OWNER_ID, " ")).resolves.toEqual({
      ok: false,
      error: "invalid_display_name",
    });
  });

  it("revokes idempotently", async () => {
    const sharing = enabled();
    const url = await createdUrl(sharing);
    await sharing.revoke(OWNER_ID);
    await sharing.revoke(OWNER_ID);
    await expect(sharing.status(OWNER_ID)).resolves.toEqual({ available: true, share: null });
    await expect(sharing.resolvePublic(tokenOf(url))).resolves.toBeNull();
  });

  it("reports an expired link without its URL", async () => {
    const sharing = enabled();
    await createdUrl(sharing);
    clock.set("2027-03-10T10:00:00.000Z");
    const answer = await sharing.status(OWNER_ID);
    expect(answer.share).toEqual({
      displayName: "Mes envies",
      createdAt: "2026-12-10T10:00:00.000Z",
      expiresAt: "2027-03-10T10:00:00.000Z",
      state: "expired",
    });
  });

  it("keeps every user to their own link", async () => {
    const sharing = enabled();
    await createdUrl(sharing);
    await expect(sharing.status(OTHER_USER_ID)).resolves.toEqual({
      available: true,
      share: null,
    });
    await sharing.revoke(OTHER_USER_ID);
    expect(shares.rows.has(OWNER_ID)).toBe(true);
  });
});

describe("wishlist share service — disabled (no secret, SC-015)", () => {
  it("shows a stored link by its dates only, without a URL", async () => {
    await createdUrl(enabled());
    const disabled = service(undefined);
    expect(disabled.available).toBe(false);
    await expect(disabled.status(OWNER_ID)).resolves.toEqual({
      available: false,
      share: {
        displayName: "Mes envies",
        createdAt: "2026-12-10T10:00:00.000Z",
        expiresAt: "2027-03-10T10:00:00.000Z",
        state: "active",
      },
    });
    clock.set("2027-04-01T00:00:00.000Z");
    expect((await disabled.status(OWNER_ID)).share?.state).toBe("expired");
    await expect(service(undefined).status(OTHER_USER_ID)).resolves.toEqual({
      available: false,
      share: null,
    });
  });

  it("refuses to create, regenerate or rename, writing nothing", async () => {
    const disabled = service(undefined);
    for (const attempt of [
      disabled.create(OWNER_ID, "Mes envies"),
      disabled.create(OWNER_ID, ""),
      disabled.regenerate(OWNER_ID),
      disabled.rename(OWNER_ID, "Autre"),
    ]) {
      await expect(attempt).resolves.toEqual({ ok: false, error: "sharing_unavailable" });
    }
    expect(shares.writes()).toEqual([]);
  });

  it("still lets the owner stop sharing", async () => {
    await createdUrl(enabled());
    await service(undefined).revoke(OWNER_ID);
    expect(shares.rows.size).toBe(0);
  });

  it("answers no public page and no cover, without touching the database", async () => {
    const url = await createdUrl(enabled());
    reader.put(OWNER_ID, wishlisted({ isbn: "9782070612758" }));
    const callsBefore = shares.calls.length;
    const disabled = service(undefined);
    await expect(disabled.resolvePublic(tokenOf(url))).resolves.toBeNull();
    const key = buildBookCoverKey({ isbn: "9782070612758" }, "s") as BookCoverKey;
    await expect(disabled.resolvePublicCover(tokenOf(url), key)).resolves.toBeNull();
    expect(shares.calls.length).toBe(callsBefore);
    expect(reader.calls()).toBe(0);
    expect(covers.calls).toEqual([]);
  });
});

describe("wishlist share service — secret rotation (SC-016)", () => {
  it("invalidates every link made under the old secret until it is regenerated", async () => {
    const oldUrl = await createdUrl(enabled());
    reader.put(OWNER_ID, wishlisted({ title: "Après" }));
    const rotated = service(createShareTokenDeriver(TEST_KEY_B));

    await expect(rotated.status(OWNER_ID)).resolves.toEqual({
      available: true,
      share: {
        displayName: "Mes envies",
        createdAt: "2026-12-10T10:00:00.000Z",
        expiresAt: "2027-03-10T10:00:00.000Z",
        state: "invalidated",
      },
    });
    await expect(rotated.resolvePublic(tokenOf(oldUrl))).resolves.toBeNull();

    const fresh = await createdUrl(rotated);
    expect(fresh).not.toBe(oldUrl);
    expect((await rotated.status(OWNER_ID)).share?.url).toBe(fresh);
    const page = await rotated.resolvePublic(tokenOf(fresh));
    expect(page?.entries.map((entry) => entry.title)).toEqual(["Après"]);
  });
});

describe("wishlist share service — public lookup", () => {
  it("answers null for a malformed token without any repository call", async () => {
    const sharing = enabled();
    for (const raw of ["", "abc", "A".repeat(42), "A".repeat(44), `${"A".repeat(42)}=`, "../x"]) {
      await expect(sharing.resolvePublic(raw)).resolves.toBeNull();
    }
    expect(shares.calls).toEqual([]);
    expect(reader.calls()).toBe(0);
  });

  it("answers null for an unknown token", async () => {
    await createdUrl(enabled());
    await expect(enabled().resolvePublic("B".repeat(43))).resolves.toBeNull();
    expect(reader.calls()).toBe(0);
  });

  it("answers null for a forged row: the hash matches but the secret did not make the token", async () => {
    const chosen = "Forged-token-chosen-by-someone-with-db-acce";
    expect(chosen).toHaveLength(43);
    shares.rows.set(OWNER_ID, {
      userId: OWNER_ID,
      id: "30000000-0000-4000-8000-0000000000ff",
      tokenHash: hash(chosen),
      displayName: "Faux",
      createdAt: new Date("2026-12-10T10:00:00.000Z"),
      expiresAt: new Date("2027-03-10T10:00:00.000Z"),
    });
    reader.put(OWNER_ID, wishlisted());
    await expect(enabled().resolvePublic(chosen)).resolves.toBeNull();
    expect(reader.calls()).toBe(0);
  });

  it("answers until the expiry instant, then null", async () => {
    const sharing = enabled();
    const token = tokenOf(await createdUrl(sharing));
    clock.set(new Date(Date.parse("2027-03-10T10:00:00.000Z") - 1));
    expect(await sharing.resolvePublic(token)).not.toBeNull();
    clock.set("2027-03-10T10:00:00.000Z");
    await expect(sharing.resolvePublic(token)).resolves.toBeNull();
  });

  it("lists only the owner's wishlisted books, projected and sorted, without private fields", async () => {
    const sharing = enabled();
    const token = tokenOf(await createdUrl(sharing));
    reader.put(
      OWNER_ID,
      wishlistedWithPrivateMarkers(),
      wishlisted({ title: "Âme brisée", author: "Akira Mizubayashi" }),
      wishlisted({ title: "zèbre" }),
      book({ title: "Déjà chez moi" }),
      wishlisted({ title: "Supprimé" }, { deletedAt: "2026-12-01T00:00:00.000Z" }),
      movie({ title: "Un film", recommendedBy: "MARQUEUR-FILM" }),
      shopping({ title: "Du pain" }),
    );
    reader.put(OTHER_USER_ID, wishlisted({ title: "Envie d'un autre" }));

    const page = await sharing.resolvePublic(token);
    expect(page).not.toBeNull();
    if (page === null) return;
    expect(page.displayName).toBe("Mes envies");
    expect(page.hidden).toBe(0);
    expect(page.entries.map((entry) => entry.title)).toEqual([
      "Âme brisée",
      "Veiller sur elle",
      "zèbre",
    ]);
    expect(page.entries[1]).toEqual({
      type: "book",
      title: "Veiller sur elle",
      author: "Jean-Baptiste Andrea",
      edition: { publisher: "L'Iconoclaste", year: 2023 },
      isbn: "9782378803759",
      cover: { isbn: "9782378803759", work: "OL123W" },
    });
    const text = JSON.stringify(page.entries);
    for (const marker of [...Object.values(PRIVATE_MARKERS), "MARQUEUR-FILM"]) {
      expect(text).not.toContain(marker);
    }
  });

  it(`shows the ${SHARE_PAGE_MAX_ENTRIES} newest and counts the others`, async () => {
    const sharing = enabled();
    const token = tokenOf(await createdUrl(sharing));
    const many = Array.from({ length: SHARE_PAGE_MAX_ENTRIES + 2 }, (_, index) =>
      wishlisted(
        { title: `Livre ${String(index).padStart(3, "0")}` },
        { createdAt: new Date(Date.UTC(2026, 0, 1) + index * 60_000).toISOString() },
      ),
    );
    reader.put(OWNER_ID, ...many);
    const page = await sharing.resolvePublic(token);
    expect(page?.entries).toHaveLength(SHARE_PAGE_MAX_ENTRIES);
    expect(page?.hidden).toBe(2);
    // The two oldest are the hidden ones.
    expect(page?.entries.map((entry) => entry.title)).not.toContain("Livre 000");
    expect(page?.entries.map((entry) => entry.title)).not.toContain("Livre 001");
  });
});

describe("wishlist share service — public covers", () => {
  it("resolves only a cover of a listed book, on the share's own budget", async () => {
    const sharing = enabled();
    const token = tokenOf(await createdUrl(sharing));
    reader.put(
      OWNER_ID,
      wishlisted({ title: "Avec ISBN", isbn: "9782070612758" }),
      wishlisted({ title: "Avec œuvre", workId: "OL45883W" }),
      book({ title: "Chez moi", isbn: "9782070360024" }),
    );
    const shareId = shares.rows.get(OWNER_ID)?.id as string;

    const listed = buildBookCoverKey({ isbn: "9782070612758" }, "s") as BookCoverKey;
    await expect(sharing.resolvePublicCover(token, listed)).resolves.toEqual({ status: "none" });
    const listedWork = buildBookCoverKey({ work: "OL45883W" }, "m") as BookCoverKey;
    await expect(sharing.resolvePublicCover(token, listedWork)).resolves.toEqual({
      status: "none",
    });
    expect(covers.calls).toEqual([
      { key: listed, budgetKey: `share:${shareId}` },
      { key: listedWork, budgetKey: `share:${shareId}` },
    ]);

    const owned = buildBookCoverKey({ isbn: "9782070360024" }, "s") as BookCoverKey;
    const withOlcover = buildBookCoverKey(
      { isbn: "9782070612758", olcover: 12345 },
      "s",
    ) as BookCoverKey;
    const otherIsbn = buildBookCoverKey({ isbn: "9780000000002" }, "s") as BookCoverKey;
    for (const key of [owned, withOlcover, otherIsbn]) {
      await expect(sharing.resolvePublicCover(token, key)).resolves.toBeNull();
    }
    await expect(sharing.resolvePublicCover("C".repeat(43), listed)).resolves.toBeNull();
    expect(covers.calls).toHaveLength(2);
  });
});
