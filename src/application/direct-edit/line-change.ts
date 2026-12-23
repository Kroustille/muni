/**
 * One line changed in a list; `was` is null for a new line, `next` for one that goes. `more`:
 * several lines pasted at once, the others right after `next`.
 */
export type LineChange<T> = {
  at: number;
  was: T | null;
  next: T | null;
  more?: readonly T[];
};

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * Applies a change to the list as it is now, which a sync may have changed since the line was
 * opened: the line is found by what it held, the nearest to its place. One that disappeared, or
 * reads differently now, comes back at its place beside the others.
 */
export function applyLineChange<T>(
  lines: readonly T[],
  { at, was, next, more = [] }: LineChange<T>,
): T[] {
  let found = -1;
  if (was !== null) {
    lines.forEach((line, index) => {
      if (!same(line, was)) return;
      if (found === -1 || Math.abs(index - at) < Math.abs(found - at)) found = index;
    });
  }
  const changed = [...lines];
  const kept = next === null ? more : [next, ...more];
  if (found !== -1) changed.splice(found, 1, ...kept);
  else changed.splice(Math.max(0, Math.min(at, lines.length)), 0, ...kept);
  return changed;
}
