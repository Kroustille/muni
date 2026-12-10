export interface MagicLinkToken {
  id: string;
  email: string;
  tokenHash: string;
  expiresAt: Date;
  consumedAt: Date | null;
}

export interface MagicLinkTokenRepository {
  create(token: MagicLinkToken): Promise<void>;
  /**
   * Atomically marks the token consumed when it exists, is unexpired at `now`
   * and is unused. Returns its email, or null otherwise. Exactly one of
   * several concurrent attempts may succeed.
   */
  consume(tokenHash: string, now: Date): Promise<{ email: string } | null>;
  /** Read-only lookup: never marks the token consumed. */
  findByTokenHash(tokenHash: string): Promise<MagicLinkToken | null>;
  /** Deletes every token (used or not) whose expiry is strictly before `cutoff`. */
  deleteExpiredBefore(cutoff: Date): Promise<void>;
}
