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
