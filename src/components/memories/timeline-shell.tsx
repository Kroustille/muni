import { SOUVENIRS_TABS } from "@/components/hub-tabs-config";
import { HubPage } from "./hub-page";

/**
 * Below the tabs while the history is read: the room of the squares, their legend, the selected
 * day and the period, so that nothing jumps when they show. The same for every account: no date,
 * no data (027 FR-027).
 */
export function TimelineLoading() {
  return (
    <div aria-busy="true" className="flex flex-col gap-5" data-testid="timeline-loading">
      <div>
        <div className="aspect-[15/8] md:aspect-auto md:h-24" />
        <div className="h-[4.75rem]" />
      </div>
      <div className="h-32" />
    </div>
  );
}

/** The whole Fil de vie page before it knows anything: prerendered, and shown by `/recap`. */
export function TimelineShell() {
  return (
    <HubPage titleKey="memories.title" tabs={SOUVENIRS_TABS}>
      <TimelineLoading />
    </HubPage>
  );
}
