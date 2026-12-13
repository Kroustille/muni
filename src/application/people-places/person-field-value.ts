import { displaySpelling, entityNameKey } from "@/domain/entity-name-key";
import type { NamedEntity } from "@/domain/named-entity";
import { rankByName } from "./people-search";

/**
 * « Conseillé par » / « Prêté à » as a person (017 research R17): a picked person, or the text
 * typed without picking, resolved on save (same name → that person, else a new one).
 */
export type PersonFieldValue = {
  /** The picked person; null while the field holds typed text only (or nothing). */
  personId: string | null;
  name: string;
};

export const EMPTY_PERSON_VALUE: PersonFieldValue = { personId: null, name: "" };

/** Most matches the combobox lists under the field. */
export const PERSON_FIELD_MATCHES = 6;

/**
 * The field's starting value from what an item stores: its person (named by the field from the
 * people directory), else the legacy text not reconciled yet (resolved like typed text on save).
 */
export function storedPersonValue(
  personId: string | null,
  legacyText: string | null,
): PersonFieldValue {
  if (personId !== null) return { personId, name: "" };
  return { personId: null, name: legacyText ?? "" };
}

/** The field's starting value for the person an item holds (`null`: empty). */
export function personValueOf(
  personId: string | null,
  people: readonly Pick<NamedEntity, "id" | "name">[],
): PersonFieldValue {
  if (personId === null) return EMPTY_PERSON_VALUE;
  return { personId, name: people.find((person) => person.id === personId)?.name ?? "" };
}

/** The person id to store on save; typed text finds or creates its person. */
export async function resolvePersonValue(
  value: PersonFieldValue,
  people: { findOrCreate(name: string): Promise<{ id: string }> },
): Promise<string | null> {
  if (value.personId !== null) return value.personId;
  const name = displaySpelling(value.name);
  if (name === "") return null;
  return (await people.findOrCreate(name)).id;
}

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
