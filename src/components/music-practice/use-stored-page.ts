"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { getItemUseCases } from "@/composition/client";
import type { Item } from "@/domain/item";

type Stored<T> = {
  get(id: string): Promise<T | undefined>;
  subscribe(listener: () => void): () => void;
};
type Read<T> = { row: T | null; tracks: Item[] };

/**
 * A row and the tracks it may name, deleted ones included, read again after each change of the
 * device: a tap here, « Annuler », a sync. Undefined until they are read; `row` is null when there
 * is none.
 */
export function useStoredPage<T>(
  /** One of the module's own functions: it never changes. */
  source: () => Promise<Stored<T>>,
  id: string,
): { read: Read<T> | undefined; reload(): Promise<void> } {
  const [read, setRead] = useState<Read<T> | undefined>(undefined);
  const asked = useRef(0);
  /** The latest reading shown: a slower, older one must not come after it. */
  const landed = useRef(0);

  const reload = useCallback(async () => {
    const ticket = (asked.current += 1);
    const [stored, items] = await Promise.all([source(), getItemUseCases()]);
    const [row, tracks] = await Promise.all([stored.get(id), items.listItems("music_track")]);
    if (ticket < landed.current) return;
    landed.current = ticket;
    setRead({ row: row ?? null, tracks });
  }, [source, id]);

  useEffect(() => {
    let gone = false;
    const stops: (() => void)[] = [];
    const again = () => {
      if (!gone) void reload();
    };
    again();
    void Promise.all([source(), getItemUseCases()]).then(([stored, items]) => {
      if (gone) return;
      stops.push(stored.subscribe(again), items.subscribe(again));
    });
    return () => {
      gone = true;
      for (const stop of stops) stop();
    };
  }, [source, reload]);

  return { read, reload };
}
