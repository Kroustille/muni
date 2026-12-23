import { sameValue } from "@/domain/same-value";

/**
 * Whether `next` holds what the device already stores. A row stored by an older build lacks the
 * fields added since: they read as null or false, the values the server sends for them.
 */
export function sameStoredRow(stored: object, next: object): boolean {
  const keys = new Set([...Object.keys(stored), ...Object.keys(next)]);
  return [...keys].every((key) => {
    const a: unknown = stored[key as never];
    const b: unknown = next[key as never];
    if (a !== undefined && b !== undefined) return sameValue(a, b);
    const held = a ?? b;
    return held === undefined || held === null || held === false;
  });
}
