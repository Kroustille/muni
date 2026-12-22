import { createIndexedDbCodeProjectsStores } from "@/adapters/indexeddb/code-projects-repositories";
import type { MuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbItemRepository } from "@/adapters/indexeddb/item-repository";
import { createCodeProjectsRecapQuery } from "@/application/code-projects/code-recap-query";
import type { ItemRepository } from "@/application/ports/item-repository";
import type { CodeProjectsRecapRepository } from "@/application/ports/code-projects-recap-repository";

/**
 * Days of code read from IndexedDB, so Récap, Fil de vie, Réalisations and « Ta semaine » count
 * Projets de code (020) the same way, offline. The ideas come from the items store: a realized
 * project idea's day is a day of code (024). A caller that already reads the items passes its own.
 */
export function createClientCodeProjectsRecap(
  db: MuniDb,
  items: Pick<ItemRepository, "query"> = createIndexedDbItemRepository(db),
): CodeProjectsRecapRepository {
  return createCodeProjectsRecapQuery({
    ...createIndexedDbCodeProjectsStores(db),
    items,
  });
}
