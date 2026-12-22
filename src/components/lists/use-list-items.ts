"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  getCodeProjectUseCases,
  getItemUseCases,
  getProjectIdeaUseCases,
  subscribeSyncStatus,
} from "@/composition/client";
import type { ItemWriteOptions } from "@/application/items";
import { isFreeIdea } from "@/domain/ideas/project-ideas";
import type { Item, ItemPatch, ItemType } from "@/domain/item";

/** 024 FR-010: the Idées list shows free ideas only; a live project's ideas live on its page. */
async function listedItems(items: Item[], type: ItemType): Promise<Item[]> {
  if (type !== "idea") return items;
  const liveProjectIds = await (await getProjectIdeaUseCases()).liveProjectIds();
  return items.filter((item) => isFreeIdea(item, liveProjectIds));
}

export type PatchItem = (
  id: string,
  patch: ItemPatch,
  options?: ItemWriteOptions,
) => Promise<boolean>;

export type ListItemsState = {
  items: Item[];
  /** False until the first read from the device store completes. */
  loaded: boolean;
  refresh: () => void;
  /**
   * Writes, then shows the stored item: a row never reports a change the device store has not
   * committed, so closing the app right after a tap keeps it. False when the write failed (the
   * list is read again).
   */
  patchItem: PatchItem;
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
    let unsubscribeProjects: (() => void) | undefined;
    let unsubscribeSync: (() => void) | undefined;
    let previousSyncStatus: string | undefined;
    setItems([]);
    setLoaded(false);

    void getItemUseCases().then(async (useCases) => {
      const refresh = async () => {
        const next = await listedItems(await useCases.listItems(type), type);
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
      if (type === "idea") {
        // A project deleted here frees its ideas (orphan rule); a restored one takes them back.
        const projects = await getCodeProjectUseCases();
        if (cancelled) return;
        unsubscribeProjects = projects.subscribe(() => void refresh());
      }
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
      unsubscribeProjects?.();
      unsubscribeSync?.();
      refreshRef.current = null;
    };
  }, [type]);

  const refresh = useCallback(() => {
    void refreshRef.current?.();
  }, []);

  const patchItem = useCallback<PatchItem>(async (id, patch, options) => {
    let stored: Item;
    try {
      const useCases = await getItemUseCases();
      stored = await useCases.updateItem(id, patch, options);
    } catch {
      await refreshRef.current?.();
      return false;
    }
    setItems((current) => current.map((item) => (item.id === id ? stored : item)));
    return true;
  }, []);

  const dropItems = useCallback((ids: readonly string[]) => {
    const hidden = new Set(ids);
    setItems((current) => current.filter((item) => !hidden.has(item.id)));
  }, []);

  return { items, loaded, refresh, patchItem, dropItems };
}
