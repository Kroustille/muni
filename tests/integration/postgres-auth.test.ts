import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createPostgresMagicLinkTokenRepository } from "@/adapters/postgres/magic-link-token-repository";
import { createPostgresSessionRepository } from "@/adapters/postgres/session-repository";
import { createPostgresUserRepository } from "@/adapters/postgres/user-repository";
import type {
  MagicLinkToken,
  MagicLinkTokenRepository,
} from "@/application/ports/magic-link-token-repository";
import { SIGN_IN_CODE_MAX_ATTEMPTS } from "@/domain/sign-in-code";
import type { SessionRepository } from "@/application/ports/session-repository";
import type { UserRepository } from "@/application/ports/user-repository";
import { createTestDatabase, type TestDatabase } from "../helpers/postgres-test-db";

const NOW = new Date("2026-01-01T12:00:00.000Z");
const minutes = (count: number): Date => new Date(NOW.getTime() + count * 60_000);

let testDb: TestDatabase;
let users: UserRepository;
let sessions: SessionRepository;
let tokens: MagicLinkTokenRepository;
let counter = 0;
const uniqueId = (): string =>
  `00000000-0000-4000-8000-${String((counter += 1)).padStart(12, "0")}`;

beforeAll(async () => {
  testDb = await createTestDatabase();
  users = createPostgresUserRepository(testDb.db);
  sessions = createPostgresSessionRepository(testDb.db);
  tokens = createPostgresMagicLinkTokenRepository(testDb.db);
});

afterAll(async () => {
  await testDb?.destroy();
});

const newUser = (email: string, googleSub: string | null = null) => ({
  id: uniqueId(),
  email,
  googleSub,
  createdAt: NOW,
});

describe("PostgreSQL UserRepository", () => {
  it("creates a user and finds it by id, email and google sub", async () => {
    const created = await users.create(newUser("ada@example.test", "sub-ada"));
    expect(created.email).toBe("ada@example.test");
    expect(created.createdAt.getTime()).toBe(NOW.getTime());
    expect(await users.findById(created.id)).toEqual(created);
    expect(await users.findByEmail("ada@example.test")).toEqual(created);
    expect(await users.findByGoogleSub("sub-ada")).toEqual(created);
  });

  it("returns null for unknown users", async () => {
    expect(await users.findById(uniqueId())).toBeNull();
    expect(await users.findByEmail("nobody@example.test")).toBeNull();
    expect(await users.findByGoogleSub("unknown-sub")).toBeNull();
  });

  it("stores and matches emails lowercased", async () => {
    const created = await users.create(newUser("Grace@Example.TEST"));
    expect(created.email).toBe("grace@example.test");
    expect((await users.findByEmail("GRACE@example.test"))?.id).toBe(created.id);
  });

  it("rejects a second user whose email differs only by case", async () => {
    await users.create(newUser("linus@example.test"));
    await expect(users.create(newUser("LINUS@example.test"))).rejects.toThrow();
  });

  it("rejects a duplicate google sub but allows several users without one", async () => {
    await users.create(newUser("g1@example.test", "sub-shared"));
    await expect(users.create(newUser("g2@example.test", "sub-shared"))).rejects.toThrow();
    await users.create(newUser("n1@example.test"));
    await users.create(newUser("n2@example.test"));
  });

  it("links a google sub to an existing user", async () => {
    const created = await users.create(newUser("link@example.test"));
    const linked = await users.linkGoogleSub(created.id, "sub-link");
    expect(linked.googleSub).toBe("sub-link");
    expect((await users.findByGoogleSub("sub-link"))?.id).toBe(created.id);
  });

  it("refuses to link a google sub already owned by another user", async () => {
    await users.create(newUser("owner@example.test", "sub-owned"));
    const other = await users.create(newUser("other@example.test"));
    await expect(users.linkGoogleSub(other.id, "sub-owned")).rejects.toThrow();
  });
});

describe("PostgreSQL SessionRepository", () => {
  const newSession = async (tokenHash: string) => {
    const user = await users.create(newUser(`${tokenHash}@example.test`));
    return {
      id: uniqueId(),
      userId: user.id,
      tokenHash,
      createdAt: NOW,
      expiresAt: minutes(60),
      lastSeenAt: NOW,
    };
  };

  it("finds a session by token hash with its expiry", async () => {
    const session = await newSession("hash-find");
    await sessions.create(session);
    expect(await sessions.findByTokenHash("hash-find")).toEqual(session);
  });

  it("returns null for an unknown token hash", async () => {
    expect(await sessions.findByTokenHash("hash-unknown")).toBeNull();
  });

  it("rejects two sessions with the same token hash", async () => {
    const first = await newSession("hash-dup");
    await sessions.create(first);
    await expect(sessions.create({ ...first, id: uniqueId() })).rejects.toThrow();
  });

  it("rejects a session for an unknown user", async () => {
    const session = await newSession("hash-orphan");
    await expect(sessions.create({ ...session, userId: uniqueId() })).rejects.toThrow();
  });

  it("touch moves last seen and expiry (sliding expiry)", async () => {
    const session = await newSession("hash-touch");
    await sessions.create(session);
    await sessions.touch("hash-touch", minutes(30), minutes(90));
    const found = await sessions.findByTokenHash("hash-touch");
    expect(found?.lastSeenAt.getTime()).toBe(minutes(30).getTime());
    expect(found?.expiresAt.getTime()).toBe(minutes(90).getTime());
    expect(found?.createdAt.getTime()).toBe(NOW.getTime());
  });

  it("touch on an unknown token hash does nothing", async () => {
    await expect(sessions.touch("hash-missing", NOW, minutes(10))).resolves.toBeUndefined();
  });

  it("deletes a session by token hash and ignores unknown ones", async () => {
    const session = await newSession("hash-delete");
    await sessions.create(session);
    await sessions.deleteByTokenHash("hash-delete");
    expect(await sessions.findByTokenHash("hash-delete")).toBeNull();
    await expect(sessions.deleteByTokenHash("hash-delete")).resolves.toBeUndefined();
  });

  it("deletes only the sessions that expired before the cutoff", async () => {
    const expired = await newSession("hash-purge-old");
    const atCutoff = await newSession("hash-purge-edge");
    const live = await newSession("hash-purge-live");
    await sessions.create({ ...expired, expiresAt: minutes(-2) });
    await sessions.create({ ...atCutoff, expiresAt: minutes(-1) });
    await sessions.create(live);

    await sessions.deleteExpiredBefore(minutes(-1));

    expect(await sessions.findByTokenHash("hash-purge-old")).toBeNull();
    expect(await sessions.findByTokenHash("hash-purge-edge")).not.toBeNull();
    expect(await sessions.findByTokenHash("hash-purge-live")).not.toBeNull();
  });
});

describe("PostgreSQL MagicLinkTokenRepository", () => {
  const newToken = (
    tokenHash: string,
    expiresAt: Date = minutes(15),
    email = "magic@example.test",
  ): MagicLinkToken => ({
    id: uniqueId(),
    email,
    tokenHash,
    codeHash: `code-of-${tokenHash}`,
    codeAttempts: 0,
    expiresAt,
    consumedAt: null,
  });

  it("consumes a valid token and returns its email", async () => {
    await tokens.create(newToken("tok-valid"));
    expect(await tokens.consume("tok-valid", NOW)).toEqual({ email: "magic@example.test" });
  });

  it("consumes a token only once", async () => {
    await tokens.create(newToken("tok-once"));
    expect(await tokens.consume("tok-once", NOW)).not.toBeNull();
    expect(await tokens.consume("tok-once", NOW)).toBeNull();
  });

  it("refuses an expired token, including at the exact expiry instant", async () => {
    await tokens.create(newToken("tok-expired", minutes(15)));
    expect(await tokens.consume("tok-expired", minutes(15))).toBeNull();
    expect(await tokens.consume("tok-expired", minutes(16))).toBeNull();
  });

  it("does not burn a token on a failed (expired) attempt", async () => {
    await tokens.create(newToken("tok-retry", minutes(15)));
    expect(await tokens.consume("tok-retry", minutes(20))).toBeNull();
    expect(await tokens.consume("tok-retry", minutes(10))).not.toBeNull();
  });

  it("returns null for an unknown token hash", async () => {
    expect(await tokens.consume("tok-unknown", NOW)).toBeNull();
  });

  it("rejects two tokens with the same hash", async () => {
    await tokens.create(newToken("tok-dup"));
    await expect(tokens.create(newToken("tok-dup"))).rejects.toThrow();
  });

  it("lets exactly one of many concurrent attempts consume the token", async () => {
    await tokens.create(newToken("tok-race"));
    const results = await Promise.all(
      Array.from({ length: 20 }, () => tokens.consume("tok-race", NOW)),
    );
    expect(results.filter((result) => result !== null)).toHaveLength(1);
  });

  it("finds a token by hash without consuming it", async () => {
    const token = newToken("tok-peek");
    await tokens.create(token);

    expect(await tokens.findByTokenHash("tok-peek")).toEqual(token);
    expect(await tokens.findByTokenHash("tok-peek")).toEqual(token);
    expect(await tokens.consume("tok-peek", NOW)).not.toBeNull();
    expect((await tokens.findByTokenHash("tok-peek"))?.consumedAt?.getTime()).toBe(NOW.getTime());
    expect(await tokens.findByTokenHash("tok-peek-unknown")).toBeNull();
  });

  it("deletes only the tokens, used or not, that expired before the cutoff", async () => {
    await tokens.create(newToken("tok-purge-old", minutes(-2)));
    await tokens.create(newToken("tok-purge-used", minutes(-3)));
    await tokens.consume("tok-purge-used", minutes(-4));
    await tokens.create(newToken("tok-purge-edge", minutes(-1)));
    await tokens.create(newToken("tok-purge-live", minutes(15)));

    await tokens.deleteExpiredBefore(minutes(-1));

    expect(await tokens.findByTokenHash("tok-purge-old")).toBeNull();
    expect(await tokens.findByTokenHash("tok-purge-used")).toBeNull();
    expect(await tokens.findByTokenHash("tok-purge-edge")).not.toBeNull();
    expect(await tokens.findByTokenHash("tok-purge-live")).not.toBeNull();
  });

  it("keeps a token without a code (sent before codes) usable by its link", async () => {
    await tokens.create({ ...newToken("tok-legacy"), codeHash: null });

    expect(await tokens.findByTokenHash("tok-legacy")).toMatchObject({
      codeHash: null,
      codeAttempts: 0,
    });
    expect(await tokens.consume("tok-legacy", NOW)).toEqual({ email: "magic@example.test" });
  });

  it(`refuses the link once ${SIGN_IN_CODE_MAX_ATTEMPTS} codes were tried`, async () => {
    await tokens.create(newToken("tok-locked", minutes(15), "locked@example.test"));
    await tokens.create(newToken("tok-almost", minutes(14), "almost@example.test"));
    for (let i = 0; i < SIGN_IN_CODE_MAX_ATTEMPTS; i++) {
      await tokens.countCodeAttempt("locked@example.test", NOW);
    }
    for (let i = 0; i < SIGN_IN_CODE_MAX_ATTEMPTS - 1; i++) {
      await tokens.countCodeAttempt("almost@example.test", NOW);
    }

    expect(await tokens.consume("tok-locked", NOW)).toBeNull();
    expect(await tokens.consume("tok-almost", NOW)).toEqual({ email: "almost@example.test" });
  });

  describe("code attempts", () => {
    it("counts an attempt on the newest unexpired token of the email and returns it", async () => {
      const email = "count@example.test";
      await tokens.create(newToken("tok-count-old", minutes(5), email));
      const newest = newToken("tok-count-new", minutes(10), email);
      await tokens.create(newest);
      await tokens.create(newToken("tok-count-other", minutes(12), "someone@example.test"));

      expect(await tokens.countCodeAttempt(email, NOW)).toEqual({ ...newest, codeAttempts: 1 });
      expect(await tokens.countCodeAttempt(email, NOW)).toMatchObject({ codeAttempts: 2 });
      expect((await tokens.findByTokenHash("tok-count-old"))?.codeAttempts).toBe(0);
      expect((await tokens.findByTokenHash("tok-count-other"))?.codeAttempts).toBe(0);
    });

    it("counts on the newest token even when it is used, never falling back to an older one", async () => {
      const email = "used-newest@example.test";
      await tokens.create(newToken("tok-fallback-old", minutes(5), email));
      await tokens.create(newToken("tok-fallback-new", minutes(10), email));
      await tokens.consume("tok-fallback-new", NOW);

      expect(await tokens.countCodeAttempt(email, NOW)).toMatchObject({
        tokenHash: "tok-fallback-new",
        consumedAt: NOW,
      });
    });

    it("ignores expired tokens, and returns null for an email without a live token", async () => {
      const email = "expired-code@example.test";
      await tokens.create(newToken("tok-code-expired", minutes(15), email));

      expect(await tokens.countCodeAttempt(email, minutes(15))).toBeNull();
      expect(await tokens.countCodeAttempt("nobody@example.test", NOW)).toBeNull();
      expect((await tokens.findByTokenHash("tok-code-expired"))?.codeAttempts).toBe(0);
    });

    it("gives each of many concurrent attempts its own count", async () => {
      const email = "race-count@example.test";
      await tokens.create(newToken("tok-race-count", minutes(15), email));

      const counted = await Promise.all(
        Array.from({ length: 12 }, () => tokens.countCodeAttempt(email, NOW)),
      );

      expect(counted.map((token) => token?.codeAttempts).sort((a, b) => a! - b!)).toEqual(
        Array.from({ length: 12 }, (_, i) => i + 1),
      );
    });

    it("consumes with the code once, even past the attempt budget, never when expired", async () => {
      await tokens.create(newToken("tok-code-once", minutes(15), "code-once@example.test"));
      await tokens.create(newToken("tok-code-late", minutes(15), "code-late@example.test"));
      for (let i = 0; i < SIGN_IN_CODE_MAX_ATTEMPTS; i++) {
        await tokens.countCodeAttempt("code-once@example.test", NOW);
      }

      expect(await tokens.consumeWithCode("tok-code-once", NOW)).toEqual({
        email: "code-once@example.test",
      });
      expect(await tokens.consumeWithCode("tok-code-once", NOW)).toBeNull();
      expect(await tokens.consume("tok-code-once", NOW)).toBeNull();
      expect(await tokens.consumeWithCode("tok-code-late", minutes(15))).toBeNull();
      expect(await tokens.consumeWithCode("tok-code-unknown", NOW)).toBeNull();
    });
  });
});
