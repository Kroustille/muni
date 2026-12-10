import { beforeEach, describe, expect, it } from "vitest";
import {
  createMagicLinkThrottle,
  createRateLimiter,
  MAGIC_LINK_EMAIL_LIMIT,
  MAGIC_LINK_EMAIL_WINDOW_MS,
  MAGIC_LINK_IP_LIMIT,
  MAGIC_LINK_IP_WINDOW_MS,
  type MagicLinkThrottle,
} from "../../src/application/auth/rate-limit";

const MINUTE = 60 * 1000;

describe("sliding-window rate limiter", () => {
  let clock: number;
  const now = () => clock;

  beforeEach(() => {
    clock = 1_000_000;
  });

  it("allows up to the limit within the window, then refuses", () => {
    const limiter = createRateLimiter({ limit: 3, windowMs: 10 * MINUTE, now });

    expect([1, 2, 3, 4].map(() => limiter.tryConsume("k"))).toEqual([true, true, true, false]);
  });

  it("keeps keys independent", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 10 * MINUTE, now });

    expect(limiter.tryConsume("a")).toBe(true);
    expect(limiter.tryConsume("b")).toBe(true);
    expect(limiter.tryConsume("a")).toBe(false);
  });

  it("frees a slot once the oldest hit leaves the window (sliding, not fixed)", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 10 * MINUTE, now });
    limiter.tryConsume("k");
    clock += 4 * MINUTE;
    limiter.tryConsume("k");

    clock += 6 * MINUTE - 1;
    expect(limiter.tryConsume("k")).toBe(false);
    clock += 1;
    expect(limiter.tryConsume("k")).toBe(true);
    expect(limiter.tryConsume("k")).toBe(false);
  });

  it("does not count refused attempts against the key", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 10 * MINUTE, now });
    limiter.tryConsume("k");
    clock += 5 * MINUTE;
    limiter.tryConsume("k");

    clock += 5 * MINUTE;
    expect(limiter.tryConsume("k")).toBe(true);
  });

  it("peeks with allows() without recording, and record() takes a slot", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 10 * MINUTE, now });

    expect(limiter.allows("k")).toBe(true);
    expect(limiter.allows("k")).toBe(true);
    limiter.record("k");
    expect(limiter.allows("k")).toBe(false);
  });

  it("forgets idle keys when it grows, so memory stays bounded", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: MINUTE, now, pruneAbove: 10 });
    for (let i = 0; i < 10; i++) limiter.tryConsume(`old-${i}`);
    clock += MINUTE;

    limiter.tryConsume("fresh");

    expect(limiter.size()).toBe(1);
  });
});

describe("magic link throttle", () => {
  let clock: number;
  let throttle: MagicLinkThrottle;

  beforeEach(() => {
    clock = 1_000_000;
    throttle = createMagicLinkThrottle({ now: () => clock });
  });

  const ask = (email: string, clientIp: string | null = null) =>
    throttle.tryAcquire({ email, clientIp });

  it("uses the agreed production limits", () => {
    expect(MAGIC_LINK_EMAIL_LIMIT).toBe(3);
    expect(MAGIC_LINK_EMAIL_WINDOW_MS).toBe(15 * MINUTE);
    expect(MAGIC_LINK_IP_LIMIT).toBe(10);
    expect(MAGIC_LINK_IP_WINDOW_MS).toBe(60 * MINUTE);
  });

  it("allows 3 links per email per 15 minutes", () => {
    expect([1, 2, 3, 4].map(() => ask("ada@example.test"))).toEqual([true, true, true, false]);

    clock += 15 * MINUTE;
    expect(ask("ada@example.test")).toBe(true);
  });

  it("counts an email the same whatever its case, spaces or plus tag", () => {
    ask("ada@example.test");
    ask(" ADA@example.test ");
    ask("ada+inbox@example.test");

    expect(ask("Ada+other@Example.test")).toBe(false);
    expect(ask("grace@example.test")).toBe(true);
  });

  it("allows 10 requests per client IP per hour, whatever the emails", () => {
    const results = Array.from({ length: 11 }, (_, i) => ask(`u${i}@example.test`, "203.0.113.7"));

    expect(results.filter(Boolean)).toHaveLength(10);
    expect(results[10]).toBe(false);
    expect(ask("other@example.test", "203.0.113.8")).toBe(true);

    clock += 60 * MINUTE;
    expect(ask("late@example.test", "203.0.113.7")).toBe(true);
  });

  it("applies no IP limit when the client IP is unknown (no trusted proxy)", () => {
    const results = Array.from({ length: 20 }, (_, i) => ask(`u${i}@example.test`, null));

    expect(results.every(Boolean)).toBe(true);
  });

  it("groups IPv6 clients by their /64 network", () => {
    for (let i = 0; i < 10; i++) ask(`u${i}@example.test`, `2001:db8:1:2::${i + 1}`);

    expect(ask("next@example.test", "2001:db8:1:2:ffff::1")).toBe(false);
    expect(ask("next@example.test", "2001:db8:1:3::1")).toBe(true);
  });

  it("does not spend the email budget when the IP limit refuses", () => {
    for (let i = 0; i < 10; i++) ask(`u${i}@example.test`, "203.0.113.7");

    expect(ask("ada@example.test", "203.0.113.7")).toBe(false);
    expect([1, 2, 3].map(() => ask("ada@example.test", "198.51.100.1"))).toEqual([
      true,
      true,
      true,
    ]);
  });

  it("does not spend the IP budget when the email limit refuses", () => {
    for (let i = 0; i < 3; i++) ask("ada@example.test", "198.51.100.1");
    for (let i = 0; i < 5; i++) ask("ada@example.test", "203.0.113.7");

    const results = Array.from({ length: 10 }, (_, i) => ask(`u${i}@example.test`, "203.0.113.7"));
    expect(results.every(Boolean)).toBe(true);
  });
});
