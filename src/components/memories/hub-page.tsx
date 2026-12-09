import type { ReactNode } from "react";

import type { HubTab } from "@/components/hub-tabs-config";
import { HubTabs } from "@/components/HubTabs";
import { t, type MessageKey } from "@/i18n";

/** Shared shell for the 015 hubs: title, tabs, then content. */
export function HubPage({
  titleKey,
  tabs,
  children,
}: {
  titleKey: MessageKey;
  tabs: readonly HubTab[];
  children: ReactNode;
}) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 md:pt-8">
      <h1>{t(titleKey)}</h1>
      <HubTabs tabs={tabs} labelKey="memories.nav" />
      {children}
    </main>
  );
}

/** Calm, guilt-free empty state (009 tone). */
export function HubEmptyState({ messageKey, testId }: { messageKey: MessageKey; testId: string }) {
  return (
    <p role="status" className="py-12 text-center text-muted" data-testid={testId}>
      {t(messageKey)}
    </p>
  );
}
