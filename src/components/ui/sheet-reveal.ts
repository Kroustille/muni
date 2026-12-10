type VerticalBox = { top: number; bottom: number };

/** Breathing room kept between a revealed field and the edge of the sheet body. */
const REVEAL_MARGIN = 8;

/**
 * How far to scroll the sheet body (`container`) so the focused field (`target`) is fully
 * visible: positive scrolls down, 0 when it already is. A field taller than the body shows its
 * top. Used when the on-screen keyboard shrinks a sheet around a focused field.
 */
export function revealDelta(container: VerticalBox, target: VerticalBox): number {
  const toTop = target.top - container.top - REVEAL_MARGIN;
  if (toTop < 0) return toTop;
  const toBottom = target.bottom - container.bottom + REVEAL_MARGIN;
  if (toBottom > 0) return Math.min(toBottom, toTop);
  return 0;
}
