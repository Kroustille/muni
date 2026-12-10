"use client";

import { Sparkles, X } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import type { AppUpdateState } from "@/application/app-updates/app-update-watcher";
import { getAppUpdates } from "@/composition/client-app-updates";
import { getCelebrationQueue } from "@/composition/client";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { openSheetCount, subscribeSheetStack } from "@/components/ui/sheet-stack";
import { useUndoDelete } from "@/components/UndoToast";
import { t } from "@/i18n";

const currentOnServer = (): AppUpdateState => "current";
const anySheetOpen = () => openSheetCount() > 0;
const noSheetOnServer = () => false;
const nothingOnServer = () => false;

/**
 * « Une nouvelle version de Muni est prête. » An app left open keeps its old code until a full
 * reload, so once a new version takes over, this calm bar offers « Recharger »; it never reloads
 * by itself (the user may be typing). Sits where toasts do, above the tab bar and the + tile,
 * and steps aside while a sheet, an undo toast or a celebration is on screen (one at a time).
 */
export function AppUpdateBanner() {
  const updates = getAppUpdates();
  const celebrations = getCelebrationQueue();
  const state = useSyncExternalStore(updates.subscribe, updates.state, currentOnServer);
  const sheetOpen = useSyncExternalStore(subscribeSheetStack, anySheetOpen, noSheetOnServer);
  const celebrating = useSyncExternalStore(
    celebrations.subscribe,
    () => celebrations.current() !== null,
    nothingOnServer,
  );
  const { toastVisible: undoToastVisible } = useUndoDelete();

  useEffect(() => {
    updates.start();
    return () => updates.stop();
  }, [updates]);

  const shown = state === "ready" && !sheetOpen && !undoToastVisible && !celebrating;

  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-[calc(5rem+var(--nav-status)+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-md justify-center md:inset-x-auto md:right-6 md:bottom-[calc(1.5rem+var(--action-bar))] md:w-[24rem] md:max-w-none">
      <div
        data-testid={shown ? "app-update-banner" : undefined}
        className={
          shown
            ? "app-update-banner pointer-events-auto flex w-full items-center gap-1 rounded-card border border-trait bg-carte py-1.5 pr-1 pl-3 text-encre shadow-carte"
            : "w-full"
        }
      >
        {/* Always mounted, so screen readers hear the message when it appears. */}
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="flex min-w-0 flex-1 items-center gap-3"
        >
          {shown ? (
            <>
              <span
                aria-hidden
                className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-brume text-sourdine"
              >
                <Sparkles className="size-5" strokeWidth={2} />
              </span>
              <span className="min-w-0 py-1 text-sm leading-snug font-semibold">
                {t("appUpdate.ready")}
              </span>
            </>
          ) : null}
        </div>
        {shown ? (
          <>
            <Button variant="secondary" size="sm" className="ml-1" onClick={updates.reload}>
              {t("appUpdate.reload")}
            </Button>
            <IconButton
              label={t("appUpdate.dismiss")}
              icon={<X className="size-5" strokeWidth={2} />}
              onClick={updates.dismiss}
            />
          </>
        ) : null}
      </div>
    </div>
  );
}
