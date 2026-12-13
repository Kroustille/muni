import type { Achievement } from "@/domain/achievement";
import type { Item, ItemPatch } from "@/domain/item";
import { PeoplePlacesError, type NamedEntity, type NamedEntityKind } from "@/domain/named-entity";
import type { Person } from "@/domain/person";
import type { Place } from "@/domain/place";
import type { Souvenir, SouvenirLink } from "@/domain/souvenir";
import type { NamedEntityUseCases } from "./people-places-use-cases";
import { MAX_MERGE_HOPS, mergedResolution } from "./resolve-merged";

/**
 * Merge and repair (017 FR-015, SC-004, data-model § Merge and repair). A merge retires the
 * source into the target and rewrites every reference; the repair pass, run after each pull and
 * before the reconcile, rewrites references that arrived later (an offline device linked the
 * merged person) and settles opposite merges made on two devices: the smallest id of the cycle
 * comes back, so every device ends with the same rows.
 */

type Resolve = (id: string) => string;

/** The rows that hold references to people and places, and their raw link writes. */
export type ReferenceOwners = {
  items: {
    /** Live items. */
    list(): Promise<Item[]>;
    update(id: string, patch: ItemPatch): Promise<unknown>;
  };
  souvenirs: {
    list(): Promise<Souvenir[]>;
    setLinks(id: string, links: SouvenirLink[]): Promise<unknown>;
  };
  /** Manual réalisations may link people and places (FR-004). */
  achievements?: {
    list(): Promise<Achievement[]>;
    setLinks(id: string, links: SouvenirLink[]): Promise<unknown>;
  };
};

const sameLink = (a: SouvenirLink, b: SouvenirLink): boolean => a.kind === b.kind && a.id === b.id;

/** `links` with every `kind` link resolved, each once, order kept; null when nothing moves. */
export function rewriteLinks<L extends SouvenirLink>(
  links: readonly L[],
  kind: NamedEntityKind,
  resolve: Resolve,
  drop: ReadonlySet<string> = new Set(),
): L[] | null {
  const next: L[] = [];
  let changed = false;
  for (const link of links) {
    const id = link.kind === kind ? resolve(link.id) : link.id;
    const moved = id === link.id ? link : ({ ...link, id } as L);
    if (moved !== link) changed = true;
    if ((link.kind === kind && drop.has(id)) || next.some((kept) => sameLink(kept, moved))) {
      changed = true;
      continue;
    }
    next.push(moved);
  }
  return changed ? next : null;
}

/**
 * The item patch that points its role fields and links at the survivors; a person who holds a
 * role after the rewrite loses the duplicate simple link. Null when nothing moves.
 */
export function rewriteItemReferences(
  item: Item,
  kind: NamedEntityKind,
  resolve: Resolve,
): ItemPatch | null {
  const patch: ItemPatch = {};
  const roleHolders = new Set<string>();
  if (kind === "person") {
    for (const field of ["recommendedByPersonId", "loanedToPersonId"] as const) {
      const current = item[field] ?? null;
      if (current === null) continue;
      const survivor = resolve(current);
      if (survivor !== current) patch[field] = survivor;
      roleHolders.add(survivor);
    }
  }
  const links = item.links ?? null;
  // Only a row that moves is tidied, so a second pass writes nothing.
  if (links !== null && (Object.keys(patch).length > 0 || rewriteLinks(links, kind, resolve))) {
    const next = rewriteLinks(links, kind, resolve, roleHolders);
    if (next !== null) patch.links = next.length === 0 ? null : next;
  }
  return Object.keys(patch).length === 0 ? null : patch;
}

export type MergeActions = {
  /**
   * Merges `sourceId` into `targetId`: the target keeps its note (or takes the source's), the
   * source is retired with a pointer, every reference moves. No undo (explicit confirmation).
   */
  merge(kind: NamedEntityKind, sourceId: string, targetId: string): Promise<NamedEntity>;
  /** Settles opposite merges, then rewrites references to merged entities. */
  repair(): Promise<{ changed: number }>;
};

export function createMergeActions(deps: {
  people: NamedEntityUseCases<Person>;
  places: NamedEntityUseCases<Place>;
  owners: ReferenceOwners;
}): MergeActions {
  const entitiesOf = (kind: NamedEntityKind): NamedEntityUseCases<NamedEntity> =>
    kind === "person" ? deps.people : deps.places;

  /** Opposite merges make a cycle: its smallest id comes back (the same on every device). */
  async function settleCycles(kind: NamedEntityKind): Promise<number> {
    const entities = entitiesOf(kind);
    const rows = await entities.listAll();
    const byId = new Map(rows.map((row) => [row.id, row]));
    const survivors = new Set<string>();
    for (const row of rows) {
      const path: string[] = [row.id];
      let next = row.mergedIntoId;
      for (let hop = 0; next !== null && hop <= MAX_MERGE_HOPS; hop++) {
        const loop = path.indexOf(next);
        if (loop !== -1) {
          survivors.add([...path.slice(loop)].sort()[0]!);
          break;
        }
        path.push(next);
        next = byId.get(next)?.mergedIntoId ?? null;
      }
    }
    for (const id of survivors) await entities.unmerge(id);
    return survivors.size;
  }

  async function rewriteAll(kind: NamedEntityKind): Promise<number> {
    const resolve = mergedResolution(await entitiesOf(kind).listAll());
    let changed = 0;
    for (const item of await deps.owners.items.list()) {
      if (item.deletedAt !== null) continue;
      const patch = rewriteItemReferences(item, kind, resolve);
      if (patch === null) continue;
      await deps.owners.items.update(item.id, patch);
      changed += 1;
    }
    for (const souvenir of await deps.owners.souvenirs.list()) {
      if (souvenir.deletedAt !== null) continue;
      const links = rewriteLinks(souvenir.links, kind, resolve);
      if (links === null) continue;
      await deps.owners.souvenirs.setLinks(souvenir.id, links);
      changed += 1;
    }
    for (const achievement of (await deps.owners.achievements?.list()) ?? []) {
      if (achievement.deletedAt !== null) continue;
      const links = rewriteLinks(achievement.links, kind, resolve);
      if (links === null) continue;
      await deps.owners.achievements!.setLinks(achievement.id, links);
      changed += 1;
    }
    return changed;
  }

  async function repair(): Promise<{ changed: number }> {
    let changed = 0;
    for (const kind of ["person", "place"] as const) {
      changed += await settleCycles(kind);
      changed += await rewriteAll(kind);
    }
    return { changed };
  }

  return {
    async merge(kind, sourceId, targetId) {
      const entities = entitiesOf(kind);
      if (sourceId === targetId) throw new PeoplePlacesError("merge_self");
      const source = await entities.get(sourceId);
      if (source === undefined) throw new PeoplePlacesError("not_found");
      const target = await entities.get(targetId);
      if (target === undefined) throw new PeoplePlacesError("merge_target");
      let survivor = target;
      if (target.note === null && source.note !== null) {
        survivor = await entities.setNote(target.id, source.note);
      }
      await entities.markMerged(source.id, target.id);
      await rewriteAll(kind);
      return survivor;
    },
    repair,
  };
}
