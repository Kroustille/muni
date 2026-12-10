import { beforeEach, describe, expect, it } from "vitest";
import {
  createMagicLinkUseCases,
  MAGIC_LINK_TTL_MS,
  type MagicLinkUseCases,
} from "../../src/application/auth/magic-link";
import { createEmailAllowlist } from "../../src/application/auth/email-allowlist";
import { SIGN_IN_CODE_MAX_ATTEMPTS, signInCodeDigestInput } from "../../src/domain/sign-in-code";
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
      codes: auth.codes,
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

    it("stores only a hash of the code, bound to its token, with no attempt yet", async () => {
      await useCases.requestMagicLink("user@example.test");

      const [stored] = auth.magicLinkTokens.all();
      expect(stored.codeHash).toBe(
        auth.tokens.hash(signInCodeDigestInput(auth.tokens.hash("token-1"), "111111")),
      );
      expect(JSON.stringify(stored)).not.toContain("111111");
      expect(stored.codeAttempts).toBe(0);
    });

    it("sets an expiry of about 15 minutes", async () => {
      await useCases.requestMagicLink("user@example.test");

      expect(MAGIC_LINK_TTL_MS).toBe(15 * 60 * 1000);
      expect(auth.magicLinkTokens.all()[0].expiresAt).toEqual(
        new Date(START.getTime() + MAGIC_LINK_TTL_MS),
      );
    });

    it("sends exactly one email with the code and a /auth/verify link carrying the token", async () => {
      await useCases.requestMagicLink("user@example.test");

      expect(auth.mailer.sent).toEqual([
        {
          email: "user@example.test",
          link: `${APP_URL}/auth/verify?token=token-1`,
          code: "111111",
        },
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
        codes: auth.codes,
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

  describe("verifyMagicLinkCode", () => {
    const EMAIL = "user@example.test";
    const VERIFIED = { status: "verified", email: EMAIL };
    const INVALID = { status: "invalid" };
    const tokenFromLink = (link: string) => new URL(link).searchParams.get("token") as string;
    const lastMail = () => auth.mailer.sent[auth.mailer.sent.length - 1];

    async function requestCode(email = EMAIL) {
      await useCases.requestMagicLink(email);
      return { code: lastMail().code, token: tokenFromLink(lastMail().link) };
    }

    async function failTimes(count: number, email = EMAIL) {
      for (let i = 0; i < count; i++) {
        await expect(useCases.verifyMagicLinkCode(email, "000000")).resolves.toEqual(INVALID);
      }
    }

    it("signs in with the right code and consumes the token", async () => {
      const { code } = await requestCode();

      await expect(useCases.verifyMagicLinkCode(EMAIL, code)).resolves.toEqual(VERIFIED);
      expect(auth.magicLinkTokens.all()[0].consumedAt).toEqual(START);
    });

    it("reads the email like the request does and the code as typed or pasted", async () => {
      await requestCode();

      await expect(useCases.verifyMagicLinkCode(" User@Example.TEST ", "111 111")).resolves.toEqual(
        VERIFIED,
      );
    });

    it("accepts a code only once", async () => {
      const { code } = await requestCode();
      await useCases.verifyMagicLinkCode(EMAIL, code);

      await expect(useCases.verifyMagicLinkCode(EMAIL, code)).resolves.toEqual(INVALID);
    });

    it("kills the link once the code is used", async () => {
      const { code, token } = await requestCode();
      await useCases.verifyMagicLinkCode(EMAIL, code);

      await expect(useCases.peekMagicLink(token)).resolves.toBeNull();
      await expect(useCases.verifyMagicLink(token)).resolves.toBeNull();
    });

    it("refuses the code once the link is used", async () => {
      const { code, token } = await requestCode();
      await useCases.verifyMagicLink(token);

      await expect(useCases.verifyMagicLinkCode(EMAIL, code)).resolves.toEqual(INVALID);
    });

    it("refuses a wrong code and counts the attempt", async () => {
      await requestCode();

      await expect(useCases.verifyMagicLinkCode(EMAIL, "123456")).resolves.toEqual(INVALID);
      expect(auth.magicLinkTokens.all()[0]).toMatchObject({ codeAttempts: 1, consumedAt: null });
    });

    it("still signs in after 4 wrong codes, with the link alive until then", async () => {
      const { code, token } = await requestCode();
      await failTimes(SIGN_IN_CODE_MAX_ATTEMPTS - 1);

      await expect(useCases.peekMagicLink(token)).resolves.toEqual({ email: EMAIL });
      await expect(useCases.verifyMagicLinkCode(EMAIL, code)).resolves.toEqual(VERIFIED);
    });

    it("kills the token after 5 wrong codes: the right code and the link are refused", async () => {
      const { code, token } = await requestCode();
      await failTimes(SIGN_IN_CODE_MAX_ATTEMPTS);

      await expect(useCases.verifyMagicLinkCode(EMAIL, code)).resolves.toEqual(INVALID);
      await expect(useCases.peekMagicLink(token)).resolves.toBeNull();
      await expect(useCases.verifyMagicLink(token)).resolves.toBeNull();
    });

    it("refuses an expired code, including at the exact expiry instant", async () => {
      const { code } = await requestCode();
      advance(MAGIC_LINK_TTL_MS);

      await expect(useCases.verifyMagicLinkCode(EMAIL, code)).resolves.toEqual(INVALID);
    });

    it("accepts the code just before it expires", async () => {
      const { code } = await requestCode();
      advance(MAGIC_LINK_TTL_MS - 1);

      await expect(useCases.verifyMagicLinkCode(EMAIL, code)).resolves.toEqual(VERIFIED);
    });

    it("checks the newest email's code; the older link still works", async () => {
      const first = await requestCode();
      advance(1000);
      const second = await requestCode();

      await expect(useCases.verifyMagicLinkCode(EMAIL, first.code)).resolves.toEqual(INVALID);
      await expect(useCases.verifyMagicLinkCode(EMAIL, second.code)).resolves.toEqual(VERIFIED);
      await expect(useCases.verifyMagicLink(first.token)).resolves.toEqual({ email: EMAIL });
    });

    it("refuses a code for another email, and an email without a token", async () => {
      const { code } = await requestCode();

      await expect(useCases.verifyMagicLinkCode("other@example.test", code)).resolves.toEqual(
        INVALID,
      );
      await expect(useCases.verifyMagicLinkCode("nobody@example.test", "111111")).resolves.toEqual(
        INVALID,
      );
      expect(auth.magicLinkTokens.all()[0]).toMatchObject({ codeAttempts: 0, consumedAt: null });
    });

    it.each(["", "11111", "1111111", "abcdef"])(
      "refuses the malformed code %j without counting an attempt",
      async (malformed) => {
        await requestCode();

        await expect(useCases.verifyMagicLinkCode(EMAIL, malformed)).resolves.toEqual(INVALID);
        expect(auth.magicLinkTokens.all()[0].codeAttempts).toBe(0);
      },
    );

    it("refuses any code on a token sent before codes existed", async () => {
      await auth.magicLinkTokens.create({
        id: "legacy",
        email: EMAIL,
        tokenHash: auth.tokens.hash("legacy-token"),
        codeHash: null,
        codeAttempts: 0,
        expiresAt: new Date(START.getTime() + MAGIC_LINK_TTL_MS),
        consumedAt: null,
      });

      await expect(useCases.verifyMagicLinkCode(EMAIL, "111111")).resolves.toEqual(INVALID);
      await expect(useCases.verifyMagicLink("legacy-token")).resolves.toEqual({ email: EMAIL });
    });

    describe("with a throttle", () => {
      let throttleCalls: { email: string; clientIp: string | null }[];
      let throttleAnswer: boolean;

      beforeEach(() => {
        throttleCalls = [];
        throttleAnswer = true;
        useCases = createMagicLinkUseCases({
          magicLinkTokens: auth.magicLinkTokens,
          mailer: auth.mailer,
          tokens: auth.tokens,
          codes: auth.codes,
          ids: { newId: () => `id-${++idCounter}` },
          now: () => clock,
          appUrl: APP_URL,
          codeThrottle: {
            tryAcquire(request) {
              throttleCalls.push(request);
              return throttleAnswer;
            },
          },
        });
      });

      it("asks the throttle with the normalized email and the client IP", async () => {
        const { code } = await requestCode();

        await useCases.verifyMagicLinkCode(" User@Example.TEST ", code, {
          clientIp: "203.0.113.7",
        });
        await useCases.verifyMagicLinkCode("nobody@example.test", "123456");

        expect(throttleCalls).toEqual([
          { email: EMAIL, clientIp: "203.0.113.7" },
          { email: "nobody@example.test", clientIp: null },
        ]);
      });

      it("answers throttled without looking the token up, even for the right code", async () => {
        const { code } = await requestCode();
        throttleAnswer = false;

        await expect(useCases.verifyMagicLinkCode(EMAIL, code)).resolves.toEqual({
          status: "throttled",
        });
        await expect(useCases.verifyMagicLinkCode("nobody@example.test", code)).resolves.toEqual({
          status: "throttled",
        });
        expect(auth.magicLinkTokens.all()[0]).toMatchObject({ codeAttempts: 0, consumedAt: null });
      });
    });
  });
});
