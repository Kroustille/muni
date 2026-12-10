import type { IdGenerator } from "../ports/id-generator";
import type { MagicLinkTokenRepository } from "../ports/magic-link-token-repository";
import type { Mailer } from "../ports/mailer";
import type { TokenGenerator } from "../ports/token-generator";
import { allowEveryone, type EmailAllowlist } from "./email-allowlist";
import type { AuthPurge } from "./purge-expired";
import type { MagicLinkThrottle } from "./rate-limit";

export const MAGIC_LINK_TTL_MS = 15 * 60 * 1000;

export interface MagicLinkDeps {
  magicLinkTokens: MagicLinkTokenRepository;
  mailer: Mailer;
  tokens: TokenGenerator;
  ids: IdGenerator;
  now: () => Date;
  appUrl: string;
  /** Sign-up allowlist; links go only to listed emails. Everyone by default. */
  allowlist?: EmailAllowlist;
  /** Per-email and per-IP request limits. None by default. */
  throttle?: MagicLinkThrottle;
  /** Opportunistic clean-up of expired tokens and sessions. None by default. */
  purge?: AuthPurge;
}

export interface MagicLinkRequestContext {
  /** Client address behind the trusted proxy; null when unknown (no per-IP limit). */
  clientIp?: string | null;
}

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
}

export function createMagicLinkUseCases(deps: MagicLinkDeps): MagicLinkUseCases {
  const baseUrl = deps.appUrl.replace(/\/+$/, "");
  const allowlist = deps.allowlist ?? allowEveryone;

  return {
    async requestMagicLink(email, context = {}) {
      const normalized = email.trim().toLowerCase();
      await deps.purge?.purgeIfDue();
      const clientIp = context.clientIp ?? null;
      if (deps.throttle && !deps.throttle.tryAcquire({ email: normalized, clientIp })) return;
      if (!allowlist.allows(normalized)) return;

      const token = deps.tokens.generate();
      await deps.magicLinkTokens.create({
        id: deps.ids.newId(),
        email: normalized,
        tokenHash: deps.tokens.hash(token),
        expiresAt: new Date(deps.now().getTime() + MAGIC_LINK_TTL_MS),
        consumedAt: null,
      });
      await deps.mailer.sendMagicLink(
        normalized,
        `${baseUrl}/auth/verify?token=${encodeURIComponent(token)}`,
      );
    },

    async verifyMagicLink(token) {
      if (token === "") return null;
      return deps.magicLinkTokens.consume(deps.tokens.hash(token), deps.now());
    },

    async peekMagicLink(token) {
      if (token === "") return null;
      const stored = await deps.magicLinkTokens.findByTokenHash(deps.tokens.hash(token));
      if (!stored || stored.consumedAt !== null) return null;
      if (stored.expiresAt.getTime() <= deps.now().getTime()) return null;
      return { email: stored.email };
    },
  };
}
