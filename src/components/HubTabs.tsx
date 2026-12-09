"use client";

import type { HubTab } from "@/components/hub-tabs-config";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { t, type MessageKey } from "@/i18n";

/** Path-based tabs shared by the Souvenirs, Progression and music-practice hubs. */
export function HubTabs({
  tabs,
  labelKey,
  testId,
}: {
  tabs: readonly HubTab[];
  labelKey: MessageKey;
  testId?: string;
}) {
  return (
    <SegmentedTabs
      label={t(labelKey)}
      testId={testId}
      items={tabs.map((tab) => ({
        href: tab.href,
        label: t(tab.labelKey),
        match: tab.match,
        testId: tab.testId,
      }))}
    />
  );
}
