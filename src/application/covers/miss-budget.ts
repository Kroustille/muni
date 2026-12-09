/**
 * Per-user budget of upstream cover resolutions (cache misses only): an in-memory token
 * bucket, enough for the self-hosted single instance (contracts/covers-api.md).
 */
export type MissBudget = {
  /** Takes one token for this user; false when the budget is spent (429). */
  tryConsume(userId: string): boolean;
};

export type MissBudgetOptions = {
  /** Tokens per window; 120 by default. */
  capacity?: number;
  /** Time to refill a whole bucket; 10 minutes by default. */
  windowMs?: number;
  now: () => number;
};

export const COVER_MISS_BUDGET_CAPACITY = 120;
export const COVER_MISS_BUDGET_WINDOW_MS = 10 * 60 * 1000;

/** Buckets kept before full ones are dropped (a full bucket is the same as no bucket). */
const PRUNE_ABOVE = 1000;

export function createMissBudget(options: MissBudgetOptions): MissBudget {
  const capacity = options.capacity ?? COVER_MISS_BUDGET_CAPACITY;
  const refillPerMs = capacity / (options.windowMs ?? COVER_MISS_BUDGET_WINDOW_MS);
  const buckets = new Map<string, { tokens: number; at: number }>();

  function level(bucket: { tokens: number; at: number }, at: number): number {
    return Math.min(capacity, bucket.tokens + Math.max(0, at - bucket.at) * refillPerMs);
  }

  function prune(at: number): void {
    if (buckets.size <= PRUNE_ABOVE) return;
    for (const [userId, bucket] of buckets) {
      if (level(bucket, at) >= capacity) buckets.delete(userId);
    }
  }

  return {
    tryConsume(userId: string): boolean {
      const at = options.now();
      const bucket = buckets.get(userId);
      const tokens = bucket ? level(bucket, at) : capacity;
      if (tokens < 1) {
        buckets.set(userId, { tokens, at });
        return false;
      }
      buckets.set(userId, { tokens: tokens - 1, at });
      prune(at);
      return true;
    },
  };
}
