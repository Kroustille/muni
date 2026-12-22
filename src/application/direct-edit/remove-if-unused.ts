import type { Achievement } from "@/domain/achievement";
import type { Item } from "@/domain/item";
import type { NamedEntity } from "@/domain/named-entity";
import type { Souvenir } from "@/domain/souvenir";

import { entityCounts } from "../people-places/entity-counts";
import type { NamedEntityUseCases } from "../people-places/people-places-use-cases";
import { mergedResolution } from "../people-places/resolve-merged";

type Entities = Pick<NamedEntityUseCases<NamedEntity>, "get" | "listAll" | "remove">;

/**
 * « Annuler » on a sheet that created a person or a place takes them away too, unless a souvenir,
 * an item, a loan or a réalisation holds them by now (028 FR-018).
 */
export function createRemoveIfUnused(deps: {
  people: Entities;
  places: Entities;
  /** Live rows. */
  souvenirs: { list(): Promise<Souvenir[]> };
  items: { list(): Promise<Item[]> };
  achievements: { list(): Promise<Achievement[]> };
}): (entity: "person" | "place", id: string) => Promise<void> {
  return async (entity, id) => {
    const entities = entity === "person" ? deps.people : deps.places;
    if ((await entities.get(id)) === undefined) return;
    const [rows, souvenirs, items, achievements] = await Promise.all([
      entities.listAll(),
      deps.souvenirs.list(),
      deps.items.list(),
      deps.achievements.list(),
    ]);
    if (rows.some((row) => row.mergedIntoId === id)) return;
    const canonical = mergedResolution(rows);
    if (entityCounts({ souvenirs, items, canonical }).has(`${entity}:${id}`)) return;
    const earned = achievements.some(
      (achievement) =>
        achievement.deletedAt === null &&
        achievement.links.some((link) => link.kind === entity && canonical(link.id) === id),
    );
    if (!earned) await entities.remove(id);
  };
}
