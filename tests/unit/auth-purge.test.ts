import { beforeEach, describe, expect, it } from "vitest";
import {
  AUTH_PURGE_GRACE_MS,
  AUTH_PURGE_INTERVAL_MS,
  createAuthPurge,
} from "../../src/application/auth/purge-expired";
import { createInMemoryAuth, type InMemoryAuth } from "../helpers/in-memory-auth";

const START = new Date("2026-01-10T10:00:00Z");
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

describe("auth purge", () => {
  let auth: InMemoryAuth;
  let clock: Date;

  beforeEach(() => {
    auth = createInMemoryAuth();
    clock = new Date(START);
  });

  const at = (offsetMs: number) => new Date(START.getTime() + offsetMs);

  async function seedToken(id: string, expiresAt: Date) {
    await auth.magicLinkTokens.create({
      id,
      email: `${id}@example.test`,
      tokenHash: `hash-${id}`,
      codeHash: null,
      codeAttempts: 0,
      expiresAt,
      consumedAt: null,
    });
  }

  async function seedSession(id: string, expiresAt: Date) {
    await auth.sessions.create({
      id,
      userId: "u1",
      tokenHash: `hash-${id}`,
      createdAt: at(-40 * DAY),
      expiresAt,
      lastSeenAt: at(-40 * DAY),
    });
  }

  it("keeps rows for a day after they expire", () => {
    expect(AUTH_PURGE_GRACE_MS).toBe(DAY);
  });

  it("deletes magic-link tokens and sessions that expired more than a day ago", async () => {
    await seedToken("old", at(-DAY - 1));
    await seedToken("recent", at(-DAY + 1));
    await seedToken("live", at(10 * 60 * 1000));
    await seedSession("old", at(-2 * DAY));
    await seedSession("live", at(DAY));
    const purge = createAuthPurge({ ...auth, now: () => clock });

    await purge.purgeIfDue();

    expect(
      auth.magicLinkTokens
        .all()
        .map((token) => token.id)
        .sort(),
    ).toEqual(["live", "recent"]);
    expect(await auth.sessions.findByTokenHash("hash-old")).toBeNull();
    expect(await auth.sessions.findByTokenHash("hash-live")).not.toBeNull();
  });

  it("purges at most once per interval", async () => {
    const purge = createAuthPurge({ ...auth, now: () => clock });
    await purge.purgeIfDue();
    await seedToken("old", at(-2 * DAY));

    clock = at(AUTH_PURGE_INTERVAL_MS - 1);
    await purge.purgeIfDue();
    expect(auth.magicLinkTokens.all()).toHaveLength(1);

    clock = at(AUTH_PURGE_INTERVAL_MS);
    await purge.purgeIfDue();
    expect(auth.magicLinkTokens.all()).toHaveLength(0);
  });

  it("never fails the caller when the database refuses (best effort)", async () => {
    auth.sessions.deleteExpiredBefore = async () => {
      throw new Error("db down");
    };
    const purge = createAuthPurge({ ...auth, now: () => clock });

    await expect(purge.purgeIfDue()).resolves.toBeUndefined();
  });
});
