"use client";

import { useEffect, useState } from "react";

import {
  entityCounts,
  NO_COUNTS,
  type EntityCounts,
} from "@/application/people-places/entity-counts";
import { mergedResolution } from "@/application/people-places/resolve-merged";
import { getClientContext, getClientLinks } from "@/composition/client";
import { LINKABLE_ITEM_TYPES } from "@/domain/entity-link";
import type { NamedEntity } from "@/domain/named-entity";
import type { EntityConfig } from "./entity-config";

export type DirectoryRow = { entity: NamedEntity; counts: EntityCounts };

/**
 * Live Personnes or Lieux (FR-013): names in French order with what each is linked to, re-read
 * on every local write or sync pull (people, places, souvenirs, items). Works offline.
 */
export function useEntityDirectory(config: EntityConfig): DirectoryRow[] | undefined {
  const [rows, setRows] = useState<DirectoryRow[] | undefined>(undefined);
  const { kind } = config;

  useEffect(() => {
    let cancelled = false;
    const unsubscribes: (() => void)[] = [];
    void Promise.all([getClientContext(), getClientLinks()]).then(([context, links]) => {
      if (cancelled) return;
      const useCases = config.useCases(context.peoplePlacesUseCases);
      const refresh = async () => {
        const [live, all, souvenirs, ...itemLists] = await Promise.all([
          useCases.list(),
          useCases.listAll(),
          context.souvenirUseCases.listSouvenirs(),
          ...LINKABLE_ITEM_TYPES.map((type) => context.itemUseCases.listItems(type)),
        ]);
        const counts = entityCounts({
          souvenirs,
          items: itemLists.flat(),
          canonical: mergedResolution(all),
        });
        if (!cancelled) {
          setRows(
            live.map((entity) => ({
              entity,
              counts: counts.get(`${kind}:${entity.id}`) ?? NO_COUNTS,
            })),
          );
        }
      };
      void refresh();
      unsubscribes.push(useCases.subscribe(() => void refresh()));
      unsubscribes.push(links.linkView.subscribe(() => void refresh()));
    });
    return () => {
      cancelled = true;
      for (const unsubscribe of unsubscribes) unsubscribe();
    };
    // `config` is one of two constants; its kind names it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  return rows;
}

export type EntityState =
  | { state: "loading" }
  | { state: "missing" }
  /** Merged away: the page moves to the survivor (FR-015). */
  | { state: "merged"; survivorId: string }
  | { state: "found"; entity: NamedEntity };

/** One person or place, tombstone included (undo window), re-read on every change. */
export function useEntity(config: EntityConfig, id: string): EntityState {
  const [state, setState] = useState<EntityState>({ state: "loading" });
  const { kind } = config;

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void getClientContext().then((context) => {
      if (cancelled) return;
      const useCases = config.useCases(context.peoplePlacesUseCases);
      const refresh = async () => {
        const entity = await useCases.get(id, { includeDeleted: true });
        let next: EntityState;
        if (entity === undefined) next = { state: "missing" };
        else if (entity.mergedIntoId !== null) {
          const survivor = await useCases.resolve(id);
          next =
            survivor === undefined || survivor.id === id
              ? { state: "found", entity }
              : { state: "merged", survivorId: survivor.id };
        } else next = { state: "found", entity };
        if (!cancelled) setState(next);
      };
      void refresh();
      unsubscribe = useCases.subscribe(() => void refresh());
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, id]);

  return state;
}
