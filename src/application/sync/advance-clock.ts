import type { MetaStore } from "@/application/ports/item-repository";
import { compareHlc, parseHlc } from "@/domain/clock";

type StampedRow = { fields_updated_at?: Record<string, string> };

function readable(stamp: string): boolean {
  try {
    parseHlc(stamp);
    return true;
  } catch {
    return false;
  }
}

/** The latest field stamp of `rows`; an unreadable one is skipped, so it never stops a pull. */
export function latestStamp(rows: readonly StampedRow[]): string | undefined {
  let latest: string | undefined;
  for (const row of rows) {
    for (const stamp of Object.values(row.fields_updated_at ?? {})) {
      if (!readable(stamp)) continue;
      if (latest === undefined || compareHlc(stamp, latest) > 0) latest = stamp;
    }
  }
  return latest;
}

/**
 * Moves this device's clock past every stamp of a pull page or push answer (all its tables), so
 * what the person types next over a received row is later than it, even when the other device's
 * clock runs ahead. Await it before writing the rows: once they can be seen, they can be edited.
 *
 * The rule is `receiveHlc`'s: the latest stamp wins, however far ahead of this device's time. The
 * received stamp itself is stored: the next local stamp counts on from it under this device's id,
 * so no id is needed here. `meta.set` keeps the later clock when two groups advance it at once
 * (023), and replaces an unreadable one. Nothing newer than the stored clock writes nothing.
 */
export async function advanceClockPast(meta: MetaStore, page: object): Promise<void> {
  const latest = latestStamp(
    Object.values(page).flatMap((rows) => (Array.isArray(rows) ? (rows as StampedRow[]) : [])),
  );
  if (latest === undefined) return;
  const stored = await meta.get("hlcState");
  if (stored !== undefined && readable(stored) && compareHlc(latest, stored) <= 0) return;
  await meta.set("hlcState", latest);
}
