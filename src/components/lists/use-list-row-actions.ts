"use client";

import { useCallback } from "react";
import { statusChangePatch } from "@/application/lists/list-view";
import { statusLabelKey } from "@/components/lists/list-config";
import { localTodayKey } from "@/components/rows/row-parts";
import { useUndoDelete } from "@/components/UndoToast";
import type { Item, ItemPatch, ItemStatus } from "@/domain/item";
import { t } from "@/i18n";

export type ListRowActions = {
  /** New status with an « Annuler » toast (swipe right, action sheet). */
  changeStatus: (item: Item, status: ItemStatus) => void;
  /** Courses check box; `withUndo` for the swipe and the action sheet. */
  setChecked: (item: Item, checked: boolean, withUndo: boolean) => void;
  /** Soft delete with the 001 undo toast. */
  remove: (items: readonly Item[]) => Promise<void>;
};

export function useListRowActions({
  patchItem,
  dropItems,
}: {
  patchItem: (id: string, patch: ItemPatch) => Promise<void>;
  dropItems: (ids: readonly string[]) => void;
}): ListRowActions {
  const { deleteManyWithUndo, showUndo } = useUndoDelete();

  const changeStatus = useCallback(
    (item: Item, status: ItemStatus) => {
      if (item.status === status) return;
      const { patch, undo } = statusChangePatch(item, status, localTodayKey());
      void patchItem(item.id, patch);
      showUndo({
        message: t("list.statusChanged")
          .replace("{title}", item.title)
          .replace("{status}", t(statusLabelKey(status))),
        actionLabel: t("action.cancel"),
        onUndo: () => patchItem(item.id, undo),
      });
    },
    [patchItem, showUndo],
  );

  const setChecked = useCallback(
    (item: Item, checked: boolean, withUndo: boolean) => {
      void patchItem(item.id, { checked });
      if (!withUndo) return;
      showUndo({
        message: t(checked ? "list.checked" : "list.unchecked").replace("{title}", item.title),
        actionLabel: t("action.cancel"),
        onUndo: () => patchItem(item.id, { checked: !checked }),
      });
    },
    [patchItem, showUndo],
  );

  const remove = useCallback(
    async (items: readonly Item[]) => {
      const ids = items.map((item) => item.id);
      if (ids.length === 0) return;
      dropItems(ids);
      await deleteManyWithUndo(ids);
    },
    [deleteManyWithUndo, dropItems],
  );

  return { changeStatus, setChecked, remove };
}
