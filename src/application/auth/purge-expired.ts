import type { MagicLinkTokenRepository } from "../ports/magic-link-token-repository";
import type { SessionRepository } from "../ports/session-repository";

/** Expired rows are kept this long (support, debugging), then deleted. */
export const AUTH_PURGE_GRACE_MS = 24 * 60 * 60 * 1000;
/** At most one purge per process in this interval, however many requests arrive. */
export const AUTH_PURGE_INTERVAL_MS = 60 * 60 * 1000;

export type AuthPurge = {
  /** Deletes magic-link tokens and sessions expired for over a day, when a purge is due. */
  purgeIfDue(): Promise<void>;
};

export type AuthPurgeDeps = {
  magicLinkTokens: Pick<MagicLinkTokenRepository, "deleteExpiredBefore">;
  sessions: Pick<SessionRepository, "deleteExpiredBefore">;
  now: () => Date;
};

/**
 * Opportunistic clean-up, run from magic-link requests so typed emails and dead sessions are
 * not kept forever (no scheduler on the self-hosted instance).
 */
export function createAuthPurge(deps: AuthPurgeDeps): AuthPurge {
  let lastRunAt: number | null = null;

  return {
    async purgeIfDue() {
      const now = deps.now().getTime();
      if (lastRunAt !== null && now - lastRunAt < AUTH_PURGE_INTERVAL_MS) return;
      lastRunAt = now;
      const cutoff = new Date(now - AUTH_PURGE_GRACE_MS);
      try {
        await Promise.all([
          deps.magicLinkTokens.deleteExpiredBefore(cutoff),
          deps.sessions.deleteExpiredBefore(cutoff),
        ]);
      } catch {
        // Best effort: a failed clean-up must never block a sign-in; the next interval retries.
      }
    },
  };
}
