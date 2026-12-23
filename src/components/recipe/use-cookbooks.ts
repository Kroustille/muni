"use client";

import { useEffect, useState } from "react";

import type { CookbookUseCases } from "@/application/cookbooks/cookbook-use-cases";
import { getCookbookUseCases } from "@/composition/client";
import type { Cookbook } from "@/domain/cookbook";

/** What `read` gives, again after each change of the ouvrages; undefined until it is known. */
function useCookbookRead<T>(
  key: string,
  read: (useCases: CookbookUseCases) => Promise<T>,
): T | undefined {
  const [known, setKnown] = useState<{ key: string; value: T } | undefined>(undefined);
  useEffect(() => {
    let gone = false;
    let unsubscribe: (() => void) | undefined;
    void getCookbookUseCases().then((useCases) => {
      if (gone) return;
      const refresh = () =>
        void read(useCases).then((value) => {
          if (!gone) setKnown({ key, value });
        });
      refresh();
      unsubscribe = useCases.subscribe(refresh);
    });
    return () => {
      gone = true;
      unsubscribe?.();
    };
    // `read` only depends on `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return known?.key === key ? known.value : undefined;
}

/** One ouvrage; null without an id, or while this device hasn't received it. */
export function useCookbook(id: string | null): Cookbook | null | undefined {
  const row = useCookbookRead(id ?? "", async (useCases) =>
    id === null ? null : ((await useCases.getCookbook(id)) ?? null),
  );
  return id === null ? null : row;
}

export function useCookbooks(): readonly Cookbook[] | undefined {
  return useCookbookRead("all", (useCases) => useCases.listCookbooks());
}
