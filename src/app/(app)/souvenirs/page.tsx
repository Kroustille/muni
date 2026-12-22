import { Suspense } from "react";

import { TimelineShell } from "@/components/memories/timeline-shell";
import { TimelineView } from "@/components/memories/timeline-view";

/**
 * Souvenirs slot, default tab « Fil de vie » (015 US2, 027): the squares, a period, its summary
 * and the thread. The period is in the URL (`?period=&date=`), read in the browser only.
 */
export default function SouvenirsTimelinePage() {
  return (
    <Suspense fallback={<TimelineShell />}>
      <TimelineView />
    </Suspense>
  );
}
