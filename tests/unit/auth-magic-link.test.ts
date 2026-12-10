import { beforeEach, describe, expect, it } from "vitest";
import {
  createMagicLinkUseCases,
  MAGIC_LINK_TTL_MS,
  type MagicLinkUseCases,
} from "../../src/application/auth/magic-link";
import { createEmailAllowlist } from "../../src/application/auth/email-allowlist";
import { createInMemoryAuth, type InMemoryAuth } from "../helpers/in-memory-auth";

const APP_URL = "http://localhost:3000";
const START = new Date("2026-01-01T10:00:00Z");

describe("magic link use cases", () => {
  let auth: InMemoryAuth;
  let clock: Date;
  let useCases: MagicLinkUseCases;
  let idCounter: number;

  beforeEach(() => {
    auth = createInMemoryAuth();
    clock = new Date(START);
    idCounter = 0;
    useCases = createMagicLinkUseCases({
      magicLinkTokens: auth.magicLinkTokens,
      mailer: auth.mailer,
      tokens: auth.tokens,
      ids: { newId: () => `id-${++idCounter}` },
      now: () => clock,
      appUrl: APP_URL,
    });
  });

  const advance = (ms: number) => {
    clock = new Date(clock.getTime() + ms);
  };

  describe("requestMagicLink", () => {
    it("stores only the hash of the token, never the raw token", async () => {
      await useCases.requestMagicLink("user@example.test");

      const [stored] = auth.magicLinkTokens.all();
      expect(stored.tokenHash).toBe(auth.tokens.hash("token-1"));
      expect(Object.values(stored)).not.toContain("token-1");
      expect(stored.email).toBe("user@example.test");
      expect(stored.consumedAt).toBeNull();
    });

    it("sets an expiry of about 15 minutes", async () => {
      await useCases.requestMagicLink("user@example.test");

      expect(MAGIC_LINK_TTL_MS).toBe(15 * 60 * 1000);
      expect(auth.magicLinkTokens.all()[0].expiresAt).toEqual(
        new Date(START.getTime() + MAGIC_LINK_TTL_MS),
      );
    });

    it("sends exactly one email with a /auth/verify link carrying the token", async () => {
      await useCases.requestMagicLink("user@example.test");

      expect(auth.mailer.sent).toEqual([
        { email: "user@example.test", link: `${APP_URL}/auth/verify?token=token-1` },
      ]);
    });

    it("normalizes the email (trim, lowercase)", async () => {
      await useCases.requestMagicLink("  User@Example.TEST ");

      expect(auth.mailer.sent[0].email).toBe("user@example.test");
      expect(auth.magicLinkTokens.all()[0].email).toBe("user@example.test");
    });

    it("answers the same way for a known and an unknown email", async () => {
      await auth.users.create({
        id: "u1",
        email: "known@example.test",
        googleSub: null,
        createdAt: START,
      });

      const known = await useCases.requestMagicLink("known@example.test");
      const unknown = await useCases.requestMagicLink("stranger@example.test");

      expect(known).toEqual(unknown);
      expect(auth.mailer.sent).toHaveLength(2);
      expect(auth.magicLinkTokens.all()).toHaveLength(2);
    });

    it("propagates a delivery failure", async () => {
      auth.mailer.failWith = new Error("smtp down");

      await expect(useCases.requestMagicLink("user@example.test")).rejects.toThrow("smtp down");
    });
  });

  describe("requestMagicLink with an allowlist, a throttle and a purge", () => {
    let throttleCalls: { email: string; clientIp: string | null }[];
    let throttleAnswer: boolean;
    let purges: number;

    const build = (allowedEmails?: string[]) =>
      createMagicLinkUseCases({
        magicLinkTokens: auth.magicLinkTokens,
        mailer: auth.mailer,
        tokens: auth.tokens,
        ids: { newId: () => `id-${++idCounter}` },
        now: () => clock,
        appUrl: APP_URL,
        allowlist: createEmailAllowlist(allowedEmails),
        throttle: {
          tryAcquire(request) {
            throttleCalls.push(request);
            return throttleAnswer;
          },
        },
        purge: {
          async purgeIfDue() {
            purges += 1;
          },
        },
      });

    beforeEach(() => {
      throttleCalls = [];
      throttleAnswer = true;
      purges = 0;
    });

    it("sends to an allowed email", async () => {
      await build(["ada@example.test"]).requestMagicLink(" Ada@Example.test ");

      expect(auth.mailer.sent.map((mail) => mail.email)).toEqual(["ada@example.test"]);
      expect(auth.magicLinkTokens.all()).toHaveLength(1);
    });

    it("silently skips the token and the email for an address not on the list", async () => {
      const allowed = await build(["ada@example.test"]).requestMagicLink("ada@example.test");
      const refused = await build(["ada@example.test"]).requestMagicLink("mallory@example.test");

      expect(refused).toEqual(allowed);
      expect(auth.mailer.sent.map((mail) => mail.email)).toEqual(["ada@example.test"]);
      expect(auth.magicLinkTokens.all().map((token) => token.email)).toEqual(["ada@example.test"]);
    });

    it("sends to anyone when the list is empty", async () => {
      await build([]).requestMagicLink("anyone@example.test");

      expect(auth.mailer.sent).toHaveLength(1);
    });

    it("asks the throttle with the normalized email and the client IP", async () => {
      await build().requestMagicLink(" Ada@Example.test ", { clientIp: "203.0.113.7" });
      await build().requestMagicLink("grace@example.test");

      expect(throttleCalls).toEqual([
        { email: "ada@example.test", clientIp: "203.0.113.7" },
        { email: "grace@example.test", clientIp: null },
      ]);
    });

    it("answers the same way but sends nothing when the throttle refuses", async () => {
      const allowed = await build().requestMagicLink("ada@example.test");
      throttleAnswer = false;

      const refused = await build().requestMagicLink("ada@example.test");

      expect(refused).toEqual(allowed);
      expect(auth.mailer.sent).toHaveLength(1);
      expect(auth.magicLinkTokens.all()).toHaveLength(1);
    });

    it("counts requests for addresses not on the list against the throttle too", async () => {
      await build(["ada@example.test"]).requestMagicLink("mallory@example.test", {
        clientIp: "203.0.113.7",
      });

      expect(throttleCalls).toHaveLength(1);
    });

    it("runs the opportunistic purge on every request, even refused ones", async () => {
      await build(["ada@example.test"]).requestMagicLink("ada@example.test");
      await build(["ada@example.test"]).requestMagicLink("mallory@example.test");
      throttleAnswer = false;
      await build(["ada@example.test"]).requestMagicLink("ada@example.test");

      expect(purges).toBe(3);
    });
  });

  describe("peekMagicLink", () => {
    const tokenFromLink = (link: string) => new URL(link).searchParams.get("token") as string;

    it("returns the email of a valid token without consuming it", async () => {
      await useCases.requestMagicLink("user@example.test");
      const token = tokenFromLink(auth.mailer.sent[0].link);

      await expect(useCases.peekMagicLink(token)).resolves.toEqual({ email: "user@example.test" });
      await expect(useCases.peekMagicLink(token)).resolves.toEqual({ email: "user@example.test" });
      expect(auth.magicLinkTokens.all()[0].consumedAt).toBeNull();
      await expect(useCases.verifyMagicLink(token)).resolves.toEqual({
        email: "user@example.test",
      });
    });

    it("returns null for a used token", async () => {
      await useCases.requestMagicLink("user@example.test");
      const token = tokenFromLink(auth.mailer.sent[0].link);
      await useCases.verifyMagicLink(token);

      await expect(useCases.peekMagicLink(token)).resolves.toBeNull();
    });

    it("returns null for an expired token", async () => {
      await useCases.requestMagicLink("user@example.test");
      const token = tokenFromLink(auth.mailer.sent[0].link);
      advance(MAGIC_LINK_TTL_MS);

      await expect(useCases.peekMagicLink(token)).resolves.toBeNull();
    });

    it.each(["", "unknown"])("returns null for the token %j", async (token) => {
      await expect(useCases.peekMagicLink(token)).resolves.toBeNull();
    });
  });

  describe("verifyMagicLink", () => {
    const tokenFromLink = (link: string) => new URL(link).searchParams.get("token") as string;

    it("returns the identity for a valid token", async () => {
      await useCases.requestMagicLink("user@example.test");
      const token = tokenFromLink(auth.mailer.sent[0].link);

      await expect(useCases.verifyMagicLink(token)).resolves.toEqual({
        email: "user@example.test",
      });
    });

    it("accepts a token only once", async () => {
      await useCases.requestMagicLink("user@example.test");
      const token = tokenFromLink(auth.mailer.sent[0].link);

      await useCases.verifyMagicLink(token);

      await expect(useCases.verifyMagicLink(token)).resolves.toBeNull();
    });

    it("rejects an expired token", async () => {
      await useCases.requestMagicLink("user@example.test");
      const token = tokenFromLink(auth.mailer.sent[0].link);
      advance(MAGIC_LINK_TTL_MS + 1);

      await expect(useCases.verifyMagicLink(token)).resolves.toBeNull();
    });

    it("accepts a token just before it expires", async () => {
      await useCases.requestMagicLink("user@example.test");
      const token = tokenFromLink(auth.mailer.sent[0].link);
      advance(MAGIC_LINK_TTL_MS - 1);

      await expect(useCases.verifyMagicLink(token)).resolves.toEqual({
        email: "user@example.test",
      });
    });

    it("rejects an unknown token", async () => {
      await expect(useCases.verifyMagicLink("nope")).resolves.toBeNull();
    });

    it("rejects an empty token", async () => {
      await expect(useCases.verifyMagicLink("")).resolves.toBeNull();
    });
  });
});
