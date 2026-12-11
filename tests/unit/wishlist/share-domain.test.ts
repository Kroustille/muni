import { describe, expect, it } from "vitest";

import {
  SHARE_DISPLAY_NAME_MAX,
  SHARE_LINK_LIFETIME_MONTHS,
  SHARE_PAGE_MAX_ENTRIES,
  SHARE_TOKEN_CONTEXT,
  addCalendarMonthsUtc,
  isOnWishlist,
  isShareActive,
  isShareTokenFormat,
  normalizeDisplayName,
  shareExpiresAt,
  shareTokenMessage,
  sortWishlistEntries,
  toWishlistEntry,
  wishlistCoverKey,
  type WishlistEntry,
} from "@/domain/wishlist";

import { book, movie, wishlisted, wishlistedWithPrivateMarkers } from "./fixtures";

const utc = (iso: string) => new Date(iso);
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe("constants", () => {
  it("pins the v1 limits", () => {
    expect(SHARE_LINK_LIFETIME_MONTHS).toBe(3);
    expect(SHARE_DISPLAY_NAME_MAX).toBe(60);
    expect(SHARE_PAGE_MAX_ENTRIES).toBe(500);
    expect(SHARE_TOKEN_CONTEXT).toBe("muni/wishlist-share/v1");
  });
});

describe("isShareTokenFormat", () => {
  const valid = "A".repeat(21) + "-_" + "z9".repeat(10);

  it("accepts 43 base64url characters", () => {
    expect(valid).toHaveLength(43);
    expect(isShareTokenFormat(valid)).toBe(true);
  });

  it.each([
    ["42 characters", "a".repeat(42)],
    ["44 characters", "a".repeat(44)],
    ["a plus sign", "a".repeat(42) + "+"],
    ["a slash", "a".repeat(42) + "/"],
    ["padding", "a".repeat(42) + "="],
    ["a space", "a".repeat(21) + " " + "a".repeat(21)],
    ["a dot", "a".repeat(42) + "."],
    ["an accent", "a".repeat(42) + "é"],
    ["empty", ""],
  ])("rejects %s", (_, raw) => {
    expect(isShareTokenFormat(raw)).toBe(false);
  });
});

describe("shareTokenMessage", () => {
  const user = "10000000-0000-4000-8000-000000000018";
  const share = "20000000-0000-4000-8000-000000000001";

  it("is the context, a NUL, the user id, a NUL and the share id, in UTF-8", () => {
    const message = shareTokenMessage(user, share);
    expect(decode(message)).toBe(`${SHARE_TOKEN_CONTEXT}\u0000${user}\u0000${share}`);
    expect(message[SHARE_TOKEN_CONTEXT.length]).toBe(0);
  });

  it("encodes non-ASCII input as UTF-8", () => {
    expect([...shareTokenMessage("é", "x").slice(-4)]).toEqual([0xc3, 0xa9, 0, 0x78]);
  });

  it("differs when the inputs are swapped or split differently", () => {
    const key = (a: string, b: string) => decode(shareTokenMessage(a, b));
    expect(key(user, share)).not.toBe(key(share, user));
    expect(key("ab", "c")).not.toBe(key("a", "bc"));
  });

  it("refuses inputs carrying the separator", () => {
    expect(() => shareTokenMessage("a\u0000b", "c")).toThrow();
    expect(() => shareTokenMessage("a", "b\u0000c")).toThrow();
  });
});

describe("addCalendarMonthsUtc", () => {
  it.each([
    ["2026-11-30T10:00:00.000Z", 3, "2027-02-28T10:00:00.000Z"],
    ["2027-11-30T10:00:00.000Z", 3, "2028-02-29T10:00:00.000Z"],
    ["2026-08-31T08:15:00.000Z", 3, "2026-11-30T08:15:00.000Z"],
    ["2026-10-15T23:30:00.000Z", 3, "2027-01-15T23:30:00.000Z"],
    ["2026-12-10T10:00:00.123Z", 3, "2027-03-10T10:00:00.123Z"],
    ["2026-01-31T00:00:00.000Z", 1, "2026-02-28T00:00:00.000Z"],
    ["2026-05-31T12:00:00.000Z", 12, "2027-05-31T12:00:00.000Z"],
  ])("%s + %i months = %s", (from, months, expected) => {
    expect(addCalendarMonthsUtc(utc(from), months).toISOString()).toBe(expected);
  });

  it("gives a share 3 months", () => {
    expect(shareExpiresAt(utc("2026-11-30T10:00:00.000Z")).toISOString()).toBe(
      "2027-02-28T10:00:00.000Z",
    );
  });
});

describe("isShareActive", () => {
  const expiresAt = utc("2027-03-10T10:00:00.000Z");

  it("is active until the very instant of expiry (SC-006)", () => {
    expect(isShareActive(expiresAt, new Date(expiresAt.getTime() - 1))).toBe(true);
    expect(isShareActive(expiresAt, expiresAt)).toBe(false);
    expect(isShareActive(expiresAt, new Date(expiresAt.getTime() + 1))).toBe(false);
  });
});

describe("normalizeDisplayName", () => {
  it("trims and keeps 1 to 60 characters", () => {
    expect(normalizeDisplayName("  Les envies de lecture de K.  ")).toBe(
      "Les envies de lecture de K.",
    );
    expect(normalizeDisplayName("K")).toBe("K");
    expect(normalizeDisplayName("é".repeat(60))).toBe("é".repeat(60));
    expect(normalizeDisplayName("📚".repeat(60))).toBe("📚".repeat(60));
  });

  it("collapses inner runs of spaces", () => {
    expect(normalizeDisplayName("Mes   envies\tde\nlecture")).toBe("Mes envies de lecture");
  });

  it("refuses empty, blank and too long names", () => {
    expect(normalizeDisplayName("")).toBeNull();
    expect(normalizeDisplayName("   ")).toBeNull();
    expect(normalizeDisplayName("a".repeat(61))).toBeNull();
  });

  it("refuses control characters", () => {
    expect(normalizeDisplayName("Mes\u0007envies")).toBeNull();
  });
});

describe("isOnWishlist", () => {
  it("holds non-deleted books carrying the mention", () => {
    expect(isOnWishlist(wishlisted())).toBe(true);
    expect(isOnWishlist(book())).toBe(false);
    expect(isOnWishlist({ ...wishlisted(), deletedAt: "2026-12-01T10:00:00.000Z" })).toBe(false);
    expect(isOnWishlist(movie())).toBe(false);
  });

  it("treats a stored item without the key as « chez moi »", () => {
    const stored = { ...book() } as Record<string, unknown>;
    delete stored.notOwned;
    expect(isOnWishlist(stored as never)).toBe(false);
  });
});

describe("toWishlistEntry", () => {
  it("projects only the allow-listed fields (SC-003)", () => {
    const entry = toWishlistEntry(wishlistedWithPrivateMarkers());
    expect(Object.keys(entry).sort()).toEqual(
      ["author", "cover", "edition", "isbn", "title", "type"].sort(),
    );
    expect(Object.keys(entry.edition).sort()).toEqual(["publisher", "year"]);
    expect(Object.keys(entry.cover ?? {}).sort()).toEqual(["isbn", "work"]);
    expect(entry).toEqual({
      type: "book",
      title: "Veiller sur elle",
      author: "Jean-Baptiste Andrea",
      edition: { publisher: "L'Iconoclaste", year: 2023 },
      isbn: "9782378803759",
      cover: { isbn: "9782378803759", work: "OL123W" },
    } satisfies WishlistEntry);
  });

  it("has no cover key when the book has neither ISBN nor work", () => {
    const entry = toWishlistEntry(wishlisted({ title: "Sans fiche" }));
    expect(entry.cover).toBeNull();
    expect(entry.isbn).toBeNull();
    expect(entry.author).toBeNull();
    expect(entry.edition).toEqual({ publisher: null, year: null });
  });

  it("drops a cover key part that is not a valid catalog id", () => {
    const entry = toWishlistEntry(wishlisted({ workId: "not a work" }));
    expect(entry.cover).toBeNull();
  });

  it("builds the cover key of an entry", () => {
    const entry = toWishlistEntry(wishlisted({ isbn: "978-2-07-036822-8", workId: "OL1W" }));
    expect(wishlistCoverKey(entry, "s")).toEqual({
      kind: "book",
      isbn: "9782070368228",
      work: "OL1W",
      size: "s",
    });
    expect(wishlistCoverKey(toWishlistEntry(wishlisted()), "s")).toBeNull();
  });
});

describe("sortWishlistEntries", () => {
  const entry = (title: string, author: string | null = null) =>
    toWishlistEntry(wishlisted({ title, author }));

  it("orders by title in French collation, then author", () => {
    const sorted = sortWishlistEntries([
      entry("Fable"),
      entry("éloge de l'ombre"),
      entry("Éloge", "Zola"),
      entry("Éloge", "Aragon"),
      entry("abeille"),
    ]);
    expect(sorted.map((e) => `${e.title}|${e.author ?? ""}`)).toEqual([
      "abeille|",
      "Éloge|Aragon",
      "Éloge|Zola",
      "éloge de l'ombre|",
      "Fable|",
    ]);
  });

  it("does not change its input", () => {
    const input = [entry("B"), entry("A")];
    sortWishlistEntries(input);
    expect(input.map((e) => e.title)).toEqual(["B", "A"]);
  });
});
