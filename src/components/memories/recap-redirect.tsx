"use client";

import { useEffect } from "react";

import { TimelineShell } from "./timeline-shell";

/**
 * The old Récap (027 FR-003): its links and bookmarks open the Fil de vie on the same period. The
 * page is stored on the device, so this works offline; the full navigation lets the service
 * worker answer `/souvenirs` with the stored page too, and `replace` keeps the back button away
 * from here.
 */
export function RecapRedirect() {
  useEffect(() => {
    window.location.replace(`/souvenirs${window.location.search}`);
  }, []);
  return <TimelineShell />;
}
