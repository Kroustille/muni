"use client";

import { useCallback } from "react";
import { notOwnedPatch, statusChangePatch } from "@/application/lists/list-view";
import { statusLabelKey } from "@/components/lists/list-config";
import { localTodayKey } from "@/components/rows/row-parts";
import { useUndoDelete } from "@/components/UndoToast";
import { ideaDisplayTitle } from "@/domain/ideas/idea-text";
import type { Item, ItemStatus } from "@/domain/item";
import { t } from "@/i18n";
import type { PatchItem } from "./use-list-items";

/**
 * Status and check writes resolve once the device store holds the change and the row shows it;
 * the « Annuler » toast follows the write, never a change that was not saved.
 */
export type ListRowActions = {
  /** New status with an « Annuler » toast (swipe right, action sheet). */
  changeStatus: (item: Item, status: ItemStatus) => Promise<void>;
  /** Courses check box; `withUndo` for the swipe and the action sheet. */
  setChecked: (item: Item, checked: boolean, withUndo: boolean) => Promise<void>;
  /** « Pas encore chez moi » on, or « Je l'ai » (off), with an « Annuler » toast (018). */
  setNotOwned: (item: Item, notOwned: boolean) => Promise<void>;
  /** Soft delete with the 001 undo toast. */
  remove: (items: readonly Item[]) => Promise<void>;
};

export function useListRowActions({
  patchItem,
  dropItems,
}: {
  patchItem: PatchItem;
  dropItems: (ids: readonly string[]) => void;
}): ListRowActions {
  const { deleteManyWithUndo, showUndo } = useUndoDelete();

  const changeStatus = useCallback(
    async (item: Item, status: ItemStatus) => {
      if (item.status === status) return;
      const { patch, undo } = statusChangePatch(item, status, localTodayKey());
      if (!(await patchItem(item.id, patch))) return;
      showUndo({
        message: t("list.statusChanged", {
          title: ideaDisplayTitle(item),
          status: t(statusLabelKey(status)),
        }),
        actionLabel: t("action.cancel"),
        onUndo: async () => {
          // The page put back is not reading (026 FR-003).
          await patchItem(item.id, undo, { reading: { kind: "undo" } });
        },
      });
    },
    [patchItem, showUndo],
  );

  const setChecked = useCallback(
    async (item: Item, checked: boolean, withUndo: boolean) => {
      if (!(await patchItem(item.id, { checked })) || !withUndo) return;
      showUndo({
        message: t(checked ? "list.checked" : "list.unchecked", { title: item.title }),
        actionLabel: t("action.cancel"),
        onUndo: async () => {
          await patchItem(item.id, { checked: !checked });
        },
      });
    },
    [patchItem, showUndo],
  );

  const setNotOwned = useCallback(
    async (item: Item, notOwned: boolean) => {
      const { patch, undo } = notOwnedPatch(item, notOwned);
      if (!(await patchItem(item.id, patch))) return;
      showUndo({
        message: t(notOwned ? "books.wishlist.notOwnedToast" : "books.wishlist.gotItToast", {
          title: item.title,
        }),
        actionLabel: t("action.cancel"),
        onUndo: async () => {
          await patchItem(item.id, undo);
        },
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

  return { changeStatus, setChecked, setNotOwned, remove };
}
