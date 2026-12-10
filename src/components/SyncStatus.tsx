"use client";

import { CirclePause, CloudOff, RefreshCw, type LucideIcon } from "lucide-react";
import { useSyncExternalStore } from "react";
import { subscribeSyncStatus, type SyncStatusState } from "@/composition/client";
import { createSyncStatusDisplayStore } from "@/components/sync-status-display";
import { t, type MessageKey } from "@/i18n";

const store = createSyncStatusDisplayStore({ subscribeRaw: subscribeSyncStatus });
const idleOnServer = (): SyncStatusState => "idle";

/** The sync state on screen: quiet for routine syncs (sync-status-display). */
export function useSyncStatusDisplay(): SyncStatusState {
  return useSyncExternalStore(store.subscribe, store.shown, idleOnServer);
}

const LINES: Record<Exclude<SyncStatusState, "idle">, { key: MessageKey; icon: LucideIcon }> = {
  syncing: { key: "sync.syncing", icon: RefreshCw },
  offline: { key: "sync.offline", icon: CloudOff },
  paused: { key: "sync.paused", icon: CirclePause },
};

const PLACEMENT_CLASSES = {
  // Top line of the mobile bottom bar: the bar grows by --nav-status (globals.css), and the page
  // padding and the toasts clear it, so the line never sits over content or controls.
  bar: "flex h-(--nav-status) items-center justify-center gap-1.5 text-[0.6875rem] leading-none font-medium text-sourdine",
  // Foot of the desktop sidebar, below its navigation.
  sidebar:
    "flex items-center gap-2 border-t border-trait px-5.5 py-3 text-xs font-medium text-sourdine",
} as const;

/**
 * « Synchronisation… », « Hors ligne » or « Synchronisation en pause », in a spot of its own:
 * the bottom bar on a phone, the sidebar on desktop. Always mounted (empty while idle), so
 * screen readers hear the line when it appears.
 */
export function SyncStatus({ placement }: { placement: keyof typeof PLACEMENT_CLASSES }) {
  const state = useSyncStatusDisplay();
  const line = state === "idle" ? null : LINES[state];
  const Icon = line?.icon;

  return (
    <p
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid="sync-status"
      data-state={state}
      data-nav-status={placement === "bar" && line ? "" : undefined}
      className={line ? PLACEMENT_CLASSES[placement] : "sr-only"}
    >
      {Icon ? <Icon className="size-3.5 shrink-0" strokeWidth={2} aria-hidden /> : null}
      {line ? t(line.key) : null}
    </p>
  );
}
