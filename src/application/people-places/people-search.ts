import { normalizeText } from "@/domain/text";
import type { Person } from "@/domain/person";
import type { Place } from "@/domain/place";
import { compareByName } from "./people-places-use-cases";

/**
 * Global search's « Personnes » and « Lieux » groups (FR-021), as 020 did for projects: names
 * only (never the note), case and accents ignored, deleted and merged rows left out. Exact
 * names first, then names starting with the query, then the rest, each in French order.
 */
export function rankByName<T extends { name: string }>(rows: readonly T[], query: string): T[] {
  const needle = normalizeText(query.trim());
  const rank = (name: string): number => {
    const value = normalizeText(name);
    if (value === needle) return 0;
    if (value.startsWith(needle)) return 1;
    return 2;
  };
  return rows
    .filter((row) => needle === "" || normalizeText(row.name).includes(needle))
    .map((row) => ({ row, rank: rank(row.name) }))
    .sort((a, b) => a.rank - b.rank || compareByName(a.row, b.row))
    .map(({ row }) => row);
}

export function searchPeoplePlaces(
  query: string,
  rows: { persons: readonly Person[]; places: readonly Place[] },
): { people: Person[]; places: Place[] } {
  if (normalizeText(query.trim()) === "") return { people: [], places: [] };
  const live = <T extends { deletedAt: string | null }>(list: readonly T[]) =>
    list.filter((row) => row.deletedAt === null);
  return {
    people: rankByName(live(rows.persons), query),
    places: rankByName(live(rows.places), query),
  };
}
