export type TabMatch = "exact" | "prefix";

/** Whether a link tab is the current page. `prefix` also matches nested pages (`/a` for `/a/b`). */
export function isTabActive(pathname: string, href: string, match: TabMatch): boolean {
  if (pathname === href) return true;
  return match === "prefix" && pathname.startsWith(`${href}/`);
}

/** Roving focus for a tablist: arrows wrap, Home/End jump. Returns null for other keys. */
export function nextTabIndex(current: number, key: string, count: number): number | null {
  if (count === 0) return null;
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return (current + 1) % count;
    case "ArrowLeft":
    case "ArrowUp":
      return (current - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

/** A track's scroll state: its scroll offset, visible width and full content width (px). */
export type TrackScroll = { scrollLeft: number; width: number; scrollWidth: number };

/**
 * The scroll offset that shows the selected segment whole (spec edge case « 320 px »: a track
 * that scrolls keeps the selection in view), centred when the track allows; null when it is
 * already whole. `segment.left` is measured from the start of the scrolled content.
 */
export function revealScrollLeft(
  track: TrackScroll,
  segment: { left: number; width: number },
): number | null {
  const start = track.scrollLeft;
  if (segment.left >= start && segment.left + segment.width <= start + track.width) return null;
  const centred = segment.left + segment.width / 2 - track.width / 2;
  return Math.min(Math.max(0, track.scrollWidth - track.width), Math.max(0, centred));
}
