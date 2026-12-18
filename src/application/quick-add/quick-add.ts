import type { Item } from "@/domain/item";

import {
  createQuickAddActions,
  type QuickAddActions,
  type QuickAddIdeaPort,
  type QuickAddProjectIdeaPort,
  type QuickAddItemPort,
  type QuickAddShoppingPort,
  type QuickAddPeoplePort,
  type QuickAddSouvenirPort,
} from "./quick-add-actions";
import type { QuickAddCatalogPort } from "./quick-add-catalog";
import {
  createCatalogSearch,
  type CatalogSearch,
  type QuickAddSouvenirSummary,
} from "./quick-add-query";

export type Unsubscribe = () => void;

/**
 * Souvenirs for quick-add: creation (015 souvenir use cases, T1521) plus a read of the local
 * souvenirs for « Déjà chez toi ». Both come together; without them the Souvenir chip, row
 * and matches stay hidden.
 */
export type QuickAddSouvenirs = QuickAddSouvenirPort & {
  listSouvenirs(): Promise<readonly QuickAddSouvenirSummary[]>;
  subscribe?(listener: () => void): Unsubscribe;
};

export type QuickAddDeps = {
  items: QuickAddItemPort & {
    /** Active (non-deleted) items, every type. */
    listItems(): Promise<readonly Item[]>;
    subscribe(listener: () => void): Unsubscribe;
  };
  catalog: QuickAddCatalogPort;
  /** 025: « Ajouter aux courses » merges and revives lines. */
  shopping?: QuickAddShoppingPort;
  souvenirs?: QuickAddSouvenirs;
  /** Idée chip and row (021 US1). */
  ideas?: QuickAddIdeaPort;
  /** 024: the « Idée » chip's « Projet ». */
  projectIdeas?: QuickAddProjectIdeaPort;
  /** « Avec qui ? » under a souvenir just added (017 T1748). */
  people?: QuickAddPeoplePort;
  now: () => number;
  timeZone?: string;
};

export type QuickAddLibrary = {
  items: readonly Item[];
  souvenirs: readonly QuickAddSouvenirSummary[];
};

export type QuickAddUseCases = {
  souvenirsEnabled: boolean;
  /** « Avec qui ? » is offered under a souvenir just added (017). */
  peopleEnabled: boolean;
  loadLibrary(): Promise<QuickAddLibrary>;
  subscribeLibrary(listener: () => void): Unsubscribe;
  /** One stale-guarded catalog search per open sheet. */
  createCatalogSearch(): CatalogSearch;
  actions: QuickAddActions;
};

export function createQuickAdd({
  items,
  catalog,
  shopping,
  souvenirs,
  ideas,
  projectIdeas,
  people,
  now,
  timeZone,
}: QuickAddDeps): QuickAddUseCases {
  return {
    souvenirsEnabled: souvenirs !== undefined,
    peopleEnabled: people !== undefined && souvenirs?.addSouvenirLink !== undefined,
    async loadLibrary() {
      const [itemRows, souvenirRows] = await Promise.all([
        items.listItems(),
        souvenirs?.listSouvenirs() ?? Promise.resolve([]),
      ]);
      return {
        items: itemRows.filter((item) => item.deletedAt === null),
        souvenirs: souvenirRows.filter((souvenir) => !souvenir.deletedAt),
      };
    },
    subscribeLibrary(listener) {
      const offItems = items.subscribe(listener);
      const offSouvenirs = souvenirs?.subscribe?.(listener);
      return () => {
        offItems();
        offSouvenirs?.();
      };
    },
    createCatalogSearch: () => createCatalogSearch(catalog),
    actions: createQuickAddActions({
      items,
      shopping,
      catalog,
      souvenirs,
      ideas,
      projectIdeas,
      people,
      now,
      timeZone,
    }),
  };
}
