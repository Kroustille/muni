"use client";

import { Feather, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type FocusEvent } from "react";
import type { Celebration } from "@/application/celebrations/celebration";
import { getCelebrationQueue } from "@/composition/client";
import {
  celebrationHref,
  celebrationLine,
  celebrationTitle,
} from "@/components/celebration/celebration-copy";
import {
  celebrationPresence,
  type CelebrationPresence,
} from "@/components/celebration/celebration-presence";
import { IconButton } from "@/components/ui/IconButton";
import { openSheetCount, subscribeSheetStack } from "@/components/ui/sheet-stack";
import { useUndoDelete } from "@/components/UndoToast";
import { t } from "@/i18n";

/** Matches the fade-out transition (`--motion-duration-fast`). */
const LEAVE_MS = 150;

const noCelebration = () => null;
const anySheetOpen = () => openSheetCount() > 0;
const noSheetOnServer = () => false;

/**
 * Keeps an ended celebration on screen while it fades out. While `blocked` (undo toast, sheet)
 * nothing shows and nothing is kept: a celebration stepping aside comes back whole later.
 */
function useLeaving(current: Celebration | null, blocked: boolean): CelebrationPresence {
  const [last, setLast] = useState<Celebration | null>(null);
  useEffect(() => {
    if (blocked) {
      setLast(null);
      return;
    }
    if (current !== null) {
      setLast(current);
      return;
    }
    const timer = setTimeout(() => setLast(null), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [current, blocked]);
  return celebrationPresence({ current, last, blocked });
}

/**
 * Discreet celebration toast (016 FR-045, ui-routes « Celebration toast »), mounted once in
 * AppShell. Aube ground, plume icon, one sentence and an optional year line; 4 s, polite live
 * region, never takes focus. Waits while an undo toast or a sheet is open (one toast at a time),
 * pauses while hovered or focused, and a tap opens the book, film or series.
 */
export function CelebrationToast() {
  const queue = getCelebrationQueue();
  const current = useSyncExternalStore(queue.subscribe, queue.current, noCelebration);
  const sheetOpen = useSyncExternalStore(subscribeSheetStack, anySheetOpen, noSheetOnServer);
  const { toastVisible: undoToastVisible } = useUndoDelete();
  // Decided in the render that opens the undo toast or the sheet, so a celebration arriving in
  // the same moment never paints first; the queue then holds it until the screen is free.
  const blocked = undoToastVisible || sheetOpen;
  const { shown, leaving } = useLeaving(current, blocked);

  useEffect(() => {
    queue.setBlocked(blocked);
  }, [queue, blocked]);

  const resumeUnlessInside = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) queue.resume();
  };

  const line = shown === null ? null : celebrationLine(shown.line);

  return (
    <div className="@container pointer-events-none fixed inset-x-4 bottom-[calc(5rem+var(--nav-status)+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-md justify-center md:inset-x-auto md:right-6 md:bottom-[calc(1.5rem+var(--action-bar))] md:w-[24rem] md:max-w-none">
      <div
        data-testid={shown === null ? undefined : "celebration-toast"}
        data-state={shown === null ? undefined : leaving ? "leaving" : "shown"}
        className={
          shown === null
            ? "w-full"
            : "celebration-toast pointer-events-auto flex w-full items-center gap-1 rounded-[1.125rem] border border-[color-mix(in_srgb,var(--aube)_40%,var(--trait))] bg-[linear-gradient(160deg,var(--aube-pale),var(--carte)_75%)] py-1.5 pr-1 pl-3 text-encre shadow-carte"
        }
        // Moved or put down there: a mouse at rest where it comes up must not hold it.
        onPointerMove={queue.pause}
        onPointerDown={queue.pause}
        onPointerLeave={queue.resume}
        onFocus={queue.pause}
        onBlur={resumeUnlessInside}
      >
        {/* Always mounted, so screen readers hear each celebration as it arrives. */}
        <div role="status" aria-live="polite" aria-atomic="true" className="min-w-0 flex-1">
          {shown === null ? null : (
            <Link
              href={celebrationHref(shown)}
              onClick={queue.dismiss}
              className="flex min-h-11 items-center gap-3 rounded-control py-1"
            >
              <span
                aria-hidden
                // Large text on a phone: its room goes to the words.
                className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-carte text-aube-texte @max-[14rem]:hidden"
              >
                <Feather className="size-5" strokeWidth={2} />
              </span>
              <span className="flex min-w-0 flex-col [overflow-wrap:anywhere] hyphens-auto">
                <span className="font-display leading-snug font-bold">
                  {celebrationTitle(shown)}
                </span>
                {line === null ? null : <span className="text-sm text-sourdine">{line}</span>}
              </span>
            </Link>
          )}
        </div>
        {shown === null ? null : (
          <IconButton
            label={t("celebration.dismiss")}
            icon={<X className="size-5" strokeWidth={2} />}
            onClick={queue.dismiss}
          />
        )}
      </div>
    </div>
  );
}
