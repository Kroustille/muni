"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getItemUseCases, subscribeSyncStatus } from "@/composition/client";
import { updateItem as applyItemPatch, type Item, type ItemPatch, type ItemType } from "@/domain/item";

export type ListItemsState = {
  items: Item[];
  /** False until the first read from the device store completes. */
  loaded: boolean;
  refresh: () => void;
  /** Optimistic local patch, then the write; a failed write reloads the list. */
  patchItem: (id: string, patch: ItemPatch) => Promise<void>;
  /** Hides rows right away (the store notification follows the delete). */
  dropItems: (ids: readonly string[]) => void;
};

/**
 * Every live item of one type from the device store, kept fresh on local writes and when a
 * sync run finishes. Tabs, filters, search and sorting happen in memory on top of this.
 */
export function useListItems(type: ItemType): ListItemsState {
  const [items, setItems] = useState<Item[]>([]);
  const [loaded, setLoaded] = useState(false);
  const refreshRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    let cancelled = false;
    let unsubscribeItems: (() => void) | undefined;
    let unsubscribeSync: (() => void) | undefined;
    let previousSyncStatus: string | undefined;
    setItems([]);
    setLoaded(false);

    void getItemUseCases().then(async (useCases) => {
      const refresh = async () => {
        const next = await useCases.listItems(type);
        if (cancelled) return;
        setItems(next);
        setLoaded(true);
      };
      refreshRef.current = refresh;
      await refresh();
      if (cancelled) return;
      unsubscribeItems = useCases.subscribe(() => {
        void refresh();
      });
    });

    void subscribeSyncStatus((state) => {
      if (previousSyncStatus !== undefined && previousSyncStatus !== "idle" && state === "idle") {
        void refreshRef.current?.();
      }
      previousSyncStatus = state;
    }).then((unsubscribe) => {
      if (cancelled) unsubscribe();
      else unsubscribeSync = unsubscribe;
    });

    return () => {
      cancelled = true;
      unsubscribeItems?.();
      unsubscribeSync?.();
      refreshRef.current = null;
    };
  }, [type]);

  const refresh = useCallback(() => {
    void refreshRef.current?.();
  }, []);

  const patchItem = useCallback(async (id: string, patch: ItemPatch) => {
    setItems((current) =>
      current.map((item) => {
        if (item.id !== id) return item;
        try {
          return applyItemPatch(item, patch);
        } catch {
          return item;
        }
      }),
    );
    try {
      const useCases = await getItemUseCases();
      await useCases.updateItem(id, patch);
    } catch {
      await refreshRef.current?.();
    }
  }, []);

  const dropItems = useCallback((ids: readonly string[]) => {
    const hidden = new Set(ids);
    setItems((current) => current.filter((item) => !hidden.has(item.id)));
  }, []);

  return { items, loaded, refresh, patchItem, dropItems };
}
