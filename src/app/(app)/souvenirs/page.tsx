import { Suspense } from "react";

import { SOUVENIRS_TABS } from "@/components/hub-tabs-config";
import { CarnetSection } from "@/components/hub/CarnetSection";
import { LookBackSection } from "@/components/hub/LookBackSection";
import { HubPage } from "@/components/memories/hub-page";
import { TimelineView } from "@/components/memories/timeline-view";

/**
 * Souvenirs slot, default tab « Fil de vie » (015 US2); `?month=YYYY-MM` jumps to a month.
 * « Regarder en arrière » (Récap, statistics) opens the page (016 ui-routes, amended 2026-12-10).
 */
export default function SouvenirsTimelinePage() {
  return (
    <Suspense
      fallback={
        <HubPage titleKey="memories.title" tabs={SOUVENIRS_TABS}>
          <LookBackSection />
          <CarnetSection />
          <div aria-busy="true" className="min-h-40" />
        </HubPage>
      }
    >
      <TimelineView />
    </Suspense>
  );
}
