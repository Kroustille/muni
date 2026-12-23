"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type GardenSource<T> = {
  read(): Promise<T>;
  /** The stores the reading comes from. */
  follow: readonly ((listener: () => void) => () => void)[];
};

/**
 * What a plant's or a culture's page shows, read again at every change of the device: an edit,
 * « Annuler », a sync. Undefined until it is read.
 */
export function useGardenReading<T>(
  /** One of the module's own functions: it never changes. */
  sourceOf: (id: string) => Promise<GardenSource<T>>,
  id: string,
): { reading: T | undefined; reload(): Promise<void> } {
  const [reading, setReading] = useState<T>();
  const asked = useRef(0);
  /** The latest reading shown: a slower, older one must not come after it. */
  const landed = useRef(0);

  const reload = useCallback(async () => {
    const ticket = (asked.current += 1);
    const next = await (await sourceOf(id)).read();
    if (ticket < landed.current) return;
    landed.current = ticket;
    setReading(next);
  }, [sourceOf, id]);

  useEffect(() => {
    let left = false;
    let stops: (() => void)[] = [];
    const again = () => void reload();
    void sourceOf(id).then(({ follow }) => {
      if (left) return;
      stops = follow.map((subscribe) => subscribe(again));
      again();
    });
    return () => {
      left = true;
      for (const stop of stops) stop();
    };
  }, [sourceOf, id, reload]);

  return { reading, reload };
}
