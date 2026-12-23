"use client";

import { useEffect, useRef, useState } from "react";

import { useDirectEdit } from "./direct-edit-scope";

/**
 * What a page shows of a thing that may be deleted (028 US4). Deleted elsewhere while a text is
 * open: the last live version stays, the typing goes on, and leaving it says so.
 */
export function useLastLive<T extends { deletedAt: string | null }>(
  stored: T | null | undefined,
): {
  /** Null: deleted, never there, or not read yet. */
  shown: T | null;
  removedHere: boolean;
  removedElsewhere: boolean;
  /** « Supprimer » on this page: true before it is written, false if it failed. */
  setRemovedHere(removed: boolean): void;
} {
  const { openField } = useDirectEdit();
  const [removedHere, setRemovedHere] = useState(false);
  const lastLive = useRef<T | null>(null);
  const live = stored && stored.deletedAt === null ? stored : null;
  if (live !== null) lastLive.current = live;

  // Brought back by « Annuler »: a later deletion may come from elsewhere.
  const isLive = live !== null;
  useEffect(() => {
    if (isLive) setRemovedHere(false);
  }, [isLive]);

  return {
    shown: live ?? (openField !== null && !removedHere ? lastLive.current : null),
    removedHere,
    removedElsewhere: !removedHere && lastLive.current !== null,
    setRemovedHere,
  };
}
