import { ipRateLimitKey } from "./client-ip";

/**
 * In-memory sliding-window limits for magic-link requests, enough for the self-hosted single
 * instance (same trade-off as the covers miss budget): a restart forgets every count.
 */
export type RateLimiter = {
  /** True when one more hit for this key fits in the window; records nothing. */
  allows(key: string): boolean;
  /** Records one hit for this key. */
  record(key: string): void;
  /** `allows` then `record`; false (and nothing recorded) when the key is over its limit. */
  tryConsume(key: string): boolean;
  /** Keys currently held (tests, memory checks). */
  size(): number;
};

export type RateLimiterOptions = {
  limit: number;
  windowMs: number;
  now: () => number;
  /** Size above which idle keys are dropped; 1000 by default. */
  pruneAbove?: number;
};

const DEFAULT_PRUNE_ABOVE = 1000;

export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const { limit, windowMs, now } = options;
  const minPruneAbove = options.pruneAbove ?? DEFAULT_PRUNE_ABOVE;
  let pruneAbove = minPruneAbove;
  /** Hit times per key, oldest first. */
  const hits = new Map<string, number[]>();

  function recent(key: string, at: number): number[] {
    const times = hits.get(key);
    if (times === undefined) return [];
    const fresh = times.filter((time) => at - time < windowMs);
    if (fresh.length === 0) hits.delete(key);
    else if (fresh.length !== times.length) hits.set(key, fresh);
    return fresh;
  }

  /** Drops idle keys; the threshold then doubles with the live size (amortized O(1)). */
  function prune(at: number): void {
    if (hits.size <= pruneAbove) return;
    for (const key of [...hits.keys()]) recent(key, at);
    pruneAbove = Math.max(minPruneAbove, hits.size * 2);
  }

  const allows = (key: string) => recent(key, now()).length < limit;

  function record(key: string): void {
    const at = now();
    hits.set(key, [...recent(key, at), at]);
    prune(at);
  }

  return {
    allows,
    record,
    tryConsume(key) {
      if (!allows(key)) return false;
      record(key);
      return true;
    },
    size: () => hits.size,
  };
}

export const MAGIC_LINK_EMAIL_LIMIT = 3;
export const MAGIC_LINK_EMAIL_WINDOW_MS = 15 * 60 * 1000;
export const MAGIC_LINK_IP_LIMIT = 10;
export const MAGIC_LINK_IP_WINDOW_MS = 60 * 60 * 1000;

export type MagicLinkThrottle = {
  /**
   * Takes one slot for this email and, when known, this client IP. False when either is over
   * its limit; then neither budget is spent.
   */
  tryAcquire(request: { email: string; clientIp: string | null }): boolean;
};

/** One mailbox: trimmed, lowercased, without a `+tag` (ada+x@ and ada@ share a budget). */
function mailboxKey(email: string): string {
  const normalized = email.trim().toLowerCase();
  const at = normalized.lastIndexOf("@");
  if (at === -1) return normalized;
  const local = normalized.slice(0, at).split("+")[0];
  return `${local}${normalized.slice(at)}`;
}

/** 3 links per mailbox per 15 minutes, 10 requests per client IP per hour. */
export function createMagicLinkThrottle(options: { now: () => number }): MagicLinkThrottle {
  const perEmail = createRateLimiter({
    limit: MAGIC_LINK_EMAIL_LIMIT,
    windowMs: MAGIC_LINK_EMAIL_WINDOW_MS,
    now: options.now,
  });
  const perIp = createRateLimiter({
    limit: MAGIC_LINK_IP_LIMIT,
    windowMs: MAGIC_LINK_IP_WINDOW_MS,
    now: options.now,
  });

  return {
    tryAcquire({ email, clientIp }) {
      const emailKey = mailboxKey(email);
      const ipKey = clientIp === null ? null : ipRateLimitKey(clientIp);
      if (!perEmail.allows(emailKey)) return false;
      if (ipKey !== null && !perIp.allows(ipKey)) return false;
      perEmail.record(emailKey);
      if (ipKey !== null) perIp.record(ipKey);
      return true;
    },
  };
}
