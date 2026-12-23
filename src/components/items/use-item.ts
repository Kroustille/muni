"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { collectLibraryTags } from "@/application/books/book-library-filters";
import { collectLibraryTags as collectMovieLibraryTags } from "@/application/movies/movie-library-filters";
import { getItemUseCases } from "@/composition/client";
import { useAnyFieldOpen } from "@/components/direct-edit/open-field";
import type { Item, ItemPatch } from "@/domain/item";
import { useUndoDelete } from "@/components/UndoToast";

export type ItemState = {
  /**
   * undefined while loading, null when missing or deleted (and not pending undo). Deleted elsewhere
   * while a text is open, it stays: the typing goes on, and leaving it says so (028 US4).
   */
  item: Item | null | undefined;
  /** What the device still holds of it once it is deleted. */
  deleted: Item | null;
  /** It was on screen, and was deleted since. */
  deletedMeanwhile: boolean;
  /** Single-field or full patch; resolves with the stored item and refreshes the view. */
  save: (patch: ItemPatch) => Promise<Item>;
  /** Re-reads the item (after writes made by sub-sections such as editions or recipes). */
  reload: () => Promise<void>;
};

/** `row`: null when it was never on this device. `live`: it can be shown. */
type Read = { id: string | null; row: Item | null; live: boolean };

/** Loads an item from IndexedDB and follows local and synced changes to it. */
export function useItem(id: string | null, onUpdated?: () => void): ItemState {
  const { isPendingUndo } = useUndoDelete();
  const [found, setFound] = useState<Read | undefined>(undefined);
  const textOpen = useAnyFieldOpen();
  const lastLive = useRef<Item | null>(null);
  // The split panel goes from one item to the next: a write that ends late must not bring the
  // first one back.
  const shownId = useRef(id);
  useEffect(() => {
    shownId.current = id;
  });

  const read = useCallback(async (): Promise<Read> => {
    if (id === null) return { id, row: null, live: false };
    const row = (await (await getItemUseCases()).getItem(id)) ?? null;
    return { id, row, live: row !== null && (row.deletedAt === null || isPendingUndo(id)) };
  }, [id, isPendingUndo]);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    const refresh = () =>
      void read().then((next) => {
        if (!cancelled) setFound(next);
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
      if (shownId.current === id) setFound({ id, row: updated, live: true });
      onUpdated?.();
      return updated;
    },
    [id, onUpdated],
  );

  const reload = useCallback(async () => {
    const next = await read();
    if (shownId.current === next.id) setFound(next);
    onUpdated?.();
  }, [read, onUpdated]);

  if (found?.live) lastLive.current = found.row;
  const seen = found !== undefined && lastLive.current?.id === found.id ? lastLive.current : null;
  const live = found?.live ? found.row : textOpen ? seen : null;
  return {
    item: found === undefined ? undefined : live,
    deleted: found === undefined || found.live ? null : found.row,
    deletedMeanwhile: seen !== null,
    save,
    reload,
  };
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
