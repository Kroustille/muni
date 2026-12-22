import { rankByName } from "@/application/people-places/people-search";
import { displaySpelling, entityNameKey } from "@/domain/entity-name-key";

type Named = { id: string; name: string };

/** Everyone in French order, or those the search finds; a new name is offered unless it exists. */
export function personOptions<T extends Named>(
  people: readonly T[],
  query: string,
): { found: T[]; create: string | null } {
  const typed = displaySpelling(query);
  const exists = people.some((person) => entityNameKey(person.name) === entityNameKey(typed));
  return { found: rankByName(people, typed), create: typed === "" || exists ? null : typed };
}

/** « Nouvelle personne »: `created` says whether undoing the pick may remove that person. */
export async function createByName(
  people: { list(): Promise<readonly Named[]>; findOrCreate(name: string): Promise<Named> },
  name: string,
): Promise<{ id: string; created: boolean }> {
  const known = await people.list();
  const { id } = await people.findOrCreate(name);
  return { id, created: !known.some((person) => person.id === id) };
}
