import {
  checkSignInCode,
  isMagicLinkTokenUsable,
  parseSignInCode,
  signInCodeDigestInput,
} from "../../domain/sign-in-code";
import type { IdGenerator } from "../ports/id-generator";
import type { MagicLinkTokenRepository } from "../ports/magic-link-token-repository";
import type { Mailer } from "../ports/mailer";
import type { SignInCodeGenerator } from "../ports/sign-in-code-generator";
import type { TokenGenerator } from "../ports/token-generator";
import { allowEveryone, type EmailAllowlist } from "./email-allowlist";
import type { AuthPurge } from "./purge-expired";
import type { MagicLinkThrottle } from "./rate-limit";

export const MAGIC_LINK_TTL_MS = 15 * 60 * 1000;

export interface MagicLinkDeps {
  magicLinkTokens: MagicLinkTokenRepository;
  mailer: Mailer;
  tokens: TokenGenerator;
  /** Six-digit codes mailed with each link (same token, typed in the app). */
  codes: SignInCodeGenerator;
  ids: IdGenerator;
  now: () => Date;
  appUrl: string;
  /** Sign-up allowlist; links go only to listed emails. Everyone by default. */
  allowlist?: EmailAllowlist;
  /** Per-email and per-IP request limits. None by default. */
  throttle?: MagicLinkThrottle;
  /** Per-email and per-IP code attempt limits. None by default. */
  codeThrottle?: MagicLinkThrottle;
  /** Opportunistic clean-up of expired tokens and sessions. None by default. */
  purge?: AuthPurge;
}

export interface MagicLinkRequestContext {
  /** Client address behind the trusted proxy; null when unknown (no per-IP limit). */
  clientIp?: string | null;
}

/**
 * A code attempt: the verified email, or one neutral refusal whatever the reason (no token
 * for this email, unlisted email, wrong, expired, used or locked code), or throttled.
 */
export type CodeSignInOutcome =
  | { status: "verified"; email: string }
  | { status: "invalid" }
  | { status: "throttled" };

export interface MagicLinkUseCases {
  /**
   * Same outcome for known, unknown, unlisted and throttled emails, so neither accounts nor
   * the allowlist can be enumerated: only the mail itself is skipped.
   */
  requestMagicLink(email: string, context?: MagicLinkRequestContext): Promise<void>;
  /** The verified email for a valid, unexpired, unused token, consuming it; null otherwise. */
  verifyMagicLink(token: string): Promise<{ email: string } | null>;
  /** Like `verifyMagicLink` but read-only: the token stays usable (confirmation page). */
  peekMagicLink(token: string): Promise<{ email: string } | null>;
  /**
   * Checks a typed code against the newest unexpired token of `email` (5 attempts per token,
   * after which its link dies too) and consumes the token when it matches.
   */
  verifyMagicLinkCode(
    email: string,
    code: string,
    context?: MagicLinkRequestContext,
  ): Promise<CodeSignInOutcome>;
}

const INVALID: CodeSignInOutcome = { status: "invalid" };
const THROTTLED: CodeSignInOutcome = { status: "throttled" };

const normalizeEmail = (email: string) => email.trim().toLowerCase();

export function createMagicLinkUseCases(deps: MagicLinkDeps): MagicLinkUseCases {
  const baseUrl = deps.appUrl.replace(/\/+$/, "");
  const allowlist = deps.allowlist ?? allowEveryone;
  const codeHash = (tokenHash: string, code: string) =>
    deps.tokens.hash(signInCodeDigestInput(tokenHash, code));

  return {
    async requestMagicLink(email, context = {}) {
      const normalized = normalizeEmail(email);
      await deps.purge?.purgeIfDue();
      const clientIp = context.clientIp ?? null;
      if (deps.throttle && !deps.throttle.tryAcquire({ email: normalized, clientIp })) return;
      if (!allowlist.allows(normalized)) return;

      const token = deps.tokens.generate();
      const tokenHash = deps.tokens.hash(token);
      const code = deps.codes.generate();
      await deps.magicLinkTokens.create({
        id: deps.ids.newId(),
        email: normalized,
        tokenHash,
        codeHash: codeHash(tokenHash, code),
        codeAttempts: 0,
        expiresAt: new Date(deps.now().getTime() + MAGIC_LINK_TTL_MS),
        consumedAt: null,
      });
      await deps.mailer.sendMagicLink(normalized, {
        link: `${baseUrl}/auth/verify?token=${encodeURIComponent(token)}`,
        code,
      });
    },

    async verifyMagicLink(token) {
      if (token === "") return null;
      return deps.magicLinkTokens.consume(deps.tokens.hash(token), deps.now());
    },

    async peekMagicLink(token) {
      if (token === "") return null;
      const stored = await deps.magicLinkTokens.findByTokenHash(deps.tokens.hash(token));
      if (!stored || !isMagicLinkTokenUsable(stored, deps.now())) return null;
      return { email: stored.email };
    },

    async verifyMagicLinkCode(email, code, context = {}) {
      const digits = parseSignInCode(code);
      if (digits === null) return INVALID;
      const normalized = normalizeEmail(email);
      const clientIp = context.clientIp ?? null;
      // Counted before any lookup: the limit never depends on whether the email has a token.
      if (deps.codeThrottle && !deps.codeThrottle.tryAcquire({ email: normalized, clientIp })) {
        return THROTTLED;
      }

      const now = deps.now();
      const token = await deps.magicLinkTokens.countCodeAttempt(normalized, now);
      if (token === null) return INVALID;
      if (checkSignInCode(token, codeHash(token.tokenHash, digits), now) !== "match") {
        return INVALID;
      }
      const consumed = await deps.magicLinkTokens.consumeWithCode(token.tokenHash, now);
      return consumed ? { status: "verified", email: consumed.email } : INVALID;
    },
  };
}
