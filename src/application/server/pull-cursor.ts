/**
 * Each table is paged independently. If any table returned a full page, the
 * cursor must not pass that table's last row, or its remaining rows would be
 * skipped; rows already sent from other tables are simply re-sent (idempotent).
 *
 * Shared by the sync services that page several tables in one pull (015 memories-growth,
 * 008 fitness).
 */
export function pullCursor(
  pages: readonly { server_updated_at?: string | null }[][],
  limit: number,
  since: string | null,
): { cursor: string; hasMore: boolean } {
  const lastStamp = (page: readonly { server_updated_at?: string | null }[]) =>
    page.at(-1)?.server_updated_at ?? null;
  const fullPageEnds = pages
    .filter((page) => page.length >= limit)
    .map(lastStamp)
    .filter((stamp): stamp is string => stamp !== null)
    .sort();
  if (fullPageEnds.length > 0) return { cursor: fullPageEnds[0]!, hasMore: true };
  const latest = pages
    .flat()
    .map((row) => row.server_updated_at ?? null)
    .filter((stamp): stamp is string => stamp !== null)
    .sort()
    .at(-1);
  return { cursor: latest ?? since ?? "", hasMore: false };
}
