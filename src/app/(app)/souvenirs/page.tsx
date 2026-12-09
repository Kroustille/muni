import { Suspense } from "react";

import { SOUVENIRS_TABS } from "@/components/hub-tabs-config";
import { HubPage } from "@/components/memories/hub-page";
import { TimelineView } from "@/components/memories/timeline-view";

/** Souvenirs slot, default tab « Fil de vie » (015 US2); `?month=YYYY-MM` jumps to a month. */
export default function SouvenirsTimelinePage() {
  return (
    <Suspense
      fallback={
        <HubPage titleKey="memories.title" tabs={SOUVENIRS_TABS}>
          <div aria-busy="true" className="min-h-40" />
        </HubPage>
      }
    >
      <TimelineView />
    </Suspense>
  );
}
