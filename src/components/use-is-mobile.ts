"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Below Tailwind's `md` breakpoint (48rem): the same boundary the CSS layout uses. */
export const MOBILE_MEDIA_QUERY = "(max-width: 47.99rem)";

/** The barcode scanner / ISBN entry also shows on touch-first devices such as tablets. */
export const SCANNER_MEDIA_QUERY = `${MOBILE_MEDIA_QUERY}, (pointer: coarse)`;

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Phone layout (bottom nav, full-page detail). Matches the CSS `md` breakpoint. */
export function useIsMobile(): boolean {
  return useMediaQuery(MOBILE_MEDIA_QUERY);
}

/** Whether to offer the camera barcode scanner and manual ISBN lookup. */
export function useShowsBookScanner(): boolean {
  return useMediaQuery(SCANNER_MEDIA_QUERY);
}
