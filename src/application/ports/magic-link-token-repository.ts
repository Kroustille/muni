export interface MagicLinkToken {
  id: string;
  email: string;
  tokenHash: string;
  /** Hash of the six-digit sign-in code mailed with the link; null on tokens sent before codes. */
  codeHash: string | null;
  /** Code attempts so far (right or wrong); the token dies after SIGN_IN_CODE_MAX_ATTEMPTS. */
  codeAttempts: number;
  expiresAt: Date;
  consumedAt: Date | null;
}

export interface MagicLinkTokenRepository {
  create(token: MagicLinkToken): Promise<void>;
  /**
   * The link: atomically marks the token consumed when it exists, is unexpired at `now`, is
   * unused and was not killed by wrong codes (`isMagicLinkTokenUsable`). Returns its email,
   * or null otherwise. Exactly one of several concurrent attempts may succeed.
   */
  consume(tokenHash: string, now: Date): Promise<{ email: string } | null>;
  /**
   * The code: counts one attempt on the newest token of `email` unexpired at `now` (used or
   * not), atomically, and returns that token with the new count; null when there is none.
   * Concurrent attempts each get their own count.
   */
  countCodeAttempt(email: string, now: Date): Promise<MagicLinkToken | null>;
  /**
   * The code, once it matched within its attempt budget: atomically marks the token consumed
   * when it is unexpired and unused. Returns its email, or null otherwise.
   */
  consumeWithCode(tokenHash: string, now: Date): Promise<{ email: string } | null>;
  /** Read-only lookup: never marks the token consumed. */
  findByTokenHash(tokenHash: string): Promise<MagicLinkToken | null>;
  /** Deletes every token (used or not) whose expiry is strictly before `cutoff`. */
  deleteExpiredBefore(cutoff: Date): Promise<void>;
}
