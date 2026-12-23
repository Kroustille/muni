import { displaySpelling, entityNameKey } from "@/domain/entity-name-key";
import type { NamedEntity } from "@/domain/named-entity";
import { rankByName } from "./people-search";

/**
 * « Conseillé par » as a person (017 research R17): a picked person, or the text typed without
 * picking, resolved on save (same name → that person, else a new one).
 */
export type PersonFieldValue = {
  /** The picked person; null while the field holds typed text only (or nothing). */
  personId: string | null;
  name: string;
};

/** Most matches the combobox lists under the field. */
export const PERSON_FIELD_MATCHES = 6;

/** The combobox options: matching people, then « Nouvelle personne « q » » unless one is exact. */
export function personFieldMatches<T extends Pick<NamedEntity, "id" | "name">>(
  people: readonly T[],
  query: string,
  exclude: ReadonlySet<string> = new Set(),
): { people: T[]; create: string | null } {
  const typed = displaySpelling(query);
  if (typed === "") return { people: [], create: null };
  const ranked = rankByName(
    people.filter((person) => !exclude.has(person.id)),
    typed,
  );
  const exact = people.some((person) => entityNameKey(person.name) === entityNameKey(typed));
  return { people: ranked.slice(0, PERSON_FIELD_MATCHES), create: exact ? null : typed };
}
