"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type ReactNode,
} from "react";
import type { UndoPlan } from "@/application/direct-edit/types";
import type { UndoableChange } from "@/application/ports/undo-handoff";
import {
  getFitnessSessionTemplateUseCases,
  getItemUseCases,
  holdAchievements,
} from "@/composition/client";
import { getUndoHandoff } from "@/composition/client-undo-handoff";
import { getOpenField } from "@/components/direct-edit/open-field";
import { Button } from "@/components/ui/Button";
import { openSheetCount, subscribeSheetStack } from "@/components/ui/sheet-stack";
import { Toast } from "@/components/ui/Toast";
import { createUndoSlot, type UndoSlot } from "@/components/undo-toast-logic";
import { t } from "@/i18n";

type PendingUndo =
  | { kind: "change"; change: UndoableChange }
  | { kind: "items"; ids: string[] }
  | { kind: "fitness-template"; templateId: string; onRestored?: () => void }
  | { kind: "custom"; message: ReactNode; actionLabel: string; onUndo: () => Promise<void> | void };

export type ShowUndoOptions = {
  message: ReactNode;
  /** Toast button label, e.g. « Annuler ». */
  actionLabel: string;
  onUndo: () => Promise<void> | void;
};

type UndoDeleteContextValue = {
  deleteWithUndo: (itemId: string) => Promise<void>;
  deleteManyWithUndo: (itemIds: string[]) => Promise<void>;
  deleteFitnessTemplateWithUndo: (
    templateId: string,
    options?: { onRestored?: () => void },
  ) => Promise<void>;
  isPendingUndo: (itemId: string) => boolean;
  /** Same single toast slot for any reversible change (e.g. a list status swipe). */
  showUndo: (options: ShowUndoOptions) => void;
  /** A saved change, whose « Annuler » is data: it follows the owner to the next page (028). */
  showChange: (change: UndoableChange) => void;
  /** An undo toast is on screen (celebrations wait for it: one toast at a time). */
  toastVisible: boolean;
};

const UndoDeleteContext = createContext<UndoDeleteContextValue | null>(null);

const noUndoOnServer = () => null;

const browserTimers = {
  now: () => Date.now(),
  setTimeout: (callback: () => void, ms: number) => window.setTimeout(callback, ms),
  clearTimeout: (handle: unknown) => window.clearTimeout(handle as number),
};

/** Réalisations wait from the toast's first moment to its end (028 D7). */
function useHeldAchievements(slot: UndoSlot<PendingUndo>): void {
  useEffect(() => {
    let release: (() => void) | null = null;
    const follow = () => {
      if (slot.current() === null) {
        release?.();
        release = null;
      } else {
        release ??= holdAchievements();
      }
    };
    follow();
    const stop = slot.subscribe(follow);
    return () => {
      stop();
      release?.();
    };
  }, [slot]);
}

/** A toast behind a sheet would expire unseen: it waits for the sheet to close. */
function usePausedBehindSheets(slot: UndoSlot<PendingUndo>): void {
  useEffect(() => {
    const follow = () => slot.setPaused("sheet", openSheetCount() > 0);
    follow();
    return subscribeSheetStack(follow);
  }, [slot]);
}

/** A full page load (a stored page opened offline, 023) hands a saved change to the next page. */
function useNextPageHandoff(slot: UndoSlot<PendingUndo>): void {
  useEffect(() => {
    const handoff = getUndoHandoff();
    let handed = false;
    /** Handed for a text still open: this page, if it stays, will show its own toast. */
    let forOpenText = false;
    const take = () => {
      const change = handoff.take();
      if (change !== null) slot.show({ kind: "change", change });
      return change !== null;
    };
    const leave = () => {
      const offered = slot.offered();
      // A text being left is the last change: its save may not end here, nor its toast show.
      const unsaid = getOpenField()?.ifGone?.() ?? null;
      const change = unsaid ?? (offered?.kind === "change" ? offered.change : null);
      if (change === null) return;
      handoff.save(change);
      handed = true;
      forOpenText = unsaid !== null;
    };
    const comeBack = (event: PageTransitionEvent) => {
      // Back from the browser's page cache: the page left in between may have taken the change.
      if (event.persisted && forOpenText && getOpenField() !== null) {
        forOpenText = false;
        handoff.take();
        return;
      }
      if (event.persisted && !take() && slot.current()?.value.kind === "change") slot.end();
    };
    // The page stayed after all, and its toast went on: its copy must not outlive it.
    const stop = slot.subscribe(() => {
      if (!handed) return;
      handed = false;
      handoff.take();
    });
    take();
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", comeBack);
    return () => {
      stop();
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", comeBack);
    };
  }, [slot]);
}

const undoPlanNotWired = () => Promise.reject(new Error("UndoDeleteProvider: undoPlan is missing"));

export function UndoDeleteProvider({
  children,
  undoPlan = undoPlanNotWired,
}: {
  children: ReactNode;
  /** Puts back what a saved change replaced (`DirectEdits.undo`). */
  undoPlan?: (plan: UndoPlan) => Promise<void>;
}) {
  const [slot] = useState(() => createUndoSlot<PendingUndo>(browserTimers));
  const shown = useSyncExternalStore(slot.subscribe, slot.current, noUndoOnServer);
  const pending = shown?.value ?? null;
  const startPending = slot.show;

  // Holds first: a change taken from the previous page must be held as soon as it shows.
  useHeldAchievements(slot);
  usePausedBehindSheets(slot);
  useNextPageHandoff(slot);

  const deleteManyWithUndo = useCallback(
    async (itemIds: string[]) => {
      if (itemIds.length === 0) return;
      const useCases = await getItemUseCases();
      for (const id of itemIds) {
        await useCases.deleteItem(id);
      }
      startPending({ kind: "items", ids: itemIds });
    },
    [startPending],
  );

  const deleteWithUndo = useCallback(
    async (itemId: string) => {
      await deleteManyWithUndo([itemId]);
    },
    [deleteManyWithUndo],
  );

  const deleteFitnessTemplateWithUndo = useCallback(
    async (templateId: string, options?: { onRestored?: () => void }) => {
      const useCases = await getFitnessSessionTemplateUseCases();
      await useCases.deleteTemplate(templateId);
      startPending({ kind: "fitness-template", templateId, onRestored: options?.onRestored });
    },
    [startPending],
  );

  const showUndo = useCallback(
    (options: ShowUndoOptions) => startPending({ kind: "custom", ...options }),
    [startPending],
  );

  const showChange = useCallback(
    (change: UndoableChange) => startPending({ kind: "change", change }),
    [startPending],
  );

  const undo = useCallback(async () => {
    const pressed = slot.current();
    try {
      await slot.undo(async (undone) => {
        if (undone.kind === "change") {
          await undoPlan(undone.change.undo);
        } else if (undone.kind === "custom") {
          await undone.onUndo();
        } else if (undone.kind === "items") {
          const useCases = await getItemUseCases();
          for (const id of undone.ids) {
            await useCases.restoreItem(id);
          }
        } else {
          const useCases = await getFitnessSessionTemplateUseCases();
          await useCases.restoreTemplate(undone.templateId);
          undone.onRestored?.();
        }
      });
    } catch (error) {
      console.error("Undo failed", error);
      // Still on offer: say why nothing moved.
      if (pressed?.value.kind === "change" && slot.current() === pressed) {
        showChange({ ...pressed.value.change, note: t("edit.failed") });
      }
    }
  }, [showChange, slot, undoPlan]);

  const value = useMemo(
    () => ({
      deleteWithUndo,
      deleteManyWithUndo,
      deleteFitnessTemplateWithUndo,
      isPendingUndo: (itemId: string) =>
        pending?.kind === "items" ? (pending.ids.includes(itemId) ?? false) : false,
      showUndo,
      showChange,
      toastVisible: pending !== null,
    }),
    [
      deleteFitnessTemplateWithUndo,
      deleteManyWithUndo,
      deleteWithUndo,
      pending,
      showChange,
      showUndo,
    ],
  );

  const resumeUnlessInside = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      slot.setPaused("focus", false);
    }
  };

  return (
    <UndoDeleteContext.Provider value={value}>
      {children}
      <Toast
        testId="undo-toast"
        region={{
          // « Annuler » must not close the text being typed: neither the toast nor its button
          // takes the focus from it (028).
          "data-keeps-typing": "",
          onMouseDown: (event) => event.preventDefault(),
          // Moved or put down there: a mouse at rest where the toast comes up must not hold it.
          onPointerMove: () => slot.setPaused("pointer", true),
          onPointerDown: () => slot.setPaused("pointer", true),
          onPointerLeave: () => slot.setPaused("pointer", false),
          onFocus: () => slot.setPaused("focus", true),
          onBlur: resumeUnlessInside,
        }}
        message={shown === null ? null : <ToastMessage key={shown.key} pending={shown.value} />}
        action={
          pending === null ? null : (
            <Button
              type="button"
              variant="secondary"
              onClick={() => void undo()}
              data-testid="undo-toast-action"
            >
              {pending.kind === "custom"
                ? pending.actionLabel
                : pending.kind === "change"
                  ? t("action.cancel")
                  : t("action.undo")}
            </Button>
          )
        }
      />
    </UndoDeleteContext.Provider>
  );
}

function ToastMessage({ pending }: { pending: PendingUndo }) {
  if (pending.kind === "change") {
    const { message, note } = pending.change;
    return (
      <span>
        {message}
        {note === undefined ? null : <span className="block text-sm text-sourdine">{note}</span>}
      </span>
    );
  }
  return <span>{messageOf(pending)}</span>;
}

function messageOf(pending: Exclude<PendingUndo, { kind: "change" }>): ReactNode {
  if (pending.kind === "custom") return pending.message;
  if (pending.kind === "fitness-template") return t("fitness.sessions.deleted");
  return pending.ids.length > 1
    ? t("item.deletedMany", { count: pending.ids.length })
    : t("item.deleted");
}

export function useUndoDelete(): UndoDeleteContextValue {
  const context = useContext(UndoDeleteContext);
  if (context === null) {
    throw new Error("useUndoDelete must be used within UndoDeleteProvider");
  }
  return context;
}
