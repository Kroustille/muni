import { parseHlc } from "@/domain/clock";

/**
 * « Annuler » needs a new stamp, to win over the change on every device, yet it is no activity
 * (028). Its stamp keeps when the field had really changed, after its device: `…-{device}@{ms}`,
 * and nothing after the `@` when it never had. Stamps are compared as before, so a version that
 * doesn't know the mark only counts the undo as activity.
 */
const UNDONE = "@";

/** `stamp`, for a field put back to what it was under `earlier` (null: never stamped). */
export function undoStamp(stamp: string, earlier: string | null): string {
  return `${stamp}${UNDONE}${(earlier === null ? null : changedAtMs(earlier)) ?? ""}`;
}

/** When the field last changed, undone changes left out; null when never, or unreadable. */
export function changedAtMs(stamp: string): number | null {
  const at = stamp.lastIndexOf(UNDONE);
  if (at !== -1) {
    const ms = stamp.slice(at + 1);
    return /^\d+$/.test(ms) ? Number(ms) : null;
  }
  try {
    return parseHlc(stamp).wallMs;
  } catch {
    return null;
  }
}
