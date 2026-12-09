"use client";

import { useCallback, useEffect, useState } from "react";
import { collectLibraryTags } from "@/application/books/book-library-filters";
import { collectLibraryTags as collectMovieLibraryTags } from "@/application/movies/movie-library-filters";
import { getItemUseCases } from "@/composition/client";
import type { Item, ItemPatch } from "@/domain/item";
import { useUndoDelete } from "@/components/UndoToast";

export type ItemState = {
  /** undefined while loading, null when missing or deleted (and not pending undo). */
  item: Item | null | undefined;
  /** Single-field or full patch; resolves with the stored item and refreshes the view. */
  save: (patch: ItemPatch) => Promise<Item>;
  /** Re-reads the item (after writes made by sub-sections such as editions or recipes). */
  reload: () => Promise<void>;
  setItem: (item: Item) => void;
};

/** Loads an item from IndexedDB and follows local and synced changes to it. */
export function useItem(id: string | null, onUpdated?: () => void): ItemState {
  const { isPendingUndo } = useUndoDelete();
  const [item, setItem] = useState<Item | null | undefined>(undefined);

  const read = useCallback(async (): Promise<Item | null> => {
    if (id === null) return null;
    const useCases = await getItemUseCases();
    const next = await useCases.getItem(id);
    if (next === undefined || (next.deletedAt !== null && !isPendingUndo(id))) return null;
    return next;
  }, [id, isPendingUndo]);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    const refresh = () =>
      void read().then((next) => {
        if (!cancelled) setItem(next);
      });
    refresh();
    void getItemUseCases().then((useCases) => {
      if (cancelled) return;
      unsubscribe = useCases.subscribe(refresh);
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [read]);

  const save = useCallback(
    async (patch: ItemPatch) => {
      if (id === null) throw new Error("no item");
      const useCases = await getItemUseCases();
      const updated = await useCases.updateItem(id, patch);
      setItem(updated);
      onUpdated?.();
      return updated;
    },
    [id, onUpdated],
  );

  const reload = useCallback(async () => {
    setItem(await read());
    onUpdated?.();
  }, [read, onUpdated]);

  return { item, save, reload, setItem };
}

/** Tags already used in the library, for the tag editor of books and films. */
export function useTagSuggestions(item: Item | null | undefined): string[] {
  const [tags, setTags] = useState<string[]>([]);
  const type = item?.type;
  useEffect(() => {
    if (type !== "book" && type !== "movie") {
      setTags([]);
      return;
    }
    let cancelled = false;
    void getItemUseCases().then(async (useCases) => {
      const items = await useCases.listItems(type);
      if (cancelled) return;
      setTags(type === "book" ? collectLibraryTags(items) : collectMovieLibraryTags(items));
    });
    return () => {
      cancelled = true;
    };
  }, [type]);
  return tags;
}
