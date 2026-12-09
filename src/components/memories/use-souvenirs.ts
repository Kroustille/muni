"use client";

import { useEffect, useState } from "react";

import type { ResolvedSouvenirLink } from "@/application/memories-growth/souvenir-links";
import { getSouvenirUseCases, resolveSouvenirLinks } from "@/composition/client";
import type { Souvenir, SouvenirLink } from "@/domain/souvenir";
import { linkKey } from "./souvenir-format";

/**
 * Reads souvenirs from IndexedDB and re-reads on every local write or sync pull (the store
 * notifies both). `undefined` while loading.
 */
export function useLiveSouvenirs<T>(
  read: (useCases: Awaited<ReturnType<typeof getSouvenirUseCases>>) => Promise<T>,
  deps: readonly unknown[],
): T | undefined {
  const [value, setValue] = useState<T | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void getSouvenirUseCases().then((useCases) => {
      if (cancelled) return;
      const refresh = () =>
        void read(useCases).then((next) => {
          if (!cancelled) setValue(next);
        });
      unsubscribe = useCases.subscribe(refresh);
      refresh();
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
    // `read` is recreated each render; callers list what it depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return value;
}

/** Resolved link targets (title, domain), keyed by `kind:id`; re-resolved when links change. */
export function useResolvedLinks(
  links: readonly SouvenirLink[],
): Map<string, ResolvedSouvenirLink> {
  const [resolved, setResolved] = useState(() => new Map<string, ResolvedSouvenirLink>());
  const signature = links.map(linkKey).join("|");

  useEffect(() => {
    let cancelled = false;
    if (links.length === 0) {
      setResolved(new Map());
      return;
    }
    void resolveSouvenirLinks(links).then((rows) => {
      if (!cancelled) setResolved(new Map(rows.map((row) => [linkKey(row.link), row])));
    });
    return () => {
      cancelled = true;
    };
    // Re-resolve only when the set of links changes, not on every new array.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  return resolved;
}

/** Every link of every souvenir, resolved once per list render. */
export function useResolvedLinksOf(souvenirs: readonly Souvenir[] | undefined) {
  const all = (souvenirs ?? []).flatMap((souvenir) => souvenir.links);
  return useResolvedLinks(all);
}
