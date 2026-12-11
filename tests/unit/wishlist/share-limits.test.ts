import { describe, expect, it } from "vitest";

import {
  createWishlistShareLimits,
  SHARE_COVER_LIMIT,
  SHARE_CREATE_LIMIT,
  SHARE_PAGE_LIMIT,
  shareClientBucket,
  UNKNOWN_CLIENT_BUCKET,
} from "@/application/server/wishlist-share-limits";

describe("share route limits", () => {
  it("allows 60 pages and 600 covers per 15 minutes, and 10 creations per hour", () => {
    let now = 0;
    const limits = createWishlistShareLimits(() => now);
    const fill = (limit: number, consume: () => boolean) => {
      for (let i = 0; i < limit; i += 1) expect(consume()).toBe(true);
      expect(consume()).toBe(false);
    };
    fill(SHARE_PAGE_LIMIT, () => limits.page.tryConsume("a"));
    fill(SHARE_COVER_LIMIT, () => limits.cover.tryConsume("a"));
    fill(SHARE_CREATE_LIMIT, () => limits.create.tryConsume("user"));
    expect([SHARE_PAGE_LIMIT, SHARE_COVER_LIMIT, SHARE_CREATE_LIMIT]).toEqual([60, 600, 10]);

    now += 15 * 60 * 1000;
    expect(limits.page.tryConsume("a")).toBe(true);
    expect(limits.cover.tryConsume("a")).toBe(true);
    expect(limits.create.tryConsume("user")).toBe(false);
    now += 45 * 60 * 1000;
    expect(limits.create.tryConsume("user")).toBe(true);
  });

  it("buckets visitors by the trusted proxy's address, else all together", () => {
    expect(shareClientBucket(true, "198.51.100.1, 203.0.113.7")).toBe("203.0.113.7");
    expect(shareClientBucket(true, "2001:db8:1:2:3:4:5:6")).toBe("2001:db8:1:2::/64");
    expect(shareClientBucket(true, "not an ip")).toBe(UNKNOWN_CLIENT_BUCKET);
    expect(shareClientBucket(true, null)).toBe(UNKNOWN_CLIENT_BUCKET);
    // Without a trusted proxy the header is whatever the client sent.
    expect(shareClientBucket(false, "203.0.113.7")).toBe(UNKNOWN_CLIENT_BUCKET);
  });
});
