"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getFitnessSessionTemplateUseCases, getItemUseCases } from "@/composition/client";
import { Button } from "@/components/ui/Button";
import { Toast } from "@/components/ui/Toast";
import { t } from "@/i18n";

const UNDO_MS = 5000;

type PendingUndo =
  | { kind: "items"; ids: string[] }
  | { kind: "fitness-template"; templateId: string; onRestored?: () => void }
  | { kind: "custom"; message: string; actionLabel: string; onUndo: () => Promise<void> | void };

export type ShowUndoOptions = {
  message: string;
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
  /** An undo toast is on screen (celebrations wait for it: one toast at a time). */
  toastVisible: boolean;
};

const UndoDeleteContext = createContext<UndoDeleteContextValue | null>(null);

export function UndoDeleteProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingUndo | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== undefined) {
      clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
  }, []);

  useEffect(() => () => clearTimer(), [clearTimer]);

  const startPending = useCallback(
    (next: PendingUndo) => {
      clearTimer();
      setPending(next);
      timerRef.current = setTimeout(() => {
        setPending(null);
        timerRef.current = undefined;
      }, UNDO_MS);
    },
    [clearTimer],
  );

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

  const undo = useCallback(async () => {
    if (pending === null) return;
    clearTimer();
    if (pending.kind === "custom") {
      await pending.onUndo();
    } else if (pending.kind === "items") {
      const useCases = await getItemUseCases();
      for (const id of pending.ids) {
        await useCases.restoreItem(id);
      }
    } else {
      const useCases = await getFitnessSessionTemplateUseCases();
      await useCases.restoreTemplate(pending.templateId);
      pending.onRestored?.();
    }
    setPending(null);
  }, [clearTimer, pending]);

  const value = useMemo(
    () => ({
      deleteWithUndo,
      deleteManyWithUndo,
      deleteFitnessTemplateWithUndo,
      isPendingUndo: (itemId: string) =>
        pending?.kind === "items" ? (pending.ids.includes(itemId) ?? false) : false,
      showUndo,
      toastVisible: pending !== null,
    }),
    [deleteFitnessTemplateWithUndo, deleteManyWithUndo, deleteWithUndo, pending, showUndo],
  );

  const toastMessage =
    pending === null
      ? ""
      : pending.kind === "custom"
        ? pending.message
        : pending.kind === "fitness-template"
        ? t("fitness.sessions.deleted")
        : pending.ids.length > 1
          ? t("item.deletedMany").replace("{count}", String(pending.ids.length))
          : t("item.deleted");

  return (
    <UndoDeleteContext.Provider value={value}>
      {children}
      {pending !== null ? (
        <Toast
          message={toastMessage}
          action={
            <Button type="button" variant="secondary" onClick={() => void undo()}>
              {pending.kind === "custom" ? pending.actionLabel : t("action.undo")}
            </Button>
          }
        />
      ) : null}
    </UndoDeleteContext.Provider>
  );
}

export function useUndoDelete(): UndoDeleteContextValue {
  const context = useContext(UndoDeleteContext);
  if (context === null) {
    throw new Error("useUndoDelete must be used within UndoDeleteProvider");
  }
  return context;
}

export type DeleteWithUndoButtonProps = {
  itemId: string;
  className?: string;
};

/** Delete control for list rows; shows the shared Undo toast. */
export function DeleteWithUndoButton({ itemId, className }: DeleteWithUndoButtonProps) {
  const { deleteWithUndo } = useUndoDelete();
  return (
    <Button
      type="button"
      variant="danger"
      className={className}
      onClick={() => void deleteWithUndo(itemId)}
    >
      {t("action.delete")}
    </Button>
  );
}
