"use client";

import { useSyncExternalStore } from "react";

import { mergedResolution } from "@/application/people-places/resolve-merged";
import { getPeoplePlacesUseCases } from "@/composition/client";

type NameOf = (id: string) => string | undefined;

const NONE: NameOf = () => undefined;

/**
 * One shared people directory for every row on screen (017 T1729): id → the name its reference
 * shows (merges followed, tombstones kept), refreshed on every local write or sync pull.
 */
let snapshot: NameOf = NONE;
const listeners = new Set<() => void>();
let started = false;

function start(): void {
  if (started) return;
  started = true;
  void getPeoplePlacesUseCases().then((useCases) => {
    const refresh = async () => {
      const rows = await useCases.people.listAll();
      const canonical = mergedResolution(rows);
      const byId = new Map(rows.map((row) => [row.id, row.name]));
      snapshot = (id) => byId.get(canonical(id));
      for (const listener of listeners) listener();
    };
    void refresh();
    useCases.people.subscribe(() => void refresh());
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  start();
  return () => listeners.delete(listener);
}

/** The person name an id shows, or `undefined` while unknown on this device. */
export function usePersonNames(): NameOf {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => NONE,
  );
}
