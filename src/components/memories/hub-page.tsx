import type { ReactNode } from "react";

import type { HubTab } from "@/components/hub-tabs-config";
import { HubTabs } from "@/components/HubTabs";
import { t, type MessageKey } from "@/i18n";

/** Shared shell for the 015 hubs: title (with an optional trailing action), tabs, then content. */
export function HubPage({
  titleKey,
  tabs,
  action,
  children,
}: {
  titleKey: MessageKey;
  tabs: readonly HubTab[];
  /** E.g. the Souvenirs tab's « Ajouter » (secondary: the + of the bottom bar stays primary). */
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 md:pt-8">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3">
        <h1>{t(titleKey)}</h1>
        {action}
      </div>
      <HubTabs tabs={tabs} labelKey="memories.nav" />
      {children}
    </main>
  );
}

/** Calm, guilt-free empty state (009 tone). */
export function HubEmptyState({
  messageKey,
  testId,
  children,
}: {
  messageKey: MessageKey;
  testId: string;
  /** One secondary action, at most (design spec § 8, empty state). */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-4 py-12 text-center">
      <p role="status" className="text-sourdine" data-testid={testId}>
        {t(messageKey)}
      </p>
      {children}
    </div>
  );
}
