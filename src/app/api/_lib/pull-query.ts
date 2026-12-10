import { z } from "zod";

/** Page size cap shared by every `/api/sync/…/pull` route. */
const PULL_LIMIT_MAX = 500;

export type PullQuery = { since: string | null; limit: number };

/**
 * `since` (opaque cursor, empty means from the start) and `limit` (1 to 500, else 400): a
 * bad limit must neither throw a 500 nor read a whole table.
 */
export function parsePullQuery(url: URL, defaultLimit: number): PullQuery | null {
  const parsed = z
    .object({
      since: z.string().nullable(),
      limit: z.coerce.number().int().min(1).max(PULL_LIMIT_MAX).default(defaultLimit),
    })
    .safeParse({
      since: url.searchParams.get("since"),
      limit: url.searchParams.get("limit") ?? undefined,
    });
  return parsed.success ? parsed.data : null;
}
