"use client";

import type { ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import { t } from "@/i18n";

export type ListSelectionBarProps = {
  selectedCount: number;
  onClearSelection: () => void;
  onBulkDelete: () => void;
  extraActions?: ReactNode;
};

/** Bulk actions bar (007), above the bottom nav. « Supprimer » is quiet: undo follows. */
export function ListSelectionBar({
  selectedCount,
  onClearSelection,
  onBulkDelete,
  extraActions,
}: ListSelectionBarProps) {
  if (selectedCount === 0) return null;

  const countLabel =
    selectedCount === 1
      ? t("list.selection.countOne")
      : t("list.selection.countMany").replace("{count}", String(selectedCount));

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 border-t border-trait bg-carte px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-carte md:bottom-4 md:mx-auto md:max-w-3xl md:rounded-card md:border md:pb-3"
      role="toolbar"
      aria-label={t("list.selection.toolbar")}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-encre">{countLabel}</p>
        <div className="flex flex-wrap items-center gap-2">
          {extraActions}
          <Button variant="secondary" onClick={onBulkDelete}>
            {t("list.selection.delete")}
          </Button>
          <Button variant="quiet" onClick={onClearSelection}>
            {t("list.selection.cancel")}
          </Button>
        </div>
      </div>
    </div>
  );
}
