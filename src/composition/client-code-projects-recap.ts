import { createIndexedDbCodeProjectsStores } from "@/adapters/indexeddb/code-projects-repositories";
import type { MuniDb } from "@/adapters/indexeddb/db";
import { createCodeProjectsRecapQuery } from "@/application/code-projects/code-recap-query";
import type { CodeProjectsRecapRepository } from "@/application/ports/code-projects-recap-repository";

/**
 * Days of code read from IndexedDB, so Récap, Fil de vie, Réalisations and « Ta semaine » count
 * Projets de code (020) the same way, offline.
 */
export function createClientCodeProjectsRecap(db: MuniDb): CodeProjectsRecapRepository {
  return createCodeProjectsRecapQuery(createIndexedDbCodeProjectsStores(db));
}
